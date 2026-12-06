-- #1009 (E20, İşletme tarif inceleme ve yayın akışı): sürüm durumlarına `rejected` ve `released`
-- eklenir. Sahip kararı 06.12.2026. Yalnız durum ve geçiş kuralı; uç, işleyici ve OpenAPI sonraki işte.
-- Uygulanmış göç dosyaları değişmez; işlevler CREATE OR REPLACE ile yenilenir.
--
-- İzinli geçişler (`recipe_versions_guard`):
--   draft     -> her değişiklik. Eski `publish` geçişi (draft -> approved, tek UPDATE) aynen sürer.
--   in_review -> draft (geri çekme), approved (onay), rejected (ret)
--   approved  -> released (yayın), archived
--   released  -> archived
--   rejected  -> değişmez (yeniden gönderim yeni taslak sürümle; sahip kararı bekliyor)
--   archived  -> değişmez
--
-- Veri göçü yok: eski satırların hiçbiri yeni durumda değildir, eski satırlar değişmez (0 satır).
-- Kısıtlar NOT VALID eklenip ayrı doğrulanır; tablo yeniden yazılmaz, yalnız okunur.
SET LOCAL ROLE app_owner;

ALTER TABLE recipe_versions DROP CONSTRAINT recipe_versions_status_check;
ALTER TABLE recipe_versions ADD CONSTRAINT recipe_versions_status_check
    CHECK (status IN ('draft', 'in_review', 'approved', 'rejected', 'released', 'archived')) NOT VALID;
ALTER TABLE recipe_versions VALIDATE CONSTRAINT recipe_versions_status_check;

-- Onaylanmış, yayınlanmış ve arşivlenmiş sürümde onay zamanı zorunludur (0008'deki kısıtın yerine).
ALTER TABLE recipe_versions DROP CONSTRAINT recipe_versions_check1;
ALTER TABLE recipe_versions ADD CONSTRAINT recipe_versions_approved_at_check
    CHECK (status NOT IN ('approved', 'released', 'archived') OR approved_at IS NOT NULL) NOT VALID;
ALTER TABLE recipe_versions VALIDATE CONSTRAINT recipe_versions_approved_at_check;

-- Sürüm koruması: 0101'deki işlev, yeni geçişlerle.
CREATE OR REPLACE FUNCTION recipe_versions_guard() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
DECLARE
    free_keys text[] := ARRAY['version', 'updated_at', 'updated_by', 'status'];
BEGIN
    IF TG_OP = 'DELETE' THEN
        IF OLD.status <> 'draft' AND pg_trigger_depth() < 2 THEN
            RAISE EXCEPTION 'published recipe version is immutable (DELETE rejected)'
                USING ERRCODE = 'integrity_constraint_violation';
        END IF;
        RETURN OLD;
    END IF;
    IF OLD.status = 'draft' THEN
        RETURN NEW;
    END IF;
    IF OLD.status = 'in_review' THEN
        free_keys := free_keys || ARRAY['approved_by', 'approved_at', 'submitted_by', 'submitted_at'];
        IF NEW.status NOT IN ('in_review', 'draft', 'approved', 'rejected') THEN
            RAISE EXCEPTION 'recipe version cannot go from in_review to %', NEW.status
                USING ERRCODE = 'integrity_constraint_violation';
        END IF;
    ELSIF OLD.status = 'approved' THEN
        free_keys := free_keys || ARRAY['archived_at'];
        IF NEW.status NOT IN ('approved', 'released', 'archived') THEN
            RAISE EXCEPTION 'recipe version cannot go from approved to %', NEW.status
                USING ERRCODE = 'integrity_constraint_violation';
        END IF;
    ELSIF OLD.status = 'released' THEN
        free_keys := free_keys || ARRAY['archived_at'];
        IF NEW.status NOT IN ('released', 'archived') THEN
            RAISE EXCEPTION 'recipe version cannot go from released to %', NEW.status
                USING ERRCODE = 'integrity_constraint_violation';
        END IF;
    ELSIF OLD.status = 'rejected' THEN
        IF NEW.status <> 'rejected' THEN
            RAISE EXCEPTION 'rejected recipe version is immutable'
                USING ERRCODE = 'integrity_constraint_violation';
        END IF;
    ELSIF NEW.status <> 'archived' THEN
        RAISE EXCEPTION 'archived recipe version is immutable'
            USING ERRCODE = 'integrity_constraint_violation';
    END IF;
    IF pg_trigger_depth() > 1 AND NEW.equipment_id IS NULL THEN
        -- Kalıcı silme (adr/0007 › 6.1): `equipment_snapshot` sürümde zaten kopyadır; başvuru boşalır.
        free_keys := free_keys || ARRAY['equipment_id'];
    END IF;
    IF (to_jsonb(NEW) - free_keys) IS DISTINCT FROM (to_jsonb(OLD) - free_keys) THEN
        RAISE EXCEPTION 'published recipe version is immutable (UPDATE rejected)'
            USING ERRCODE = 'integrity_constraint_violation';
    END IF;
    RETURN NEW;
END
$$;

-- Parti yalnız değişmez ve kabul edilmiş sürümden açılır: `released` de geçerlidir.
-- İşletmede `approved` (eski publish) ve `released`; Evde ayrıca `archived`. `rejected` geçmez.
CREATE OR REPLACE FUNCTION batches_check_version() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
DECLARE
    s text;
BEGIN
    SELECT status INTO s FROM recipe_versions
    WHERE id = NEW.recipe_version_id AND workspace_id = NEW.workspace_id;
    IF s IS NULL OR s NOT IN ('approved', 'released', 'archived') THEN
        RAISE EXCEPTION 'a batch needs a published recipe version (status is %)', coalesce(s, 'missing')
            USING ERRCODE = 'integrity_constraint_violation';
    END IF;
    IF s = 'archived' AND EXISTS (SELECT 1 FROM workspaces
                                  WHERE id = NEW.workspace_id AND mode = 'business') THEN
        RAISE EXCEPTION 'a business batch needs an approved recipe version'
            USING ERRCODE = 'integrity_constraint_violation';
    END IF;
    RETURN NEW;
END
$$;

RESET ROLE;
