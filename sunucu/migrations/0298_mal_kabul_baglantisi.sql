-- Satın alma ve satış-dağıtım modülleri: mal kabul bağlantısı (0298).
-- Satın alma sipariş satırına bağlı mal kabul fişleri, ters kayıtlar ve bunların stok
-- hareketleriyle bağlantısı. Net kabul sipariş miktarının %5 fazlasını aşarsa satır
-- `over_tolerance` ile işaretlenir, kabul engellenmez (v2). Aynı istemci kabul kimliği çalışma
-- alanında bir kez kullanılabilir. Tüm tablolar çalışma alanına
-- aittir ve RLS altındadır.
SET LOCAL ROLE app_owner;

-- Stok hareketleri yalnız eklenir; mal kabul ve ters kayıt bağlantıları için çalışma alanı
-- kapsamlı tekil anahtar gerekir.
CREATE UNIQUE INDEX IF NOT EXISTS stock_movements_workspace_id_id_idx
    ON stock_movements (workspace_id, id);

-- purchase_receipts ------------------------------------------------------------------------
-- Mal kabul fişi başlığı. `client_receipt_id` istemcinin tekrar güvenliği için gönderdiği
-- kabul kimliğidir; aynı çalışma alanında, kayıt silinmiş olsa da ikinci kez kullanılamaz.
CREATE TABLE purchase_receipts (
    id                 uuid PRIMARY KEY,
    workspace_id       uuid NOT NULL REFERENCES workspaces (id) ON DELETE CASCADE,
    supplier_id        uuid,
    purchase_order_id  uuid,
    warehouse_id       uuid,
    client_receipt_id  text CHECK (
                           client_receipt_id IS NULL
                           OR char_length(client_receipt_id) BETWEEN 1 AND 100
                       ),
    received_at        timestamptz NOT NULL DEFAULT now(),
    notes              text,
    created_at         timestamptz NOT NULL DEFAULT now(),
    updated_at         timestamptz NOT NULL DEFAULT now(),
    deleted_at         timestamptz,
    version            bigint NOT NULL DEFAULT 1,
    created_by         uuid REFERENCES users (id),
    updated_by         uuid REFERENCES users (id),
    UNIQUE (workspace_id, id),
    FOREIGN KEY (workspace_id, supplier_id)
        REFERENCES suppliers (workspace_id, id),
    FOREIGN KEY (workspace_id, purchase_order_id)
        REFERENCES purchase_orders (workspace_id, id),
    FOREIGN KEY (workspace_id, warehouse_id)
        REFERENCES warehouses (workspace_id, id)
);
CREATE UNIQUE INDEX purchase_receipts_client_receipt_idx
    ON purchase_receipts (workspace_id, client_receipt_id)
    WHERE client_receipt_id IS NOT NULL;
CREATE INDEX purchase_receipts_order_idx
    ON purchase_receipts (workspace_id, purchase_order_id)
    WHERE purchase_order_id IS NOT NULL AND deleted_at IS NULL;
CREATE INDEX purchase_receipts_supplier_idx
    ON purchase_receipts (workspace_id, supplier_id)
    WHERE supplier_id IS NOT NULL AND deleted_at IS NULL;
CREATE INDEX purchase_receipts_warehouse_idx
    ON purchase_receipts (workspace_id, warehouse_id)
    WHERE warehouse_id IS NOT NULL AND deleted_at IS NULL;
CREATE INDEX purchase_receipts_time_idx
    ON purchase_receipts (workspace_id, received_at);

