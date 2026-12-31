-- Satış siparişi (0301): siparişler, satırları, sürümleri, mamul rezervasyonları ve sık sipariş
-- şablonları. Tüm tablolar çalışma alanına aittir ve RLS altındadır.
-- Sipariş numarası `document_number_counters` sayacından gelir (SS-YYYY-NNNNN). Toplama, yükleme,
-- teslim ve kapanış durumlarını sevkiyat göçü (0302) kullanır.
-- Kilit sırası her yerde aynıdır: sipariş, müşteri, mamul lotları (id sırasıyla), rezervasyonlar.
SET LOCAL ROLE app_owner;

-- sales_orders ------------------------------------------------------------------------------
-- `approval_reasons` siparişin neden onaya düştüğünü taşır; boşsa sipariş onaysız geçer.
CREATE TABLE sales_orders (
    id                   uuid PRIMARY KEY,
    workspace_id         uuid NOT NULL REFERENCES workspaces (id) ON DELETE CASCADE,
    order_number         text NOT NULL CHECK (char_length(order_number) BETWEEN 1 AND 40),
    customer_id          uuid NOT NULL,
    delivery_point_id    uuid,
    order_date           date NOT NULL,
    requested_date       date,
    currency             char(3) NOT NULL CHECK (currency ~ '^[A-Z]{3}$'),
    status               text NOT NULL DEFAULT 'draft' CHECK (status IN (
                             'draft', 'pending_approval', 'approved', 'picking', 'loaded',
                             'in_transit', 'partially_delivered', 'delivered', 'closed',
                             'rejected', 'cancelled')),
    -- Stok yetmezse: onay reddedilir, eldeki kadar sevk edilir ya da kalan bekler.
    on_shortage          text NOT NULL DEFAULT 'refuse'
                         CHECK (on_shortage IN ('refuse', 'partial', 'backorder')),
    approval_reasons     text[] NOT NULL DEFAULT '{}' CHECK (approval_reasons <@ ARRAY[
                             'customer_blocked', 'discount_over_limit', 'no_list_price']),
    approved_by          uuid REFERENCES users (id),
    approved_at          timestamptz,
    self_approval_reason text CHECK (char_length(self_approval_reason) <= 500),
    rejected_by          uuid REFERENCES users (id),
    rejected_at          timestamptz,
    rejection_reason     text CHECK (char_length(btrim(rejection_reason)) BETWEEN 1 AND 500),
    cancel_reason        text CHECK (char_length(btrim(cancel_reason)) BETWEEN 1 AND 500),
    revision             integer NOT NULL DEFAULT 1 CHECK (revision > 0),
    subtotal             numeric(19,4) NOT NULL DEFAULT 0 CHECK (subtotal >= 0),
    discount_total       numeric(19,4) NOT NULL DEFAULT 0 CHECK (discount_total >= 0),
    tax_total            numeric(19,4) NOT NULL DEFAULT 0 CHECK (tax_total >= 0),
    total_amount         numeric(19,4) NOT NULL DEFAULT 0 CHECK (total_amount >= 0),
    -- Depozito yalnız kayıttır; sipariş tutarına girmez.
    deposit_total        numeric(19,4) NOT NULL DEFAULT 0 CHECK (deposit_total >= 0),
    notes                text CHECK (char_length(notes) <= 2000),
    created_at           timestamptz NOT NULL DEFAULT now(),
    updated_at           timestamptz NOT NULL DEFAULT now(),
    deleted_at           timestamptz,
    version              bigint NOT NULL DEFAULT 1,
    created_by           uuid REFERENCES users (id),
    updated_by           uuid REFERENCES users (id),
    UNIQUE (workspace_id, id),
    CHECK ((approved_by IS NULL) = (approved_at IS NULL)),
    CHECK ((rejected_by IS NULL) = (rejected_at IS NULL)),
    CHECK ((status = 'rejected') = (rejected_by IS NOT NULL)),
    CHECK ((status = 'rejected') = (rejection_reason IS NOT NULL)),
    CHECK ((status = 'cancelled') = (cancel_reason IS NOT NULL)),
    -- Kimse kendi siparişini onaylayamaz; tek onaylayıcılı işletmede neden yazılır.
    CHECK (approved_by IS NULL OR created_by IS NULL OR approved_by <> created_by
           OR char_length(btrim(coalesce(self_approval_reason, ''))) > 0),
    -- Onay nedeni olan sipariş onaylayan olmadan ilerlemez.
    CHECK (cardinality(approval_reasons) = 0
           OR status IN ('draft', 'pending_approval', 'rejected', 'cancelled')
           OR approved_by IS NOT NULL),
    FOREIGN KEY (workspace_id, customer_id) REFERENCES customers (workspace_id, id),
    -- Nokta siparişin müşterisine aittir.
    FOREIGN KEY (workspace_id, customer_id, delivery_point_id)
        REFERENCES customer_delivery_points (workspace_id, customer_id, id)
);
-- Numara silinmiş siparişte de yeniden kullanılmaz.
CREATE UNIQUE INDEX sales_orders_number_idx ON sales_orders (workspace_id, order_number);
CREATE INDEX sales_orders_customer_idx
    ON sales_orders (workspace_id, customer_id, id) WHERE deleted_at IS NULL;
