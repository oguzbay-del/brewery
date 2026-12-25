-- #2070: malzeme barkodu (GTIN) ve CIP adımları.
SET LOCAL ROLE app_owner;

-- Bir çalışma alanının barkod → malzeme eşlemesi. Kitaplık malzemesi ortak olduğundan barkod
-- malzeme satırında değil burada durur. GTIN 14 haneye sıfırla tamamlanır (UPC-A = EAN-13).
CREATE TABLE ingredient_barcodes (
    id            uuid PRIMARY KEY,
    workspace_id  uuid NOT NULL REFERENCES workspaces (id) ON DELETE CASCADE,
    gtin          text NOT NULL CHECK (gtin ~ '^[0-9]{14}$'),
    ingredient_id uuid NOT NULL REFERENCES ingredients (id) ON DELETE CASCADE,
    created_at    timestamptz NOT NULL DEFAULT now(),
    updated_at    timestamptz NOT NULL DEFAULT now(),
    deleted_at    timestamptz,
    version       bigint NOT NULL DEFAULT 1,
    created_by    uuid NOT NULL REFERENCES users (id),
    updated_by    uuid NOT NULL REFERENCES users (id),
    UNIQUE (workspace_id, id),
    UNIQUE (workspace_id, gtin)
);
CREATE INDEX ingredient_barcodes_ingredient_idx ON ingredient_barcodes (ingredient_id);

SELECT secure_workspace_table('ingredient_barcodes', 'standard', 'SELECT, INSERT, UPDATE');
CREATE TRIGGER shared_ref_ingredient_id BEFORE INSERT OR UPDATE OF ingredient_id
    ON ingredient_barcodes
    FOR EACH ROW EXECUTE FUNCTION check_shared_ref('ingredients', 'ingredient_id');

-- Adım adım CIP: her adımın türü, süresi, sıcaklığı ve derişimi.
ALTER TABLE cip_run
    ADD COLUMN steps jsonb NOT NULL DEFAULT '[]'
        CHECK (jsonb_typeof(steps) = 'array' AND jsonb_array_length(steps) <= 30);

RESET ROLE;
