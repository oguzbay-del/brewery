-- Müşterideki fıçılar (0303): yüklenen fıçı, müşterideki dönem, depozito defteri, kayıp ve hasar.
-- Fıçının kendisi `container`, geçmişi `container_event` tablosundadır; bu göç durumları ekler:
-- clean > filled > allocated > on_vehicle > with_customer > returning > dirty; yan durumlar
-- maintenance, lost ve retired (hurda). `out` eski kayıtlar için kalır. Yeni beş durumu yalnız
-- sevkiyat, iade ve kayıp işlemleri değiştirir (`keg_tracking.rs`).
-- Kilit sırası: sefer, siparişler, müşteriler, lotlar, rezervasyonlar, fıçılar (id sırasıyla),
-- dönemler. Depozito yalnız kayıttır; tahsilat ve fatura yoktur.
SET LOCAL ROLE app_owner;

ALTER TABLE container
    DROP CONSTRAINT container_status_check,
    ADD CONSTRAINT container_status_check CHECK (status IN (
        'clean', 'filled', 'out', 'dirty', 'maintenance', 'retired',
        'allocated', 'on_vehicle', 'with_customer', 'returning', 'lost'));
ALTER TABLE container_event
    DROP CONSTRAINT container_event_old_status_check,
    DROP CONSTRAINT container_event_new_status_check,
    ADD CONSTRAINT container_event_old_status_check CHECK (old_status IN (
        'clean', 'filled', 'out', 'dirty', 'maintenance', 'retired',
        'allocated', 'on_vehicle', 'with_customer', 'returning', 'lost')),
    ADD CONSTRAINT container_event_new_status_check CHECK (new_status IN (
        'clean', 'filled', 'out', 'dirty', 'maintenance', 'retired',
        'allocated', 'on_vehicle', 'with_customer', 'returning', 'lost'));

-- Yalnız temiz fıçı dolar. Dolu çıkıp dolu dönen fıçı (yükten çıkan, teslim edilmeyen) de
-- `filled` olur.
CREATE OR REPLACE FUNCTION container_fill_guard() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
    IF NEW.status = 'filled' THEN
        IF TG_OP = 'INSERT' THEN
            RAISE EXCEPTION 'a new container cannot start filled'
                USING ERRCODE = 'integrity_constraint_violation';
        ELSIF OLD.status NOT IN ('clean', 'filled', 'allocated', 'on_vehicle') THEN
            RAISE EXCEPTION 'only a clean container can be filled'
                USING ERRCODE = 'integrity_constraint_violation';
        END IF;
    END IF;
    RETURN NEW;
END
$$;

-- Fıçı limiti (SAT-01): müşteride aynı anda durabilecek fıçı; boşsa sınır yoktur. Aşan sipariş
-- onaya düşer.
ALTER TABLE customers ADD COLUMN keg_limit integer CHECK (keg_limit >= 0);
ALTER TABLE sales_orders
    DROP CONSTRAINT sales_orders_approval_reasons_check,
    ADD CONSTRAINT sales_orders_approval_reasons_check CHECK (approval_reasons <@ ARRAY[
        'customer_blocked', 'discount_over_limit', 'no_list_price', 'keg_limit']);

-- keg_settings ------------------------------------------------------------------------------
-- Çalışma alanı başına bir satır; satır yoksa yaşlandırma 30, 60 ve 90 gündür.
CREATE TABLE keg_settings (
    id           uuid PRIMARY KEY,
    workspace_id uuid NOT NULL UNIQUE REFERENCES workspaces (id) ON DELETE CASCADE,
    aging_days   integer[] NOT NULL CHECK (cardinality(aging_days) BETWEEN 1 AND 6
                     AND array_position(aging_days, NULL) IS NULL AND 1 <= ALL (aging_days)),
    created_at   timestamptz NOT NULL DEFAULT now(),
    updated_at   timestamptz NOT NULL DEFAULT now(),
    deleted_at   timestamptz,
    version      bigint NOT NULL DEFAULT 1,
    created_by   uuid REFERENCES users (id),
    updated_by   uuid REFERENCES users (id),
    UNIQUE (workspace_id, id)
);

