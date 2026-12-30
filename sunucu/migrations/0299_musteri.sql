-- Müşteri tanımları (0299).
-- Müşteri, teslimat noktaları, süreli alkol ruhsatı, kredi limiti, ödeme vadesi,
-- miktar kademeli fiyat listeleri ve ziyaret kayıtları. Tüm tablolar çalışma alanına aittir
-- ve RLS altındadır.
SET LOCAL ROLE app_owner;

-- customers ---------------------------------------------------------------------------------
CREATE TABLE customers (
    id                uuid PRIMARY KEY,
    workspace_id      uuid NOT NULL REFERENCES workspaces (id) ON DELETE CASCADE,
    code              text NOT NULL CHECK (char_length(code) BETWEEN 1 AND 100),
    name              text NOT NULL CHECK (char_length(name) BETWEEN 1 AND 200),
    tax_number        text CHECK (tax_number IS NULL OR char_length(btrim(tax_number)) BETWEEN 1 AND 50),
    tax_office        text CHECK (char_length(tax_office) <= 200),
    contact_name      text CHECK (char_length(contact_name) <= 200),
    phone             text CHECK (char_length(phone) <= 50),
    email             text CHECK (char_length(email) <= 320),
    address           text,
    credit_limit      numeric(19,4) NOT NULL DEFAULT 0 CHECK (credit_limit >= 0),
    credit_currency   char(3) NOT NULL DEFAULT 'TRY' CHECK (credit_currency ~ '^[A-Z]{3}$'),
    payment_term_days integer NOT NULL DEFAULT 0 CHECK (payment_term_days >= 0),
    active            boolean NOT NULL DEFAULT true,
    notes             text,
    created_at        timestamptz NOT NULL DEFAULT now(),
    updated_at        timestamptz NOT NULL DEFAULT now(),
    deleted_at        timestamptz,
    version           bigint NOT NULL DEFAULT 1,
    created_by        uuid REFERENCES users (id),
    updated_by        uuid REFERENCES users (id),
    UNIQUE (workspace_id, id)
);
CREATE UNIQUE INDEX customers_code_idx
    ON customers (workspace_id, lower(code)) WHERE deleted_at IS NULL;
CREATE INDEX customers_name_idx
    ON customers (workspace_id, lower(name)) WHERE deleted_at IS NULL;
CREATE UNIQUE INDEX customers_tax_number_idx
    ON customers (workspace_id, upper(btrim(tax_number)))
    WHERE tax_number IS NOT NULL AND deleted_at IS NULL;

-- customer_delivery_points ------------------------------------------------------------------
CREATE TABLE customer_delivery_points (
    id            uuid PRIMARY KEY,
    workspace_id  uuid NOT NULL REFERENCES workspaces (id) ON DELETE CASCADE,
    customer_id   uuid NOT NULL,
    code          text NOT NULL CHECK (char_length(code) BETWEEN 1 AND 50),
    name          text NOT NULL CHECK (char_length(name) BETWEEN 1 AND 200),
    address       text,
    city          text CHECK (char_length(city) <= 100),
    district      text CHECK (char_length(district) <= 100),
    contact_name  text CHECK (char_length(contact_name) <= 200),
    phone         text CHECK (char_length(phone) <= 50),
    is_default    boolean NOT NULL DEFAULT false,
    active        boolean NOT NULL DEFAULT true,
    notes         text,
    created_at    timestamptz NOT NULL DEFAULT now(),
    updated_at    timestamptz NOT NULL DEFAULT now(),
    deleted_at    timestamptz,
    version       bigint NOT NULL DEFAULT 1,
    created_by    uuid REFERENCES users (id),
    updated_by    uuid REFERENCES users (id),
    UNIQUE (workspace_id, id),
    -- Teslimat noktasına müşterisiyle birlikte bağlanan kayıtlar için.
    UNIQUE (workspace_id, customer_id, id),
    FOREIGN KEY (workspace_id, customer_id) REFERENCES customers (workspace_id, id)
        ON DELETE CASCADE
);
CREATE UNIQUE INDEX customer_delivery_points_code_idx
    ON customer_delivery_points (workspace_id, customer_id, lower(code))
    WHERE deleted_at IS NULL;
