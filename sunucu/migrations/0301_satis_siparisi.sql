-- Satış siparişi, satırları ve mamul stok rezervasyonları (0301).
-- Sipariş numarası çalışma alanı sayacından üretilir (`SS-YYYY-NNNNN`); uygulama
-- `document_number_counters` sayacını aynı işlemde artırır. Siparişler silinmez; iptal,
-- red veya pasifleştirme durumla tutulur. Rezervasyonlar mamul lotuna bağlıdır ve aynı
-- lot için etkin rezervasyon toplamı lotun mevcut miktarını geçemez.
-- Kilit sırası her yerde aynıdır: sipariş, sipariş satırı, mamul lotu.
SET LOCAL ROLE app_owner;

ALTER TABLE customer_delivery_points
    ADD CONSTRAINT customer_delivery_points_customer_key UNIQUE (workspace_id, customer_id, id);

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
    CHECK (status <> 'cancelled' OR cancelled_at IS NOT NULL),
    -- Onay isteyen sipariş onay kaydı olmadan ilerleyemez.
    CHECK (NOT approval_required OR approved_at IS NOT NULL
           OR status NOT IN ('approved', 'partially_fulfilled', 'fulfilled')),
    FOREIGN KEY (workspace_id, customer_id) REFERENCES customers (workspace_id, id),
    -- Teslimat noktası siparişin müşterisine ait olmalıdır.
    FOREIGN KEY (workspace_id, customer_id, delivery_point_id)
        REFERENCES customer_delivery_points (workspace_id, customer_id, id),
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
    CHECK (fulfilled_quantity <= quantity),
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
-- tüketim durum değişikliğiyle işlenir; satır silinmez. `released` ve `consumed` son durumdur.
-- Mamul lotu tam paket sayar, bu yüzden rezervasyon da tam sayıdır.
CREATE TABLE sales_order_reservations (
    id                      uuid PRIMARY KEY,
    workspace_id            uuid NOT NULL REFERENCES workspaces (id) ON DELETE CASCADE,
    sales_order_line_id     uuid NOT NULL,
    finished_goods_lot_id   uuid NOT NULL,
    quantity                numeric(19,4) NOT NULL
                            CHECK (quantity > 0 AND quantity = trunc(quantity)),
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
    CHECK ((status = 'released') = (released_at IS NOT NULL)),
    CHECK ((status = 'consumed') = (consumed_at IS NOT NULL)),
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
-- eşzamanlı iki rezervasyon sıraya girer ve son birim iki siparişe verilmez. Sipariş ve satır da
-- kilitlenir: aynı satır iki lottan fazla rezerve edilemez ve iptal edilen siparişe rezervasyon
-- eklenemez. Yalnız satılabilir ve satırın ürünüyle aynı ürünün lotu rezerve edilir.
CREATE FUNCTION sales_order_reservations_check_stock() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
DECLARE
    ordered      record;
    line         record;
    lot          record;
    reserved     numeric(19,4);
BEGIN
    IF TG_OP = 'UPDATE' AND OLD.status <> 'active'
       AND (NEW.status, NEW.quantity, NEW.finished_goods_lot_id, NEW.sales_order_line_id)
           IS DISTINCT FROM
           (OLD.status, OLD.quantity, OLD.finished_goods_lot_id, OLD.sales_order_line_id) THEN
        RAISE EXCEPTION 'a % reservation cannot change', OLD.status
            USING ERRCODE = 'integrity_constraint_violation';
    END IF;
    IF NEW.status = 'released' THEN
        NEW.released_at := coalesce(NEW.released_at, now());
    ELSIF NEW.status = 'consumed' THEN
        NEW.consumed_at := coalesce(NEW.consumed_at, now());
    END IF;

    IF NEW.status <> 'active' OR NEW.deleted_at IS NOT NULL THEN
        RETURN NEW;
    END IF;

    SELECT o.status, o.deleted_at
      INTO ordered
      FROM sales_orders o
     WHERE o.workspace_id = NEW.workspace_id
       AND o.id = (SELECT l.order_id FROM sales_order_lines l
                    WHERE l.workspace_id = NEW.workspace_id AND l.id = NEW.sales_order_line_id)
     FOR NO KEY UPDATE;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'sales order line not found'
            USING ERRCODE = 'foreign_key_violation';
    END IF;
    IF ordered.status IN ('cancelled', 'rejected') OR ordered.deleted_at IS NOT NULL THEN
        RAISE EXCEPTION 'a closed sales order cannot reserve stock'
            USING ERRCODE = 'integrity_constraint_violation';
    END IF;

    SELECT l.quantity, l.fulfilled_quantity, l.finished_product_id, l.deleted_at
      INTO line
      FROM sales_order_lines l
     WHERE l.workspace_id = NEW.workspace_id AND l.id = NEW.sales_order_line_id
     FOR NO KEY UPDATE;
    IF line.deleted_at IS NOT NULL THEN
        RAISE EXCEPTION 'a deleted sales order line cannot reserve stock'
            USING ERRCODE = 'integrity_constraint_violation';
    END IF;

    SELECT coalesce(sum(quantity), 0)
      INTO reserved
      FROM sales_order_reservations
     WHERE workspace_id = NEW.workspace_id
       AND sales_order_line_id = NEW.sales_order_line_id
       AND status = 'active'
       AND deleted_at IS NULL
       AND id <> NEW.id;
    IF reserved + NEW.quantity > line.quantity - line.fulfilled_quantity THEN
        RAISE EXCEPTION 'reservation exceeds the open quantity of the sales order line'
            USING ERRCODE = 'integrity_constraint_violation';
    END IF;

    SELECT quantity, status, finished_product_id, deleted_at
      INTO lot
      FROM finished_goods_lots
     WHERE workspace_id = NEW.workspace_id
       AND id = NEW.finished_goods_lot_id
     FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'finished goods lot not found'
            USING ERRCODE = 'foreign_key_violation';
    END IF;
    IF lot.status <> 'sellable' OR lot.deleted_at IS NOT NULL THEN
        RAISE EXCEPTION 'only a sellable finished goods lot can be reserved'
            USING ERRCODE = 'integrity_constraint_violation';
    END IF;
    IF lot.finished_product_id IS DISTINCT FROM line.finished_product_id THEN
        RAISE EXCEPTION 'the finished goods lot is not the product of the sales order line'
            USING ERRCODE = 'integrity_constraint_violation';
    END IF;

    SELECT coalesce(sum(quantity), 0)
      INTO reserved
      FROM sales_order_reservations
     WHERE workspace_id = NEW.workspace_id
       AND finished_goods_lot_id = NEW.finished_goods_lot_id
       AND status = 'active'
       AND deleted_at IS NULL
       AND id <> NEW.id;

    IF reserved + NEW.quantity > lot.quantity THEN
        RAISE EXCEPTION 'insufficient finished goods stock for reservation'
            USING ERRCODE = 'integrity_constraint_violation';
    END IF;

    RETURN NEW;
END
$$;
CREATE TRIGGER check_stock
    BEFORE INSERT OR UPDATE OF status, quantity, finished_goods_lot_id, sales_order_line_id, deleted_at
    ON sales_order_reservations
    FOR EACH ROW EXECUTE FUNCTION sales_order_reservations_check_stock();
REVOKE ALL ON FUNCTION sales_order_reservations_check_stock() FROM PUBLIC;

-- Sevk çıkışı başka siparişe rezerve stoku kullanamaz. Siparişin kendi rezervasyonu, aynı
-- işlemde ve hareketten önce `consumed` yapılır. Sayım, fire ve imha gerçek kaybı yazdığı için
-- engellenmez. Lot satırı `apply` tetikleyicisinde kilitlenmiştir (ad sırası: apply, sonra bu).
CREATE FUNCTION finished_goods_movements_check_reserved() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
    IF (SELECT l.quantity FROM finished_goods_lots l
         WHERE l.workspace_id = NEW.workspace_id AND l.id = NEW.lot_id)
       < (SELECT coalesce(sum(r.quantity), 0) FROM sales_order_reservations r
           WHERE r.workspace_id = NEW.workspace_id
             AND r.finished_goods_lot_id = NEW.lot_id
             AND r.status = 'active'
             AND r.deleted_at IS NULL) THEN
        RAISE EXCEPTION 'the shipment uses finished goods reserved for another sales order'
            USING ERRCODE = 'integrity_constraint_violation';
    END IF;
    RETURN NULL;
END
$$;
CREATE TRIGGER check_reserved AFTER INSERT ON finished_goods_movements
    FOR EACH ROW WHEN (NEW.kind = 'ship')
    EXECUTE FUNCTION finished_goods_movements_check_reserved();

-- İptal, ret ve silme etkin rezervasyonu aynı işlemde açar (SAT-04).
CREATE FUNCTION sales_orders_release_reservations() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
    UPDATE sales_order_reservations r
       SET status = 'released', released_at = now(), updated_by = NEW.updated_by
      FROM sales_order_lines l
     WHERE l.workspace_id = NEW.workspace_id
       AND l.order_id = NEW.id
       AND r.workspace_id = l.workspace_id
       AND r.sales_order_line_id = l.id
       AND r.status = 'active';
    RETURN NULL;
END
$$;
CREATE TRIGGER release_reservations AFTER UPDATE OF status, deleted_at ON sales_orders
    FOR EACH ROW WHEN (NEW.status IN ('cancelled', 'rejected') OR NEW.deleted_at IS NOT NULL)
    EXECUTE FUNCTION sales_orders_release_reservations();

-- Silinen satır rezervasyonunu açar. Miktar ya da ürün değişince etkin rezervasyon satıra
-- sığmalıdır; sığmıyorsa sunucu önce rezervasyonu açar.
CREATE FUNCTION sales_order_lines_sync_reservations() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
DECLARE
    reserved numeric(19,4);
BEGIN
    IF NEW.deleted_at IS NOT NULL THEN
        UPDATE sales_order_reservations
           SET status = 'released', released_at = now(), updated_by = NEW.updated_by
         WHERE workspace_id = NEW.workspace_id
           AND sales_order_line_id = NEW.id
           AND status = 'active';
        RETURN NULL;
    END IF;
    SELECT coalesce(sum(quantity), 0) INTO reserved
      FROM sales_order_reservations
     WHERE workspace_id = NEW.workspace_id
       AND sales_order_line_id = NEW.id
       AND status = 'active'
       AND deleted_at IS NULL;
    IF reserved > 0 AND (NEW.finished_product_id <> OLD.finished_product_id
                         OR reserved > NEW.quantity - NEW.fulfilled_quantity) THEN
        RAISE EXCEPTION 'release the reservations before the sales order line changes'
            USING ERRCODE = 'integrity_constraint_violation';
    END IF;
    RETURN NULL;
END
$$;
CREATE TRIGGER sync_reservations
    AFTER UPDATE OF quantity, finished_product_id, deleted_at ON sales_order_lines
    FOR EACH ROW EXECUTE FUNCTION sales_order_lines_sync_reservations();

-- Siparişler silinmez: DELETE hakkı yoktur, iptal ve pasifleştirme durumla tutulur.
SELECT secure_workspace_table(t, 'standard', 'SELECT, INSERT, UPDATE') FROM unnest(ARRAY[
    'sales_orders', 'sales_order_lines', 'sales_order_reservations']) t;

RESET ROLE;
