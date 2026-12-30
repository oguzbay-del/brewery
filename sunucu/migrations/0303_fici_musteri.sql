-- Fıçı takibi ve iadesi (0303).
-- Müşterideki fıçı konumları, depozito defteri ve kayıp kayıtları. Fiziksel kap kaydı
-- `container`, olay geçmişi `container_event` tablolarında kalır; bu göç onları yeniden
-- kullanır ve `container_event` satırlarına müşteri, konum, kayıp ve depozito bağlantılarını
-- ekler.
SET LOCAL ROLE app_owner;

-- customer_container_positions ---------------------------------------------------------------
-- Bir kabın müşteride bulunduğu dönem. Aynı kap aynı anda en fazla bir müşteride açık olabilir.
CREATE TABLE customer_container_positions (
    id                  uuid PRIMARY KEY,
    workspace_id        uuid NOT NULL REFERENCES workspaces (id) ON DELETE CASCADE,
    customer_id         uuid NOT NULL,
    container_id        uuid NOT NULL,
    delivered_at        timestamptz NOT NULL DEFAULT now(),
    status              text NOT NULL DEFAULT 'with_customer'
                        CHECK (status IN ('with_customer', 'returned', 'lost', 'void')),
    closed_at           timestamptz,
    returned_at         timestamptz,
    return_condition    text CHECK (return_condition IN ('good', 'damaged', 'dirty', 'other')),
    deposit_amount      numeric(19,4) CHECK (deposit_amount >= 0),
    deposit_currency    char(3) CHECK (deposit_currency ~ '^[A-Z]{3}$'),
    notes               text,
    created_at          timestamptz NOT NULL DEFAULT now(),
    updated_at          timestamptz NOT NULL DEFAULT now(),
    deleted_at          timestamptz,
    version             bigint NOT NULL DEFAULT 1,
    created_by          uuid REFERENCES users (id),
    updated_by          uuid REFERENCES users (id),
    UNIQUE (workspace_id, id),
    CHECK ((deposit_amount IS NULL) = (deposit_currency IS NULL)),
    CHECK ((status = 'with_customer') = (closed_at IS NULL)),
    CHECK (closed_at IS NULL OR closed_at >= delivered_at),
    CHECK (status <> 'returned' OR returned_at IS NOT NULL),
    CHECK (status = 'returned' OR returned_at IS NULL),
    FOREIGN KEY (workspace_id, customer_id) REFERENCES customers (workspace_id, id),
    FOREIGN KEY (workspace_id, container_id) REFERENCES container (workspace_id, id)
);
CREATE UNIQUE INDEX customer_container_positions_active_idx
    ON customer_container_positions (workspace_id, container_id)
    WHERE status = 'with_customer' AND deleted_at IS NULL;
CREATE INDEX customer_container_positions_customer_idx
    ON customer_container_positions (workspace_id, customer_id, delivered_at)
    WHERE deleted_at IS NULL;
CREATE INDEX customer_container_positions_open_idx
    ON customer_container_positions (workspace_id, customer_id, delivered_at)
    WHERE status = 'with_customer' AND deleted_at IS NULL;

-- customer_deposit_ledger -------------------------------------------------------------------
-- Müşteri depozito defteri yalnız eklenir. Teslim borç (debit), iade alacak (credit) doğurur.
CREATE TABLE customer_deposit_ledger (
    id              uuid PRIMARY KEY,
    workspace_id    uuid NOT NULL REFERENCES workspaces (id) ON DELETE CASCADE,
    customer_id     uuid NOT NULL,
    container_id    uuid,
    position_id     uuid,
    direction       text NOT NULL CHECK (direction IN ('debit', 'credit')),
    source          text NOT NULL CHECK (source IN (
                        'delivery', 'return', 'loss', 'adjustment', 'opening')),
    amount          numeric(19,4) NOT NULL CHECK (amount > 0),
    currency        char(3) NOT NULL CHECK (currency ~ '^[A-Z]{3}$'),
    occurred_at     timestamptz NOT NULL DEFAULT now(),
    reference       text CHECK (char_length(reference) <= 200),
    notes           text,
    created_at      timestamptz NOT NULL DEFAULT now(),
    created_by      uuid REFERENCES users (id),
    UNIQUE (workspace_id, id),
    CHECK (source <> 'delivery' OR direction = 'debit'),
    CHECK (source <> 'return' OR direction = 'credit'),
    CHECK (source <> 'loss' OR direction = 'debit'),
    FOREIGN KEY (workspace_id, customer_id) REFERENCES customers (workspace_id, id),
    FOREIGN KEY (workspace_id, container_id) REFERENCES container (workspace_id, id),
    FOREIGN KEY (workspace_id, position_id)
        REFERENCES customer_container_positions (workspace_id, id)
);
CREATE UNIQUE INDEX customer_deposit_ledger_delivery_idx
    ON customer_deposit_ledger (workspace_id, position_id)
    WHERE source = 'delivery' AND position_id IS NOT NULL;
