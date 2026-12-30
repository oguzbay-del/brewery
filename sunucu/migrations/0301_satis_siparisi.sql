-- Satış siparişi, satırları ve mamul stok rezervasyonları (0301).
-- Sipariş numarası çalışma alanı sayacından üretilir (`SS-YYYY-NNNNN`); uygulama
-- `document_number_counters` sayacını aynı işlemde artırır. Siparişler silinmez; iptal,
-- red veya pasifleştirme durumla tutulur. Rezervasyonlar mamul lotuna bağlıdır ve aynı
-- lot için etkin rezervasyon toplamı lotun mevcut miktarını geçemez.
SET LOCAL ROLE app_owner;

-- sales_orders ------------------------------------------------------------------------------
CREATE TABLE sales_orders (
    id                      uuid PRIMARY KEY,
    workspace_id            uuid NOT NULL REFERENCES workspaces (id) ON DELETE CASCADE,
    order_no                text NOT NULL CHECK (char_length(btrim(order_no)) BETWEEN 1 AND 60),
    customer_id             uuid NOT NULL,
    delivery_point_id       uuid,
    warehouse_id            uuid,
    order_date              date NOT NULL DEFAULT current_date,
    requested_delivery_date date,
    confirmed_delivery_date date,
    currency                char(3) NOT NULL CHECK (currency ~ '^[A-Z]{3}$'),
    status                  text NOT NULL DEFAULT 'draft' CHECK (status IN (
        'draft', 'pending_approval', 'approved', 'rejected',
        'partially_fulfilled', 'fulfilled', 'cancelled')),
    approval_required       boolean NOT NULL DEFAULT false,
    approved_by             uuid REFERENCES users (id),
    approved_at             timestamptz,
    rejected_by             uuid REFERENCES users (id),
    rejected_at             timestamptz,
    rejection_reason        text,
    cancelled_by            uuid REFERENCES users (id),
    cancelled_at            timestamptz,
    cancel_reason           text,
    revision                integer NOT NULL DEFAULT 1 CHECK (revision >= 1),
    revised_at              timestamptz,
    payment_terms           text CHECK (char_length(payment_terms) <= 200),
    delivery_address        text,
    customer_reference      text CHECK (char_length(customer_reference) <= 200),
    subtotal                numeric(19,4) NOT NULL DEFAULT 0 CHECK (subtotal >= 0),
    discount_total          numeric(19,4) NOT NULL DEFAULT 0 CHECK (discount_total >= 0),
    tax_total               numeric(19,4) NOT NULL DEFAULT 0 CHECK (tax_total >= 0),
    grand_total             numeric(19,4) NOT NULL DEFAULT 0 CHECK (grand_total >= 0),
    notes                   text,
    created_at              timestamptz NOT NULL DEFAULT now(),
    updated_at              timestamptz NOT NULL DEFAULT now(),
    deleted_at              timestamptz,
    version                 bigint NOT NULL DEFAULT 1,
    created_by              uuid REFERENCES users (id),
    updated_by              uuid REFERENCES users (id),
    UNIQUE (workspace_id, id),
    CHECK (approved_at IS NULL OR rejected_at IS NULL),
    CHECK ((approved_by IS NULL) = (approved_at IS NULL)),
    CHECK ((rejected_by IS NULL) = (rejected_at IS NULL)),
    CHECK ((cancelled_by IS NULL) = (cancelled_at IS NULL)),
    -- Kimse kendi siparişini onaylayamaz.
    CHECK (approved_by IS NULL OR created_by IS NULL OR approved_by <> created_by),
    CHECK (status <> 'rejected' OR (
        rejected_at IS NOT NULL
        AND char_length(btrim(coalesce(rejection_reason, ''))) > 0)),
    FOREIGN KEY (workspace_id, customer_id) REFERENCES customers (workspace_id, id),
    FOREIGN KEY (workspace_id, delivery_point_id)
        REFERENCES customer_delivery_points (workspace_id, id),
    FOREIGN KEY (workspace_id, warehouse_id) REFERENCES warehouses (workspace_id, id)
);
CREATE UNIQUE INDEX sales_orders_no_idx
    ON sales_orders (workspace_id, order_no) WHERE deleted_at IS NULL;
CREATE INDEX sales_orders_customer_idx
    ON sales_orders (workspace_id, customer_id, order_date) WHERE deleted_at IS NULL;
CREATE INDEX sales_orders_status_idx
    ON sales_orders (workspace_id, status) WHERE deleted_at IS NULL;
CREATE INDEX sales_orders_delivery_date_idx
    ON sales_orders (workspace_id, requested_delivery_date) WHERE deleted_at IS NULL;

