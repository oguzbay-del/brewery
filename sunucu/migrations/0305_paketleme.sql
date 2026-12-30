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
    -- Ambalaj satırı ve mamul lotu, iş emrinin ürünüyle aynı ürünü göstermek zorundadır.
    UNIQUE (workspace_id, id, finished_product_id),
    CHECK (completed_at IS NULL OR started_at IS NULL OR completed_at >= started_at),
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

-- İptal edilmiş veya kapanmış bir iş emri açık duruma dönmez; kaynağı, ürünü ve gerçekleşen
-- değerleri de artık değişmez (izlenebilirlik ve hacim mutabakatı).
CREATE FUNCTION packaging_work_orders_guard_status() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
    IF OLD.status NOT IN ('done', 'cancelled') THEN
        RETURN NEW;
    END IF;
    IF NEW.status <> OLD.status THEN
        RAISE EXCEPTION 'a done or cancelled packaging work order does not change status'
            USING ERRCODE = 'integrity_constraint_violation';
    END IF;
    IF (NEW.batch_id, NEW.source_vessel_id, NEW.finished_product_id, NEW.actual_quantity,
        NEW.actual_volume_l, NEW.loss_l, NEW.started_at, NEW.completed_at)
       IS DISTINCT FROM
       (OLD.batch_id, OLD.source_vessel_id, OLD.finished_product_id, OLD.actual_quantity,
        OLD.actual_volume_l, OLD.loss_l, OLD.started_at, OLD.completed_at) THEN
        RAISE EXCEPTION 'a done or cancelled packaging work order keeps its source and results'
            USING ERRCODE = 'integrity_constraint_violation';
    END IF;
    RETURN NEW;
END
$$;
CREATE TRIGGER a_guard_status BEFORE UPDATE ON packaging_work_orders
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
    REFERENCES packaging_work_orders (workspace_id, id) ON DELETE SET NULL (work_order_id),
    -- Satırın ürünü, iş emrinin ürünüdür (biri boşsa denetlenmez).
    ADD CONSTRAINT packaging_run_lines_work_order_product_fk
    FOREIGN KEY (workspace_id, work_order_id, finished_product_id)
    REFERENCES packaging_work_orders (workspace_id, id, finished_product_id)
    ON DELETE SET NULL (work_order_id);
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
    REFERENCES packaging_work_orders (workspace_id, id) ON DELETE SET NULL (work_order_id),
    ADD CONSTRAINT finished_goods_lots_work_order_product_fk
    FOREIGN KEY (workspace_id, work_order_id, finished_product_id)
    REFERENCES packaging_work_orders (workspace_id, id, finished_product_id)
    ON DELETE SET NULL (work_order_id);
CREATE INDEX finished_goods_lots_work_order_idx
    ON finished_goods_lots (workspace_id, work_order_id) WHERE work_order_id IS NOT NULL;

-- container_lot_links -----------------------------------------------------------------------
-- Fıçı dolumunda her fıçı okutulur ve mamul lota bağlanır. Bağlantı yalnız eklenir: yanlış
-- okutma silinmez, `kind = 'reverse'` ve `reverses_id` ile ters kayıt yazılır; ters kayıttan
-- sonra aynı fıçı yeniden okutulabilir. `scan_code` etikette okunan seri no veya barkoddur;
-- gizli QR belirteci buraya yazılmaz (0250 yalnız özetini saklar).
-- Fıçısı bağlı bir lot ve lota bağlı bir fıçı kalıcı silinmez (NO ACTION).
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
        REFERENCES finished_goods_lots (workspace_id, id),
    FOREIGN KEY (workspace_id, container_id) REFERENCES container (workspace_id, id),
    FOREIGN KEY (workspace_id, reverses_id)
        REFERENCES container_lot_links (workspace_id, id),
    -- Ters kayıt yalnız bir önceki kaydı gösterir; dolum kaydı göstermez.
    CHECK ((kind = 'fill') = (reverses_id IS NULL))
);
-- Bir okutma en fazla bir kez geri alınır.
CREATE UNIQUE INDEX container_lot_links_reverses_idx
    ON container_lot_links (workspace_id, reverses_id) WHERE reverses_id IS NOT NULL;
CREATE INDEX container_lot_links_container_idx
    ON container_lot_links (workspace_id, container_id, created_at)
    WHERE container_id IS NOT NULL;
