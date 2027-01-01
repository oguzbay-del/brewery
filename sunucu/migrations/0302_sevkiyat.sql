-- Sevkiyat ve teslimat (0302): araçlar, seferler, duraklar, yükleme satırları ve teslimler.
-- Tüm tablolar çalışma alanına aittir ve RLS altındadır; belge silinmez.
-- Sefer: planned > loading > in_transit > returned > closed; yan durum cancelled. Bir durak bir
-- satış siparişidir. Yükleme satırı kendi rezervasyonunu tutar; stok yalnız araç yola çıkarken
-- `ship`, sefer kapanırken `return` hareketiyle değişir.
-- Kabul ölçütü: yüklenen = teslim + dönen; fark varsa sefer nedensiz kapanmaz.
-- Kilit sırası: sefer, siparişler (id sırasıyla), müşteriler, mamul lotları, rezervasyonlar.
-- Tahsilat ve nakit kaydı kapsam dışıdır; fıçı ve depozito hareketi 0303'ün işidir.
SET LOCAL ROLE app_owner;

-- Araç ağırlık uyarısı için dolu bir paketin ağırlığı; bilinmiyorsa boş.
ALTER TABLE finished_products
    ADD COLUMN gross_weight_kg numeric(10,3) CHECK (gross_weight_kg > 0);

-- Kısmi teslim edilen siparişi satış kapatır; kalan paketler için neden yazılır.
ALTER TABLE sales_orders
    ADD COLUMN close_reason text CHECK (char_length(btrim(close_reason)) BETWEEN 1 AND 500),
    ADD CONSTRAINT sales_orders_close_reason_status_check
        CHECK (close_reason IS NULL OR status = 'closed');

-- `picked`: toplayan, ayrılan lotun yerine yükleme satırının rezervasyonunu yazdı.
ALTER TABLE sales_order_reservations
    DROP CONSTRAINT sales_order_reservations_release_reason_check,
    ADD CONSTRAINT sales_order_reservations_release_reason_check CHECK (release_reason IN (
        'cancelled', 'revised', 'lot_not_sellable', 'stock_lost', 'picked', 'closed'));

-- vehicles ----------------------------------------------------------------------------------
-- Araç kartı silinmez, pasife çekilir. Boş kapasite sınanmaz.
CREATE TABLE vehicles (
    id                 uuid PRIMARY KEY,
    workspace_id       uuid NOT NULL REFERENCES workspaces (id) ON DELETE CASCADE,
    plate              text NOT NULL CHECK (char_length(plate) BETWEEN 1 AND 20),
    name               text CHECK (char_length(name) <= 200),
    capacity_weight_kg numeric(10,3) CHECK (capacity_weight_kg > 0),
    capacity_volume_l  numeric(10,3) CHECK (capacity_volume_l > 0),
    capacity_kegs      integer CHECK (capacity_kegs > 0),
    active             boolean NOT NULL DEFAULT true,
    notes              text CHECK (char_length(notes) <= 2000),
    created_at         timestamptz NOT NULL DEFAULT now(),
    updated_at         timestamptz NOT NULL DEFAULT now(),
    deleted_at         timestamptz,
    version            bigint NOT NULL DEFAULT 1,
    created_by         uuid REFERENCES users (id),
    updated_by         uuid REFERENCES users (id),
    UNIQUE (workspace_id, id)
);
CREATE UNIQUE INDEX vehicles_plate_idx ON vehicles (workspace_id, lower(plate))
    WHERE deleted_at IS NULL;

