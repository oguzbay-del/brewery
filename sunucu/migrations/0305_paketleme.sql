-- Paketleme iş emri (0305).
-- İş emri: ürün, planlanan adet, kaynak parti ve tank, gerekli ambalaj malzemesi. Dolum kaydı
-- mevcut ambalaj kaydıdır (0014); mamul lot (0300) ondan oluşur ve iş emrini gösterebilir. Fıçı
-- bağlantısı mevcut dolum akışındadır (0250). Malzeme stoktan yalnız hareketle düşülür.
SET LOCAL ROLE app_owner;

-- packaging_work_orders ---------------------------------------------------------------------
-- Paketleme iş emri: kaynak tank, kaynak parti, ürün, planlanan adet ve tarih. Gerçek adet,
-- hacim ve fire dolum bitince yazılır; fire, tanktaki hacimle mutabakat içindir.
CREATE TABLE packaging_work_orders (
    id                  uuid PRIMARY KEY,
    workspace_id        uuid NOT NULL REFERENCES workspaces (id) ON DELETE CASCADE,
    code                text NOT NULL CHECK (char_length(code) BETWEEN 1 AND 100),
    batch_id            uuid,
    source_vessel_id    uuid,
    finished_product_id uuid NOT NULL,
    planned_quantity    integer NOT NULL CHECK (planned_quantity > 0),
    planned_volume_l    double precision CHECK (planned_volume_l > 0),
    planned_on          date,
    status              text NOT NULL DEFAULT 'open' CHECK (status IN (
                            'open', 'in_progress', 'done', 'cancelled')),
    -- Gerçekleşen değerler iş emri kapandığında yazılır; silinmez, düzeltme yeni satırdır.
    actual_quantity     integer CHECK (actual_quantity >= 0),
    actual_volume_l     double precision CHECK (actual_volume_l >= 0),
    loss_l              double precision CHECK (loss_l >= 0),
    started_at          timestamptz,
    completed_at        timestamptz,
    notes               text,
    created_at          timestamptz NOT NULL DEFAULT now(),
    updated_at          timestamptz NOT NULL DEFAULT now(),
    deleted_at          timestamptz,
    version             bigint NOT NULL DEFAULT 1,
    created_by          uuid REFERENCES users (id),
    updated_by          uuid REFERENCES users (id),
    UNIQUE (workspace_id, id),
    -- Kapanmış bir iş emri gerçek adet ve bitiş zamanı olmadan kapanmaz.
    CHECK (status <> 'done' OR (actual_quantity IS NOT NULL AND completed_at IS NOT NULL)),
    CHECK (status <> 'in_progress' OR started_at IS NOT NULL),
    FOREIGN KEY (workspace_id, batch_id) REFERENCES batches (workspace_id, id),
    FOREIGN KEY (workspace_id, source_vessel_id) REFERENCES vessels (workspace_id, id),
    FOREIGN KEY (workspace_id, finished_product_id)
        REFERENCES finished_products (workspace_id, id)
);
CREATE UNIQUE INDEX packaging_work_orders_code_idx
    ON packaging_work_orders (workspace_id, lower(code)) WHERE deleted_at IS NULL;
CREATE INDEX packaging_work_orders_status_idx
    ON packaging_work_orders (workspace_id, status) WHERE deleted_at IS NULL;
CREATE INDEX packaging_work_orders_planned_on_idx
    ON packaging_work_orders (workspace_id, planned_on) WHERE deleted_at IS NULL;
CREATE INDEX packaging_work_orders_batch_idx
    ON packaging_work_orders (workspace_id, batch_id) WHERE batch_id IS NOT NULL;
CREATE INDEX packaging_work_orders_vessel_idx
    ON packaging_work_orders (workspace_id, source_vessel_id)
    WHERE source_vessel_id IS NOT NULL;
CREATE INDEX packaging_work_orders_product_idx
    ON packaging_work_orders (workspace_id, finished_product_id);

-- İptal edilmiş veya kapanmış bir iş emri açık duruma dönmez.
CREATE FUNCTION packaging_work_orders_guard_status() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
    IF NEW.status = OLD.status THEN
        RETURN NEW;
    END IF;
    IF OLD.status IN ('done', 'cancelled') THEN
        RAISE EXCEPTION 'a done or cancelled packaging work order does not change status'
            USING ERRCODE = 'integrity_constraint_violation';
    END IF;
    RETURN NEW;
END
$$;
CREATE TRIGGER a_guard_status BEFORE UPDATE OF status ON packaging_work_orders
    FOR EACH ROW EXECUTE FUNCTION packaging_work_orders_guard_status();

-- packaging_work_order_materials -----------------------------------------------------------
-- İş emrinin gerekli ambalaj malzemesi (kalem kartı 0295). Malzeme mevcut stoktan düşülür;
-- düşüm stok defterine (0010 `stock_movements`) yazılır, bu tablo yalnız gereksinimi tutar.
CREATE TABLE packaging_work_order_materials (
    id                  uuid PRIMARY KEY,
    workspace_id        uuid NOT NULL REFERENCES workspaces (id) ON DELETE CASCADE,
    work_order_id       uuid NOT NULL,
    purchase_item_id    uuid NOT NULL,
    quantity            numeric(19,4) NOT NULL CHECK (quantity > 0),
    unit                text NOT NULL CHECK (char_length(unit) BETWEEN 1 AND 20),
    -- Stoktan gerçekten düşülen miktar; düşülmediyse boş kalır.
    consumed_quantity   numeric(19,4) CHECK (consumed_quantity >= 0),
    notes               text,
    created_at          timestamptz NOT NULL DEFAULT now(),
    updated_at          timestamptz NOT NULL DEFAULT now(),
    deleted_at          timestamptz,
    version             bigint NOT NULL DEFAULT 1,
    created_by          uuid REFERENCES users (id),
    updated_by          uuid REFERENCES users (id),
    UNIQUE (workspace_id, id),
    FOREIGN KEY (workspace_id, work_order_id)
        REFERENCES packaging_work_orders (workspace_id, id) ON DELETE CASCADE,
    FOREIGN KEY (workspace_id, purchase_item_id)
        REFERENCES purchase_items (workspace_id, id)
);
CREATE UNIQUE INDEX packaging_work_order_materials_item_idx
    ON packaging_work_order_materials (workspace_id, work_order_id, purchase_item_id)
    WHERE deleted_at IS NULL;
CREATE INDEX packaging_work_order_materials_purchase_item_idx
    ON packaging_work_order_materials (workspace_id, purchase_item_id);

-- Mamul lot iş emrini gösterebilir ---------------------------------------------------------
ALTER TABLE finished_goods_lots
    ADD COLUMN work_order_id uuid;
ALTER TABLE finished_goods_lots
    ADD CONSTRAINT finished_goods_lots_work_order_fk
    FOREIGN KEY (workspace_id, work_order_id)
    REFERENCES packaging_work_orders (workspace_id, id) ON DELETE SET NULL (work_order_id);
CREATE INDEX finished_goods_lots_work_order_idx
    ON finished_goods_lots (workspace_id, work_order_id) WHERE work_order_id IS NOT NULL;

SELECT secure_workspace_table(t, 'standard', 'SELECT, INSERT, UPDATE') FROM unnest(ARRAY[
    'packaging_work_orders', 'packaging_work_order_materials']) t;

RESET ROLE;
