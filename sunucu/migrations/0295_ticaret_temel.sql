-- Satın alma ve satış-dağıtım modülleri: temel tanımlar (0295).
-- Kalemler ve birim dönüşümleri, depolar ve konumları, mamul kartları ve çalışma alanı başına
-- belge numarası sayaçları. Tüm tablolar çalışma alanına aittir ve RLS altındadır.
SET LOCAL ROLE app_owner;

-- purchase_items ---------------------------------------------------------------------------
-- Satın alma kalemi kartı. `base_unit` kalemin temel birimidir; minimum stok bu birimdedir.
-- Dönüşümler `purchase_item_units` tablosundadır (1 birim = factor × temel birim).
-- `ingredient_id` doluysa kalem mevcut malzeme kartının satın alma yüzüdür; bir malzeme için
-- ikinci kalem açılmaz. `ingredients` ortak olabilir, bu yüzden referansı tetikleyici denetler.
CREATE TABLE purchase_items (
    id            uuid PRIMARY KEY,
    workspace_id  uuid NOT NULL REFERENCES workspaces (id) ON DELETE CASCADE,
    code          text NOT NULL CHECK (char_length(code) BETWEEN 1 AND 100),
    name          text NOT NULL CHECK (char_length(name) BETWEEN 1 AND 200),
    category      text CHECK (char_length(category) <= 100),
    ingredient_id uuid REFERENCES ingredients (id),
    base_unit     text NOT NULL CHECK (char_length(base_unit) BETWEEN 1 AND 20),
    min_stock     numeric(19,4) NOT NULL DEFAULT 0 CHECK (min_stock >= 0),
    active        boolean NOT NULL DEFAULT true,
    notes         text,
    created_at    timestamptz NOT NULL DEFAULT now(),
    updated_at    timestamptz NOT NULL DEFAULT now(),
    deleted_at    timestamptz,
    version       bigint NOT NULL DEFAULT 1,
    created_by    uuid REFERENCES users (id),
    updated_by    uuid REFERENCES users (id),
    UNIQUE (workspace_id, id)
);
CREATE TRIGGER shared_ref_ingredient_id
    BEFORE INSERT OR UPDATE OF ingredient_id, workspace_id ON purchase_items
    FOR EACH ROW EXECUTE FUNCTION check_shared_ref('ingredients', 'ingredient_id');
CREATE UNIQUE INDEX purchase_items_ingredient_idx
    ON purchase_items (workspace_id, ingredient_id)
    WHERE ingredient_id IS NOT NULL AND deleted_at IS NULL;
CREATE UNIQUE INDEX purchase_items_code_idx
    ON purchase_items (workspace_id, lower(code)) WHERE deleted_at IS NULL;
CREATE INDEX purchase_items_name_idx
    ON purchase_items (workspace_id, lower(name)) WHERE deleted_at IS NULL;

-- purchase_item_units ----------------------------------------------------------------------
-- Bir kalem için birim dönüşümleri. `factor` bir birimin kaç temel birime eşit olduğudur.
CREATE TABLE purchase_item_units (
    id                uuid PRIMARY KEY,
    workspace_id      uuid NOT NULL REFERENCES workspaces (id) ON DELETE CASCADE,
    item_id           uuid NOT NULL,
    unit              text NOT NULL CHECK (char_length(unit) BETWEEN 1 AND 20),
    factor            numeric(19,6) NOT NULL CHECK (factor > 0),
    is_purchase_default boolean NOT NULL DEFAULT false,
    notes             text,
    created_at        timestamptz NOT NULL DEFAULT now(),
    updated_at        timestamptz NOT NULL DEFAULT now(),
    deleted_at        timestamptz,
    version           bigint NOT NULL DEFAULT 1,
    created_by        uuid REFERENCES users (id),
    updated_by        uuid REFERENCES users (id),
    UNIQUE (workspace_id, id),
    FOREIGN KEY (workspace_id, item_id) REFERENCES purchase_items (workspace_id, id)
        ON DELETE CASCADE
);
CREATE UNIQUE INDEX purchase_item_units_unit_idx
    ON purchase_item_units (workspace_id, item_id, lower(unit))
    WHERE deleted_at IS NULL;
CREATE UNIQUE INDEX purchase_item_units_default_idx
    ON purchase_item_units (workspace_id, item_id)
    WHERE is_purchase_default AND deleted_at IS NULL;

-- warehouses -------------------------------------------------------------------------------
CREATE TABLE warehouses (
    id            uuid PRIMARY KEY,
    workspace_id  uuid NOT NULL REFERENCES workspaces (id) ON DELETE CASCADE,
    code          text NOT NULL CHECK (char_length(code) BETWEEN 1 AND 50),
    name          text NOT NULL CHECK (char_length(name) BETWEEN 1 AND 200),
    address       text,
    active        boolean NOT NULL DEFAULT true,
    is_default    boolean NOT NULL DEFAULT false,
    notes         text,
    created_at    timestamptz NOT NULL DEFAULT now(),
    updated_at    timestamptz NOT NULL DEFAULT now(),
    deleted_at    timestamptz,
    version       bigint NOT NULL DEFAULT 1,
    created_by    uuid REFERENCES users (id),
    updated_by    uuid REFERENCES users (id),
    UNIQUE (workspace_id, id)
);
CREATE UNIQUE INDEX warehouses_code_idx
    ON warehouses (workspace_id, lower(code)) WHERE deleted_at IS NULL;
