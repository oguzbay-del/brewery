-- Satın alma ve satış-dağıtım modülleri: sevkiyat ve teslimat (0302).
-- Sefer, duraklar, yükleme satırları, teslimatlar (alıcı adı, imza dosyası ve fotoğraf
-- referansları) ve nakit kayıtları. Her tablo çalışma alanına aittir, `secure_workspace_table`
-- ile RLS alır ve çalışma alanı sınırını composite yabancı anahtarlar korur (adr/0007 › 2.5).
-- Kabul ölçütü: yüklenen = teslim + dönen. `loaded_balance` tetikleyicileri teslim edilen ile
-- geri alınan toplamın yüklemeyi aşmasını, `check_close` farkı açıklanmamış seferin kapanmasını
-- engeller. Durak, teslimat ve nakit satırı aynı sefere ait olmalıdır; bunu seferi de içeren
-- composite yabancı anahtarlar zorlar.
-- Dosya referansları (`files`) yabancı anahtar taşımaz: dosya kaydı bir temizlik işi silebilir
-- ve adr/0007, bir işin sildiği kayda NO ACTION yabancı anahtar konmasını yasaklar; bağlantıyı
-- uygulama denetler.
SET LOCAL ROLE app_owner;

-- vehicles -----------------------------------------------------------------------------------
-- Sefer aracı. Plaka çalışma alanında tekildir; araç pasife çekilebilir, silinmez.
CREATE TABLE vehicles (
    id             uuid PRIMARY KEY,
    workspace_id   uuid NOT NULL REFERENCES workspaces (id) ON DELETE CASCADE,
    plate          text NOT NULL CHECK (char_length(plate) BETWEEN 1 AND 20),
    name           text NOT NULL DEFAULT '' CHECK (char_length(name) <= 200),
    kind           text NOT NULL DEFAULT 'van' CHECK (kind IN (
        'van', 'box_truck', 'refrigerated_truck', 'keg_truck', 'other')),
    -- Araçta taşınabilen birim sayısı (fıçı, kasa, bidon); bilinmiyorsa boş.
    capacity_units integer CHECK (capacity_units >= 0),
    driver_name    text CHECK (char_length(driver_name) <= 200),
    driver_phone   text CHECK (char_length(driver_phone) <= 40),
    active         boolean NOT NULL DEFAULT true,
    notes          text,
    created_at     timestamptz NOT NULL DEFAULT now(),
    updated_at     timestamptz NOT NULL DEFAULT now(),
    deleted_at     timestamptz,
    version        bigint NOT NULL DEFAULT 1,
    created_by     uuid REFERENCES users (id),
    updated_by     uuid REFERENCES users (id),
    UNIQUE (workspace_id, id)
);
CREATE UNIQUE INDEX vehicles_plate_idx ON vehicles (workspace_id, lower(plate))
    WHERE deleted_at IS NULL;
CREATE INDEX vehicles_active_idx ON vehicles (workspace_id, active) WHERE deleted_at IS NULL;

-- shipments -----------------------------------------------------------------------------------
-- Sefer (SVK-YYYY-NNNNN; sayaç `document_number_counters`, 0295). Araç, çıkış deposu ve şoför
-- sefer başına seçilir; şoför bir kullanıcı hesabıdır, araç bir araç kartıdır.
CREATE TABLE shipments (
    id                   uuid PRIMARY KEY,
    workspace_id         uuid NOT NULL REFERENCES workspaces (id) ON DELETE CASCADE,
    number               text NOT NULL CHECK (number ~ '^SVK-[0-9]{4}-[0-9]{5}$'),
    vehicle_id           uuid,
    warehouse_id         uuid,
    driver_id            uuid REFERENCES users (id),
    status               text NOT NULL DEFAULT 'planned' CHECK (status IN (
        'planned', 'loading', 'in_transit', 'completed', 'cancelled')),
    planned_departure_at timestamptz,
    departed_at          timestamptz,
    completed_at         timestamptz,
    -- Sefer sonu farkı: neden ve onaylayan (check_close).
    variance_reason      text CHECK (char_length(variance_reason) <= 500),
    variance_approved_by uuid REFERENCES users (id),
    variance_approved_at timestamptz,
    notes                text,
    created_at           timestamptz NOT NULL DEFAULT now(),
    updated_at           timestamptz NOT NULL DEFAULT now(),
    deleted_at           timestamptz,
    version              bigint NOT NULL DEFAULT 1,
    created_by           uuid REFERENCES users (id),
    updated_by           uuid REFERENCES users (id),
    UNIQUE (workspace_id, id),
    CHECK (status <> 'completed' OR completed_at IS NOT NULL),
    CHECK ((variance_approved_by IS NULL) = (variance_approved_at IS NULL)),
    FOREIGN KEY (workspace_id, vehicle_id) REFERENCES vehicles (workspace_id, id),
    FOREIGN KEY (workspace_id, warehouse_id) REFERENCES warehouses (workspace_id, id)
);
CREATE UNIQUE INDEX shipments_number_idx ON shipments (workspace_id, number)
    WHERE deleted_at IS NULL;