-- purchase_receipt_lines -------------------------------------------------------------------
-- Kabul satırı bir sipariş satırına ve (varsa) kabulden doğan stok hareketine bağlanır.
CREATE TABLE purchase_receipt_lines (
    id                uuid PRIMARY KEY,
    workspace_id      uuid NOT NULL REFERENCES workspaces (id) ON DELETE CASCADE,
    receipt_id        uuid NOT NULL,
    order_line_id     uuid NOT NULL,
    quantity          numeric(19,4) NOT NULL CHECK (quantity > 0),
    unit              text CHECK (
                          unit IS NULL OR char_length(unit) BETWEEN 1 AND 20
                      ),
    unit_cost         numeric(19,4) CHECK (unit_cost >= 0),
    cost_currency     char(3) CHECK (cost_currency ~ '^[A-Z]{3}$'),
    stock_movement_id uuid,
    lot_id            uuid,
    -- Tetikleyici yazar: bu kabulle net kabul, siparişin %105'ini aştı.
    over_tolerance    boolean NOT NULL DEFAULT false,
    notes             text,
    created_at        timestamptz NOT NULL DEFAULT now(),
    updated_at        timestamptz NOT NULL DEFAULT now(),
    deleted_at        timestamptz,
    version           bigint NOT NULL DEFAULT 1,
    created_by        uuid REFERENCES users (id),
    updated_by        uuid REFERENCES users (id),
    UNIQUE (workspace_id, id),
    UNIQUE (workspace_id, receipt_id, id),
    CHECK ((unit_cost IS NULL) = (cost_currency IS NULL)),
    FOREIGN KEY (workspace_id, receipt_id)
        REFERENCES purchase_receipts (workspace_id, id) ON DELETE CASCADE,
    FOREIGN KEY (workspace_id, order_line_id)
        REFERENCES purchase_order_lines (workspace_id, id),
    FOREIGN KEY (workspace_id, stock_movement_id)
        REFERENCES stock_movements (workspace_id, id),
    FOREIGN KEY (workspace_id, lot_id)
        REFERENCES stock_lots (workspace_id, id)
);
CREATE INDEX purchase_receipt_lines_receipt_idx
    ON purchase_receipt_lines (workspace_id, receipt_id);
CREATE INDEX purchase_receipt_lines_order_line_idx
    ON purchase_receipt_lines (workspace_id, order_line_id)
    WHERE deleted_at IS NULL;
CREATE UNIQUE INDEX purchase_receipt_lines_stock_movement_unique_idx
    ON purchase_receipt_lines (workspace_id, stock_movement_id)
    WHERE stock_movement_id IS NOT NULL AND deleted_at IS NULL;
CREATE INDEX purchase_receipt_lines_lot_idx
    ON purchase_receipt_lines (workspace_id, lot_id)
    WHERE lot_id IS NOT NULL;

-- purchase_receipt_reversals -----------------------------------------------------------------
-- Mal kabul ters kaydı. Yalnız eklenir; aynı kabul satırı için toplam ters kayıt, kabul
-- miktarını geçemez. Ters kayıttan doğan stok hareketi bağlanır.
CREATE TABLE purchase_receipt_reversals (
    id                uuid PRIMARY KEY,
    workspace_id      uuid NOT NULL REFERENCES workspaces (id) ON DELETE CASCADE,
    receipt_id        uuid NOT NULL,
    receipt_line_id   uuid NOT NULL,
    quantity          numeric(19,4) NOT NULL CHECK (quantity > 0),
    stock_movement_id uuid,
    reason            text,
    reversed_at       timestamptz NOT NULL DEFAULT now(),
    created_at        timestamptz NOT NULL DEFAULT now(),
    created_by        uuid REFERENCES users (id),
    UNIQUE (workspace_id, id),
    FOREIGN KEY (workspace_id, receipt_id)
        REFERENCES purchase_receipts (workspace_id, id),
    FOREIGN KEY (workspace_id, receipt_id, receipt_line_id)
        REFERENCES purchase_receipt_lines (workspace_id, receipt_id, id),
    FOREIGN KEY (workspace_id, stock_movement_id)
        REFERENCES stock_movements (workspace_id, id)
);
CREATE INDEX purchase_receipt_reversals_receipt_idx
    ON purchase_receipt_reversals (workspace_id, receipt_id);
CREATE INDEX purchase_receipt_reversals_line_idx
    ON purchase_receipt_reversals (workspace_id, receipt_line_id);
CREATE UNIQUE INDEX purchase_receipt_reversals_stock_movement_unique_idx
    ON purchase_receipt_reversals (workspace_id, stock_movement_id)
    WHERE stock_movement_id IS NOT NULL;

-- Kabul satırı denetimi. Sipariş ve sipariş satırı kilitlenir: eş zamanlı kabuller, iptal ve
-- sipariş satırı değişikliği sıraya girer. Kilit sırası sipariş, sonra satırdır.
CREATE FUNCTION purchase_receipt_lines_check() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
DECLARE
    receipt      purchase_receipts%ROWTYPE;
    ordered      purchase_orders%ROWTYPE;
    line         purchase_order_lines%ROWTYPE;
    movement     stock_movements%ROWTYPE;
    received     numeric;
    reversed_qty numeric;
