-- Paketleme ve mamul lot (0305).
-- Ürün kataloğu 0295'te kuruldu (bira x ambalaj, barkod, raf ömrü, depozito); bu göç eksik
-- alanları (hacim, vergi grubu) ekler, paketleme iş emirlerini ve gerekli ambalaj malzeme
-- listesini açar, mevcut ambalaj kaydını (0014 `packaging_runs` / `packaging_run_lines`) iş
-- emrine ve mamul lotuna (0300 `finished_goods_lots`) bağlar ve fıçı okutma bağlantısını kurar.
-- Yeni bir dolum ekranı açılmaz: dolum kaydı mevcut ambalaj kaydudur, mamul lot ondan oluşur.
-- Sayıları hesap motoru üretir, burada yalnız saklama biçimi tanımlanır. Hatalı dolum
-- silinmez, ters kayıtla düzeltilir; ambalaj malzemesi ve depozito yalnız hareketle değişir.
SET LOCAL ROLE app_owner;

-- finished_products: hacim ve vergi grubu --------------------------------------------------
-- Vergi grubu bir etikettir; oranlar vergi tablolarında (0015) tutulur, ürüne kopyalanmaz.
ALTER TABLE finished_products
    ADD COLUMN volume_l  double precision CHECK (volume_l > 0),
    ADD COLUMN tax_group text CHECK (char_length(tax_group) <= 40);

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

-- Mevcut ambalaj kaydının bağı ----------------------------------------------------------------
-- Dolum kaydı 0014'ten beri var; mamul lot 0300'de `packaging_run_line_id` ile bu kayda
-- bağlanır (lot başına bir satır). Bu göç iki yönlü bağı iş emriyle kurar: ambalaj çalışması
-- hangi iş emrini uyguladı ve hangi üründen doldu.
ALTER TABLE packaging_runs
    ADD COLUMN work_order_id uuid;
ALTER TABLE packaging_runs
    ADD CONSTRAINT packaging_runs_work_order_fk
    FOREIGN KEY (workspace_id, work_order_id)
    REFERENCES packaging_work_orders (workspace_id, id) ON DELETE SET NULL (work_order_id);
CREATE INDEX packaging_runs_work_order_idx
    ON packaging_runs (workspace_id, work_order_id) WHERE work_order_id IS NOT NULL;

ALTER TABLE packaging_run_lines
    ADD COLUMN finished_product_id uuid,
    ADD COLUMN work_order_id       uuid;
ALTER TABLE packaging_run_lines
    ADD CONSTRAINT packaging_run_lines_finished_product_fk
    FOREIGN KEY (workspace_id, finished_product_id)
    REFERENCES finished_products (workspace_id, id) ON DELETE SET NULL (finished_product_id),
    ADD CONSTRAINT packaging_run_lines_work_order_fk
    FOREIGN KEY (workspace_id, work_order_id)
    REFERENCES packaging_work_orders (workspace_id, id) ON DELETE SET NULL (work_order_id);
CREATE INDEX packaging_run_lines_product_idx
    ON packaging_run_lines (workspace_id, finished_product_id)
    WHERE finished_product_id IS NOT NULL;
CREATE INDEX packaging_run_lines_work_order_idx
    ON packaging_run_lines (workspace_id, work_order_id) WHERE work_order_id IS NOT NULL;

-- Mamul lot iş emirden de izlenebilir (doğrudan açılmış lotlar için).
ALTER TABLE finished_goods_lots
    ADD COLUMN work_order_id uuid;
ALTER TABLE finished_goods_lots
    ADD CONSTRAINT finished_goods_lots_work_order_fk
    FOREIGN KEY (workspace_id, work_order_id)
    REFERENCES packaging_work_orders (workspace_id, id) ON DELETE SET NULL (work_order_id);
CREATE INDEX finished_goods_lots_work_order_idx
    ON finished_goods_lots (workspace_id, work_order_id) WHERE work_order_id IS NOT NULL;

-- container_lot_links -----------------------------------------------------------------------
-- Fıçı dolumunda her fıçı okutulur ve mamul lota bağlanır. Bağlantı yalnız eklenir: yanlış
-- okutma silinmez, `kind = 'reverse'` ve `reverses_id` ile ters kayıt yazılır. Fıçı, okutmadaki
-- kodla (QR veya barkod) ve fıçı kaydının kimliğiyle tutulur.
CREATE TABLE container_lot_links (
    id                    uuid PRIMARY KEY,
    workspace_id          uuid NOT NULL REFERENCES workspaces (id) ON DELETE CASCADE,
    finished_goods_lot_id uuid NOT NULL,
    container_id          uuid,
    scan_code             text NOT NULL CHECK (char_length(scan_code) BETWEEN 1 AND 100),
    kind                  text NOT NULL DEFAULT 'fill' CHECK (kind IN ('fill', 'reverse')),
    reverses_id           uuid,
    notes                 text,
    created_at            timestamptz NOT NULL DEFAULT now(),
    created_by            uuid REFERENCES users (id),
    UNIQUE (workspace_id, id),
    FOREIGN KEY (workspace_id, finished_goods_lot_id)
        REFERENCES finished_goods_lots (workspace_id, id) ON DELETE CASCADE,
    FOREIGN KEY (workspace_id, reverses_id)
        REFERENCES container_lot_links (workspace_id, id),
    -- Ters kayıt yalnız bir önceki kaydı gösterir; dolum kaydı göstermez.
    CHECK ((kind = 'fill') = (reverses_id IS NULL))
);
CREATE UNIQUE INDEX container_lot_links_fill_idx
    ON container_lot_links (workspace_id, finished_goods_lot_id, scan_code)
    WHERE kind = 'fill';
CREATE INDEX container_lot_links_scan_code_idx
    ON container_lot_links (workspace_id, scan_code, created_at);
CREATE INDEX container_lot_links_lot_idx
    ON container_lot_links (workspace_id, finished_goods_lot_id, created_at);

SELECT secure_workspace_table(t) FROM unnest(ARRAY[
    'packaging_work_orders', 'packaging_work_order_materials']) t;
-- Okutma bağlantıları yalnız eklenir (düzeltme ters kayıttır).
SELECT secure_workspace_table('container_lot_links', 'append', 'SELECT, INSERT');

RESET ROLE;
