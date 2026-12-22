-- Hazır tarif şablonları (T3.11; plan › Tarif sihirbazı, "Şablon" başlangıcı).
-- Sahip kararı 22.12.2026: BrewDog DIY Dog tarifleri kullanıcının kopyalayıp değiştirdiği hazır
-- şablon olarak gelir; kullanıcılar arası paylaşım değildir. Şablonlar çalışma alanı dışı ortak
-- veridir: `workspace_id` yoktur. Yalnız tohum (app_owner, `db::templates::seed_templates`)
-- yazar; uygulama rolleri yalnız okur. Kopya, normal tarif oluşturma yolundan taslak tarif açar.
-- `content`: tarif API'sinin VersionInput JSON'u; eşlenen satırda kütüphane `ingredient_id`.
-- `data_source` ve `data_license`: kaynak ve lisans (kaynaklar sunucu/crates/db/data/KAYNAKLAR.md).
SET LOCAL ROLE app_owner;

CREATE TABLE recipe_templates (
    id              uuid PRIMARY KEY,
    -- Kaynaktaki kararlı kimlik ("diydog:5am_saint"); `id` = md5('template:' || ref).
    ref             text NOT NULL UNIQUE CHECK (char_length(ref) BETWEEN 1 AND 200),
    name            text NOT NULL CHECK (char_length(name) BETWEEN 1 AND 200),
    summary         text CHECK (char_length(summary) <= 300),
    notes           text,
    kind            text NOT NULL CHECK (kind IN (
        'extract', 'partial_mash', 'all_grain', 'cider', 'mead', 'wine', 'seltzer')),
    batch_volume_l  double precision NOT NULL CHECK (batch_volume_l > 0),
    -- Kaynağın belirttiği değerler (hesap değil; sunucu kopyada kendi hesabını yapar).
    source_og_sg    double precision,
    source_fg_sg    double precision,
    source_ibu      double precision,
    source_srm      double precision,
    -- Kaynağın bütün satırları şablonda mı; değilse dışarıda kalanlar `unmapped` ve notlarda.
    complete        boolean NOT NULL,
    unmapped        jsonb NOT NULL DEFAULT '[]' CHECK (jsonb_typeof(unmapped) = 'array'),
    content         jsonb NOT NULL CHECK (jsonb_typeof(content) = 'object'),
    data_source     text NOT NULL CHECK (char_length(data_source) BETWEEN 1 AND 300),
    data_license    text NOT NULL CHECK (char_length(data_license) BETWEEN 1 AND 100),
    created_at      timestamptz NOT NULL DEFAULT now(),
    updated_at      timestamptz NOT NULL DEFAULT now(),
    version         bigint NOT NULL DEFAULT 1
);
CREATE INDEX recipe_templates_name_idx ON recipe_templates (name, id);

-- Herkes okur; yazım yalnız app_owner (tohum). Uygulama rollerinin yazma hakkı yoktur.
ALTER TABLE recipe_templates ENABLE ROW LEVEL SECURITY;
ALTER TABLE recipe_templates FORCE ROW LEVEL SECURITY;
CREATE POLICY template_read ON recipe_templates FOR SELECT USING (true);
CREATE POLICY owner_seed ON recipe_templates TO app_owner USING (true) WITH CHECK (true);
CREATE TRIGGER touch BEFORE UPDATE ON recipe_templates FOR EACH ROW EXECUTE FUNCTION touch_row();
GRANT SELECT ON recipe_templates TO app_api, app_worker;

RESET ROLE;