-- shipments ---------------------------------------------------------------------------------
-- Sefer (SVK-YYYY-NNNNN; sayaç `document_number_counters`). `difference` kapanışta ne teslim
-- edilen ne de dönen paket sayısıdır; kapatan kişi neden yazarak onaylar.
CREATE TABLE shipments (
    id                uuid PRIMARY KEY,
    workspace_id      uuid NOT NULL REFERENCES workspaces (id) ON DELETE CASCADE,
    number            text NOT NULL CHECK (char_length(number) BETWEEN 1 AND 40),
    status            text NOT NULL DEFAULT 'planned' CHECK (status IN (
                          'planned', 'loading', 'in_transit', 'returned', 'closed', 'cancelled')),
    planned_on        date NOT NULL,
    vehicle_id        uuid,
    driver_id         uuid REFERENCES users (id),
    departed_at       timestamptz,
    returned_at       timestamptz,
    closed_at         timestamptz,
    closed_by         uuid REFERENCES users (id),
    difference        integer NOT NULL DEFAULT 0 CHECK (difference >= 0),
    difference_reason text CHECK (char_length(btrim(difference_reason)) BETWEEN 1 AND 500),
    cancel_reason     text CHECK (char_length(btrim(cancel_reason)) BETWEEN 1 AND 500),
    notes             text CHECK (char_length(notes) <= 2000),
    created_at        timestamptz NOT NULL DEFAULT now(),
    updated_at        timestamptz NOT NULL DEFAULT now(),
    deleted_at        timestamptz,
    version           bigint NOT NULL DEFAULT 1,
    created_by        uuid REFERENCES users (id),
    updated_by        uuid REFERENCES users (id),
    UNIQUE (workspace_id, id),
    CHECK ((status IN ('in_transit', 'returned', 'closed')) = (departed_at IS NOT NULL)),
    CHECK ((status IN ('returned', 'closed')) = (returned_at IS NOT NULL)),
    CHECK ((status = 'closed') = (closed_at IS NOT NULL)),
    CHECK ((status = 'cancelled') = (cancel_reason IS NOT NULL)),
    -- Yola çıkan seferin aracı ve şoförü bellidir.
    CHECK (departed_at IS NULL OR (vehicle_id IS NOT NULL AND driver_id IS NOT NULL)),
    CHECK ((difference = 0) = (difference_reason IS NULL)),
    CHECK (difference = 0 OR status = 'closed'),
    FOREIGN KEY (workspace_id, vehicle_id) REFERENCES vehicles (workspace_id, id)
);
-- Numara silinmiş seferde de yeniden kullanılmaz.
CREATE UNIQUE INDEX shipments_number_idx ON shipments (workspace_id, number);
CREATE INDEX shipments_day_idx ON shipments (workspace_id, planned_on, id)
    WHERE deleted_at IS NULL;
CREATE INDEX shipments_driver_idx ON shipments (workspace_id, driver_id, planned_on)
    WHERE deleted_at IS NULL;

-- shipment_stops ----------------------------------------------------------------------------
-- `open`: sefer sürüyor. Bir sipariş aynı anda tek açık durakta olabilir. Çıkarılan durağın
-- sırası boşalır; sıra denetimi işlem sonunda yapılır, böylece duraklar yer değiştirebilir.
CREATE TABLE shipment_stops (
    id           uuid PRIMARY KEY,
    workspace_id uuid NOT NULL REFERENCES workspaces (id) ON DELETE CASCADE,
    shipment_id  uuid NOT NULL,
    order_id     uuid NOT NULL,
    seq          integer CHECK (seq > 0),
    open         boolean NOT NULL DEFAULT true,
    created_at   timestamptz NOT NULL DEFAULT now(),
    updated_at   timestamptz NOT NULL DEFAULT now(),
    deleted_at   timestamptz,
    version      bigint NOT NULL DEFAULT 1,
    created_by   uuid REFERENCES users (id),
    updated_by   uuid REFERENCES users (id),
    UNIQUE (workspace_id, id),
    UNIQUE (workspace_id, shipment_id, id),
    UNIQUE (workspace_id, shipment_id, seq) DEFERRABLE INITIALLY DEFERRED,
    CHECK ((seq IS NULL) = (deleted_at IS NOT NULL)),
    CHECK (NOT open OR deleted_at IS NULL),
    FOREIGN KEY (workspace_id, shipment_id) REFERENCES shipments (workspace_id, id)
        ON DELETE CASCADE,
    FOREIGN KEY (workspace_id, order_id) REFERENCES sales_orders (workspace_id, id)
);
CREATE UNIQUE INDEX shipment_stops_open_order_idx ON shipment_stops (workspace_id, order_id)
    WHERE open;

