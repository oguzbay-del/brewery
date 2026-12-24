-- #1924 (karar K52): tanka bağlı cihazın, ölçüm anında tankta parti yokken gelen okuması
-- atılmaz, bekletilir. Yük zaten external_events'tedir ve işlenmeyen olayın yükü 30 gün saklanır
-- (0161, F2.1 karar 11); ayrı tablo açılmaz. Bekleyen satırda processed_at boş kalır ve bu üç
-- sütun okumanın tankını ve ölçüm zamanını tutar. API bu sütunları okuyamaz (0102: sütun hakkı).
-- Tablo çalışma alanları arasıdır; bileşik yabancı anahtar tankın çalışma alanını doğrular ve
-- tank ya da çalışma alanı kalıcı silinince bekleyen okumayı da siler.
SET LOCAL ROLE app_owner;

ALTER TABLE external_events
    ADD COLUMN held_workspace_id uuid,
    ADD COLUMN held_vessel_id uuid,
    ADD COLUMN held_measured_at timestamptz;

ALTER TABLE external_events ADD CONSTRAINT external_events_held_check
    CHECK (num_nonnulls(held_workspace_id, held_vessel_id, held_measured_at) = 0
           OR (num_nonnulls(held_workspace_id, held_vessel_id, held_measured_at) = 3
               AND source = 'device' AND processed_at IS NULL)) NOT VALID;
ALTER TABLE external_events VALIDATE CONSTRAINT external_events_held_check;

ALTER TABLE external_events ADD CONSTRAINT external_events_held_vessel_fkey
    FOREIGN KEY (held_workspace_id, held_vessel_id) REFERENCES vessels (workspace_id, id)
    ON DELETE CASCADE NOT VALID;
ALTER TABLE external_events VALIDATE CONSTRAINT external_events_held_vessel_fkey;

CREATE INDEX external_events_held_idx
    ON external_events (held_workspace_id, held_vessel_id, held_measured_at)
    WHERE held_vessel_id IS NOT NULL;

RESET ROLE;