CREATE UNIQUE INDEX warehouses_default_idx
    ON warehouses (workspace_id) WHERE is_default AND deleted_at IS NULL;

-- warehouse_locations -----------------------------------------------------------------------
CREATE TABLE warehouse_locations (
    id            uuid PRIMARY KEY,
    workspace_id  uuid NOT NULL REFERENCES workspaces (id) ON DELETE CASCADE,
    warehouse_id  uuid NOT NULL,
    code          text NOT NULL CHECK (char_length(code) BETWEEN 1 AND 50),
    name          text NOT NULL DEFAULT '' CHECK (char_length(name) <= 200),
    active        boolean NOT NULL DEFAULT true,
    notes         text,
    created_at    timestamptz NOT NULL DEFAULT now(),
    updated_at    timestamptz NOT NULL DEFAULT now(),
    deleted_at    timestamptz,
    version       bigint NOT NULL DEFAULT 1,
    created_by    uuid REFERENCES users (id),
    updated_by    uuid REFERENCES users (id),
    UNIQUE (workspace_id, id),
    FOREIGN KEY (workspace_id, warehouse_id) REFERENCES warehouses (workspace_id, id)
        ON DELETE CASCADE
);
CREATE UNIQUE INDEX warehouse_locations_code_idx
    ON warehouse_locations (workspace_id, warehouse_id, lower(code))
    WHERE deleted_at IS NULL;
CREATE INDEX warehouse_locations_warehouse_idx
    ON warehouse_locations (workspace_id, warehouse_id) WHERE deleted_at IS NULL;

-- finished_products -------------------------------------------------------------------------
-- Mamul kartı: bir bira (tarif) ile bir ambalaj türünün birleşimi; raf ömrü, barkod ve
-- depozito bilgisini taşır. `package_types` ortak olabilir, bu yüzden referansı tetikleyici
-- denetler.
CREATE TABLE finished_products (
    id               uuid PRIMARY KEY,
    workspace_id     uuid NOT NULL REFERENCES workspaces (id) ON DELETE CASCADE,
    code             text NOT NULL CHECK (char_length(code) BETWEEN 1 AND 100),
    name             text NOT NULL CHECK (char_length(name) BETWEEN 1 AND 200),
    recipe_id        uuid,
    package_type_id  uuid NOT NULL REFERENCES package_types (id),
    shelf_life_days  integer CHECK (shelf_life_days >= 0),
    barcode          text CHECK (char_length(barcode) BETWEEN 1 AND 64),
    deposit_amount   numeric(19,4) CHECK (deposit_amount >= 0),
    deposit_currency char(3) CHECK (deposit_currency ~ '^[A-Z]{3}$'),
    active           boolean NOT NULL DEFAULT true,
    notes            text,
    created_at       timestamptz NOT NULL DEFAULT now(),
    updated_at       timestamptz NOT NULL DEFAULT now(),
    deleted_at       timestamptz,
    version          bigint NOT NULL DEFAULT 1,
    created_by       uuid REFERENCES users (id),
    updated_by       uuid REFERENCES users (id),
    UNIQUE (workspace_id, id),
    CHECK ((deposit_amount IS NULL) = (deposit_currency IS NULL)),
    FOREIGN KEY (workspace_id, recipe_id) REFERENCES recipes (workspace_id, id)
        ON DELETE SET NULL (recipe_id)
);
CREATE TRIGGER shared_ref_package_type_id
    BEFORE INSERT OR UPDATE OF package_type_id, workspace_id ON finished_products
    FOR EACH ROW EXECUTE FUNCTION check_shared_ref('package_types', 'package_type_id');
CREATE UNIQUE INDEX finished_products_code_idx
    ON finished_products (workspace_id, lower(code)) WHERE deleted_at IS NULL;
CREATE UNIQUE INDEX finished_products_barcode_idx
    ON finished_products (workspace_id, barcode)
    WHERE barcode IS NOT NULL AND deleted_at IS NULL;
CREATE UNIQUE INDEX finished_products_recipe_package_idx
    ON finished_products (workspace_id, recipe_id, package_type_id)
    WHERE recipe_id IS NOT NULL AND deleted_at IS NULL;
CREATE INDEX finished_products_recipe_idx
    ON finished_products (workspace_id, recipe_id) WHERE deleted_at IS NULL;