CREATE UNIQUE INDEX customer_delivery_points_default_idx
    ON customer_delivery_points (workspace_id, customer_id)
    WHERE is_default AND deleted_at IS NULL;
CREATE INDEX customer_delivery_points_customer_idx
    ON customer_delivery_points (workspace_id, customer_id) WHERE deleted_at IS NULL;

-- customer_licences -------------------------------------------------------------------------
-- Alkol satış/servis ruhsatı. Süre bitişi `expires_on` ile zorunlu tutulur; belge tarihi de
-- kaydedilir. Ruhsat müşteri düzeyinde ya da belirli bir teslimat noktası için olabilir.
CREATE TABLE customer_licences (
    id                uuid PRIMARY KEY,
    workspace_id      uuid NOT NULL REFERENCES workspaces (id) ON DELETE CASCADE,
    customer_id       uuid NOT NULL,
    delivery_point_id uuid,
    licence_type      text NOT NULL DEFAULT 'alcohol_sales'
        CHECK (licence_type IN ('alcohol_sales', 'alcohol_service', 'other')),
    licence_number    text NOT NULL CHECK (char_length(licence_number) BETWEEN 1 AND 100),
    issuing_authority text CHECK (char_length(issuing_authority) <= 200),
    issued_on         date,
    document_date     date NOT NULL DEFAULT current_date,
    expires_on        date NOT NULL,
    notes             text,
    created_at        timestamptz NOT NULL DEFAULT now(),
    updated_at        timestamptz NOT NULL DEFAULT now(),
    deleted_at        timestamptz,
    version           bigint NOT NULL DEFAULT 1,
    created_by        uuid REFERENCES users (id),
    updated_by        uuid REFERENCES users (id),
    UNIQUE (workspace_id, id),
    CHECK (issued_on IS NULL OR expires_on >= issued_on),
    FOREIGN KEY (workspace_id, customer_id) REFERENCES customers (workspace_id, id)
        ON DELETE CASCADE,
    FOREIGN KEY (workspace_id, customer_id, delivery_point_id)
        REFERENCES customer_delivery_points (workspace_id, customer_id, id)
        ON DELETE CASCADE
);
CREATE INDEX customer_licences_customer_idx
    ON customer_licences (workspace_id, customer_id) WHERE deleted_at IS NULL;
CREATE INDEX customer_licences_expiry_idx
    ON customer_licences (workspace_id, expires_on) WHERE deleted_at IS NULL;
CREATE INDEX customer_licences_delivery_point_idx
    ON customer_licences (workspace_id, delivery_point_id)
    WHERE delivery_point_id IS NOT NULL AND deleted_at IS NULL;

-- price_lists -------------------------------------------------------------------------------
-- Fiyat listesi başlığı. `customer_id` boşsa genel listedir; doluysa o müşteriye özeldir.
CREATE TABLE price_lists (
    id            uuid PRIMARY KEY,
    workspace_id  uuid NOT NULL REFERENCES workspaces (id) ON DELETE CASCADE,
    customer_id   uuid,
    code          text NOT NULL CHECK (char_length(code) BETWEEN 1 AND 100),
    name          text NOT NULL CHECK (char_length(name) BETWEEN 1 AND 200),
    currency      char(3) NOT NULL DEFAULT 'TRY' CHECK (currency ~ '^[A-Z]{3}$'),
    valid_from    date NOT NULL DEFAULT current_date,
    valid_until   date,
    active        boolean NOT NULL DEFAULT true,
    notes         text,
    created_at    timestamptz NOT NULL DEFAULT now(),
    updated_at    timestamptz NOT NULL DEFAULT now(),
    deleted_at    timestamptz,
    version       bigint NOT NULL DEFAULT 1,
    created_by    uuid REFERENCES users (id),
    updated_by    uuid REFERENCES users (id),
    UNIQUE (workspace_id, id),
    CHECK (valid_until IS NULL OR valid_until >= valid_from),
    FOREIGN KEY (workspace_id, customer_id) REFERENCES customers (workspace_id, id)
        ON DELETE CASCADE
);
CREATE UNIQUE INDEX price_lists_code_idx
    ON price_lists (workspace_id, lower(code)) WHERE deleted_at IS NULL;
