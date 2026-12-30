-- Talimat ve kontrol listeleri (k.md › 2.19, aşama 11).
-- Sürümlü iş talimatları, kontrol listesi şablonları, tetikleyiciler, "Bugün" görevleri ve
-- tamamlanan kontrol kayıtları. Tamamlanan kayıt kullandığı talimat sürümünü saklar ve
-- değiştirilemez; zorunlu adım boşken kayıt kapanamaz. Sayı adımının sınır dışı değeri
-- `deviation_suggested` alanını doğurur (sapma kaydı önerisi).
SET LOCAL ROLE app_owner;

-- work_instructions -------------------------------------------------------------------------
-- Talimatın kimliği. Metin ve fotoğraf içeriği sürümlerdedir.
CREATE TABLE work_instructions (
    id            uuid PRIMARY KEY,
    workspace_id  uuid NOT NULL REFERENCES workspaces (id) ON DELETE CASCADE,
    code          text NOT NULL CHECK (char_length(code) BETWEEN 1 AND 100),
    title         text NOT NULL CHECK (char_length(title) BETWEEN 1 AND 200),
    description   text,
    active        boolean NOT NULL DEFAULT true,
    created_at    timestamptz NOT NULL DEFAULT now(),
    updated_at    timestamptz NOT NULL DEFAULT now(),
    deleted_at    timestamptz,
    version       bigint NOT NULL DEFAULT 1,
    created_by    uuid REFERENCES users (id),
    updated_by    uuid REFERENCES users (id),
    UNIQUE (workspace_id, id)
);
CREATE UNIQUE INDEX work_instructions_code_idx
    ON work_instructions (workspace_id, lower(code)) WHERE deleted_at IS NULL;
CREATE INDEX work_instructions_title_idx
    ON work_instructions (workspace_id, lower(title)) WHERE deleted_at IS NULL;

-- work_instruction_versions -----------------------------------------------------------------
-- Taslak > onaylı > arşiv. Onaylanan sürümün içeriği değişmez; düzeltme yeni sürüm açar.
-- Tamamlanan kontrol kaydı kullandığı sürümü bu tabloya bağlar.
CREATE TABLE work_instruction_versions (
    id             uuid PRIMARY KEY,
    workspace_id   uuid NOT NULL REFERENCES workspaces (id) ON DELETE CASCADE,
    instruction_id uuid NOT NULL,
    version_no     integer NOT NULL CHECK (version_no > 0),
    status         text NOT NULL DEFAULT 'draft'
                   CHECK (status IN ('draft', 'approved', 'archived')),
    body           text NOT NULL CHECK (char_length(body) BETWEEN 1 AND 20000),
    photo_key      text CHECK (photo_key IS NULL OR char_length(photo_key) BETWEEN 1 AND 500),
    approved_at    timestamptz,
    approved_by    uuid REFERENCES users (id),
    created_at     timestamptz NOT NULL DEFAULT now(),
    updated_at     timestamptz NOT NULL DEFAULT now(),
    deleted_at     timestamptz,
    version        bigint NOT NULL DEFAULT 1,
    created_by     uuid REFERENCES users (id),
    updated_by     uuid REFERENCES users (id),
    UNIQUE (workspace_id, id),
    UNIQUE (workspace_id, instruction_id, version_no),
    FOREIGN KEY (workspace_id, instruction_id)
        REFERENCES work_instructions (workspace_id, id) ON DELETE CASCADE,
    CHECK (status = 'draft' OR approved_at IS NOT NULL)
);
CREATE INDEX work_instruction_versions_instruction_idx
    ON work_instruction_versions (workspace_id, instruction_id, version_no DESC);
CREATE INDEX work_instruction_versions_status_idx
    ON work_instruction_versions (workspace_id, status) WHERE deleted_at IS NULL;

