-- Mamul stok (0300): ambalaj satırlarından mamul lotları, yalnız eklenen hareket defteri ve
-- lot durumu (karantina, satılabilir, bloke, imha). Tüm tablolar çalışma alanına aittir ve
-- RLS altındadır. Lot miktarı önbellektir; yalnız hareket defterine ekleme tetikleyicisiyle
-- değişir.
SET LOCAL ROLE app_owner;

-- finished_goods_lots ----------------------------------------------------------------------
-- Bir ambalaj satırından üretilen mamul lotu. `quantity` paket adedidir ve hareket defteriyle
-- güncellenir. `expires_on` FEFO sıralaması için, `status` kalite/bloke durumu içindir.
-- `packaging_run_line_id` elle girişte ve açılış stokunda boştur. Ambalaj satırı ya da partisi
-- kalıcı silinirken lot ve defteri silinmez: yabancı anahtar silmeyi reddeder (çalışma alanı
-- silme zinciri hariç, orada hepsi birlikte silinir).
CREATE TABLE finished_goods_lots (
    id                    uuid PRIMARY KEY,
    workspace_id          uuid NOT NULL REFERENCES workspaces (id) ON DELETE CASCADE,
    packaging_run_line_id uuid,
    finished_product_id   uuid,
    lot_code              text NOT NULL CHECK (char_length(lot_code) BETWEEN 1 AND 100),
    packaged_at           timestamptz NOT NULL DEFAULT now(),
    expires_on            date,
    warehouse_id          uuid,
    quantity              integer NOT NULL DEFAULT 0 CHECK (quantity >= 0),
    status                text NOT NULL DEFAULT 'quarantine'
                          CHECK (status IN ('quarantine', 'sellable', 'blocked', 'destroyed')),
    notes                 text,
    created_at            timestamptz NOT NULL DEFAULT now(),
    updated_at            timestamptz NOT NULL DEFAULT now(),
    deleted_at            timestamptz,
    version               bigint NOT NULL DEFAULT 1,
    created_by            uuid REFERENCES users (id),
    updated_by            uuid REFERENCES users (id),
    UNIQUE (workspace_id, id),
    UNIQUE (workspace_id, packaging_run_line_id),
    FOREIGN KEY (workspace_id, packaging_run_line_id)
        REFERENCES packaging_run_lines (workspace_id, id),
    FOREIGN KEY (workspace_id, finished_product_id)
        REFERENCES finished_products (workspace_id, id) ON DELETE SET NULL (finished_product_id),
    FOREIGN KEY (workspace_id, warehouse_id)
        REFERENCES warehouses (workspace_id, id) ON DELETE SET NULL (warehouse_id)
);
CREATE INDEX finished_goods_lots_lot_code_idx
    ON finished_goods_lots (workspace_id, lot_code) WHERE deleted_at IS NULL;
CREATE INDEX finished_goods_lots_fefo_idx
    ON finished_goods_lots (workspace_id, finished_product_id, expires_on)
    WHERE deleted_at IS NULL AND status = 'sellable' AND quantity > 0;
CREATE INDEX finished_goods_lots_warehouse_idx
    ON finished_goods_lots (workspace_id, warehouse_id) WHERE deleted_at IS NULL;
CREATE INDEX finished_goods_lots_status_idx
    ON finished_goods_lots (workspace_id, status) WHERE deleted_at IS NULL;

-- `quantity` yalnız hareket tetikleyicisiyle değişir (iç içe tetikleyici derinliği >= 2).
-- Yeni lot sıfır miktarla açılır; ilk miktar da deftere `produce` hareketi olarak yazılır.
CREATE FUNCTION finished_goods_lots_guard_quantity() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
    IF TG_OP = 'INSERT' THEN
        IF NEW.quantity <> 0 THEN
            RAISE EXCEPTION 'a finished goods lot starts empty; insert a finished_goods_movements row'
                USING ERRCODE = 'integrity_constraint_violation';
        END IF;
        RETURN NEW;
    END IF;
    IF NEW.quantity IS DISTINCT FROM OLD.quantity AND pg_trigger_depth() < 2 THEN
        RAISE EXCEPTION 'finished_goods_lots.quantity changes only through finished_goods_movements'
            USING ERRCODE = 'integrity_constraint_violation';
    END IF;
    RETURN NEW;