CREATE INDEX sales_orders_status_idx
    ON sales_orders (workspace_id, status, id) WHERE deleted_at IS NULL;
CREATE INDEX sales_orders_requested_idx
    ON sales_orders (workspace_id, requested_date) WHERE deleted_at IS NULL;

-- sales_order_lines -------------------------------------------------------------------------
-- `list_price` ve `max_discount_pct` onaya gönderildiği andaki fiyat listesinden gelir; liste
-- fiyatı yoksa boştur ve sipariş onaya düşer.
CREATE TABLE sales_order_lines (
    id                 uuid PRIMARY KEY,
    workspace_id       uuid NOT NULL REFERENCES workspaces (id) ON DELETE CASCADE,
    order_id           uuid NOT NULL,
    line_no            integer NOT NULL CHECK (line_no > 0),
    product_id         uuid NOT NULL,
    quantity           integer NOT NULL CHECK (quantity > 0),
    kind               text NOT NULL DEFAULT 'sale' CHECK (kind IN ('sale', 'free', 'sample')),
    free_reason        text CHECK (char_length(btrim(free_reason)) BETWEEN 1 AND 500),
    price_list_id      uuid,
    list_price         numeric(19,4) CHECK (list_price >= 0),
    max_discount_pct   numeric(5,2) CHECK (max_discount_pct BETWEEN 0 AND 100),
    unit_price         numeric(19,4) NOT NULL CHECK (unit_price >= 0),
    discount_pct       numeric(5,2) NOT NULL DEFAULT 0 CHECK (discount_pct BETWEEN 0 AND 100),
    tax_rate           numeric(5,2) NOT NULL DEFAULT 0 CHECK (tax_rate BETWEEN 0 AND 100),
    line_subtotal      numeric(19,4) NOT NULL CHECK (line_subtotal >= 0),
    line_tax           numeric(19,4) NOT NULL CHECK (line_tax >= 0),
    line_total         numeric(19,4) NOT NULL CHECK (line_total >= 0),
    -- Bir paketin depozitosu, sipariş para biriminde.
    deposit_amount     numeric(19,4) CHECK (deposit_amount >= 0),
    delivered_quantity integer NOT NULL DEFAULT 0 CHECK (delivered_quantity >= 0),
    created_at         timestamptz NOT NULL DEFAULT now(),
    updated_at         timestamptz NOT NULL DEFAULT now(),
    deleted_at         timestamptz,
    version            bigint NOT NULL DEFAULT 1,
    created_by         uuid REFERENCES users (id),
    updated_by         uuid REFERENCES users (id),
    UNIQUE (workspace_id, id),
    CHECK (delivered_quantity <= quantity),
    CHECK ((list_price IS NULL) = (max_discount_pct IS NULL)),
    CHECK ((list_price IS NULL) = (price_list_id IS NULL)),
    -- Bedelsiz ve numune satırı neden ister ve tutarı sıfırdır.
    CHECK ((kind = 'sale') = (free_reason IS NULL)),
    CHECK (kind = 'sale' OR unit_price = 0),
    FOREIGN KEY (workspace_id, order_id) REFERENCES sales_orders (workspace_id, id)
        ON DELETE CASCADE,
    FOREIGN KEY (workspace_id, product_id) REFERENCES finished_products (workspace_id, id),
    FOREIGN KEY (workspace_id, price_list_id) REFERENCES price_lists (workspace_id, id)
);
CREATE UNIQUE INDEX sales_order_lines_line_idx
    ON sales_order_lines (workspace_id, order_id, line_no) WHERE deleted_at IS NULL;
