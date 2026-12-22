-- Asit malt asitliği (#1888, formuller/03 §5.4b). Reçete tahıl satırı maltın asit yüzdesini
-- (`F_G_ACID_PCT`) tutar. Asit malt adından tanınır (§5.4 `IsAcidMalt`); yüzde girilmemişse mash
-- pH'ına asit terimi eklenmez ve satır hesap girdilerinde `ignored` listesine yazılır.
SET LOCAL ROLE app_owner;

ALTER TABLE recipe_fermentables
    ADD COLUMN acid_pct double precision CHECK (acid_pct BETWEEN 0 AND 100);

RESET ROLE;