CREATE INDEX price_lists_customer_idx
    ON price_lists (workspace_id, customer_id)
    WHERE customer_id IS NOT NULL AND deleted_at IS NULL;

-- price_list_items --------------------------------------------------------------------------
-- Her satır bir mamul ve bir miktar kademesidir: `min_quantity` ve üzeri için `unit_price`.
CREATE TABLE price_list_items (
    id            uuid PRIMARY KEY,
    workspace_id  uuid NOT NULL REFERENCES workspaces (id) ON DELETE CASCADE,
    price_list_id uuid NOT NULL,
    product_id    uuid NOT NULL,
    min_quantity  numeric(19,4) NOT NULL DEFAULT 1 CHECK (min_quantity > 0),
    unit_price    numeric(19,4) NOT NULL CHECK (unit_price >= 0),
    notes         text,
    created_at    timestamptz NOT NULL DEFAULT now(),
    updated_at    timestamptz NOT NULL DEFAULT now(),
    deleted_at    timestamptz,
    version       bigint NOT NULL DEFAULT 1,
    created_by    uuid REFERENCES users (id),
    updated_by    uuid REFERENCES users (id),
    UNIQUE (workspace_id, id),
    FOREIGN KEY (workspace_id, price_list_id) REFERENCES price_lists (workspace_id, id)
        ON DELETE CASCADE,
    FOREIGN KEY (workspace_id, product_id) REFERENCES finished_products (workspace_id, id)
        ON DELETE CASCADE
);
CREATE UNIQUE INDEX price_list_items_tier_idx
    ON price_list_items (workspace_id, price_list_id, product_id, min_quantity)
    WHERE deleted_at IS NULL;
CREATE INDEX price_list_items_product_idx
    ON price_list_items (workspace_id, product_id) WHERE deleted_at IS NULL;

-- customer_visits ---------------------------------------------------------------------------
CREATE TABLE customer_visits (
    id                uuid PRIMARY KEY,
    workspace_id      uuid NOT NULL REFERENCES workspaces (id) ON DELETE CASCADE,
    customer_id       uuid NOT NULL,
    delivery_point_id uuid,
    visited_at        timestamptz NOT NULL DEFAULT now(),
    visited_by        uuid REFERENCES users (id),
    kind              text NOT NULL DEFAULT 'sales'
        CHECK (kind IN ('sales', 'delivery', 'collection', 'follow_up', 'other')),
    subject           text CHECK (char_length(subject) <= 200),
    notes             text,
    next_visit_on     date,
    created_at        timestamptz NOT NULL DEFAULT now(),
    updated_at        timestamptz NOT NULL DEFAULT now(),
    deleted_at        timestamptz,
    version           bigint NOT NULL DEFAULT 1,
    created_by        uuid REFERENCES users (id),
    updated_by        uuid REFERENCES users (id),
    UNIQUE (workspace_id, id),
    FOREIGN KEY (workspace_id, customer_id) REFERENCES customers (workspace_id, id)
        ON DELETE CASCADE,
    FOREIGN KEY (workspace_id, customer_id, delivery_point_id)
        REFERENCES customer_delivery_points (workspace_id, customer_id, id)
        ON DELETE SET NULL (delivery_point_id)
);
CREATE INDEX customer_visits_customer_idx
    ON customer_visits (workspace_id, customer_id, visited_at DESC)
    WHERE deleted_at IS NULL;
CREATE INDEX customer_visits_next_idx
    ON customer_visits (workspace_id, next_visit_on)
    WHERE next_visit_on IS NOT NULL AND deleted_at IS NULL;

SELECT secure_workspace_table(t) FROM unnest(ARRAY[
    'customer_delivery_points', 'customer_licences',
    'price_lists', 'price_list_items', 'customer_visits']) t;
-- Müşteri kalıcı silinmez: zincirleme silme ruhsat, fiyat ve ziyaret geçmişini de götürür.
SELECT secure_workspace_table('customers', 'standard', 'SELECT, INSERT, UPDATE');

RESET ROLE;
