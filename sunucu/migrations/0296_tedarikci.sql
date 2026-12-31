-- Tedarikçi tanımları (0296).
-- Tedarikçi kartı, iletişim kişileri, kalem fiyat listesi (geçerlilik aralıklı) ve belgeler
-- (geçerlilik bitişli). Tüm tablolar çalışma alanına aittir ve RLS altındadır. Silme yoktur;
-- durum `passive` ya da `deleted_at` kullanılır.
SET LOCAL ROLE app_owner;

-- suppliers ---------------------------------------------------------------------------------
-- Vergi numarası çalışma alanı başına tekildir; boş olabilir (aday tedarikçi). Silinmiş satır
-- tekilliği engellemez.
CREATE TABLE suppliers (
    id                 uuid PRIMARY KEY,
    workspace_id       uuid NOT NULL REFERENCES workspaces (id) ON DELETE CASCADE,
    code               text NOT NULL CHECK (char_length(code) BETWEEN 1 AND 50),
    legal_name         text NOT NULL CHECK (char_length(legal_name) BETWEEN 1 AND 300),
    trade_name         text CHECK (char_length(trade_name) <= 300),
    tax_number         text CHECK (
                           tax_number IS NULL
                           OR char_length(btrim(tax_number)) BETWEEN 1 AND 50
                       ),
    tax_office         text CHECK (char_length(tax_office) <= 200),
    email              text CHECK (char_length(email) <= 320),
    phone              text CHECK (char_length(phone) <= 50),
    website            text CHECK (char_length(website) <= 300),
    address            text,
    city               text CHECK (char_length(city) <= 100),
    country            text CHECK (char_length(country) = 2),
    currency           char(3) NOT NULL DEFAULT 'TRY' CHECK (currency ~ '^[A-Z]{3}$'),
    payment_term_days  integer NOT NULL DEFAULT 0 CHECK (payment_term_days >= 0),
    status             text NOT NULL DEFAULT 'candidate'
                       CHECK (status IN ('candidate', 'approved', 'suspended', 'passive')),
    notes              text,
    created_at         timestamptz NOT NULL DEFAULT now(),
    updated_at         timestamptz NOT NULL DEFAULT now(),
    deleted_at         timestamptz,
    version            bigint NOT NULL DEFAULT 1,
    created_by         uuid REFERENCES users (id),
    updated_by         uuid REFERENCES users (id),
    UNIQUE (workspace_id, id)
);
CREATE UNIQUE INDEX suppliers_code_idx
    ON suppliers (workspace_id, lower(code)) WHERE deleted_at IS NULL;
CREATE UNIQUE INDEX suppliers_tax_number_idx
    ON suppliers (workspace_id, upper(btrim(tax_number)))
    WHERE tax_number IS NOT NULL AND deleted_at IS NULL;
CREATE INDEX suppliers_status_idx
    ON suppliers (workspace_id, status) WHERE deleted_at IS NULL;
CREATE INDEX suppliers_name_idx
    ON suppliers (workspace_id, lower(legal_name)) WHERE deleted_at IS NULL;

-- supplier_contacts -------------------------------------------------------------------------
CREATE TABLE supplier_contacts (
    id            uuid PRIMARY KEY,
    workspace_id  uuid NOT NULL REFERENCES workspaces (id) ON DELETE CASCADE,
    supplier_id   uuid NOT NULL,
    full_name     text NOT NULL CHECK (char_length(full_name) BETWEEN 1 AND 200),
    title         text CHECK (char_length(title) <= 200),
    email         text CHECK (char_length(email) <= 320),
    phone         text CHECK (char_length(phone) <= 50),
    is_primary    boolean NOT NULL DEFAULT false,
    notes         text,
    created_at    timestamptz NOT NULL DEFAULT now(),
    updated_at    timestamptz NOT NULL DEFAULT now(),
    deleted_at    timestamptz,
    version       bigint NOT NULL DEFAULT 1,
    created_by    uuid REFERENCES users (id),
    updated_by    uuid REFERENCES users (id),
    UNIQUE (workspace_id, id),
    FOREIGN KEY (workspace_id, supplier_id) REFERENCES suppliers (workspace_id, id)
        ON DELETE CASCADE
);
CREATE UNIQUE INDEX supplier_contacts_primary_idx
    ON supplier_contacts (workspace_id, supplier_id)
    WHERE is_primary AND deleted_at IS NULL;
CREATE INDEX supplier_contacts_supplier_idx
    ON supplier_contacts (workspace_id, supplier_id) WHERE deleted_at IS NULL;