CREATE INDEX shipments_vehicle_idx ON shipments (workspace_id, vehicle_id)
    WHERE vehicle_id IS NOT NULL;
CREATE INDEX shipments_status_idx ON shipments (workspace_id, planned_departure_at)
    WHERE deleted_at IS NULL;

-- shipment_stops -----------------------------------------------------------------------------
-- Durak sırası sefer içinde tekildir. Adres ve iletişim bilgisi durakta saklanır (müşteri
-- kartından kopya); müşteri kartı sonradan değişse de sefer kaydı bozulmaz.
CREATE TABLE shipment_stops (
    id            uuid PRIMARY KEY,
    workspace_id  uuid NOT NULL REFERENCES workspaces (id) ON DELETE CASCADE,
    shipment_id   uuid NOT NULL,
    seq           integer NOT NULL CHECK (seq >= 1),
    name          text NOT NULL CHECK (char_length(name) BETWEEN 1 AND 200),
    address       text,
    contact_name  text CHECK (char_length(contact_name) <= 200),
    contact_phone text CHECK (char_length(contact_phone) <= 40),
    latitude      double precision CHECK (latitude BETWEEN -90 AND 90),
    longitude     double precision CHECK (longitude BETWEEN -180 AND 180),
    status        text NOT NULL DEFAULT 'pending' CHECK (status IN (
        'pending', 'arrived', 'departed', 'skipped')),
    planned_at    timestamptz,
    arrived_at    timestamptz,
    departed_at   timestamptz,
    notes         text,
    created_at    timestamptz NOT NULL DEFAULT now(),
    updated_at    timestamptz NOT NULL DEFAULT now(),
    deleted_at    timestamptz,
    version       bigint NOT NULL DEFAULT 1,
    created_by    uuid REFERENCES users (id),
    updated_by    uuid REFERENCES users (id),
    UNIQUE (workspace_id, id),
    UNIQUE (workspace_id, shipment_id, id),
    FOREIGN KEY (workspace_id, shipment_id) REFERENCES shipments (workspace_id, id)
        ON DELETE CASCADE
);
CREATE UNIQUE INDEX shipment_stops_seq_idx ON shipment_stops (workspace_id, shipment_id, seq)
    WHERE deleted_at IS NULL;