CREATE INDEX sales_order_lines_product_idx
    ON sales_order_lines (workspace_id, product_id) WHERE deleted_at IS NULL;

-- sales_order_revisions ---------------------------------------------------------------------
-- Siparişin değişiklikten önceki hâli. Yalnız eklenir.
CREATE TABLE sales_order_revisions (
    id            uuid PRIMARY KEY,
    workspace_id  uuid NOT NULL REFERENCES workspaces (id) ON DELETE CASCADE,
    order_id      uuid NOT NULL,
    revision_no   integer NOT NULL CHECK (revision_no > 0),
    order_version bigint NOT NULL CHECK (order_version > 0),
    reason        text NOT NULL CHECK (char_length(btrim(reason)) BETWEEN 1 AND 500),
    snapshot      jsonb NOT NULL,
    created_at    timestamptz NOT NULL DEFAULT now(),
    created_by    uuid REFERENCES users (id),
    UNIQUE (workspace_id, id),
    UNIQUE (workspace_id, order_id, revision_no),
    FOREIGN KEY (workspace_id, order_id) REFERENCES sales_orders (workspace_id, id)
        ON DELETE CASCADE
);

-- sales_order_reservations ------------------------------------------------------------------
-- Etkin rezervasyon lotun kullanılabilir miktarını tutar. Satır silinmez: serbest kalır ya da
-- sevkle tüketilir. Sevk, hareketi yazmadan önce rezervasyonu `consumed` yapar.
CREATE TABLE sales_order_reservations (
    id             uuid PRIMARY KEY,
    workspace_id   uuid NOT NULL REFERENCES workspaces (id) ON DELETE CASCADE,
    order_line_id  uuid NOT NULL,
    lot_id         uuid NOT NULL,
    quantity       integer NOT NULL CHECK (quantity > 0),
    status         text NOT NULL DEFAULT 'active'
                   CHECK (status IN ('active', 'released', 'consumed')),
    ended_at       timestamptz,
    release_reason text CHECK (release_reason IN (
                       'cancelled', 'revised', 'lot_not_sellable', 'stock_lost')),
    created_at     timestamptz NOT NULL DEFAULT now(),
    updated_at     timestamptz NOT NULL DEFAULT now(),
    deleted_at     timestamptz,
    version        bigint NOT NULL DEFAULT 1,
    created_by     uuid REFERENCES users (id),
    updated_by     uuid REFERENCES users (id),
    UNIQUE (workspace_id, id),
    -- Etkin satır silinmiş sayılmaz; stok hesabı yalnız duruma bakar.
    CHECK (status <> 'active' OR deleted_at IS NULL),
    CHECK ((status = 'active') = (ended_at IS NULL)),
    CHECK ((status = 'released') = (release_reason IS NOT NULL)),
    FOREIGN KEY (workspace_id, order_line_id) REFERENCES sales_order_lines (workspace_id, id)
        ON DELETE CASCADE,
    FOREIGN KEY (workspace_id, lot_id) REFERENCES finished_goods_lots (workspace_id, id)
);
CREATE INDEX sales_order_reservations_line_idx
    ON sales_order_reservations (workspace_id, order_line_id) WHERE status = 'active';
