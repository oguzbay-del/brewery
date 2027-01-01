-- Fıçı kartı ve bakım geçmişi (0312). Seri no `container` satırında, hacim paket türündedir.
-- Yıkama kaydı ayrı tablo istemez: `cip_run` fıçıyı hedef alır, geçen yıkama fıçıyı temiz yapar.
SET LOCAL ROLE app_owner;

-- ownership: bizim (own), kiralık (leased), müşterinin (customer).
ALTER TABLE container
    ADD COLUMN connection_type text
        CHECK (connection_type IN ('a', 'd', 'g', 'm', 's', 'u', 'ball_lock', 'pin_lock', 'other')),
    ADD COLUMN ownership       text NOT NULL DEFAULT 'own'
        CHECK (ownership IN ('own', 'leased', 'customer')),
    ADD COLUMN purchased_on    date;

-- container_maintenance_records -------------------------------------------------------------
-- Bir fıçının aynı anda tek açık bakımı olur. Fıçı bakımdan çıkınca açık kayıt kapanır.
CREATE TABLE container_maintenance_records (
    id           uuid PRIMARY KEY,
    workspace_id uuid NOT NULL REFERENCES workspaces (id) ON DELETE CASCADE,
    container_id uuid NOT NULL,
    kind         text NOT NULL
                 CHECK (kind IN ('inspection', 'repair', 'part_replacement', 'other')),
    description  text NOT NULL CHECK (char_length(btrim(description)) BETWEEN 1 AND 1000),
    result       text CHECK (char_length(btrim(result)) BETWEEN 1 AND 1000),
    opened_at    timestamptz NOT NULL DEFAULT now(),
    closed_at    timestamptz,
    created_at   timestamptz NOT NULL DEFAULT now(),
    updated_at   timestamptz NOT NULL DEFAULT now(),
    deleted_at   timestamptz,
    version      bigint NOT NULL DEFAULT 1,
    created_by   uuid REFERENCES users (id),
    updated_by   uuid REFERENCES users (id),
    UNIQUE (workspace_id, id),
    CHECK (closed_at >= opened_at),
    CHECK (result IS NULL OR closed_at IS NOT NULL),
    FOREIGN KEY (workspace_id, container_id) REFERENCES container (workspace_id, id)
);
CREATE UNIQUE INDEX container_maintenance_records_open_idx
    ON container_maintenance_records (workspace_id, container_id) WHERE closed_at IS NULL;
CREATE INDEX container_maintenance_records_container_idx
    ON container_maintenance_records (workspace_id, container_id, opened_at);

SELECT secure_workspace_table('container_maintenance_records', 'standard',
    'SELECT, INSERT, UPDATE');

RESET ROLE;