-- shipment_kegs -----------------------------------------------------------------------------
-- Bir yükleme satırına okutulan fıçı. Bir fıçı aynı anda tek yüktedir.
CREATE TABLE shipment_kegs (
    id           uuid PRIMARY KEY,
    workspace_id uuid NOT NULL REFERENCES workspaces (id) ON DELETE CASCADE,
    load_line_id uuid NOT NULL,
    container_id uuid NOT NULL,
    status       text NOT NULL DEFAULT 'loaded' CHECK (status IN (
                     'loaded', 'delivered', 'returned', 'missing', 'removed')),
    created_at   timestamptz NOT NULL DEFAULT now(),
    updated_at   timestamptz NOT NULL DEFAULT now(),
    deleted_at   timestamptz,
    version      bigint NOT NULL DEFAULT 1,
    created_by   uuid REFERENCES users (id),
    updated_by   uuid REFERENCES users (id),
    UNIQUE (workspace_id, id),
    FOREIGN KEY (workspace_id, load_line_id) REFERENCES shipment_load_lines (workspace_id, id)
        ON DELETE CASCADE,
    FOREIGN KEY (workspace_id, container_id) REFERENCES container (workspace_id, id)
);
CREATE UNIQUE INDEX shipment_kegs_loaded_idx ON shipment_kegs (workspace_id, container_id)
    WHERE status = 'loaded';
CREATE INDEX shipment_kegs_line_idx ON shipment_kegs (workspace_id, load_line_id);

-- customer_container_positions --------------------------------------------------------------
-- Bir fıçının bir müşteride durduğu dönem. Teslimle açılır (`delivery_id` boşsa açılış
-- bakiyesidir), iade veya onaylı kayıpla kapanır. Kayıp fıçı bulunursa dönem iade olur.
CREATE TABLE customer_container_positions (
    id                 uuid PRIMARY KEY,
    workspace_id       uuid NOT NULL REFERENCES workspaces (id) ON DELETE CASCADE,
    customer_id        uuid NOT NULL,
    container_id       uuid NOT NULL,
    lot_id             uuid,
    delivery_id        uuid,
    delivered_at       timestamptz NOT NULL,
    status             text NOT NULL DEFAULT 'with_customer'
                       CHECK (status IN ('with_customer', 'returned', 'lost')),
    closed_at          timestamptz,
    return_delivery_id uuid,
    return_condition   text CHECK (return_condition IN ('good', 'damaged')),
    deposit_amount     numeric(19,4) CHECK (deposit_amount > 0),
    deposit_currency   char(3) CHECK (deposit_currency ~ '^[A-Z]{3}$'),
    created_at         timestamptz NOT NULL DEFAULT now(),
    updated_at         timestamptz NOT NULL DEFAULT now(),
    deleted_at         timestamptz,
    version            bigint NOT NULL DEFAULT 1,
    created_by         uuid REFERENCES users (id),
    updated_by         uuid REFERENCES users (id),
    UNIQUE (workspace_id, id),
    UNIQUE (workspace_id, customer_id, id),
    CHECK ((deposit_amount IS NULL) = (deposit_currency IS NULL)),
    CHECK ((status = 'with_customer') = (closed_at IS NULL)),
    CHECK (closed_at >= delivered_at),
    CHECK ((status = 'returned') = (return_condition IS NOT NULL)),
    CHECK (return_delivery_id IS NULL OR status = 'returned'),
    FOREIGN KEY (workspace_id, customer_id) REFERENCES customers (workspace_id, id),
    FOREIGN KEY (workspace_id, container_id) REFERENCES container (workspace_id, id),
    FOREIGN KEY (workspace_id, lot_id) REFERENCES finished_goods_lots (workspace_id, id),
    FOREIGN KEY (workspace_id, delivery_id) REFERENCES deliveries (workspace_id, id),
    FOREIGN KEY (workspace_id, return_delivery_id) REFERENCES deliveries (workspace_id, id)
);
CREATE UNIQUE INDEX customer_container_positions_open_idx
    ON customer_container_positions (workspace_id, container_id) WHERE status = 'with_customer';
CREATE INDEX customer_container_positions_customer_idx
    ON customer_container_positions (workspace_id, customer_id, delivered_at);
CREATE INDEX customer_container_positions_container_idx
    ON customer_container_positions (workspace_id, container_id);