-- shipment_load_lines -----------------------------------------------------------------------
-- Araca yüklenen paketler: bir sipariş satırı, bir lot. Rezervasyon yola çıkışta tüketilir.
CREATE TABLE shipment_load_lines (
    id                 uuid PRIMARY KEY,
    workspace_id       uuid NOT NULL REFERENCES workspaces (id) ON DELETE CASCADE,
    shipment_id        uuid NOT NULL,
    stop_id            uuid NOT NULL,
    order_line_id      uuid NOT NULL,
    lot_id             uuid NOT NULL,
    reservation_id     uuid NOT NULL,
    quantity           integer NOT NULL CHECK (quantity > 0),
    delivered_quantity integer NOT NULL DEFAULT 0 CHECK (delivered_quantity >= 0),
    returned_quantity  integer NOT NULL DEFAULT 0 CHECK (returned_quantity >= 0),
    created_at         timestamptz NOT NULL DEFAULT now(),
    updated_at         timestamptz NOT NULL DEFAULT now(),
    deleted_at         timestamptz,
    version            bigint NOT NULL DEFAULT 1,
    created_by         uuid REFERENCES users (id),
    updated_by         uuid REFERENCES users (id),
    UNIQUE (workspace_id, id),
    UNIQUE (workspace_id, reservation_id),
    CHECK (delivered_quantity::bigint + returned_quantity <= quantity),
    -- Durak bu seferindir.
    FOREIGN KEY (workspace_id, shipment_id, stop_id)
        REFERENCES shipment_stops (workspace_id, shipment_id, id) ON DELETE CASCADE,
    FOREIGN KEY (workspace_id, order_line_id) REFERENCES sales_order_lines (workspace_id, id),
    FOREIGN KEY (workspace_id, lot_id) REFERENCES finished_goods_lots (workspace_id, id),
    FOREIGN KEY (workspace_id, reservation_id)
        REFERENCES sales_order_reservations (workspace_id, id)
);
CREATE INDEX shipment_load_lines_stop_idx ON shipment_load_lines (workspace_id, stop_id)
    WHERE deleted_at IS NULL;
CREATE INDEX shipment_load_lines_order_line_idx
    ON shipment_load_lines (workspace_id, order_line_id) WHERE deleted_at IS NULL;

-- Dönen mal bir yükleme satırı için lota bir kez girer (`ship` için 0300'deki dizin).
CREATE UNIQUE INDEX finished_goods_movements_shipment_return_idx
    ON finished_goods_movements (workspace_id, reference_id)
    WHERE kind = 'return' AND reference_kind = 'shipment_load_line';

-- deliveries --------------------------------------------------------------------------------
-- Bir durağın tek teslim kaydı. `client_delivery_id` aynı gönderimi tanır. İmza dosyasına yabancı
-- anahtar konmaz: dosyayı temizlik işi silebilir (adr/0007); bağlantıyı uygulama denetler.
CREATE TABLE deliveries (
    id                 uuid PRIMARY KEY,
    workspace_id       uuid NOT NULL REFERENCES workspaces (id) ON DELETE CASCADE,
    stop_id            uuid NOT NULL,
    client_delivery_id uuid NOT NULL,
    outcome            text NOT NULL CHECK (outcome IN ('delivered', 'partial', 'refused')),
    reason_code        text CHECK (reason_code IN (
                           'refused', 'customer_closed', 'not_visited', 'damaged', 'wrong_goods',
                           'other')),
    reason_note        text CHECK (char_length(reason_note) <= 500),
    receiver_name      text CHECK (char_length(btrim(receiver_name)) BETWEEN 1 AND 200),
    signature_file_id  uuid,
    delivered_at       timestamptz NOT NULL,
    latitude           double precision CHECK (latitude BETWEEN -90 AND 90),
    longitude          double precision CHECK (longitude BETWEEN -180 AND 180),
    from_paper         boolean NOT NULL DEFAULT false,
    created_at         timestamptz NOT NULL DEFAULT now(),
    updated_at         timestamptz NOT NULL DEFAULT now(),
    deleted_at         timestamptz,
    version            bigint NOT NULL DEFAULT 1,
    created_by         uuid REFERENCES users (id),
    updated_by         uuid REFERENCES users (id),
    UNIQUE (workspace_id, id),
    UNIQUE (workspace_id, stop_id),
    UNIQUE (workspace_id, client_delivery_id),
    -- Kısmi teslim ve ret neden ister; teslim alınan malın alıcısı yazılır.
    CHECK ((outcome = 'delivered') = (reason_code IS NULL)),
    CHECK (outcome = 'refused' OR receiver_name IS NOT NULL),
    CHECK ((latitude IS NULL) = (longitude IS NULL)),
    FOREIGN KEY (workspace_id, stop_id) REFERENCES shipment_stops (workspace_id, id)
        ON DELETE CASCADE
);

SELECT secure_workspace_table(t, 'standard', 'SELECT, INSERT, UPDATE') FROM unnest(ARRAY[
    'vehicles', 'shipments', 'shipment_stops', 'shipment_load_lines', 'deliveries']) t;

RESET ROLE;
