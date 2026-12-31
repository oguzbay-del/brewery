-- Talep ve üretim planlama (0307, kapsam v2 › 2.16).
--
-- İhtiyaç listesi, vaat edilebilir stok ve demleme önerisi saklanmaz: sunucu bunları her okumada
-- açık siparişten, sabit haftalık siparişten, minimum stoktan, mamul lotlarından, dolum
-- emirlerinden ve açık partilerden üretir. Böylece plan eskimez. Bu göç yalnız kullanıcının
-- yazdığı değerleri ve kabul edilen önerinin parti bağını tutar.
--
-- Miktarlar satış siparişindeki gibi pakettir (tam sayı); litre `package_types.volume_l` ile bulunur.
SET LOCAL ROLE app_owner;

-- plan_product_minimums ---------------------------------------------------------------------
-- Ürün başına minimum mamul stok. 0 = hedef yok.
CREATE TABLE plan_product_minimums (
    id                  uuid PRIMARY KEY,
    workspace_id        uuid NOT NULL REFERENCES workspaces (id) ON DELETE CASCADE,
    finished_product_id uuid NOT NULL,
    min_quantity        integer NOT NULL CHECK (min_quantity >= 0),
    created_at          timestamptz NOT NULL DEFAULT now(),
    updated_at          timestamptz NOT NULL DEFAULT now(),
    deleted_at          timestamptz,
    version             bigint NOT NULL DEFAULT 1,
    created_by          uuid REFERENCES users (id),
    updated_by          uuid REFERENCES users (id),
    UNIQUE (workspace_id, id),
    UNIQUE (workspace_id, finished_product_id),
    FOREIGN KEY (workspace_id, finished_product_id)
        REFERENCES finished_products (workspace_id, id)
);

-- plan_standing_orders ----------------------------------------------------------------------
-- Sabit haftalık sipariş: her hafta aynı gün aynı ürün. Satış siparişi değildir, yalnız ihtiyaçtır.
-- Silinmez: `active = false` ya da `ends_on` ile biter.
CREATE TABLE plan_standing_orders (
    id                  uuid PRIMARY KEY,
    workspace_id        uuid NOT NULL REFERENCES workspaces (id) ON DELETE CASCADE,
    finished_product_id uuid NOT NULL,
    -- Boşsa belli bir müşterinin değildir (ör. kendi barı).
    customer_id         uuid,
    name                text NOT NULL CHECK (char_length(btrim(name)) BETWEEN 1 AND 200),
    quantity            integer NOT NULL CHECK (quantity > 0),
    -- ISO gün: 1 = Pazartesi, 7 = Pazar.
    weekday             integer NOT NULL CHECK (weekday BETWEEN 1 AND 7),
    starts_on           date NOT NULL,
    ends_on             date,
    active              boolean NOT NULL DEFAULT true,
    notes               text CHECK (char_length(notes) <= 2000),
    created_at          timestamptz NOT NULL DEFAULT now(),
    updated_at          timestamptz NOT NULL DEFAULT now(),
    deleted_at          timestamptz,
    version             bigint NOT NULL DEFAULT 1,
    created_by          uuid REFERENCES users (id),
    updated_by          uuid REFERENCES users (id),
    UNIQUE (workspace_id, id),
    CHECK (ends_on IS NULL OR ends_on >= starts_on),
    FOREIGN KEY (workspace_id, finished_product_id)
        REFERENCES finished_products (workspace_id, id),
    FOREIGN KEY (workspace_id, customer_id) REFERENCES customers (workspace_id, id)
);
CREATE INDEX plan_standing_orders_product_idx
    ON plan_standing_orders (workspace_id, finished_product_id)
    WHERE active AND deleted_at IS NULL;
CREATE INDEX plan_standing_orders_customer_idx
    ON plan_standing_orders (workspace_id, customer_id) WHERE customer_id IS NOT NULL;

-- plan_accepted_suggestions -----------------------------------------------------------------
-- Kabul edilen demleme önerisi: taslak partinin hangi ürün için, kaç paket ve hangi gün hazır
-- olacak diye açıldığı. Parti `planned` aşamasında kalır; demlemeyi kişi başlatır. Yalnız eklenir.
CREATE TABLE plan_accepted_suggestions (
    id                  uuid PRIMARY KEY,
    workspace_id        uuid NOT NULL REFERENCES workspaces (id) ON DELETE CASCADE,
    finished_product_id uuid NOT NULL,
    batch_id            uuid NOT NULL,
    quantity            integer NOT NULL CHECK (quantity > 0),
    brew_on             date NOT NULL,
    -- Boş: tarifte fermantasyon profili yok, gün hesaplanamadı.
    ready_on            date CHECK (ready_on >= brew_on),
    created_at          timestamptz NOT NULL DEFAULT now(),
    created_by          uuid REFERENCES users (id),
    UNIQUE (workspace_id, id),
    UNIQUE (workspace_id, batch_id),
    FOREIGN KEY (workspace_id, finished_product_id)
        REFERENCES finished_products (workspace_id, id),
    FOREIGN KEY (workspace_id, batch_id) REFERENCES batches (workspace_id, id) ON DELETE CASCADE
);

SELECT secure_workspace_table(t, 'standard', 'SELECT, INSERT, UPDATE') FROM unnest(ARRAY[
    'plan_product_minimums', 'plan_standing_orders']) t;
SELECT secure_workspace_table('plan_accepted_suggestions', 'append', 'SELECT, INSERT');

RESET ROLE;