-- shipment_load_lines ------------------------------------------------------------------------
-- Araca yüklenen mal: bir durak, bir mamul kartı ve bir miktar. `lot_code` anlık görüntüdür,
-- mamul lot defteri 0300'de tutulur. Siparişe giden mal rezervasyonuna bağlanır (lot ve sipariş
-- satırı oradan bulunur); bir rezervasyon aynı anda tek yükleme satırında olabilir. İki araca
-- bölünen satır için rezervasyon bölünür. Siparişsiz mal (numune) bağ taşımaz.
CREATE TABLE shipment_load_lines (
    id                  uuid PRIMARY KEY,
    workspace_id        uuid NOT NULL REFERENCES workspaces (id) ON DELETE CASCADE,
    shipment_id         uuid NOT NULL,
    stop_id             uuid NOT NULL,
    finished_product_id uuid NOT NULL,
    lot_code            text CHECK (char_length(lot_code) BETWEEN 1 AND 100),
    sales_order_reservation_id uuid,
    quantity            numeric(19,4) NOT NULL CHECK (quantity > 0),
    unit                text NOT NULL DEFAULT 'count'
        CHECK (char_length(unit) BETWEEN 1 AND 20),
    notes               text,
    created_at          timestamptz NOT NULL DEFAULT now(),
    updated_at          timestamptz NOT NULL DEFAULT now(),
    deleted_at          timestamptz,
    version             bigint NOT NULL DEFAULT 1,
    created_by          uuid REFERENCES users (id),
    updated_by          uuid REFERENCES users (id),
    UNIQUE (workspace_id, id),
    FOREIGN KEY (workspace_id, shipment_id) REFERENCES shipments (workspace_id, id)
        ON DELETE CASCADE,
    FOREIGN KEY (workspace_id, shipment_id, stop_id)
        REFERENCES shipment_stops (workspace_id, shipment_id, id) ON DELETE CASCADE,
    FOREIGN KEY (workspace_id, finished_product_id)
        REFERENCES finished_products (workspace_id, id),
    FOREIGN KEY (workspace_id, sales_order_reservation_id)
        REFERENCES sales_order_reservations (workspace_id, id)
);
-- Siparişsiz satır durakta ürün ve lot başına tektir; aynı durakta iki siparişin malı ayrı satırdır.
CREATE UNIQUE INDEX shipment_load_lines_product_idx
    ON shipment_load_lines (workspace_id, stop_id, finished_product_id, coalesce(lot_code, ''))
    WHERE deleted_at IS NULL AND sales_order_reservation_id IS NULL;
CREATE UNIQUE INDEX shipment_load_lines_reservation_idx
    ON shipment_load_lines (workspace_id, sales_order_reservation_id)
    WHERE sales_order_reservation_id IS NOT NULL AND deleted_at IS NULL;
CREATE INDEX shipment_load_lines_shipment_idx ON shipment_load_lines (workspace_id, shipment_id);

-- Yüklenen mal rezervasyona uymalıdır: ürün aynı, miktar rezervasyonu aşmaz, rezervasyon açılmamış.
CREATE FUNCTION shipment_load_lines_check_reservation() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
DECLARE
    r record;
BEGIN
    IF NEW.sales_order_reservation_id IS NULL OR NEW.deleted_at IS NOT NULL THEN
        RETURN NEW;
    END IF;
    SELECT s.status, s.quantity, s.deleted_at, l.finished_product_id
      INTO r
      FROM sales_order_reservations s
      JOIN sales_order_lines l
        ON l.workspace_id = s.workspace_id AND l.id = s.sales_order_line_id
     WHERE s.workspace_id = NEW.workspace_id AND s.id = NEW.sales_order_reservation_id
     FOR UPDATE OF s;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'sales order reservation not found'
            USING ERRCODE = 'foreign_key_violation';
    END IF;
    IF r.status = 'released' OR r.deleted_at IS NOT NULL
       OR r.finished_product_id <> NEW.finished_product_id
       OR NEW.quantity > r.quantity THEN
        RAISE EXCEPTION 'the load line does not match the sales order reservation'
            USING ERRCODE = 'integrity_constraint_violation';
    END IF;
    RETURN NEW;
END
$$;
CREATE TRIGGER check_reservation
    BEFORE INSERT OR UPDATE OF sales_order_reservation_id, quantity, finished_product_id, deleted_at
    ON shipment_load_lines
    FOR EACH ROW EXECUTE FUNCTION shipment_load_lines_check_reservation();

