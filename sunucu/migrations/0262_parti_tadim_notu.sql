-- #1567 (E15): partinin tek serbest metin tadım notu. Ayrı kayıt yok; tasting_notes (0009) kullanılmaz.
-- Sahip kararı 06.12.2026 ve 07.12.2026 (#1415). Sütun NULL ve varsayılansızdır: tablo yeniden
-- yazılmaz, veri göçü yoktur. Kısıt NOT VALID eklenip ayrı doğrulanır.
SET LOCAL ROLE app_owner;

ALTER TABLE batches ADD COLUMN tasting_note text;

ALTER TABLE batches ADD CONSTRAINT batches_tasting_note_length_check
    CHECK (tasting_note IS NULL OR char_length(tasting_note) <= 4000) NOT VALID;
ALTER TABLE batches VALIDATE CONSTRAINT batches_tasting_note_length_check;

RESET ROLE;
