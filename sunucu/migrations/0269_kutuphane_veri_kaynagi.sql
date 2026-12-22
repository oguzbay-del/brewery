-- Ortak kütüphane satırının veri kaynağı ve lisansı (sahip kararı 22.12.2026: open-brewing-data
-- ve HopDatabase; kaynaklar ve lisanslar sunucu/crates/db/data/KAYNAKLAR.md).
-- `data_source`: kaynak ve kaynaktaki kimlik ("open-brewing-data:hops/varieties/admiral");
-- iki kaynaktan birleşen satırda ikisi "; " ile. `data_license`: SPDX lisans adı ("ODbL-1.0").
-- Kullanıcı satırında ikisi de boştur; yalnız tohum (app_owner) yazar, API yalnız okur.
SET LOCAL ROLE app_owner;

ALTER TABLE ingredients
    ADD COLUMN data_source text CHECK (char_length(data_source) BETWEEN 1 AND 300),
    ADD COLUMN data_license text CHECK (char_length(data_license) BETWEEN 1 AND 100);

RESET ROLE;
