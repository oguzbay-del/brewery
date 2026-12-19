-- #1602 (K23, #1002): rapor çalıştırması v1. `export_create` değişmez; rapor ayrı uçtur ama işi
-- aynı kuyruktadır: `export_jobs` satırı, `scope` 'report'. Tanım kimliği ve parametreler
-- `params` içindedir (`definition_id`, `parameters`). Worker pano widget'larını `result`
-- sütununa yazar (JSON dizi); CSV çıktısı nesne deposundaki dosyadır (dışa aktarma gibi).
SET LOCAL ROLE app_owner;

ALTER TABLE export_jobs DROP CONSTRAINT export_jobs_scope_check;
ALTER TABLE export_jobs ADD CONSTRAINT export_jobs_scope_check
    CHECK (scope IN ('recipe', 'batch', 'workspace', 'account_data', 'report'));
ALTER TABLE export_jobs
    ADD COLUMN result jsonb CHECK (result IS NULL OR jsonb_typeof(result) = 'array');
ALTER TABLE export_jobs ADD CONSTRAINT export_jobs_report_check
    CHECK (scope <> 'report' OR (scope_id IS NULL AND jsonb_typeof(params -> 'definition_id') = 'string'));

RESET ROLE;