-- deliveries ----------------------------------------------------------------------------------
-- Durakta yapılan teslim. Alıcı adı serbest yazılır (saha tesliminde müşteri kartı olmadan da
-- imza alınır). İmza dosyası ve fotoğraflar `files` kaydıdır; yabancı anahtar taşımazlar
-- (bkz. başlık notu). Aynı üründen aynı durakta birden çok satır olabilir: reddedilen deneme
-- ile başarılı teslim ayrı satırlardır.
CREATE TABLE deliveries (
    id                  uuid PRIMARY KEY,
    workspace_id        uuid NOT NULL REFERENCES workspaces (id) ON DELETE CASCADE,
    shipment_id         uuid NOT NULL,
    stop_id             uuid NOT NULL,
    finished_product_id uuid NOT NULL,
    quantity            numeric(19,4) NOT NULL DEFAULT 0 CHECK (quantity >= 0),
    returned_quantity   numeric(19,4) NOT NULL DEFAULT 0 CHECK (returned_quantity >= 0),
    unit                text NOT NULL DEFAULT 'count'
        CHECK (char_length(unit) BETWEEN 1 AND 20),
    receiver_name       text NOT NULL CHECK (char_length(receiver_name) BETWEEN 1 AND 200),
    receiver_note       text CHECK (char_length(receiver_note) <= 500),
    signature_file_id   uuid,
    status              text NOT NULL DEFAULT 'pending' CHECK (status IN (
        'pending', 'delivered', 'partial', 'refused')),
    delivered_at        timestamptz,
    notes               text,
    created_at          timestamptz NOT NULL DEFAULT now(),
    updated_at          timestamptz NOT NULL DEFAULT now(),
    deleted_at          timestamptz,
    version             bigint NOT NULL DEFAULT 1,
    created_by          uuid REFERENCES users (id),
    updated_by          uuid REFERENCES users (id),
    UNIQUE (workspace_id, id),
    UNIQUE (workspace_id, shipment_id, id),
    CHECK (status <> 'pending' OR delivered_at IS NULL),
    CHECK (status <> 'delivered' OR (quantity > 0 AND delivered_at IS NOT NULL)),
    CHECK (status <> 'refused' OR quantity = 0),
    FOREIGN KEY (workspace_id, shipment_id) REFERENCES shipments (workspace_id, id)
        ON DELETE CASCADE,
    FOREIGN KEY (workspace_id, shipment_id, stop_id)
        REFERENCES shipment_stops (workspace_id, shipment_id, id) ON DELETE CASCADE,
    FOREIGN KEY (workspace_id, finished_product_id)
        REFERENCES finished_products (workspace_id, id)
);
CREATE INDEX deliveries_stop_idx ON deliveries (workspace_id, stop_id);
CREATE INDEX deliveries_product_idx ON deliveries (workspace_id, finished_product_id)
    WHERE deleted_at IS NULL;

-- Yüklenen miktarın üstüne teslim edilemez ve geri alınamaz (yüklenen = teslim + dönen). Denge
-- sefer, ürün ve birim başınadır ve iki yönden korunur: teslim artarken ve yükleme azalırken.
-- Sefer satırı kilitlenir; toplam kilitten sonra okunur, böylece aynı malı eşzamanlı iki teslim
-- alamaz. Tetikleyici AFTER olduğu için toplam yeni satırı da içerir.
CREATE FUNCTION shipments_check_loaded_balance() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
DECLARE
    k               record;
    shipment_status text;
    loaded          numeric;
    delivered       numeric;
BEGIN
    FOR k IN
        SELECT NEW.shipment_id AS shipment_id, NEW.finished_product_id AS product_id,
               NEW.unit AS unit, NEW.deleted_at IS NULL AS live
        UNION
        SELECT OLD.shipment_id, OLD.finished_product_id, OLD.unit, false WHERE TG_OP = 'UPDATE'
        ORDER BY 1, 2, 3
    LOOP
        SELECT s.status INTO shipment_status
          FROM shipments s
         WHERE s.workspace_id = NEW.workspace_id AND s.id = k.shipment_id
         FOR NO KEY UPDATE;
        IF k.live AND (shipment_status = 'cancelled'
                       OR (shipment_status = 'completed' AND TG_TABLE_NAME = 'shipment_load_lines')) THEN
            RAISE EXCEPTION 'a % shipment takes no goods', shipment_status
                USING ERRCODE = 'integrity_constraint_violation';
        END IF;

        SELECT coalesce(sum(l.quantity), 0) INTO loaded
          FROM shipment_load_lines l
         WHERE l.workspace_id = NEW.workspace_id
           AND l.shipment_id = k.shipment_id
           AND l.finished_product_id = k.product_id
           AND l.unit = k.unit
           AND l.deleted_at IS NULL;
        SELECT coalesce(sum(d.quantity + d.returned_quantity), 0) INTO delivered
          FROM deliveries d
         WHERE d.workspace_id = NEW.workspace_id
           AND d.shipment_id = k.shipment_id
           AND d.finished_product_id = k.product_id
           AND d.unit = k.unit
           AND d.deleted_at IS NULL;
        IF delivered > loaded THEN
            RAISE EXCEPTION 'delivery exceeds the loaded quantity'
                USING ERRCODE = 'integrity_constraint_violation';
        END IF;
    END LOOP;
    RETURN NULL;