END
$$;
CREATE TRIGGER a_guard_quantity BEFORE INSERT OR UPDATE ON finished_goods_lots
    FOR EACH ROW EXECUTE FUNCTION finished_goods_lots_guard_quantity();

-- finished_goods_movements -----------------------------------------------------------------
-- Yalnız eklenen mamul hareket defteri. Miktar işaretlidir: üretim/iade +, sevkiyat/imha -,
-- düzeltme ve sayım farkı işaretli olabilir. `reference_kind` ve `reference_id` sevkiyat,
-- satış ya da sayım belgesine bağlanmak içindir. Araca yükleme çıkışı yükleme satırına bağlanır
-- (`reference_kind = 'shipment_load_line'`); aynı satır aynı lottan bir kez düşer.
CREATE TABLE finished_goods_movements (
    id             uuid PRIMARY KEY,
    workspace_id   uuid NOT NULL REFERENCES workspaces (id) ON DELETE CASCADE,
    lot_id         uuid NOT NULL,
    kind           text NOT NULL CHECK (kind IN (
                       'produce', 'ship', 'return', 'adjust', 'count', 'destroy')),
    quantity       integer NOT NULL,
    occurred_at    timestamptz NOT NULL DEFAULT now(),
    reason         text,
    reference_kind text CHECK (char_length(reference_kind) BETWEEN 1 AND 40),
    reference_id   uuid,
    created_at     timestamptz NOT NULL DEFAULT now(),
    created_by     uuid REFERENCES users (id),
    FOREIGN KEY (workspace_id, lot_id)
        REFERENCES finished_goods_lots (workspace_id, id) ON DELETE CASCADE,
    CHECK (kind NOT IN ('produce', 'return') OR quantity > 0),
    CHECK (kind NOT IN ('ship', 'destroy') OR quantity < 0),
    CHECK (kind NOT IN ('adjust', 'count') OR quantity <> 0),
    CHECK ((reference_kind IS NULL) = (reference_id IS NULL))
);
CREATE INDEX finished_goods_movements_lot_idx
    ON finished_goods_movements (workspace_id, lot_id, occurred_at);
CREATE INDEX finished_goods_movements_reference_idx
    ON finished_goods_movements (workspace_id, reference_kind, reference_id)
    WHERE reference_id IS NOT NULL;
CREATE UNIQUE INDEX finished_goods_movements_ship_once_idx
    ON finished_goods_movements (workspace_id, reference_id, lot_id)
    WHERE kind = 'ship' AND reference_kind = 'shipment_load_line';

-- Lot satırı güncellemeyle kilitlenir; durum kilitten sonra okunur. Bu yüzden eşzamanlı bir
-- bloke işleminden sonra sevk çıkışı yazılamaz.
CREATE FUNCTION finished_goods_movements_apply() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
DECLARE
    lot_status text;
BEGIN
    UPDATE finished_goods_lots
       SET quantity = quantity + NEW.quantity
     WHERE workspace_id = NEW.workspace_id AND id = NEW.lot_id
    RETURNING status INTO lot_status;
    IF NEW.kind = 'ship' AND lot_status IS DISTINCT FROM 'sellable' THEN
        RAISE EXCEPTION 'only a sellable finished goods lot can be shipped'
            USING ERRCODE = 'integrity_constraint_violation';
    END IF;
    RETURN NULL;
END
$$;
CREATE TRIGGER apply AFTER INSERT ON finished_goods_movements
    FOR EACH ROW EXECUTE FUNCTION finished_goods_movements_apply();

-- Lot kalıcı silinmez: silme hakkı, zincirleme silmeyle hareket defterini de silerdi.
SELECT secure_workspace_table('finished_goods_lots', 'standard', 'SELECT, INSERT, UPDATE');
SELECT secure_workspace_table('finished_goods_movements', 'append', 'SELECT, INSERT');

RESET ROLE;