CREATE FUNCTION work_instruction_versions_guard() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
    IF TG_OP = 'INSERT' THEN
        -- Yeni sürüm her zaman taslaktır; onay ayrı bir adımdır.
        IF NEW.status <> 'draft' THEN
            RAISE EXCEPTION 'a new instruction version starts as a draft'
                USING ERRCODE = 'integrity_constraint_violation';
        END IF;
        RETURN NEW;
    END IF;

    IF NOT EXISTS (SELECT 1 FROM workspaces w WHERE w.id = OLD.workspace_id) THEN
        -- Alan silme akışı (workspaces ON DELETE CASCADE) serbesttir.
        IF TG_OP = 'DELETE' THEN
            RETURN OLD;
        END IF;
        RETURN NEW;
    END IF;

    IF TG_OP = 'DELETE' THEN
        IF OLD.status <> 'draft' THEN
            RAISE EXCEPTION 'approved or archived instruction version is not deleted'
                USING ERRCODE = 'integrity_constraint_violation';
        END IF;
        RETURN OLD;
    END IF;

    IF NEW.workspace_id IS DISTINCT FROM OLD.workspace_id
       OR NEW.instruction_id IS DISTINCT FROM OLD.instruction_id
       OR NEW.version_no IS DISTINCT FROM OLD.version_no
       OR NEW.created_at IS DISTINCT FROM OLD.created_at
       OR NEW.created_by IS DISTINCT FROM OLD.created_by THEN
        RAISE EXCEPTION 'work instruction version identity is immutable'
            USING ERRCODE = 'integrity_constraint_violation';
    END IF;

    IF OLD.status = 'draft' THEN
        IF NEW.status NOT IN ('draft', 'approved') THEN
            RAISE EXCEPTION 'draft instruction version stays draft or becomes approved'
                USING ERRCODE = 'integrity_constraint_violation';
        END IF;
        IF NEW.status = 'approved' THEN
            NEW.approved_at := coalesce(NEW.approved_at, now());
            NEW.approved_by := coalesce(NEW.approved_by, NEW.updated_by);
        END IF;
        RETURN NEW;
    END IF;

    IF OLD.status = 'approved' THEN
        IF NEW.status NOT IN ('approved', 'archived') THEN
            RAISE EXCEPTION 'approved instruction version stays approved or becomes archived'
                USING ERRCODE = 'integrity_constraint_violation';
        END IF;
    ELSIF NEW.status <> 'archived' THEN
        RAISE EXCEPTION 'archived instruction version stays archived'
            USING ERRCODE = 'integrity_constraint_violation';
    END IF;

    IF NEW.body IS DISTINCT FROM OLD.body
       OR NEW.photo_key IS DISTINCT FROM OLD.photo_key
       OR NEW.approved_at IS DISTINCT FROM OLD.approved_at
       OR NEW.approved_by IS DISTINCT FROM OLD.approved_by
       OR NEW.deleted_at IS DISTINCT FROM OLD.deleted_at THEN
        RAISE EXCEPTION 'approved or archived instruction version content is immutable'
            USING ERRCODE = 'integrity_constraint_violation';
    END IF;
    RETURN NEW;
END
$$;
CREATE TRIGGER a_guard_version BEFORE INSERT OR UPDATE OR DELETE ON work_instruction_versions
    FOR EACH ROW EXECUTE FUNCTION work_instruction_versions_guard();

-- checklist_templates ------------------------------------------------------------------------
CREATE TABLE checklist_templates (
    id            uuid PRIMARY KEY,
    workspace_id  uuid NOT NULL REFERENCES workspaces (id) ON DELETE CASCADE,
    code          text NOT NULL CHECK (char_length(code) BETWEEN 1 AND 100),
    name          text NOT NULL CHECK (char_length(name) BETWEEN 1 AND 200),
    description   text,
    active        boolean NOT NULL DEFAULT true,
    created_at    timestamptz NOT NULL DEFAULT now(),
    updated_at    timestamptz NOT NULL DEFAULT now(),
    deleted_at    timestamptz,
    version       bigint NOT NULL DEFAULT 1,
    created_by    uuid REFERENCES users (id),
    updated_by    uuid REFERENCES users (id),
    UNIQUE (workspace_id, id)
);
CREATE UNIQUE INDEX checklist_templates_code_idx
    ON checklist_templates (workspace_id, lower(code)) WHERE deleted_at IS NULL;
CREATE INDEX checklist_templates_name_idx
    ON checklist_templates (workspace_id, lower(name)) WHERE deleted_at IS NULL;