END
$$;
CREATE TRIGGER loaded_balance
    AFTER INSERT OR UPDATE OF quantity, returned_quantity, unit, shipment_id, finished_product_id,
                              deleted_at
    ON deliveries FOR EACH ROW EXECUTE FUNCTION shipments_check_loaded_balance();
CREATE TRIGGER loaded_balance
    AFTER INSERT OR UPDATE OF quantity, unit, shipment_id, finished_product_id, deleted_at
    ON shipment_load_lines FOR EACH ROW EXECUTE FUNCTION shipments_check_loaded_balance();

-- Sefer sonu: yüklenen = teslim + dönen değilse fark nedeni ve onayı olmadan sefer kapanmaz.
-- Teslimatı olan sefer iptal edilemez.
CREATE FUNCTION shipments_check_close() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
    IF NEW.status = 'cancelled' AND EXISTS (
        SELECT 1 FROM deliveries d
         WHERE d.workspace_id = NEW.workspace_id AND d.shipment_id = NEW.id
           AND d.deleted_at IS NULL AND d.quantity > 0) THEN
        RAISE EXCEPTION 'a shipment with deliveries cannot be cancelled'
            USING ERRCODE = 'integrity_constraint_violation';
    END IF;
    IF NEW.status = 'completed'
       AND (NEW.variance_approved_by IS NULL
            OR btrim(coalesce(NEW.variance_reason, '')) = '')
       AND EXISTS (
        SELECT 1
          FROM (SELECT l.finished_product_id, l.unit, l.quantity
                  FROM shipment_load_lines l
                 WHERE l.workspace_id = NEW.workspace_id AND l.shipment_id = NEW.id
                   AND l.deleted_at IS NULL
                UNION ALL
                SELECT d.finished_product_id, d.unit, -(d.quantity + d.returned_quantity)
                  FROM deliveries d
                 WHERE d.workspace_id = NEW.workspace_id AND d.shipment_id = NEW.id
                   AND d.deleted_at IS NULL) m
         GROUP BY m.finished_product_id, m.unit
        HAVING sum(m.quantity) <> 0) THEN
        RAISE EXCEPTION 'loaded goods differ from delivered and returned goods; a reason and an approval are required'
            USING ERRCODE = 'integrity_constraint_violation';
    END IF;
    RETURN NEW;
END
$$;
CREATE TRIGGER check_close BEFORE UPDATE OF status ON shipments
    FOR EACH ROW WHEN (NEW.status IN ('completed', 'cancelled')
                       AND NEW.status IS DISTINCT FROM OLD.status)
    EXECUTE FUNCTION shipments_check_close();

-- İptal edilen seferin yükleme satırları kalır; rezervasyon bağı çözülür ve rezervasyon başka
-- sefere yüklenebilir.
CREATE FUNCTION shipments_unlink_reservations() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
    UPDATE shipment_load_lines SET sales_order_reservation_id = NULL
     WHERE workspace_id = NEW.workspace_id AND shipment_id = NEW.id
       AND sales_order_reservation_id IS NOT NULL;
    RETURN NULL;
END
$$;
CREATE TRIGGER unlink_reservations AFTER UPDATE OF status ON shipments
    FOR EACH ROW WHEN (NEW.status = 'cancelled')
    EXECUTE FUNCTION shipments_unlink_reservations();

