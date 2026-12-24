-- Alarm kuralının yükseltme zinciri (#1908, #1007, K61). Kuralın basamakları ayrı tabloda durur.
-- Alarm doğduğunda basamakların kopyası alarm durumuna (`alert_escalations`) yazılır: sonradan
-- değişen ya da silinen kural, yürüyen zinciri değiştirmez. Worker vadesi gelen basamağı
-- `notify_due_work` ile bulur; bildirim ve durum aynı işlemde yazılır. Alarmın herhangi bir
-- bildirimi onaylanır, yok sayılır ya da kapatılırsa tetikleyici zinciri durdurur.
SET LOCAL ROLE app_owner;

-- Kuralın basamakları. Satır değişmez: liste her yazımda silinip yeniden eklenir.
CREATE TABLE alert_rule_escalations (
    workspace_id  uuid NOT NULL REFERENCES workspaces (id) ON DELETE CASCADE,
    rule_id       uuid NOT NULL,
    level         smallint NOT NULL CHECK (level BETWEEN 1 AND 5),
    -- Alarmın başlangıcından sonraki dakika.
    after_minutes integer NOT NULL CHECK (after_minutes BETWEEN 1 AND 1440),
    notify        text NOT NULL CHECK (notify IN ('user', 'role', 'group')),
    -- Kullanıcı kimliği, rol kodu (`roles.template_key`) ya da vardiya kimliği.
    target_id     text NOT NULL CHECK (char_length(target_id) BETWEEN 1 AND 100),
    channel       text NOT NULL CHECK (channel IN ('push', 'email')),
    created_at    timestamptz NOT NULL DEFAULT now(),
    created_by    uuid REFERENCES users (id),
    PRIMARY KEY (rule_id, level),
    FOREIGN KEY (workspace_id, rule_id) REFERENCES alert_rules (workspace_id, id) ON DELETE CASCADE
);
SELECT secure_workspace_table('alert_rule_escalations', 'standard', 'SELECT, INSERT, DELETE');

-- Bir alarmın zinciri. `due_at` doluysa zincir yürüyor; NULL ise bitti ya da durdu.
CREATE TABLE alert_escalations (
    id            uuid PRIMARY KEY,
    workspace_id  uuid NOT NULL REFERENCES workspaces (id) ON DELETE CASCADE,
    rule_id       uuid NOT NULL,
    batch_id      uuid NOT NULL,
    -- Alarm anındaki basamaklar ve bildirim metninin parametreleri.
    levels        jsonb NOT NULL CHECK (jsonb_typeof(levels) = 'array'),
    params        jsonb NOT NULL CHECK (jsonb_typeof(params) = 'object'),
    priority      smallint NOT NULL CHECK (priority BETWEEN 1 AND 3),
    started_at    timestamptz NOT NULL,
    next_level    smallint NOT NULL DEFAULT 1 CHECK (next_level BETWEEN 1 AND 6),
    due_at        timestamptz,
    stopped_at    timestamptz,
    created_at    timestamptz NOT NULL DEFAULT now(),
    updated_at    timestamptz NOT NULL DEFAULT now(),
    deleted_at    timestamptz,
    version       bigint NOT NULL DEFAULT 1,
    created_by    uuid REFERENCES users (id),
    updated_by    uuid REFERENCES users (id),
    UNIQUE (workspace_id, id),
    FOREIGN KEY (workspace_id, rule_id) REFERENCES alert_rules (workspace_id, id) ON DELETE CASCADE,
    FOREIGN KEY (workspace_id, batch_id) REFERENCES batches (workspace_id, id) ON DELETE CASCADE
);
-- Kural ve parti başına en çok bir yürüyen zincir.
CREATE UNIQUE INDEX alert_escalations_running_idx
    ON alert_escalations (workspace_id, rule_id, batch_id) WHERE due_at IS NOT NULL;
CREATE INDEX alert_escalations_due_idx ON alert_escalations (due_at) WHERE due_at IS NOT NULL;
SELECT secure_workspace_table('alert_escalations', 'standard', 'SELECT, INSERT, UPDATE');

-- Bildirimin ait olduğu alarm ve basamağın istediği kanal (NULL: tercihlere göre olağan teslim).
-- Yabancı anahtar ertelenir: ilk bildirimler alarm satırından önce yazılır.
ALTER TABLE notifications
    ADD COLUMN alert_escalation_id uuid,
    ADD COLUMN channel text CHECK (channel IN ('push', 'email')),
    ADD CONSTRAINT notifications_alert_escalation_fk
        FOREIGN KEY (workspace_id, alert_escalation_id)
        REFERENCES alert_escalations (workspace_id, id)
        ON DELETE SET NULL (alert_escalation_id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX notifications_alert_escalation_idx ON notifications (workspace_id, alert_escalation_id)
    WHERE alert_escalation_id IS NOT NULL;

CREATE FUNCTION stop_alert_escalation() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
    UPDATE alert_escalations SET stopped_at = now(), due_at = NULL
    WHERE id = NEW.alert_escalation_id AND stopped_at IS NULL;
    RETURN NEW;
END
$$;
CREATE TRIGGER stop_escalation AFTER UPDATE OF status ON notifications
    FOR EACH ROW
    WHEN (NEW.alert_escalation_id IS NOT NULL
          AND NEW.status IN ('acknowledged', 'dismissed', 'resolved'))
    EXECUTE FUNCTION stop_alert_escalation();

-- Worker'ın bekleyen iş listesine `escalate` eklenir (0180'deki işlevin yenisi).
CREATE POLICY owner_read ON alert_escalations FOR SELECT TO app_owner USING (true);

CREATE OR REPLACE FUNCTION notify_due_work(p_now timestamptz, p_limit integer DEFAULT 100)
    RETURNS TABLE (kind text, workspace_id uuid, id uuid)
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path = pg_catalog, public, pg_temp
    AS $$
    SELECT * FROM (
        (SELECT 'escalate'::text, e.workspace_id, e.id FROM alert_escalations e
         WHERE e.due_at <= p_now
         ORDER BY e.due_at LIMIT p_limit)
        UNION ALL
        (SELECT 'deliver'::text, n.workspace_id, n.id FROM notifications n
         WHERE n.status = 'open' AND n.delivered_at IS NULL AND n.deleted_at IS NULL
           AND n.deliver_after <= p_now
         ORDER BY n.deliver_after LIMIT p_limit)
        UNION ALL
        (SELECT 'wake'::text, n.workspace_id, n.id FROM notifications n
         WHERE n.status = 'snoozed' AND n.snoozed_until <= p_now AND n.deleted_at IS NULL
         ORDER BY n.snoozed_until LIMIT p_limit)
        UNION ALL
        (SELECT 'reminder'::text, r.workspace_id, r.id FROM reminders r
         WHERE r.status = 'scheduled' AND r.remind_at <= p_now AND r.deleted_at IS NULL
         ORDER BY r.remind_at LIMIT p_limit)
        UNION ALL
        (SELECT 'summary'::text, p.workspace_id, p.id FROM notification_preferences p
         WHERE p.daily_summary AND p.deleted_at IS NULL
           AND (p.last_summary_on IS NULL
                OR p.last_summary_on < (p_now AT TIME ZONE p.timezone)::date)
           AND (p_now AT TIME ZONE p.timezone)::time >= p.summary_time
         LIMIT p_limit)
    ) due LIMIT p_limit
$$;

RESET ROLE;