BEGIN
    SELECT o.* INTO ordered
      FROM purchase_orders o
      JOIN purchase_order_lines l ON l.workspace_id = o.workspace_id AND l.order_id = o.id
     WHERE l.workspace_id = NEW.workspace_id AND l.id = NEW.order_line_id
       FOR NO KEY UPDATE OF o;
    SELECT * INTO line FROM purchase_order_lines
     WHERE workspace_id = NEW.workspace_id AND id = NEW.order_line_id
       FOR NO KEY UPDATE;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'purchase order line % is not visible from this workspace', NEW.order_line_id
            USING ERRCODE = 'foreign_key_violation';
    END IF;

    IF TG_OP = 'INSERT' OR NEW.order_line_id <> OLD.order_line_id THEN
        IF ordered.status IN ('draft', 'pending_approval', 'rejected', 'cancelled', 'closed')
           OR ordered.deleted_at IS NOT NULL OR line.deleted_at IS NOT NULL THEN
            RAISE EXCEPTION 'purchase order is not open for receipts (status %)', ordered.status
                USING ERRCODE = 'integrity_constraint_violation';
        END IF;
    END IF;

    SELECT * INTO receipt FROM purchase_receipts
     WHERE workspace_id = NEW.workspace_id AND id = NEW.receipt_id
       FOR SHARE;
    IF receipt.purchase_order_id <> ordered.id OR receipt.supplier_id <> ordered.supplier_id THEN
        RAISE EXCEPTION 'receipt line and receipt belong to different orders or suppliers'
            USING ERRCODE = 'integrity_constraint_violation';
    END IF;

    -- Miktarlar sipariş satırının biriminde toplanır; başka birim önce çevrilir.
    IF NEW.unit <> line.unit THEN
        RAISE EXCEPTION 'receipt unit % must match the order line unit %', NEW.unit, line.unit
            USING ERRCODE = 'check_violation';
    END IF;

    IF NEW.stock_movement_id IS NOT NULL THEN
        SELECT * INTO movement FROM stock_movements
         WHERE workspace_id = NEW.workspace_id AND id = NEW.stock_movement_id;
        IF movement.kind <> 'receive' OR movement.lot_id <> NEW.lot_id THEN
            RAISE EXCEPTION 'receipt line needs a receive movement of the same lot'
                USING ERRCODE = 'integrity_constraint_violation';
        END IF;
    END IF;

    SELECT COALESCE(SUM(quantity), 0) INTO reversed_qty
      FROM purchase_receipt_reversals
     WHERE workspace_id = NEW.workspace_id AND receipt_line_id = NEW.id;
    IF NEW.quantity < reversed_qty THEN
        RAISE EXCEPTION 'receipt line quantity is below its reversed quantity'
            USING ERRCODE = 'integrity_constraint_violation';
    END IF;

    received := purchase_order_line_net_received(NEW.workspace_id, NEW.order_line_id, NEW.id);
    IF NEW.deleted_at IS NULL THEN
        received := received + NEW.quantity - reversed_qty;
    END IF;
    NEW.over_tolerance := received > line.quantity * 1.05;
    RETURN NEW;
END
$$;

-- Bir sipariş satırının net kabulü (kabuller eksi ters kayıtlar), `p_except` satırı hariç.
CREATE FUNCTION purchase_order_line_net_received(
    p_workspace_id uuid, p_order_line_id uuid, p_except uuid DEFAULT NULL)
    RETURNS numeric
    LANGUAGE sql VOLATILE
    AS $$
    SELECT COALESCE(SUM(l.quantity - COALESCE((
               SELECT SUM(r.quantity) FROM purchase_receipt_reversals r
                WHERE r.workspace_id = l.workspace_id AND r.receipt_line_id = l.id), 0)), 0)
      FROM purchase_receipt_lines l
     WHERE l.workspace_id = p_workspace_id AND l.order_line_id = p_order_line_id
       AND l.deleted_at IS NULL AND l.id IS DISTINCT FROM p_except