-- checklist_template_steps -------------------------------------------------------------------
-- Adım türleri: onay kutusu, sayı, seçim, fotoğraf, imza. Sayı adımının sınırları
-- `min_value` / `max_value`, seçim adımının seçenekleri `options` dizisidir.
CREATE TABLE checklist_template_steps (
    id            uuid PRIMARY KEY,
    workspace_id  uuid NOT NULL REFERENCES workspaces (id) ON DELETE CASCADE,
    template_id   uuid NOT NULL,
    position      integer NOT NULL CHECK (position BETWEEN 1 AND 999),
    kind          text NOT NULL
                  CHECK (kind IN ('checkbox', 'number', 'choice', 'photo', 'signature')),
    prompt        text NOT NULL CHECK (char_length(prompt) BETWEEN 1 AND 500),
    required      boolean NOT NULL DEFAULT true,
    min_value     numeric(19,4),
    max_value     numeric(19,4),
    options       jsonb NOT NULL DEFAULT '[]'::jsonb
                  CHECK (jsonb_typeof(options) = 'array'),
    created_at    timestamptz NOT NULL DEFAULT now(),
    updated_at    timestamptz NOT NULL DEFAULT now(),
    deleted_at    timestamptz,
    version       bigint NOT NULL DEFAULT 1,
    created_by    uuid REFERENCES users (id),
    updated_by    uuid REFERENCES users (id),
    UNIQUE (workspace_id, id),
    FOREIGN KEY (workspace_id, template_id)
        REFERENCES checklist_templates (workspace_id, id) ON DELETE CASCADE,
    CHECK (min_value IS NULL OR max_value IS NULL OR min_value <= max_value),
    CHECK (kind <> 'choice' OR jsonb_array_length(options) >= 1)
);
CREATE UNIQUE INDEX checklist_template_steps_position_idx
    ON checklist_template_steps (workspace_id, template_id, position)
    WHERE deleted_at IS NULL;
CREATE INDEX checklist_template_steps_template_idx
    ON checklist_template_steps (workspace_id, template_id) WHERE deleted_at IS NULL;

-- checklist_triggers -------------------------------------------------------------------------
-- Tekrar eden zaman (`schedule`: recurrence_rule veya next_due_at) ya da olay (`event`:
-- before_fill, vehicle_departure, keg_wash, service_visit gibi event_type).
CREATE TABLE checklist_triggers (
    id              uuid PRIMARY KEY,
    workspace_id    uuid NOT NULL REFERENCES workspaces (id) ON DELETE CASCADE,
    template_id     uuid NOT NULL,
    instruction_id  uuid,
    name            text NOT NULL CHECK (char_length(name) BETWEEN 1 AND 200),
    trigger_kind    text NOT NULL CHECK (trigger_kind IN ('schedule', 'event')),
    event_type      text CHECK (event_type IS NULL
                                OR char_length(event_type) BETWEEN 1 AND 100),
    recurrence_rule text CHECK (recurrence_rule IS NULL
                                OR char_length(recurrence_rule) BETWEEN 1 AND 200),
    next_due_at     timestamptz,
    active          boolean NOT NULL DEFAULT true,
    created_at      timestamptz NOT NULL DEFAULT now(),
    updated_at      timestamptz NOT NULL DEFAULT now(),
    deleted_at      timestamptz,
    version         bigint NOT NULL DEFAULT 1,
    created_by      uuid REFERENCES users (id),
    updated_by      uuid REFERENCES users (id),
    UNIQUE (workspace_id, id),
    FOREIGN KEY (workspace_id, template_id)
        REFERENCES checklist_templates (workspace_id, id) ON DELETE CASCADE,
    FOREIGN KEY (workspace_id, instruction_id)
        REFERENCES work_instructions (workspace_id, id) ON DELETE CASCADE,
    CHECK (trigger_kind <> 'event' OR event_type IS NOT NULL),
    CHECK (trigger_kind <> 'schedule'
           OR recurrence_rule IS NOT NULL OR next_due_at IS NOT NULL)
);
CREATE INDEX checklist_triggers_template_idx
    ON checklist_triggers (workspace_id, template_id) WHERE deleted_at IS NULL;
CREATE INDEX checklist_triggers_due_idx
    ON checklist_triggers (workspace_id, next_due_at)
    WHERE active AND deleted_at IS NULL AND trigger_kind = 'schedule';