CREATE INDEX customer_container_positions_return_idx
    ON customer_container_positions (workspace_id, return_delivery_id)
    WHERE return_delivery_id IS NOT NULL;

-- customer_deposit_ledger -------------------------------------------------------------------
-- Depozito defteri yalnız eklenir: teslim ve açılış borç, iade alacak yazar. Bir dönem en çok bir
-- borç ve bir alacak taşır; tekrar gelen istek ikinci kez yazamaz. Kayıp alacak yazmaz.
CREATE TABLE customer_deposit_ledger (
    id           uuid PRIMARY KEY,
    workspace_id uuid NOT NULL REFERENCES workspaces (id) ON DELETE CASCADE,
    customer_id  uuid NOT NULL,
    position_id  uuid NOT NULL,
    direction    text NOT NULL CHECK (direction IN ('debit', 'credit')),
    source       text NOT NULL CHECK (source IN ('delivery', 'opening', 'return')),
    amount       numeric(19,4) NOT NULL CHECK (amount > 0),
    currency     char(3) NOT NULL CHECK (currency ~ '^[A-Z]{3}$'),
    occurred_at  timestamptz NOT NULL,
    created_at   timestamptz NOT NULL DEFAULT now(),
    created_by   uuid REFERENCES users (id),
    UNIQUE (workspace_id, id),
    UNIQUE (workspace_id, position_id, direction),
    CHECK ((source = 'return') = (direction = 'credit')),
    -- Dönem bu müşterinindir.
    FOREIGN KEY (workspace_id, customer_id, position_id)
        REFERENCES customer_container_positions (workspace_id, customer_id, id)
);
CREATE INDEX customer_deposit_ledger_customer_idx
    ON customer_deposit_ledger (workspace_id, customer_id, occurred_at);

-- container_loss_records --------------------------------------------------------------------
-- Kayıp veya hasar bildirimi; yönetici karar verir. `keg_status` bildirim anındaki durumdur:
-- fıçı sonra hareket ettiyse bildirim onaylanamaz.
CREATE TABLE container_loss_records (
    id            uuid PRIMARY KEY,
    workspace_id  uuid NOT NULL REFERENCES workspaces (id) ON DELETE CASCADE,
    container_id  uuid NOT NULL,
    customer_id   uuid,
    position_id   uuid,
    kind          text NOT NULL CHECK (kind IN ('lost', 'damaged')),
    keg_status    text NOT NULL,
    reason        text NOT NULL CHECK (char_length(btrim(reason)) BETWEEN 1 AND 500),
    status        text NOT NULL DEFAULT 'pending'
                  CHECK (status IN ('pending', 'approved', 'rejected')),
    decided_by    uuid REFERENCES users (id),
    decided_at    timestamptz,
    decision_note text CHECK (char_length(btrim(decision_note)) BETWEEN 1 AND 500),
    created_at    timestamptz NOT NULL DEFAULT now(),
    updated_at    timestamptz NOT NULL DEFAULT now(),
    deleted_at    timestamptz,
    version       bigint NOT NULL DEFAULT 1,
    created_by    uuid REFERENCES users (id),
    updated_by    uuid REFERENCES users (id),
    UNIQUE (workspace_id, id),
    CHECK ((customer_id IS NULL) = (position_id IS NULL)),
    CHECK ((status = 'pending') = (decided_at IS NULL)),
    CHECK ((decided_at IS NULL) = (decided_by IS NULL)),
    CHECK (status <> 'rejected' OR decision_note IS NOT NULL),
    FOREIGN KEY (workspace_id, container_id) REFERENCES container (workspace_id, id),
    FOREIGN KEY (workspace_id, customer_id, position_id)
        REFERENCES customer_container_positions (workspace_id, customer_id, id)
);
CREATE UNIQUE INDEX container_loss_records_pending_idx
    ON container_loss_records (workspace_id, container_id) WHERE status = 'pending';

SELECT secure_workspace_table(t, 'standard', 'SELECT, INSERT, UPDATE') FROM unnest(ARRAY[
    'keg_settings', 'shipment_kegs', 'customer_container_positions',
    'container_loss_records']) t;
SELECT secure_workspace_table('customer_deposit_ledger', 'append', 'SELECT, INSERT');

RESET ROLE;
