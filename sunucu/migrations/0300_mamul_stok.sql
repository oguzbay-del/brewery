-- Mamul stok (0300): ambalaj satırlarından mamul lotları, yalnız eklenen hareket defteri ve
-- lot durumu (karantina, satılabilir, bloke, imha). Tüm tablolar çalışma alanına aittir ve
-- RLS altındadır. Lot miktarı önbellektir; yalnız hareket defterine ekleme tetikleyicisiyle
-- değişir.
SET LOCAL ROLE app_owner;

-- finished_goods_lots ----------------------------------------------------------------------
-- Bir ambalaj satırından üretilen mamul lotu. `quantity` paket adedidir ve hareket defteriyle
-- güncellenir. `expires_on` FEFO sıralaması için, `status` kalite/bloke durumu içindir.
CREATE TABLE finished_goods_lots (
    id                    uuid PRIMARY KEY,
    workspace_id          uuid NOT NULL REFERENCES workspaces (id) ON DELETE CASCADE,
    packaging_run_line_id uuid NOT NULL,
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
        -- Cascade yok: lotu olan parti kalıcı silinmez (izlenebilirlik); çalışma alanı silinince
        -- lot da aynı işlemde gider.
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

-- `quantity` sıfır doğar ve yalnız hareket tetikleyicisiyle değişir (derinlik >= 2).
CREATE FUNCTION finished_goods_lots_guard_quantity() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
    IF (TG_OP = 'INSERT' AND NEW.quantity <> 0)
       OR (TG_OP = 'UPDATE' AND NEW.quantity IS DISTINCT FROM OLD.quantity
           AND pg_trigger_depth() < 2) THEN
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
-- satış ya da sayım belgesine bağlanmak içindir (yabancı anahtar sonraki göçlerde eklenir).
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
    CHECK ((reference_kind IS NULL) = (reference_id IS NULL)),
    -- Sevk hareketi bir belgeye bağlıdır.
    CHECK (kind <> 'ship' OR reference_id IS NOT NULL)
);
CREATE INDEX finished_goods_movements_lot_idx
    ON finished_goods_movements (workspace_id, lot_id, occurred_at);
CREATE INDEX finished_goods_movements_reference_idx
    ON finished_goods_movements (workspace_id, reference_kind, reference_id)
    WHERE reference_id IS NOT NULL;

-- Aynı yük satırı bir lotu bir kez düşer.
CREATE UNIQUE INDEX finished_goods_movements_ship_idx
    ON finished_goods_movements (workspace_id, reference_kind, reference_id, lot_id)
    WHERE kind = 'ship';

CREATE FUNCTION finished_goods_movements_apply() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
    -- Yalnız satılabilir lot sevk edilir.
    IF NEW.kind = 'ship' AND NOT EXISTS (
        SELECT 1 FROM finished_goods_lots
         WHERE workspace_id = NEW.workspace_id AND id = NEW.lot_id AND status = 'sellable'
           FOR NO KEY UPDATE) THEN
        RAISE EXCEPTION 'only a sellable lot can ship'
            USING ERRCODE = 'integrity_constraint_violation';
    END IF;
    UPDATE finished_goods_lots
       SET quantity = quantity + NEW.quantity
     WHERE workspace_id = NEW.workspace_id AND id = NEW.lot_id;
    RETURN NULL;
END
$$;
CREATE TRIGGER apply AFTER INSERT ON finished_goods_movements
    FOR EACH ROW EXECUTE FUNCTION finished_goods_movements_apply();

-- Kalite kararı sonradan "beklet" ya da "red" olursa satıştaki lotlar aynı işlemde bloke olur.
CREATE FUNCTION releases_block_finished_lots() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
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
CREATE TRIGGER block_finished_lots AFTER INSERT ON releases
    FOR EACH ROW WHEN (NEW.decision <> 'released')
    EXECUTE FUNCTION releases_block_finished_lots();

-- Lot silinmez: silme, yalnız eklenen defteri de silerdi.
SELECT secure_workspace_table('finished_goods_lots', 'standard', 'SELECT, INSERT, UPDATE');
SELECT secure_workspace_table('finished_goods_movements', 'append', 'SELECT, INSERT');

RESET ROLE;
