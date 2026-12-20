-- #1604 (E22): planlı paketleme çalışması. Ayrı kayıt türü açılmaz (sahip kararı 06.12.2026, #998);
-- mevcut packaging_runs tablosuna planın eksik sütunları eklenir. Sütunlar NULL ve varsayılansızdır:
-- tablo yeniden yazılmaz, eski satırlar (satırlardan türetilen değerler) olduğu gibi kalır.
SET LOCAL ROLE app_owner;

ALTER TABLE packaging_runs
    ADD COLUMN batch_id uuid,
    ADD COLUMN package_type_id uuid REFERENCES package_types (id),
    ADD COLUMN planned_volume_l double precision;

ALTER TABLE packaging_runs ADD CONSTRAINT packaging_runs_planned_volume_l_check
    CHECK (planned_volume_l IS NULL OR planned_volume_l > 0) NOT VALID;
ALTER TABLE packaging_runs VALIDATE CONSTRAINT packaging_runs_planned_volume_l_check;

-- Parti kalıcı silinirse çalışma kalır (saklama tetikleyicileri, 0101); yalnız bağ boşalır.
ALTER TABLE packaging_runs ADD CONSTRAINT packaging_runs_workspace_id_batch_id_fkey
    FOREIGN KEY (workspace_id, batch_id) REFERENCES batches (workspace_id, id)
    ON DELETE SET NULL (batch_id) NOT VALID;
ALTER TABLE packaging_runs VALIDATE CONSTRAINT packaging_runs_workspace_id_batch_id_fkey;

-- Kap türü ortak olabilir (varsayılan kaplar), packaging_run_lines ile aynı denetim.
CREATE TRIGGER shared_ref_package_type_id BEFORE INSERT OR UPDATE OF package_type_id, workspace_id ON packaging_runs
    FOR EACH ROW EXECUTE FUNCTION check_shared_ref('package_types', 'package_type_id');

CREATE INDEX packaging_runs_batch_idx ON packaging_runs (workspace_id, batch_id)
    WHERE batch_id IS NOT NULL;

RESET ROLE;