$$;
REVOKE ALL ON FUNCTION purchase_order_line_net_received(uuid, uuid, uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION purchase_order_line_net_received(uuid, uuid, uuid)
    TO app_api, app_worker;

CREATE TRIGGER check_line
    BEFORE INSERT OR UPDATE ON purchase_receipt_lines
    FOR EACH ROW EXECUTE FUNCTION purchase_receipt_lines_check();

-- Fişin siparişi ve tedarikçisi satırlar yazıldıktan sonra değişmez; yoksa satır denetimi
-- başlık üzerinden aşılır. Boş alan sonradan doldurulabilir (siparişsiz kabulün eşleştirilmesi).
CREATE FUNCTION purchase_receipts_guard_order() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
    IF EXISTS (
        SELECT 1
          FROM purchase_receipt_lines rl
          JOIN purchase_order_lines ol
            ON ol.workspace_id = rl.workspace_id AND ol.id = rl.order_line_id
          JOIN purchase_orders o ON o.workspace_id = ol.workspace_id AND o.id = ol.order_id
         WHERE rl.workspace_id = NEW.workspace_id AND rl.receipt_id = NEW.id
           AND rl.deleted_at IS NULL
           AND (o.id <> NEW.purchase_order_id OR o.supplier_id <> NEW.supplier_id)
    ) THEN
        RAISE EXCEPTION 'receipt lines belong to a different order or supplier'
            USING ERRCODE = 'integrity_constraint_violation';
    END IF;
    RETURN NEW;
END
$$;
CREATE TRIGGER guard_order
    BEFORE UPDATE OF purchase_order_id, supplier_id ON purchase_receipts
    FOR EACH ROW EXECUTE FUNCTION purchase_receipts_guard_order();

-- Kabul görmüş sipariş satırı silinemez ve miktarı net kabulün altına indirilemez (SA-04).
CREATE FUNCTION purchase_order_lines_guard_received() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
DECLARE
    received numeric := purchase_order_line_net_received(NEW.workspace_id, NEW.id);
BEGIN
    IF received > 0 AND (
        (NEW.deleted_at IS NOT NULL AND OLD.deleted_at IS NULL)
        OR (NEW.quantity < OLD.quantity AND NEW.quantity < received)
        OR NEW.unit <> OLD.unit
    ) THEN
        RAISE EXCEPTION 'purchase order line has received quantity %', received
            USING ERRCODE = 'integrity_constraint_violation';
    END IF;
    RETURN NEW;
END
$$;
CREATE TRIGGER guard_received
    BEFORE UPDATE OF quantity, unit, deleted_at ON purchase_order_lines
    FOR EACH ROW EXECUTE FUNCTION purchase_order_lines_guard_received();

-- Ters kayıt miktarı, kabul satırı miktarını geçemez. Kabul satırı kilitlenir: eş zamanlı iki
-- ters kayıt aynı miktarı iki kez düşemez.
CREATE FUNCTION purchase_receipt_reversals_check_quantity() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
DECLARE
    line     purchase_receipt_lines%ROWTYPE;
    movement stock_movements%ROWTYPE;
    prior    numeric;
BEGIN
    SELECT * INTO line FROM purchase_receipt_lines
     WHERE workspace_id = NEW.workspace_id AND id = NEW.receipt_line_id
       FOR NO KEY UPDATE;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'receipt line % is not visible from this workspace', NEW.receipt_line_id
            USING ERRCODE = 'foreign_key_violation';
    END IF;

    SELECT COALESCE(SUM(quantity), 0) INTO prior
      FROM purchase_receipt_reversals
     WHERE workspace_id = NEW.workspace_id AND receipt_line_id = NEW.receipt_line_id;
    IF line.deleted_at IS NOT NULL OR prior + NEW.quantity > line.quantity THEN
        RAISE EXCEPTION 'reversal quantity exceeds receipt line quantity'
            USING ERRCODE = 'integrity_constraint_violation';
    END IF;

    IF NEW.stock_movement_id IS NOT NULL THEN
        SELECT * INTO movement FROM stock_movements
         WHERE workspace_id = NEW.workspace_id AND id = NEW.stock_movement_id;
        IF movement.quantity >= 0 OR movement.lot_id <> line.lot_id THEN
            RAISE EXCEPTION 'reversal needs a negative movement of the received lot'
                USING ERRCODE = 'integrity_constraint_violation';
        END IF;
    END IF;
    RETURN NEW;
END
$$;

CREATE TRIGGER check_quantity
    BEFORE INSERT ON purchase_receipt_reversals
    FOR EACH ROW EXECUTE FUNCTION purchase_receipt_reversals_check_quantity();

-- Kabul kaydı silinmez; düzeltme ters kayıttır.
SELECT secure_workspace_table(t, 'standard', 'SELECT, INSERT, UPDATE') FROM unnest(ARRAY[
    'purchase_receipts', 'purchase_receipt_lines']) t;
-- Ters kayıtlar yalnız eklenir.
SELECT secure_workspace_table('purchase_receipt_reversals', 'append', 'SELECT, INSERT');

RESET ROLE;