CREATE UNIQUE INDEX customer_deposit_ledger_return_idx
    ON customer_deposit_ledger (workspace_id, position_id)
    WHERE source = 'return' AND position_id IS NOT NULL;
CREATE INDEX customer_deposit_ledger_customer_idx
    ON customer_deposit_ledger (workspace_id, customer_id, occurred_at);
CREATE INDEX customer_deposit_ledger_position_idx
    ON customer_deposit_ledger (workspace_id, position_id)
    WHERE position_id IS NOT NULL;

-- container_loss_records --------------------------------------------------------------------
-- Fıçı kaybı/zayi kaydı. Kayıp bir konumu kapatır; istenirse müşteriye borç yazılır.
CREATE TABLE container_loss_records (
    id              uuid PRIMARY KEY,
    workspace_id    uuid NOT NULL REFERENCES workspaces (id) ON DELETE CASCADE,
    customer_id     uuid,
    container_id    uuid NOT NULL,
    position_id     uuid,
    lost_at         timestamptz NOT NULL DEFAULT now(),
    reason          text NOT NULL CHECK (char_length(btrim(reason)) BETWEEN 1 AND 200),
    charge_amount   numeric(19,4) CHECK (charge_amount >= 0),
    charge_currency char(3) CHECK (charge_currency ~ '^[A-Z]{3}$'),
    charged         boolean NOT NULL DEFAULT false,
    notes           text,
    created_at      timestamptz NOT NULL DEFAULT now(),
    updated_at      timestamptz NOT NULL DEFAULT now(),
    deleted_at      timestamptz,
    version         bigint NOT NULL DEFAULT 1,
    created_by      uuid REFERENCES users (id),
    updated_by      uuid REFERENCES users (id),
    UNIQUE (workspace_id, id),
    CHECK ((charge_amount IS NULL) = (charge_currency IS NULL)),
    CHECK (position_id IS NULL OR customer_id IS NOT NULL),
    CHECK (NOT charged OR charge_amount > 0),
    FOREIGN KEY (workspace_id, customer_id) REFERENCES customers (workspace_id, id),
    FOREIGN KEY (workspace_id, container_id) REFERENCES container (workspace_id, id),
    FOREIGN KEY (workspace_id, position_id)
        REFERENCES customer_container_positions (workspace_id, id)
);
CREATE UNIQUE INDEX container_loss_records_position_idx
    ON container_loss_records (workspace_id, position_id)
    WHERE position_id IS NOT NULL AND deleted_at IS NULL;
CREATE INDEX container_loss_records_customer_idx
    ON container_loss_records (workspace_id, customer_id, lost_at)
    WHERE deleted_at IS NULL;

-- container_event bağlantıları --------------------------------------------------------------
-- Olay geçmişi yeni bir tabloya kopyalanmaz; `container_event` satırları ilgili müşteri,
-- konum, kayıp ve depozito kaydına bağlanır.
ALTER TABLE container_event
    ADD COLUMN IF NOT EXISTS customer_id uuid,
    ADD COLUMN IF NOT EXISTS customer_container_position_id uuid,
    ADD COLUMN IF NOT EXISTS container_loss_record_id uuid,
    ADD COLUMN IF NOT EXISTS customer_deposit_ledger_id uuid;

ALTER TABLE container_event
    ADD CONSTRAINT container_event_customer_fk
        FOREIGN KEY (workspace_id, customer_id) REFERENCES customers (workspace_id, id)
        ON DELETE SET NULL (customer_id),
    ADD CONSTRAINT container_event_position_fk
        FOREIGN KEY (workspace_id, customer_container_position_id)
        REFERENCES customer_container_positions (workspace_id, id)
        ON DELETE SET NULL (customer_container_position_id),
    ADD CONSTRAINT container_event_loss_fk
        FOREIGN KEY (workspace_id, container_loss_record_id)
        REFERENCES container_loss_records (workspace_id, id)
        ON DELETE SET NULL (container_loss_record_id),
    ADD CONSTRAINT container_event_deposit_fk
        FOREIGN KEY (workspace_id, customer_deposit_ledger_id)
        REFERENCES customer_deposit_ledger (workspace_id, id)
        ON DELETE SET NULL (customer_deposit_ledger_id);

SELECT secure_workspace_table(t) FROM unnest(ARRAY[
    'customer_container_positions', 'container_loss_records']) t;
SELECT secure_workspace_table('customer_deposit_ledger', 'append', 'SELECT, INSERT');

RESET ROLE;