-- document_number_counters ------------------------------------------------------------------
-- Çalışma alanı başına belge numarası sayacı: SA-YYYY-NNNNN, SS-YYYY-NNNNN, SVK-YYYY-NNNNN.
-- Tekillik silinmiş satırı da kapsar: sayaç yeniden başlarsa aynı belge numarası iki kez verilir.
CREATE TABLE document_number_counters (
    id            uuid PRIMARY KEY,
    workspace_id  uuid NOT NULL REFERENCES workspaces (id) ON DELETE CASCADE,
    doc_type      text NOT NULL CHECK (char_length(doc_type) BETWEEN 1 AND 40),
    period_year   integer NOT NULL CHECK (period_year BETWEEN 2000 AND 9999),
    last_number   integer NOT NULL DEFAULT 0 CHECK (last_number >= 0),
    created_at    timestamptz NOT NULL DEFAULT now(),
    updated_at    timestamptz NOT NULL DEFAULT now(),
    deleted_at    timestamptz,
    version       bigint NOT NULL DEFAULT 1,
    created_by    uuid REFERENCES users (id),
    updated_by    uuid REFERENCES users (id),
    UNIQUE (workspace_id, id)
);
CREATE UNIQUE INDEX document_number_counters_key_idx
    ON document_number_counters (workspace_id, doc_type, period_year);

SELECT secure_workspace_table(t) FROM unnest(ARRAY[
    'purchase_item_units', 'warehouse_locations']) t;
-- Kartlar ve sayaçlar silinmez (pasifleştirilir ya da `deleted_at` alır): kalıcı silme fiyat
-- geçmişini zincirleme siler, sayaç silme numarayı baştan başlatır.
SELECT secure_workspace_table(t, 'standard', 'SELECT, INSERT, UPDATE') FROM unnest(ARRAY[
    'purchase_items', 'warehouses', 'finished_products', 'document_number_counters']) t;

-- Yeni ticaret yetkileri. Var olan permission CHECK ifadesi korunur ve yeni değerler eklenir;
-- böylece önceki göçlerde eklenen izinler kaybolmaz.
DO $$
DECLARE
    c             record;
    inner_expr    text;
    added         text := quote_literal('purchasing.view') || ', ' ||
                           quote_literal('purchasing.manage') || ', ' ||
                           quote_literal('purchasing.approve') || ', ' ||
                           quote_literal('sales.view') || ', ' ||
                           quote_literal('sales.manage') || ', ' ||
                           quote_literal('sales.approve') || ', ' ||
                           quote_literal('delivery.perform') || ', ' ||
                           quote_literal('warehouse.manage');
    new_def       text;
BEGIN
    SELECT conname, pg_get_constraintdef(oid) AS def
      INTO c
      FROM pg_constraint
     WHERE conrelid = 'role_permissions'::regclass
       AND contype = 'c'
       AND pg_get_constraintdef(oid) LIKE '%permission%'
     ORDER BY (conname = 'role_permissions_permission_check') DESC, conname
     LIMIT 1;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'role_permissions permission check constraint not found';
    END IF;

    -- pg_get_constraintdef biçimi: CHECK (<ifade>)
    inner_expr := substr(c.def, 8, length(c.def) - 8);
    new_def := format(
        'CHECK ((%s) OR (permission IN (%s)))',
        inner_expr,
        added
    );
    EXECUTE format('ALTER TABLE role_permissions DROP CONSTRAINT %I', c.conname);
    EXECUTE format('ALTER TABLE role_permissions ADD CONSTRAINT %I %s', c.conname, new_def);
END
$$;

-- Var olan çalışma alanlarının tam yetkili yönetici rolüne yeni ticaret yetkileri eklenir.
-- Kısıtlanmış yönetici rolleri değişmez. Tablo sahibi RLS'ten yalnız FORCE kapalıyken muaftır
-- (0252 ile aynı düzen); kapatılmazsa sorgu hiçbir satır görmez.
ALTER TABLE roles NO FORCE ROW LEVEL SECURITY;
ALTER TABLE role_permissions NO FORCE ROW LEVEL SECURITY;

INSERT INTO role_permissions (workspace_id, role_id, permission, created_by)
SELECT r.workspace_id, r.id, p.code, r.created_by
FROM roles r
CROSS JOIN unnest(ARRAY[
    'purchasing.view', 'purchasing.manage', 'purchasing.approve',
    'sales.view', 'sales.manage', 'sales.approve',
    'delivery.perform', 'warehouse.manage'
]::text[]) AS p(code)
WHERE r.template_key = 'admin'
  AND r.deleted_at IS NULL
  AND (
      (SELECT count(*)
       FROM role_permissions rp
       WHERE rp.workspace_id = r.workspace_id AND rp.role_id = r.id) = 20
      OR (
          (SELECT count(*)
           FROM role_permissions rp
           WHERE rp.workspace_id = r.workspace_id AND rp.role_id = r.id) = 17
          AND NOT EXISTS (
              SELECT 1
              FROM role_permissions rp
              WHERE rp.workspace_id = r.workspace_id
                AND rp.role_id = r.id
                AND rp.permission IN ('field.view', 'container.status', 'container.manage')
          )
      )
  )
ON CONFLICT DO NOTHING;

ALTER TABLE roles FORCE ROW LEVEL SECURITY;
ALTER TABLE role_permissions FORCE ROW LEVEL SECURITY;

RESET ROLE;