CREATE INDEX sales_order_reservations_lot_idx
    ON sales_order_reservations (workspace_id, lot_id) WHERE status = 'active';

-- Son savunma: etkin rezervasyonların toplamı satılabilir lotun miktarını geçemez. Lot satırı
-- kilitlenir; eşzamanlı iki rezervasyon sıraya girer.
CREATE FUNCTION sales_order_reservations_check_stock() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
DECLARE
    on_hand  integer;
    reserved bigint;
BEGIN
    IF NEW.status <> 'active' THEN
        RETURN NEW;
    END IF;
    SELECT quantity INTO on_hand
      FROM finished_goods_lots
     WHERE workspace_id = NEW.workspace_id AND id = NEW.lot_id AND status = 'sellable'
       AND deleted_at IS NULL
       FOR UPDATE;
    SELECT coalesce(sum(quantity), 0) INTO reserved
      FROM sales_order_reservations
     WHERE workspace_id = NEW.workspace_id AND lot_id = NEW.lot_id AND status = 'active'
       AND id <> NEW.id;
    IF on_hand IS NULL OR reserved + NEW.quantity > on_hand THEN
        RAISE EXCEPTION 'insufficient finished goods stock for the reservation'
            USING ERRCODE = 'integrity_constraint_violation';
    END IF;
    RETURN NEW;
END
$$;
CREATE TRIGGER check_stock
    BEFORE INSERT OR UPDATE OF status, quantity, lot_id ON sales_order_reservations
    FOR EACH ROW EXECUTE FUNCTION sales_order_reservations_check_stock();

-- Lot satıştan çıkarsa rezervasyonları açılır; miktar rezervasyonun altına inerse en yeni
-- rezervasyonlar fazlalık kadar açılır. Sipariş eksiği gösterir ve yeniden rezerve edilir.
CREATE FUNCTION finished_goods_lots_release_reservations() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
DECLARE
    excess bigint;
    r      record;
BEGIN
    IF NEW.status <> 'sellable' THEN
        UPDATE sales_order_reservations
           SET status = 'released', ended_at = now(), release_reason = 'lot_not_sellable'
         WHERE workspace_id = NEW.workspace_id AND lot_id = NEW.id AND status = 'active';
        RETURN NULL;
    END IF;
    SELECT coalesce(sum(quantity), 0) - NEW.quantity INTO excess
      FROM sales_order_reservations
     WHERE workspace_id = NEW.workspace_id AND lot_id = NEW.id AND status = 'active';
    FOR r IN SELECT id, quantity FROM sales_order_reservations
              WHERE workspace_id = NEW.workspace_id AND lot_id = NEW.id AND status = 'active'
              ORDER BY id DESC
    LOOP
        EXIT WHEN excess <= 0;
        IF r.quantity <= excess THEN
            UPDATE sales_order_reservations
               SET status = 'released', ended_at = now(), release_reason = 'stock_lost'
             WHERE workspace_id = NEW.workspace_id AND id = r.id;
        ELSE
            UPDATE sales_order_reservations SET quantity = quantity - excess
             WHERE workspace_id = NEW.workspace_id AND id = r.id;
        END IF;
        excess := excess - r.quantity;
    END LOOP;
    RETURN NULL;
END
$$;
CREATE TRIGGER release_reservations
    AFTER UPDATE OF status, quantity ON finished_goods_lots
    FOR EACH ROW WHEN (OLD.status = 'sellable'
                       AND (NEW.status <> 'sellable' OR NEW.quantity < OLD.quantity))
    EXECUTE FUNCTION finished_goods_lots_release_reservations();