-- supplier_item_prices ----------------------------------------------------------------------
-- Bir tedarikçinin bir satın alma kalemi için geçerlilik aralıklı fiyatı. `valid_to` boşsa
-- aralık açıktır.
CREATE TABLE supplier_item_prices (
    id               uuid PRIMARY KEY,
    workspace_id     uuid NOT NULL REFERENCES workspaces (id) ON DELETE CASCADE,
    supplier_id      uuid NOT NULL,
    item_id          uuid NOT NULL,
    price            numeric(19,4) NOT NULL CHECK (price >= 0),
    currency         char(3) NOT NULL CHECK (currency ~ '^[A-Z]{3}$'),
    valid_from       date NOT NULL,
    valid_to         date,
    min_quantity     numeric(19,4) CHECK (min_quantity > 0),
    lead_time_days   integer CHECK (lead_time_days >= 0),
    notes            text,
    created_at       timestamptz NOT NULL DEFAULT now(),
    updated_at       timestamptz NOT NULL DEFAULT now(),
    deleted_at       timestamptz,
    version          bigint NOT NULL DEFAULT 1,
    created_by       uuid REFERENCES users (id),
    updated_by       uuid REFERENCES users (id),
    UNIQUE (workspace_id, id),
    CHECK (valid_to IS NULL OR valid_to >= valid_from),
    FOREIGN KEY (workspace_id, supplier_id) REFERENCES suppliers (workspace_id, id)
        ON DELETE CASCADE,
    FOREIGN KEY (workspace_id, item_id) REFERENCES purchase_items (workspace_id, id)
        ON DELETE CASCADE
);
CREATE UNIQUE INDEX supplier_item_prices_validity_idx
    ON supplier_item_prices (workspace_id, supplier_id, item_id, currency, valid_from)
    WHERE deleted_at IS NULL;
CREATE INDEX supplier_item_prices_item_idx
    ON supplier_item_prices (workspace_id, item_id, valid_from) WHERE deleted_at IS NULL;
CREATE INDEX supplier_item_prices_supplier_idx
    ON supplier_item_prices (workspace_id, supplier_id, valid_from) WHERE deleted_at IS NULL;

-- supplier_documents ------------------------------------------------------------------------
CREATE TABLE supplier_documents (
    id            uuid PRIMARY KEY,
    workspace_id  uuid NOT NULL REFERENCES workspaces (id) ON DELETE CASCADE,
    supplier_id   uuid NOT NULL,
    kind          text NOT NULL CHECK (kind IN (
        'tax_certificate', 'trade_registry', 'signature_circular', 'iso_certificate',
        'contract', 'insurance', 'other')),
    title         text NOT NULL CHECK (char_length(title) BETWEEN 1 AND 200),
    document_no   text CHECK (char_length(document_no) BETWEEN 1 AND 100),
    issued_on     date,
    expires_on    date,
    notes         text,
    created_at    timestamptz NOT NULL DEFAULT now(),
    updated_at    timestamptz NOT NULL DEFAULT now(),
    deleted_at    timestamptz,
    version       bigint NOT NULL DEFAULT 1,
    created_by    uuid REFERENCES users (id),
    updated_by    uuid REFERENCES users (id),
    UNIQUE (workspace_id, id),
    CHECK (issued_on IS NULL OR expires_on IS NULL OR expires_on >= issued_on),
    FOREIGN KEY (workspace_id, supplier_id) REFERENCES suppliers (workspace_id, id)
        ON DELETE CASCADE
);
CREATE INDEX supplier_documents_supplier_idx
    ON supplier_documents (workspace_id, supplier_id) WHERE deleted_at IS NULL;
CREATE INDEX supplier_documents_expiry_idx
    ON supplier_documents (workspace_id, expires_on)
    WHERE expires_on IS NOT NULL AND deleted_at IS NULL;
CREATE UNIQUE INDEX supplier_documents_no_idx
    ON supplier_documents (workspace_id, supplier_id, kind, lower(document_no))
    WHERE document_no IS NOT NULL AND deleted_at IS NULL;

SELECT secure_workspace_table(t) FROM unnest(ARRAY[
    'supplier_contacts', 'supplier_item_prices', 'supplier_documents']) t;
-- Tedarikçi kalıcı silinmez: zincirleme silme fiyat geçmişini de götürür.
SELECT secure_workspace_table('suppliers', 'standard', 'SELECT, INSERT, UPDATE');

RESET ROLE;
