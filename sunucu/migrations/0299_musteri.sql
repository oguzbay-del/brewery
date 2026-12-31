-- Müşteri tanımları (0299).
-- Müşteri kartı, iletişim kişileri, teslimat noktaları, ziyaretler ve fiyat listeleri (tür ya da
-- müşteriye özel, geçerlilik aralıklı, miktar kademeli). Tüm tablolar çalışma alanına aittir ve
-- RLS altındadır. Kredi limiti tutulmaz (kapsam v2, bölüm 13): sevkiyat `blocked` durumuyla elle
-- kapatılır.
-- Kişisel veri: iletişim kişisi satırı kalıcı silinir, `deleted_at` ile saklanmaz.
SET LOCAL ROLE app_owner;

-- customers ---------------------------------------------------------------------------------
CREATE TABLE customers (
    id                         uuid PRIMARY KEY,
    workspace_id               uuid NOT NULL REFERENCES workspaces (id) ON DELETE CASCADE,
    code                       text NOT NULL CHECK (char_length(code) BETWEEN 1 AND 50),
    kind                       text NOT NULL CHECK (kind IN (
                                   'dealer', 'distributor', 'bar', 'restaurant', 'hotel',
                                   'market', 'event')),
    legal_name                 text NOT NULL CHECK (char_length(legal_name) BETWEEN 1 AND 300),
    trade_name                 text CHECK (char_length(trade_name) <= 300),
    tax_number                 text CHECK (char_length(btrim(tax_number)) BETWEEN 1 AND 50),
    tax_office                 text CHECK (char_length(tax_office) <= 200),
    email                      text CHECK (char_length(email) <= 320),
    phone                      text CHECK (char_length(phone) <= 50),
    address                    text CHECK (char_length(address) <= 500),
    city                       text CHECK (char_length(city) <= 100),
    country                    text CHECK (country ~ '^[A-Z]{2}$'),
    -- Yalnız bilgi: vade takibi ve tahsilat kapsam dışıdır.
    payment_term_days          integer NOT NULL DEFAULT 0
                               CHECK (payment_term_days BETWEEN 0 AND 3650),
    sales_rep_id               uuid REFERENCES users (id),
    -- Alkol satış belgesi bölgeye göre isteğe bağlıdır.
    alcohol_licence_no         text CHECK (char_length(alcohol_licence_no) BETWEEN 1 AND 100),
    alcohol_licence_expires_on date,
    status                     text NOT NULL DEFAULT 'candidate'
                               CHECK (status IN ('candidate', 'active', 'blocked', 'passive')),
    block_reason               text CHECK (char_length(btrim(block_reason)) BETWEEN 1 AND 500),
    notes                      text CHECK (char_length(notes) <= 2000),
    created_at                 timestamptz NOT NULL DEFAULT now(),
    updated_at                 timestamptz NOT NULL DEFAULT now(),
    deleted_at                 timestamptz,
    version                    bigint NOT NULL DEFAULT 1,
    created_by                 uuid REFERENCES users (id),
    updated_by                 uuid REFERENCES users (id),
    UNIQUE (workspace_id, id),
    -- Sevke kapalı müşterinin nedeni zorunludur; başka durumda neden yoktur.
    CHECK ((status = 'blocked') = (block_reason IS NOT NULL))
);
CREATE UNIQUE INDEX customers_code_idx
    ON customers (workspace_id, lower(code)) WHERE deleted_at IS NULL;
CREATE UNIQUE INDEX customers_tax_number_idx
    ON customers (workspace_id, upper(btrim(tax_number)))
    WHERE tax_number IS NOT NULL AND deleted_at IS NULL;
CREATE INDEX customers_name_idx
    ON customers (workspace_id, legal_name, id) WHERE deleted_at IS NULL;
CREATE INDEX customers_sales_rep_idx
    ON customers (workspace_id, sales_rep_id) WHERE deleted_at IS NULL;

