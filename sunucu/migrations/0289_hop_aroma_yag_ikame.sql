-- Hop detayı (E17, #1521; konsept `pane-ing`): alfa aralığı, toplam yağ, yağ payları, aroma ve
-- ikame. Değerler yalnız onaylı açık kaynaklardan gelir (sunucu/crates/db/data/KAYNAKLAR.md);
-- kaynakta olmayan değer boş kalır. Yeni sütunlar boş olabilir: eski satır ve istemci etkilenmez.
-- `aroma`: metin kataloğundaki kodlar (`ui.hop_aroma.*`); sözlük `db::library::HOP_AROMAS`'tadır.
SET LOCAL ROLE app_owner;

ALTER TABLE ingredient_hops
    ADD COLUMN alpha_min_pct              double precision CHECK (alpha_min_pct BETWEEN 0 AND 100),
    ADD COLUMN alpha_max_pct              double precision CHECK (alpha_max_pct BETWEEN 0 AND 100),
    ADD COLUMN total_oil_min_ml_per_100g  double precision CHECK (total_oil_min_ml_per_100g BETWEEN 0 AND 100),
    ADD COLUMN total_oil_max_ml_per_100g  double precision CHECK (total_oil_max_ml_per_100g BETWEEN 0 AND 100),
    -- Toplam yağdaki pay.
    ADD COLUMN myrcene_pct                double precision CHECK (myrcene_pct BETWEEN 0 AND 100),
    ADD COLUMN humulene_pct               double precision CHECK (humulene_pct BETWEEN 0 AND 100),
    ADD COLUMN caryophyllene_pct          double precision CHECK (caryophyllene_pct BETWEEN 0 AND 100),
    ADD COLUMN farnesene_pct              double precision CHECK (farnesene_pct BETWEEN 0 AND 100),
    ADD COLUMN aroma                      text[] CHECK (cardinality(aroma) <= 40),
    ADD CONSTRAINT ingredient_hops_alpha_range CHECK (alpha_min_pct <= alpha_max_pct),
    ADD CONSTRAINT ingredient_hops_oil_range
        CHECK (total_oil_min_ml_per_100g <= total_oil_max_ml_per_100g);

-- Kaynağın verdiği ikameler. Ortak kütüphane verisidir: `workspace_id` yoktur, yalnız tohum
-- (app_owner, `db::library::seed_library`) yazar, uygulama rolleri yalnız okur.
CREATE TABLE ingredient_substitutes (
    ingredient_id  uuid NOT NULL REFERENCES ingredients (id) ON DELETE CASCADE,
    substitute_id  uuid NOT NULL REFERENCES ingredients (id) ON DELETE CASCADE,
    -- Kaynaktaki sıra.
    position       integer NOT NULL CHECK (position >= 1),
    PRIMARY KEY (ingredient_id, substitute_id),
    CHECK (ingredient_id <> substitute_id)
);
CREATE INDEX ingredient_substitutes_substitute_idx ON ingredient_substitutes (substitute_id);

ALTER TABLE ingredient_substitutes ENABLE ROW LEVEL SECURITY;
ALTER TABLE ingredient_substitutes FORCE ROW LEVEL SECURITY;
CREATE POLICY substitute_read ON ingredient_substitutes FOR SELECT USING (true);
CREATE POLICY owner_seed ON ingredient_substitutes TO app_owner USING (true) WITH CHECK (true);
GRANT SELECT ON ingredient_substitutes TO app_api, app_worker;

RESET ROLE;
