-- Satın alma talebi (0317, E74): talep fotoğrafı ve ihtiyaç önerisi için eksik alanlar.
-- Talep tabloları 0297 göçündedir.
SET LOCAL ROLE app_owner;

-- Alışveriş listesi satırı "alınacak" miktarı tutar: tarif ihtiyacından eldeki stok düşülmüştür.
-- `stock_counted` düşülen stoktur; ihtiyaç = quantity + stock_counted. Böylece öneri hesabı aynı
-- stoğu ikinci kez düşmez. Eski satırlarda bilinmez ve 0 kalır.
ALTER TABLE shopping_list_items
    ADD COLUMN stock_counted double precision NOT NULL DEFAULT 0 CHECK (stock_counted >= 0);

-- Fotoğraflar ------------------------------------------------------------------------------
ALTER TABLE attachments DROP CONSTRAINT attachments_record_kind_check;
ALTER TABLE attachments ADD CONSTRAINT attachments_record_kind_check
    CHECK (record_kind IN ('batch', 'tasting_note', 'support_message',
                           'work_instruction_version', 'checklist_run', 'complaint',
                           'shipment_stop', 'purchase_request'));

-- 0316'daki işlev; satın alma talebi eklendi.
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
        WHEN 'purchase_request' THEN 'purchase_requests' END;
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
