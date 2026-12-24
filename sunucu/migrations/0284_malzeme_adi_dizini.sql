-- #1519: içe aktarma, kütüphane malzemesini büyük/küçük harfe bakmadan adıyla arar.
-- lower() "leakproof" değildir: RLS açıkken lower(name) ifade dizini koşul olarak
-- kullanılamaz. Bu yüzden küçük harfli ad üretilen sütunda durur.
SET LOCAL ROLE app_owner;

ALTER TABLE ingredients
    ADD COLUMN name_lower text GENERATED ALWAYS AS (lower(name)) STORED;

CREATE INDEX ingredients_kind_name_lower_idx
    ON ingredients (kind, name_lower) WHERE deleted_at IS NULL;

RESET ROLE;