-- checklist_runs -----------------------------------------------------------------------------
-- Doldurulan kontrol listesi. `in_progress` iken adım cevapları yazılır; `completed` olduktan
-- sonra kayıt ve cevapları değiştirilemez. Zorunlu adım boşsa kapanamaz. Talimat sürümü, sürüm
-- numarası ve talimat başlığı kayıtta saklanır.
CREATE TABLE checklist_runs (
    id                     uuid PRIMARY KEY,
    workspace_id           uuid NOT NULL REFERENCES workspaces (id) ON DELETE CASCADE,
    template_id            uuid NOT NULL,
    instruction_version_id uuid,
    instruction_version_no integer CHECK (instruction_version_no IS NULL
                                          OR instruction_version_no > 0),
    instruction_title      text CHECK (instruction_title IS NULL
                                       OR char_length(instruction_title) BETWEEN 1 AND 200),
    status                 text NOT NULL DEFAULT 'in_progress'
                           CHECK (status IN ('in_progress', 'completed', 'abandoned')),
    completed_at           timestamptz,
    completed_by           uuid REFERENCES users (id),
    created_at             timestamptz NOT NULL DEFAULT now(),
    updated_at             timestamptz NOT NULL DEFAULT now(),
    deleted_at             timestamptz,
    version                bigint NOT NULL DEFAULT 1,
    created_by             uuid REFERENCES users (id),
    updated_by             uuid REFERENCES users (id),
    UNIQUE (workspace_id, id),
    FOREIGN KEY (workspace_id, template_id)
        REFERENCES checklist_templates (workspace_id, id) ON DELETE CASCADE,
    FOREIGN KEY (workspace_id, instruction_version_id)
        REFERENCES work_instruction_versions (workspace_id, id) ON DELETE CASCADE,
    CHECK (instruction_version_id IS NULL OR instruction_version_no IS NOT NULL),
    CHECK (status <> 'completed' OR completed_at IS NOT NULL)
);
CREATE INDEX checklist_runs_template_idx
    ON checklist_runs (workspace_id, template_id, created_at DESC);
CREATE INDEX checklist_runs_status_idx
    ON checklist_runs (workspace_id, status) WHERE deleted_at IS NULL;

-- checklist_run_steps ------------------------------------------------------------------------
-- Şablon adımının kayıt anındaki kopyası ve cevabı. Şablon sonradan değişse bile kayıt kendi
-- adım metnini taşır; `template_step_id` yalnız bilgi için saklanır (yabancı anahtar yok).
-- `deviation_suggested`, sayı adımının sınır dışı değerinde doğrudur (sapma kaydı önerisi).
CREATE TABLE checklist_run_steps (
    id                  uuid PRIMARY KEY,
    workspace_id        uuid NOT NULL REFERENCES workspaces (id) ON DELETE CASCADE,
    run_id              uuid NOT NULL,
    template_step_id    uuid,
    position            integer NOT NULL CHECK (position BETWEEN 1 AND 999),
    kind                text NOT NULL
                        CHECK (kind IN ('checkbox', 'number', 'choice', 'photo',
                                        'signature')),
    prompt              text NOT NULL CHECK (char_length(prompt) BETWEEN 1 AND 500),
    required            boolean NOT NULL DEFAULT true,
    min_value           numeric(19,4),
    max_value           numeric(19,4),
    options             jsonb NOT NULL DEFAULT '[]'::jsonb
                        CHECK (jsonb_typeof(options) = 'array'),
    answer_boolean      boolean,
    answer_number       numeric(19,4),
    answer_text         text CHECK (answer_text IS NULL
                                    OR char_length(answer_text) BETWEEN 1 AND 4000),
    deviation_suggested boolean GENERATED ALWAYS AS (
        kind = 'number' AND answer_number IS NOT NULL
        AND ((min_value IS NOT NULL AND answer_number < min_value)
             OR (max_value IS NOT NULL AND answer_number > max_value))
    ) STORED,
    created_at          timestamptz NOT NULL DEFAULT now(),
    updated_at          timestamptz NOT NULL DEFAULT now(),
    deleted_at          timestamptz,
    version             bigint NOT NULL DEFAULT 1,
    created_by          uuid REFERENCES users (id),
    updated_by          uuid REFERENCES users (id),
    UNIQUE (workspace_id, id),
    FOREIGN KEY (workspace_id, run_id)
        REFERENCES checklist_runs (workspace_id, id) ON DELETE CASCADE,
    CHECK (min_value IS NULL OR max_value IS NULL OR min_value <= max_value),
    CHECK (kind <> 'choice' OR jsonb_array_length(options) >= 1)
);
CREATE UNIQUE INDEX checklist_run_steps_position_idx
    ON checklist_run_steps (workspace_id, run_id, position) WHERE deleted_at IS NULL;