CREATE INDEX container_lot_links_scan_code_idx
    ON container_lot_links (workspace_id, scan_code, created_at);
CREATE INDEX container_lot_links_lot_idx
    ON container_lot_links (workspace_id, finished_goods_lot_id, created_at);

-- Okutma denetimi. Lot satırı kilitlenir: aynı lota eş zamanlı iki okutma sıraya girer, aynı
-- fıçı lota iki kez bağlanmaz. Kayıp, hurda, bakımda veya kullanım dışı fıçıya dolum yapılamaz.
CREATE FUNCTION container_lot_links_check() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
DECLARE
    lot      record;
    keg      record;
    original record;
BEGIN
    SELECT l.status, l.deleted_at INTO lot
      FROM finished_goods_lots l
     WHERE l.workspace_id = NEW.workspace_id AND l.id = NEW.finished_goods_lot_id
       FOR NO KEY UPDATE;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'the finished goods lot does not exist'
            USING ERRCODE = 'foreign_key_violation';
    END IF;

    IF NEW.kind = 'reverse' THEN
        SELECT o.kind, o.finished_goods_lot_id, o.container_id, o.scan_code INTO original
          FROM container_lot_links o
         WHERE o.workspace_id = NEW.workspace_id AND o.id = NEW.reverses_id;
        IF NOT FOUND THEN
            RAISE EXCEPTION 'the reversed scan does not exist'
                USING ERRCODE = 'foreign_key_violation';
        END IF;
        IF original.kind <> 'fill'
           OR (original.finished_goods_lot_id, original.container_id, original.scan_code)
              IS DISTINCT FROM (NEW.finished_goods_lot_id, NEW.container_id, NEW.scan_code) THEN
            RAISE EXCEPTION 'a reverse row repeats the lot, container and code of a fill row'
                USING ERRCODE = 'integrity_constraint_violation';
        END IF;
        RETURN NEW;
    END IF;

    IF lot.deleted_at IS NOT NULL OR lot.status = 'destroyed' THEN
        RAISE EXCEPTION 'a deleted or destroyed lot takes no container'
            USING ERRCODE = 'integrity_constraint_violation';
    END IF;
    IF NEW.container_id IS NOT NULL THEN
        SELECT c.status, c.deleted_at INTO keg
          FROM container c
         WHERE c.workspace_id = NEW.workspace_id AND c.id = NEW.container_id
           FOR NO KEY UPDATE;
        IF NOT FOUND THEN
            RAISE EXCEPTION 'the container does not exist'
                USING ERRCODE = 'foreign_key_violation';
        END IF;
        IF keg.deleted_at IS NOT NULL
           OR keg.status IN ('lost', 'scrapped', 'retired', 'maintenance') THEN
            RAISE EXCEPTION 'a lost, scrapped, retired or maintenance container cannot be filled'
                USING ERRCODE = 'integrity_constraint_violation';
        END IF;
    END IF;
    IF EXISTS (
        SELECT 1 FROM container_lot_links f
         WHERE f.workspace_id = NEW.workspace_id
           AND f.finished_goods_lot_id = NEW.finished_goods_lot_id
           AND f.kind = 'fill'
           AND (f.scan_code = NEW.scan_code OR f.container_id = NEW.container_id)
           AND NOT EXISTS (
               SELECT 1 FROM container_lot_links r
                WHERE r.workspace_id = f.workspace_id AND r.reverses_id = f.id)) THEN
        RAISE EXCEPTION 'the container is already linked to this lot'
            USING ERRCODE = 'unique_violation';
    END IF;
    RETURN NEW;
END
$$;
CREATE TRIGGER a_check BEFORE INSERT ON container_lot_links
    FOR EACH ROW EXECUTE FUNCTION container_lot_links_check();
REVOKE ALL ON FUNCTION packaging_work_orders_guard_status(), container_lot_links_check()
    FROM PUBLIC;

-- İş emri silinmez, iptal edilir; bu yüzden DELETE hakkı verilmez.
SELECT secure_workspace_table(t, 'standard', 'SELECT, INSERT, UPDATE') FROM unnest(ARRAY[
    'packaging_work_orders', 'packaging_work_order_materials']) t;
-- Okutma bağlantıları yalnız eklenir (düzeltme ters kayıttır).
SELECT secure_workspace_table('container_lot_links', 'append', 'SELECT, INSERT');

RESET ROLE;