-- 0300'deki işlev, lotları rezervasyonla aynı sırada kilitleyecek biçimde yenilenir.
CREATE OR REPLACE FUNCTION releases_block_finished_lots() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
    PERFORM 1
       FROM finished_goods_lots f
       JOIN packaging_run_lines l
         ON l.workspace_id = f.workspace_id AND l.id = f.packaging_run_line_id
      WHERE f.workspace_id = NEW.workspace_id AND l.batch_id = NEW.batch_id
      ORDER BY f.id
        FOR UPDATE OF f;
    UPDATE finished_goods_lots f
       SET status = 'blocked', updated_by = NEW.created_by
      FROM packaging_run_lines l
     WHERE l.workspace_id = f.workspace_id AND l.id = f.packaging_run_line_id
       AND f.workspace_id = NEW.workspace_id AND f.status = 'sellable'
       AND l.batch_id = NEW.batch_id
       AND (NEW.packaging_run_id IS NULL OR l.run_id = NEW.packaging_run_id);
    RETURN NULL;
END
$$;

-- sales_order_templates ---------------------------------------------------------------------
-- Bir müşterinin sık siparişi. Fiyat taşımaz: yeni sipariş o günün liste fiyatını alır.
CREATE TABLE sales_order_templates (
    id           uuid PRIMARY KEY,
    workspace_id uuid NOT NULL REFERENCES workspaces (id) ON DELETE CASCADE,
    customer_id  uuid NOT NULL,
    name         text NOT NULL CHECK (char_length(name) BETWEEN 1 AND 200),
    active       boolean NOT NULL DEFAULT true,
    created_at   timestamptz NOT NULL DEFAULT now(),
    updated_at   timestamptz NOT NULL DEFAULT now(),
    deleted_at   timestamptz,
    version      bigint NOT NULL DEFAULT 1,
    created_by   uuid REFERENCES users (id),
    updated_by   uuid REFERENCES users (id),
    UNIQUE (workspace_id, id),
    FOREIGN KEY (workspace_id, customer_id) REFERENCES customers (workspace_id, id)
        ON DELETE CASCADE
);
CREATE UNIQUE INDEX sales_order_templates_name_idx
    ON sales_order_templates (workspace_id, customer_id, lower(name))
    WHERE active AND deleted_at IS NULL;

CREATE TABLE sales_order_template_lines (
    id           uuid PRIMARY KEY,
    workspace_id uuid NOT NULL REFERENCES workspaces (id) ON DELETE CASCADE,
    template_id  uuid NOT NULL,
    line_no      integer NOT NULL CHECK (line_no > 0),
    product_id   uuid NOT NULL,
    quantity     integer NOT NULL CHECK (quantity > 0),
    tax_rate     numeric(5,2) NOT NULL DEFAULT 0 CHECK (tax_rate BETWEEN 0 AND 100),
    created_at   timestamptz NOT NULL DEFAULT now(),
    created_by   uuid REFERENCES users (id),
    UNIQUE (workspace_id, id),
    UNIQUE (workspace_id, template_id, line_no),
    FOREIGN KEY (workspace_id, template_id) REFERENCES sales_order_templates (workspace_id, id)
        ON DELETE CASCADE,
    FOREIGN KEY (workspace_id, product_id) REFERENCES finished_products (workspace_id, id)
);

-- Belge ve rezervasyon silinmez; şablon satırları güncellenmez, silinip yeniden yazılır.
SELECT secure_workspace_table(t, 'standard', 'SELECT, INSERT, UPDATE') FROM unnest(ARRAY[
    'sales_orders', 'sales_order_lines', 'sales_order_reservations',
    'sales_order_templates']) t;
SELECT secure_workspace_table('sales_order_template_lines', 'standard', 'SELECT, INSERT, DELETE');
SELECT secure_workspace_table('sales_order_revisions', 'append', 'SELECT, INSERT');

RESET ROLE;