CREATE INDEX checklist_run_steps_run_idx
    ON checklist_run_steps (workspace_id, run_id) WHERE deleted_at IS NULL;

-- checklist_tasks ----------------------------------------------------------------------------
-- "Bugün" listesindeki görevler. Tetikleyiciden üretilir; tamamlanan görev kendi kaydına
-- (`run_id`) bağlanır.
CREATE TABLE checklist_tasks (
    id                     uuid PRIMARY KEY,
    workspace_id           uuid NOT NULL REFERENCES workspaces (id) ON DELETE CASCADE,
    template_id            uuid NOT NULL,
    trigger_id             uuid,
    instruction_version_id uuid,
    due_at                 timestamptz NOT NULL,
    status                 text NOT NULL DEFAULT 'open'
                           CHECK (status IN ('open', 'done', 'cancelled')),
    assigned_to            uuid REFERENCES users (id),
    run_id                 uuid,
    completed_at           timestamptz,
    completed_by           uuid REFERENCES users (id),
    created_at             timestamptz NOT NULL DEFAULT now(),
    updated_at             timestamptz NOT NULL DEFAULT now(),
    deleted_at             timestamptz,
    version                bigint NOT NULL DEFAULT 1,
    created_by             uuid REFERENCES users (id),
    updated_by             uuid REFERENCES users (id),
    UNIQUE (workspace_id, id),
    FOREIGN KEY (workspace_id, template_id)
        REFERENCES checklist_templates (workspace_id, id) ON DELETE CASCADE,
    FOREIGN KEY (workspace_id, trigger_id)
        REFERENCES checklist_triggers (workspace_id, id) ON DELETE CASCADE,
    FOREIGN KEY (workspace_id, instruction_version_id)
        REFERENCES work_instruction_versions (workspace_id, id) ON DELETE CASCADE,
    FOREIGN KEY (workspace_id, run_id)
        REFERENCES checklist_runs (workspace_id, id) ON DELETE CASCADE,
    CHECK (status <> 'done' OR (run_id IS NOT NULL AND completed_at IS NOT NULL))
);
CREATE INDEX checklist_tasks_today_idx
    ON checklist_tasks (workspace_id, status, due_at) WHERE deleted_at IS NULL;
CREATE INDEX checklist_tasks_assigned_idx
    ON checklist_tasks (workspace_id, assigned_to, due_at) WHERE deleted_at IS NULL;
CREATE INDEX checklist_tasks_template_idx
    ON checklist_tasks (workspace_id, template_id) WHERE deleted_at IS NULL;

-- Talimat sürümü ve kayıt kuralları --------------------------------------------------------
-- Görev, tetikleyicinin talimatının en son onaylı sürümünü taşır.
CREATE FUNCTION checklist_tasks_fill_instruction() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
DECLARE
    v_instruction uuid;
BEGIN
    IF NEW.instruction_version_id IS NULL AND NEW.trigger_id IS NOT NULL THEN
        SELECT t.instruction_id INTO v_instruction
        FROM checklist_triggers t
        WHERE t.workspace_id = NEW.workspace_id AND t.id = NEW.trigger_id;
        IF v_instruction IS NOT NULL THEN
            SELECT v.id INTO NEW.instruction_version_id
            FROM work_instruction_versions v
            WHERE v.workspace_id = NEW.workspace_id
              AND v.instruction_id = v_instruction
              AND v.status = 'approved'
              AND v.deleted_at IS NULL
            ORDER BY v.version_no DESC
            LIMIT 1;
        END IF;
    END IF;
    RETURN NEW;
END
$$;
CREATE TRIGGER a_fill_instruction BEFORE INSERT ON checklist_tasks
    FOR EACH ROW EXECUTE FUNCTION checklist_tasks_fill_instruction();

-- Kayıt, talimat sürümünün numarasını ve başlığını dondurarak saklar.
CREATE FUNCTION checklist_runs_snapshot() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
DECLARE
    v_status text;
    v_no     integer;
    v_title  text;