-- customer_contacts -------------------------------------------------------------------------
CREATE TABLE customer_contacts (
    id            uuid PRIMARY KEY,
    workspace_id  uuid NOT NULL REFERENCES workspaces (id) ON DELETE CASCADE,
    customer_id   uuid NOT NULL,
    full_name     text NOT NULL CHECK (char_length(full_name) BETWEEN 1 AND 200),
    title         text CHECK (char_length(title) <= 200),
    email         text CHECK (char_length(email) <= 320),
    phone         text CHECK (char_length(phone) <= 50),
    is_primary    boolean NOT NULL DEFAULT false,
    created_at    timestamptz NOT NULL DEFAULT now(),
    created_by    uuid REFERENCES users (id),
    UNIQUE (workspace_id, id),
    FOREIGN KEY (workspace_id, customer_id) REFERENCES customers (workspace_id, id)
        ON DELETE CASCADE
);
CREATE UNIQUE INDEX customer_contacts_primary_idx
    ON customer_contacts (workspace_id, customer_id) WHERE is_primary;
CREATE INDEX customer_contacts_customer_idx ON customer_contacts (workspace_id, customer_id);

-- customer_delivery_points ------------------------------------------------------------------
CREATE TABLE customer_delivery_points (
    id            uuid PRIMARY KEY,
    workspace_id  uuid NOT NULL REFERENCES workspaces (id) ON DELETE CASCADE,
    customer_id   uuid NOT NULL,
    name          text NOT NULL CHECK (char_length(name) BETWEEN 1 AND 200),
    address       text CHECK (char_length(address) <= 500),
    city          text CHECK (char_length(city) <= 100),
    district      text CHECK (char_length(district) <= 100),
    latitude      double precision CHECK (latitude BETWEEN -90 AND 90),
    longitude     double precision CHECK (longitude BETWEEN -180 AND 180),
    -- Teslim saat aralığı, noktanın yerel saatiyle.
    window_from   time,
    window_to     time,
    entry_note    text CHECK (char_length(entry_note) <= 1000),
    active        boolean NOT NULL DEFAULT true,
    created_at    timestamptz NOT NULL DEFAULT now(),
    updated_at    timestamptz NOT NULL DEFAULT now(),
    deleted_at    timestamptz,
    version       bigint NOT NULL DEFAULT 1,
    created_by    uuid REFERENCES users (id),
    updated_by    uuid REFERENCES users (id),
    UNIQUE (workspace_id, id),
    -- Teslimat noktasına müşterisiyle birlikte bağlanan kayıtlar için.
    UNIQUE (workspace_id, customer_id, id),
    CHECK ((latitude IS NULL) = (longitude IS NULL)),
    CHECK ((window_from IS NULL) = (window_to IS NULL)),
    CHECK (window_to > window_from),
    FOREIGN KEY (workspace_id, customer_id) REFERENCES customers (workspace_id, id)
        ON DELETE CASCADE
);
CREATE UNIQUE INDEX customer_delivery_points_name_idx
    ON customer_delivery_points (workspace_id, customer_id, lower(name))
    WHERE active AND deleted_at IS NULL;

-- customer_visits ---------------------------------------------------------------------------
-- Ziyaret planı, ziyaret notu ve takip görevi.
CREATE TABLE customer_visits (
    id             uuid PRIMARY KEY,
    workspace_id   uuid NOT NULL REFERENCES workspaces (id) ON DELETE CASCADE,
    customer_id    uuid NOT NULL,
    assigned_to    uuid NOT NULL REFERENCES users (id),
    status         text NOT NULL DEFAULT 'planned'
                   CHECK (status IN ('planned', 'done', 'cancelled')),
    planned_on     date,
    visited_at     timestamptz,
    note           text CHECK (char_length(note) <= 4000),
    follow_up      text CHECK (char_length(btrim(follow_up)) BETWEEN 1 AND 500),
    follow_up_on   date,
    follow_up_done boolean NOT NULL DEFAULT false,
    created_at     timestamptz NOT NULL DEFAULT now(),
    updated_at     timestamptz NOT NULL DEFAULT now(),
    deleted_at     timestamptz,
    version        bigint NOT NULL DEFAULT 1,
    created_by     uuid REFERENCES users (id),
    updated_by     uuid REFERENCES users (id),
    UNIQUE (workspace_id, id),
    CHECK (status <> 'planned' OR planned_on IS NOT NULL),
    CHECK ((status = 'done') = (visited_at IS NOT NULL)),
    CHECK (follow_up IS NOT NULL OR (follow_up_on IS NULL AND NOT follow_up_done)),
    FOREIGN KEY (workspace_id, customer_id) REFERENCES customers (workspace_id, id)
        ON DELETE CASCADE
);
CREATE INDEX customer_visits_customer_idx
    ON customer_visits (workspace_id, customer_id, id) WHERE deleted_at IS NULL;