-- delivery_photos -----------------------------------------------------------------------------
-- Teslimat fotoğrafları (raf, imzalı evrak, hasarlı kasa). Her satır bir dosya kaydını gösterir.
CREATE TABLE delivery_photos (
    id           uuid PRIMARY KEY,
    workspace_id uuid NOT NULL REFERENCES workspaces (id) ON DELETE CASCADE,
    delivery_id  uuid NOT NULL,
    file_id      uuid NOT NULL,
    caption      text CHECK (char_length(caption) <= 500),
    taken_at     timestamptz,
    created_at   timestamptz NOT NULL DEFAULT now(),
    updated_at   timestamptz NOT NULL DEFAULT now(),
    deleted_at   timestamptz,
    version      bigint NOT NULL DEFAULT 1,
    created_by   uuid REFERENCES users (id),
    updated_by   uuid REFERENCES users (id),
    UNIQUE (workspace_id, id),
    FOREIGN KEY (workspace_id, delivery_id) REFERENCES deliveries (workspace_id, id)
        ON DELETE CASCADE
);
CREATE UNIQUE INDEX delivery_photos_file_idx ON delivery_photos (workspace_id, delivery_id, file_id)
    WHERE deleted_at IS NULL;
CREATE INDEX delivery_photos_delivery_idx ON delivery_photos (workspace_id, delivery_id);

-- shipment_cash_records ----------------------------------------------------------------------
-- Sefer nakit kayıtları: tahsilat, iade, depozito ve masraf. Tutar ve para birimi birlikte
-- yazılır; kayıt düzeltmesi yeni satırdır (`corrects_id`), bu yüzden tablo yalnız eklenir.
CREATE TABLE shipment_cash_records (
    id           uuid PRIMARY KEY,
    workspace_id uuid NOT NULL REFERENCES workspaces (id) ON DELETE CASCADE,
    shipment_id  uuid NOT NULL,
    stop_id      uuid,
    delivery_id  uuid,
    kind         text NOT NULL CHECK (kind IN (
        'collection', 'refund', 'deposit', 'expense')),
    method       text NOT NULL DEFAULT 'cash' CHECK (method IN (
        'cash', 'card', 'transfer', 'check', 'other')),
    amount       numeric(19,4) NOT NULL CHECK (amount >= 0),
    currency     char(3) NOT NULL DEFAULT 'TRY' CHECK (currency ~ '^[A-Z]{3}$'),
    collected_by uuid REFERENCES users (id),
    occurred_at  timestamptz NOT NULL DEFAULT now(),
    corrects_id  uuid,
    notes        text,
    created_at   timestamptz NOT NULL DEFAULT now(),
    updated_at   timestamptz NOT NULL DEFAULT now(),
    deleted_at   timestamptz,
    version      bigint NOT NULL DEFAULT 1,
    created_by   uuid REFERENCES users (id),
    updated_by   uuid REFERENCES users (id),
    UNIQUE (workspace_id, id),
    UNIQUE (workspace_id, shipment_id, id),
    CHECK (corrects_id IS NULL OR id <> corrects_id),
    FOREIGN KEY (workspace_id, shipment_id) REFERENCES shipments (workspace_id, id)
        ON DELETE CASCADE,
    FOREIGN KEY (workspace_id, shipment_id, stop_id)
        REFERENCES shipment_stops (workspace_id, shipment_id, id),
    FOREIGN KEY (workspace_id, shipment_id, delivery_id)
        REFERENCES deliveries (workspace_id, shipment_id, id),
    FOREIGN KEY (workspace_id, shipment_id, corrects_id)
        REFERENCES shipment_cash_records (workspace_id, shipment_id, id)
);
CREATE INDEX shipment_cash_records_shipment_idx ON shipment_cash_records (workspace_id, shipment_id, occurred_at);
CREATE INDEX shipment_cash_records_delivery_idx ON shipment_cash_records (workspace_id, delivery_id)
    WHERE delivery_id IS NOT NULL;

-- Kayıt silinmez: iptal durumla, satır kaldırma `deleted_at` ile yapılır. Yalnız fotoğraf bağı
-- kalıcı silinebilir (kişisel veri).
SELECT secure_workspace_table(t, 'standard', 'SELECT, INSERT, UPDATE') FROM unnest(ARRAY[
    'vehicles', 'shipments', 'shipment_stops', 'shipment_load_lines', 'deliveries']) t;
SELECT secure_workspace_table('delivery_photos');
SELECT secure_workspace_table('shipment_cash_records', 'append', 'SELECT, INSERT');

RESET ROLE;