-- sales_order_lines -------------------------------------------------------------------------
CREATE TABLE sales_order_lines (
    id                   uuid PRIMARY KEY,
    workspace_id         uuid NOT NULL REFERENCES workspaces (id) ON DELETE CASCADE,
    order_id             uuid NOT NULL,
    line_no              integer NOT NULL CHECK (line_no > 0),
    finished_product_id  uuid NOT NULL,
    quantity             numeric(19,4) NOT NULL CHECK (quantity > 0),
    unit_price           numeric(19,4) NOT NULL CHECK (unit_price >= 0),
    discount_pct         numeric(5,2) NOT NULL DEFAULT 0 CHECK (discount_pct BETWEEN 0 AND 100),
    tax_rate             numeric(5,2) NOT NULL DEFAULT 0 CHECK (tax_rate BETWEEN 0 AND 100),
    line_total           numeric(19,4) NOT NULL DEFAULT 0 CHECK (line_total >= 0),
    fulfilled_quantity   numeric(19,4) NOT NULL DEFAULT 0 CHECK (fulfilled_quantity >= 0),
    notes                text,
    created_at           timestamptz NOT NULL DEFAULT now(),
    updated_at           timestamptz NOT NULL DEFAULT now(),
    deleted_at           timestamptz,
    version              bigint NOT NULL DEFAULT 1,
    created_by           uuid REFERENCES users (id),
    updated_by           uuid REFERENCES users (id),
    UNIQUE (workspace_id, id),
    FOREIGN KEY (workspace_id, order_id) REFERENCES sales_orders (workspace_id, id)
        ON DELETE CASCADE,
    FOREIGN KEY (workspace_id, finished_product_id)
        REFERENCES finished_products (workspace_id, id)
);
CREATE UNIQUE INDEX sales_order_lines_line_no_idx
    ON sales_order_lines (workspace_id, order_id, line_no) WHERE deleted_at IS NULL;
CREATE INDEX sales_order_lines_order_idx
    ON sales_order_lines (workspace_id, order_id) WHERE deleted_at IS NULL;
CREATE INDEX sales_order_lines_product_idx
    ON sales_order_lines (workspace_id, finished_product_id) WHERE deleted_at IS NULL;

-- sales_order_reservations ------------------------------------------------------------------
-- Etkin rezervasyon (`active`) lotun kullanılabilir miktarını tutar. Serbest bırakma ve
-- tüketim durum değişikliğiyle işlenir; satır silinmez.
CREATE TABLE sales_order_reservations (
    id                      uuid PRIMARY KEY,
    workspace_id            uuid NOT NULL REFERENCES workspaces (id) ON DELETE CASCADE,
    sales_order_line_id     uuid NOT NULL,
    finished_goods_lot_id   uuid NOT NULL,
    quantity                numeric(19,4) NOT NULL CHECK (quantity > 0),
    status                  text NOT NULL DEFAULT 'active' CHECK (status IN (
        'active', 'released', 'consumed')),
    reserved_at             timestamptz NOT NULL DEFAULT now(),
    released_at             timestamptz,
    consumed_at             timestamptz,
    notes                   text,
    created_at              timestamptz NOT NULL DEFAULT now(),
    updated_at              timestamptz NOT NULL DEFAULT now(),
    deleted_at              timestamptz,
    version                 bigint NOT NULL DEFAULT 1,
    created_by              uuid REFERENCES users (id),
    updated_by              uuid REFERENCES users (id),
    UNIQUE (workspace_id, id),
    CHECK (released_at IS NULL OR consumed_at IS NULL),
    FOREIGN KEY (workspace_id, sales_order_line_id)
        REFERENCES sales_order_lines (workspace_id, id) ON DELETE CASCADE,
    FOREIGN KEY (workspace_id, finished_goods_lot_id)
        REFERENCES finished_goods_lots (workspace_id, id)
);
CREATE INDEX sales_order_reservations_line_idx
    ON sales_order_reservations (workspace_id, sales_order_line_id)
    WHERE deleted_at IS NULL;
CREATE INDEX sales_order_reservations_lot_active_idx
    ON sales_order_reservations (workspace_id, finished_goods_lot_id)
    WHERE status = 'active' AND deleted_at IS NULL;

-- Aynı lot için etkin rezervasyon toplamı lot miktarını geçemez. Lot satırı kilitlenir;
-- eşzamanlı iki rezervasyon sıraya girer ve son birim iki siparişe verilmez.
CREATE FUNCTION sales_order_reservations_check_stock() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
DECLARE
    lot_quantity numeric(19,4);
    reserved     numeric(19,4);
BEGIN
    IF NEW.status <> 'active' OR NEW.deleted_at IS NOT NULL THEN
        RETURN NEW;
    END IF;

    SELECT quantity
      INTO lot_quantity
      FROM finished_goods_lots
     WHERE workspace_id = NEW.workspace_id
       AND id = NEW.finished_goods_lot_id
     FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'finished goods lot not found'
            USING ERRCODE = 'foreign_key_violation';
    END IF;

    SELECT coalesce(sum(quantity), 0)
      INTO reserved
      FROM sales_order_reservations
     WHERE workspace_id = NEW.workspace_id
       AND finished_goods_lot_id = NEW.finished_goods_lot_id
       AND status = 'active'
       AND deleted_at IS NULL
       AND id <> NEW.id;

    IF reserved + NEW.quantity > lot_quantity THEN
        RAISE EXCEPTION 'insufficient finished goods stock for reservation'
            USING ERRCODE = 'integrity_constraint_violation';
    END IF;

    RETURN NEW;
END
$$;
CREATE TRIGGER check_stock
    BEFORE INSERT OR UPDATE OF status, quantity, finished_goods_lot_id, deleted_at
    ON sales_order_reservations
    FOR EACH ROW EXECUTE FUNCTION sales_order_reservations_check_stock();
REVOKE ALL ON FUNCTION sales_order_reservations_check_stock() FROM PUBLIC;

SELECT secure_workspace_table(t) FROM unnest(ARRAY[
    'sales_orders', 'sales_order_lines', 'sales_order_reservations']) t;

RESET ROLE;