BEGIN
    -- Kayıt açık başlar; tamamlama `checklist_runs_guard` denetiminden geçer.
    IF NEW.status <> 'in_progress' THEN
        RAISE EXCEPTION 'a new checklist run starts in progress'
            USING ERRCODE = 'integrity_constraint_violation';
    END IF;
    IF NEW.instruction_version_id IS NULL THEN
        NEW.instruction_version_no := NULL;
        NEW.instruction_title := NULL;
        RETURN NEW;
    END IF;
    SELECT v.status, v.version_no, i.title
      INTO v_status, v_no, v_title
      FROM work_instruction_versions v
      JOIN work_instructions i
        ON i.workspace_id = v.workspace_id AND i.id = v.instruction_id
     WHERE v.workspace_id = NEW.workspace_id AND v.id = NEW.instruction_version_id;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'instruction version not found'
            USING ERRCODE = 'foreign_key_violation';
    END IF;
    IF v_status <> 'approved' THEN
        RAISE EXCEPTION 'checklist run uses an approved instruction version'
            USING ERRCODE = 'integrity_constraint_violation';
    END IF;
    -- Kopya sunucudaki kayıttan gelir; istemcinin gönderdiği değer kullanılmaz.
    NEW.instruction_version_no := v_no;
    NEW.instruction_title := v_title;
    RETURN NEW;
END
$$;
CREATE TRIGGER a_snapshot BEFORE INSERT ON checklist_runs
    FOR EACH ROW EXECUTE FUNCTION checklist_runs_snapshot();

-- Kayıt değişmezliği ve zorunlu adım denetimi. Tamamlanan kayıt ve cevapları değişmez;
-- kayıt silinmez. Alan silme akışı (workspaces CASCADE) serbesttir: o anda çalışma alanı
-- satırı görünmez.
CREATE FUNCTION checklist_runs_guard() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
DECLARE
    v_missing boolean;
BEGIN
    IF NOT EXISTS (SELECT 1 FROM workspaces w WHERE w.id = OLD.workspace_id) THEN
        IF TG_OP = 'DELETE' THEN
            RETURN OLD;
        END IF;
        RETURN NEW;
    END IF;

    IF TG_OP = 'DELETE' THEN
        RAISE EXCEPTION 'checklist runs are not deleted'
            USING ERRCODE = 'integrity_constraint_violation';
    END IF;

    IF OLD.status IN ('completed', 'abandoned') THEN
        IF NEW IS DISTINCT FROM OLD THEN
            RAISE EXCEPTION 'completed checklist run is immutable'
                USING ERRCODE = 'integrity_constraint_violation';
        END IF;
        RETURN NEW;
    END IF;

    IF NEW.workspace_id IS DISTINCT FROM OLD.workspace_id
       OR NEW.template_id IS DISTINCT FROM OLD.template_id
       OR NEW.instruction_version_id IS DISTINCT FROM OLD.instruction_version_id
       OR NEW.instruction_version_no IS DISTINCT FROM OLD.instruction_version_no
       OR NEW.instruction_title IS DISTINCT FROM OLD.instruction_title
       OR NEW.created_at IS DISTINCT FROM OLD.created_at
       OR NEW.created_by IS DISTINCT FROM OLD.created_by THEN
        RAISE EXCEPTION 'checklist run identity is immutable'
            USING ERRCODE = 'integrity_constraint_violation';
    END IF;

    IF NEW.status = 'completed' THEN
        IF NOT EXISTS (
            SELECT 1 FROM checklist_run_steps s
            WHERE s.workspace_id = NEW.workspace_id AND s.run_id = NEW.id
              AND s.deleted_at IS NULL) THEN
            RAISE EXCEPTION 'a checklist run without steps cannot be completed'
                USING ERRCODE = 'integrity_constraint_violation';
        END IF;
        -- İşaretlenmemiş kutu ve yalnız boşluk olan metin boş sayılır.
        SELECT EXISTS (
            SELECT 1 FROM checklist_run_steps s
            WHERE s.workspace_id = NEW.workspace_id
              AND s.run_id = NEW.id
              AND s.deleted_at IS NULL
              AND s.required
              AND NOT (
                  (s.kind = 'checkbox' AND s.answer_boolean IS TRUE)
                  OR (s.kind = 'number' AND s.answer_number IS NOT NULL)
                  OR (s.kind IN ('choice', 'photo', 'signature')
                      AND coalesce(btrim(s.answer_text), '') <> '')
              )
        ) INTO v_missing;
        IF v_missing THEN
            RAISE EXCEPTION 'required checklist step is unanswered'
                USING ERRCODE = 'integrity_constraint_violation';
        END IF;
        NEW.completed_at := coalesce(NEW.completed_at, now());
        NEW.completed_by := coalesce(NEW.completed_by, NEW.updated_by);
    END IF;
    RETURN NEW;
