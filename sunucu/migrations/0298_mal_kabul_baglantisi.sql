-- Satın alma ve satış-dağıtım modülleri: mal kabul bağlantısı (0298).
-- Satın alma sipariş satırına bağlı mal kabul fişleri, ters kayıtlar ve bunların stok
-- hareketleriyle bağlantısı. Kabul miktarı sipariş miktarının %5 fazlasını geçemez; aynı
-- istemci kabul kimliği çalışma alanında bir kez kullanılabilir. Tüm tablolar çalışma alanına
-- aittir ve RLS altındadır.
SET LOCAL ROLE app_owner;

-- Stok hareketleri yalnız eklenir; mal kabul ve ters kayıt bağlantıları için çalışma alanı
-- kapsamlı tekil anahtar gerekir.
CREATE UNIQUE INDEX IF NOT EXISTS stock_movements_workspace_id_id_idx
    ON stock_movements (workspace_id, id);

-- purchase_receipts ------------------------------------------------------------------------
-- Mal kabul fişi başlığı. `client_receipt_id` istemcinin tekrar güvenliği için gönderdiği
-- kabul kimliğidir; aynı çalışma alanında ikinci kez kullanılamaz.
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
    WHERE client_receipt_id IS NOT NULL AND deleted_at IS NULL;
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
CREATE INDEX purchase_receipt_lines_stock_movement_idx
    ON purchase_receipt_lines (workspace_id, stock_movement_id)
    WHERE stock_movement_id IS NOT NULL;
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
CREATE INDEX purchase_receipt_reversals_stock_movement_idx
    ON purchase_receipt_reversals (workspace_id, stock_movement_id)
    WHERE stock_movement_id IS NOT NULL;
CREATE UNIQUE INDEX purchase_receipt_reversals_stock_movement_unique_idx
    ON purchase_receipt_reversals (workspace_id, stock_movement_id)
    WHERE stock_movement_id IS NOT NULL;

-- Kabul toleransı %5: net kabul (kabuller eksi ters kayıtlar) sipariş miktarının %105'ini
-- geçemez. Sipariş satırı miktar sütunu farklı adlandırılmış olabileceği için jsonb üzerinden
-- okunur.
CREATE FUNCTION purchase_receipt_lines_check_tolerance() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
DECLARE
    ordered       numeric;
    received      numeric;
    reversed_qty  numeric;
    net_qty       numeric;
BEGIN
    SELECT COALESCE(
               (j->>'quantity')::numeric,
               (j->>'ordered_quantity')::numeric,
               (j->>'ordered_qty')::numeric,
               (j->>'quantity_ordered')::numeric,
               (j->>'qty')::numeric
           )
      INTO ordered
      FROM (
          SELECT to_jsonb(ol) AS j
          FROM purchase_order_lines ol
          WHERE ol.workspace_id = NEW.workspace_id
            AND ol.id = NEW.order_line_id
      ) s;

    IF ordered IS NULL THEN
        RETURN NEW;
    END IF;

    SELECT COALESCE(SUM(quantity), 0)
      INTO received
      FROM purchase_receipt_lines
     WHERE workspace_id = NEW.workspace_id
       AND order_line_id = NEW.order_line_id
       AND deleted_at IS NULL
       AND id <> NEW.id;

    IF NEW.deleted_at IS NULL THEN
        received := received + NEW.quantity;
    END IF;

    SELECT COALESCE(SUM(r.quantity), 0)
      INTO reversed_qty
      FROM purchase_receipt_reversals r
      JOIN purchase_receipt_lines l
        ON l.workspace_id = r.workspace_id
       AND l.id = r.receipt_line_id
     WHERE r.workspace_id = NEW.workspace_id
       AND l.order_line_id = NEW.order_line_id
       AND l.deleted_at IS NULL;

    net_qty := received - reversed_qty;
    IF net_qty > ordered * 1.05 THEN
        RAISE EXCEPTION 'received quantity exceeds order quantity by more than 5%%'
            USING ERRCODE = 'integrity_constraint_violation';
    END IF;
    RETURN NEW;
END
$$;

CREATE TRIGGER check_tolerance
    BEFORE INSERT OR UPDATE OF quantity, order_line_id, workspace_id, deleted_at
    ON purchase_receipt_lines
    FOR EACH ROW EXECUTE FUNCTION purchase_receipt_lines_check_tolerance();

-- Ters kayıt miktarı, kabul satırı miktarını geçemez.
CREATE FUNCTION purchase_receipt_reversals_check_quantity() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
DECLARE
    line_qty numeric;
    prior    numeric;
BEGIN
    SELECT l.quantity
      INTO line_qty
      FROM purchase_receipt_lines l
     WHERE l.workspace_id = NEW.workspace_id
       AND l.id = NEW.receipt_line_id;

    IF line_qty IS NULL THEN
        RETURN NEW;
    END IF;

    SELECT COALESCE(SUM(quantity), 0)
      INTO prior
      FROM purchase_receipt_reversals
     WHERE workspace_id = NEW.workspace_id
       AND receipt_line_id = NEW.receipt_line_id
       AND id <> NEW.id;

    IF prior + NEW.quantity > line_qty THEN
        RAISE EXCEPTION 'reversal quantity exceeds receipt line quantity'
            USING ERRCODE = 'integrity_constraint_violation';
    END IF;
    RETURN NEW;
END
$$;

CREATE TRIGGER check_quantity
    BEFORE INSERT OR UPDATE OF quantity, receipt_line_id, workspace_id
    ON purchase_receipt_reversals
    FOR EACH ROW EXECUTE FUNCTION purchase_receipt_reversals_check_quantity();

SELECT secure_workspace_table(t) FROM unnest(ARRAY[
    'purchase_receipts', 'purchase_receipt_lines']) t;
-- Ters kayıtlar yalnız eklenir.
SELECT secure_workspace_table('purchase_receipt_reversals', 'append', 'SELECT, INSERT');

RESET ROLE;

