-- Nöbet vardiyaları (E57, #1161; sahip kararı K46 ve #1007 06.12.2026).
-- Vardiya çalışma alanı düzeyinde bir pencere: haftanın günleri, başlangıç ve bitiş saati, saat
-- dilimi ve nöbetçi üyeler. Yükseltmenin `group` hedefi bir vardiyanın nöbetçileridir
-- (`target_id` vardiya id). Bitiş başlangıçtan küçükse pencere gece yarısını aşar (22:00-06:00).
-- `notificationshift_put` listenin tamamını değiştirir: listede olmayan vardiya yumuşak silinir,
-- üye satırları yeniden yazılır. Yalnız İşletme modu yazar (API denetler).
SET LOCAL ROLE app_owner;

CREATE TABLE notification_shifts (
    id            uuid PRIMARY KEY,
    workspace_id  uuid NOT NULL REFERENCES workspaces (id) ON DELETE CASCADE,
    name          text NOT NULL CHECK (char_length(name) BETWEEN 1 AND 100),
    days          smallint[] NOT NULL CHECK (
        cardinality(days) BETWEEN 1 AND 7 AND days <@ ARRAY[0, 1, 2, 3, 4, 5, 6]::smallint[]),
    start_time    time NOT NULL,
    end_time      time NOT NULL,
    timezone      text NOT NULL CHECK (char_length(timezone) BETWEEN 1 AND 64),
    created_at    timestamptz NOT NULL DEFAULT now(),
    updated_at    timestamptz NOT NULL DEFAULT now(),
    deleted_at    timestamptz,
    version       bigint NOT NULL DEFAULT 1,
    created_by    uuid REFERENCES users (id),
    updated_by    uuid REFERENCES users (id),
    UNIQUE (workspace_id, id),
    CHECK (start_time <> end_time)
);
CREATE INDEX notification_shifts_workspace_idx ON notification_shifts (workspace_id, id)
    WHERE deleted_at IS NULL;
SELECT secure_workspace_table('notification_shifts', 'standard', 'SELECT, INSERT, UPDATE');

-- Vardiyanın nöbetçileri. Satır değişmez: liste her yazımda silinip yeniden eklenir.
CREATE TABLE notification_shift_members (
    workspace_id  uuid NOT NULL REFERENCES workspaces (id) ON DELETE CASCADE,
    shift_id      uuid NOT NULL,
    member_id     uuid NOT NULL,
    created_at    timestamptz NOT NULL DEFAULT now(),
    created_by    uuid REFERENCES users (id),
    PRIMARY KEY (shift_id, member_id),
    FOREIGN KEY (workspace_id, shift_id) REFERENCES notification_shifts (workspace_id, id)
        ON DELETE CASCADE,
    FOREIGN KEY (workspace_id, member_id) REFERENCES workspace_members (workspace_id, id)
        ON DELETE CASCADE
);
CREATE INDEX notification_shift_members_member_idx
    ON notification_shift_members (workspace_id, member_id);
SELECT secure_workspace_table('notification_shift_members', 'standard', 'SELECT, INSERT, DELETE');

RESET ROLE;