END
$$;
CREATE TRIGGER a_guard_run BEFORE UPDATE OR DELETE ON checklist_runs
    FOR EACH ROW EXECUTE FUNCTION checklist_runs_guard();

-- Kayıt adımı cevabı yalnız kayıt açıkken yazılır; kayıt kapanınca adım değişmez. Adımın tanımı
-- (tür, metin, zorunluluk, sınırlar) hiç değişmez ve adım silinmez: yoksa zorunlu adım
-- denetimi atlanır. Kayıt satırı kilitlenir: cevap ile tamamlama aynı anda yazılamaz.
CREATE FUNCTION checklist_run_steps_guard() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
DECLARE
    v_run    uuid := coalesce(NEW.run_id, OLD.run_id);
    v_ws     uuid := coalesce(NEW.workspace_id, OLD.workspace_id);
    v_status text;
BEGIN
    IF TG_OP = 'UPDATE'
       AND (NEW.workspace_id, NEW.run_id, NEW.template_step_id, NEW.position, NEW.kind,
            NEW.prompt, NEW.required, NEW.min_value, NEW.max_value, NEW.options,
            NEW.deleted_at, NEW.created_at)
           IS DISTINCT FROM
           (OLD.workspace_id, OLD.run_id, OLD.template_step_id, OLD.position, OLD.kind,
            OLD.prompt, OLD.required, OLD.min_value, OLD.max_value, OLD.options,
            OLD.deleted_at, OLD.created_at) THEN
        RAISE EXCEPTION 'the definition of a checklist run step is immutable'
            USING ERRCODE = 'integrity_constraint_violation';
    END IF;

    SELECT r.status INTO v_status
      FROM checklist_runs r
     WHERE r.workspace_id = v_ws AND r.id = v_run
       FOR NO KEY UPDATE;
    IF TG_OP = 'DELETE' THEN
        IF v_status IS NULL
           OR NOT EXISTS (SELECT 1 FROM workspaces w WHERE w.id = v_ws) THEN
            -- Alan silme akışı (workspaces ON DELETE CASCADE): kayıt satırı adımdan sonra da
            -- silinebilir, bu yüzden çalışma alanına da bakılır.
            RETURN OLD;
        END IF;
        RAISE EXCEPTION 'checklist run steps are not deleted'
            USING ERRCODE = 'integrity_constraint_violation';
    END IF;
    -- Kayıt satırı yoksa (NULL) yabancı anahtar reddeder.
    IF v_status <> 'in_progress' THEN
        RAISE EXCEPTION 'completed checklist run steps are immutable'
            USING ERRCODE = 'integrity_constraint_violation';
    END IF;
    RETURN NEW;
END
$$;
CREATE TRIGGER a_guard_run_step BEFORE INSERT OR UPDATE OR DELETE ON checklist_run_steps
    FOR EACH ROW EXECUTE FUNCTION checklist_run_steps_guard();

-- Biten görev, aynı şablonun tamamlanmış kaydına bağlanır; açık kayıtla kapanamaz.
CREATE FUNCTION checklist_tasks_check_done() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
    IF NEW.status = 'done' AND NEW.run_id IS NOT NULL AND NOT EXISTS (
        SELECT 1 FROM checklist_runs r
        WHERE r.workspace_id = NEW.workspace_id AND r.id = NEW.run_id
          AND r.template_id = NEW.template_id AND r.status = 'completed') THEN
        RAISE EXCEPTION 'a done checklist task needs a completed run of its template'
            USING ERRCODE = 'integrity_constraint_violation';
    END IF;
    RETURN NEW;
END
$$;
CREATE TRIGGER b_check_done BEFORE INSERT OR UPDATE OF status, run_id, template_id
    ON checklist_tasks
    FOR EACH ROW EXECUTE FUNCTION checklist_tasks_check_done();

SELECT secure_workspace_table(t) FROM unnest(ARRAY[
    'work_instructions', 'work_instruction_versions', 'checklist_templates',
    'checklist_template_steps', 'checklist_triggers', 'checklist_runs',
    'checklist_run_steps', 'checklist_tasks']) t;

RESET ROLE;
