-- Servis dosyaları (0319): zimmet tutanağının imzası ve fotoğrafı ekipman kartına, ziyaretin
-- fotoğrafı ve müşteri imzası ziyarete eklenir. 0317'deki kısıt ve işlev genişler, bu yüzden
-- 0308'den ayrıdır.
SET LOCAL ROLE app_owner;

ALTER TABLE attachments DROP CONSTRAINT attachments_record_kind_check;
ALTER TABLE attachments ADD CONSTRAINT attachments_record_kind_check
    CHECK (record_kind IN ('batch', 'tasting_note', 'support_message',
                           'work_instruction_version', 'checklist_run', 'complaint',
                           'shipment_stop', 'purchase_request', 'customer_equipment',
                           'service_visit'));

-- 0317'deki işlev; ekipman kartı ve servis ziyareti eklendi.
CREATE OR REPLACE FUNCTION check_polymorphic_target() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
DECLARE
    kind text := to_jsonb(NEW) ->> TG_ARGV[0];
    target uuid := (to_jsonb(NEW) ->> TG_ARGV[1])::uuid;
    tbl text;
    n bigint;
BEGIN
    IF kind IS NULL OR target IS NULL THEN
        RETURN NEW;
    END IF;
    tbl := CASE kind
        WHEN 'recipe' THEN 'recipes'
        WHEN 'batch' THEN 'batches'
        WHEN 'vessel' THEN 'vessels'
        WHEN 'area' THEN 'production_areas'
        WHEN 'device' THEN 'devices'
        WHEN 'tasting_note' THEN 'tasting_notes'
        WHEN 'support_message' THEN 'support_messages'
        WHEN 'work_instruction_version' THEN 'work_instruction_versions'
        WHEN 'checklist_run' THEN 'checklist_runs'
        WHEN 'complaint' THEN 'complaints'
        WHEN 'shipment_stop' THEN 'shipment_stops'
        WHEN 'purchase_request' THEN 'purchase_requests'
        WHEN 'customer_equipment' THEN 'customer_equipment'
        WHEN 'service_visit' THEN 'service_visits' END;
    IF tbl IS NULL OR to_regclass(format('public.%I', tbl)) IS NULL THEN
        RAISE EXCEPTION 'scope kind % has no target table yet', kind
            USING ERRCODE = 'foreign_key_violation';
    END IF;
    EXECUTE format('SELECT count(*) FROM %I WHERE id = $1 AND workspace_id = $2', tbl)
        INTO n USING target, NEW.workspace_id;
    IF n = 0 THEN
        RAISE EXCEPTION '% % does not exist in this workspace', kind, target
            USING ERRCODE = 'foreign_key_violation';
    END IF;
    RETURN NEW;
END
$$;

RESET ROLE;