CREATE INDEX customer_visits_assigned_idx
    ON customer_visits (workspace_id, assigned_to, id) WHERE deleted_at IS NULL;

-- price_lists -------------------------------------------------------------------------------
-- Bir liste bir müşteriye ya da bir müşteri türüne özeldir; ikisi de boşsa herkes içindir.
CREATE TABLE price_lists (
    id               uuid PRIMARY KEY,
    workspace_id     uuid NOT NULL REFERENCES workspaces (id) ON DELETE CASCADE,
    code             text NOT NULL CHECK (char_length(code) BETWEEN 1 AND 50),
    name             text NOT NULL CHECK (char_length(name) BETWEEN 1 AND 200),
    customer_id      uuid,
    customer_kind    text CHECK (customer_kind IN (
                         'dealer', 'distributor', 'bar', 'restaurant', 'hotel', 'market',
                         'event')),
    currency         char(3) NOT NULL CHECK (currency ~ '^[A-Z]{3}$'),
    valid_from       date NOT NULL,
    valid_until      date,
    -- Onaysız verilebilen en yüksek iskonto; aşımı siparişte onaya düşer.
    max_discount_pct numeric(5,2) NOT NULL DEFAULT 0
                     CHECK (max_discount_pct BETWEEN 0 AND 100),
    active           boolean NOT NULL DEFAULT true,
    created_at       timestamptz NOT NULL DEFAULT now(),
    updated_at       timestamptz NOT NULL DEFAULT now(),
    deleted_at       timestamptz,
    version          bigint NOT NULL DEFAULT 1,
    created_by       uuid REFERENCES users (id),
    updated_by       uuid REFERENCES users (id),
    UNIQUE (workspace_id, id),
    CHECK (valid_until >= valid_from),
    CHECK (customer_id IS NULL OR customer_kind IS NULL),
    FOREIGN KEY (workspace_id, customer_id) REFERENCES customers (workspace_id, id)
        ON DELETE CASCADE
);
CREATE UNIQUE INDEX price_lists_code_idx
    ON price_lists (workspace_id, lower(code)) WHERE deleted_at IS NULL;
CREATE INDEX price_lists_customer_idx
    ON price_lists (workspace_id, customer_id) WHERE deleted_at IS NULL;

-- price_list_items --------------------------------------------------------------------------
-- Satır bir mamul ve bir miktar kademesidir: `min_quantity` paket ve üzeri için `unit_price`.
CREATE TABLE price_list_items (
    id            uuid PRIMARY KEY,
    workspace_id  uuid NOT NULL REFERENCES workspaces (id) ON DELETE CASCADE,
    price_list_id uuid NOT NULL,
    product_id    uuid NOT NULL,
    min_quantity  integer NOT NULL DEFAULT 1 CHECK (min_quantity > 0),
    unit_price    numeric(19,4) NOT NULL CHECK (unit_price >= 0),
    created_at    timestamptz NOT NULL DEFAULT now(),
    created_by    uuid REFERENCES users (id),
    UNIQUE (workspace_id, id),
    UNIQUE (workspace_id, price_list_id, product_id, min_quantity),
    FOREIGN KEY (workspace_id, price_list_id) REFERENCES price_lists (workspace_id, id)
        ON DELETE CASCADE,
    FOREIGN KEY (workspace_id, product_id) REFERENCES finished_products (workspace_id, id)
);
CREATE INDEX price_list_items_product_idx ON price_list_items (workspace_id, product_id);

-- Kart, nokta, ziyaret ve liste silinmez; sipariş ve sevkiyat bunlara bağlanır.
SELECT secure_workspace_table(t, 'standard', 'SELECT, INSERT, UPDATE') FROM unnest(ARRAY[
    'customers', 'customer_delivery_points', 'customer_visits', 'price_lists']) t;
-- Bu satırlar güncellenmez: değişiklik eski satırları siler, yenilerini yazar.
SELECT secure_workspace_table(t, 'standard', 'SELECT, INSERT, DELETE') FROM unnest(ARRAY[
    'customer_contacts', 'price_list_items']) t;

RESET ROLE;
