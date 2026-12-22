-- Su eklemesi satırları (B9): `recipe_version_lines_guard` (0100) `NEW.ingredient_id` alanını
-- okur, ama `recipe_water_additions` tablosunda bu sütun yoktur. PL/pgSQL ifadeyi kısa devre
-- etmeden değerlendirir; bu yüzden su eklemesi satırına her ekleme "record \"new\" has no field
-- \"ingredient_id\"" hatası verir. İşlev, alanı `to_jsonb` ile okuyacak biçimde yenilenir;
-- davranış diğer satır tablolarında aynı kalır.
SET LOCAL ROLE app_owner;

CREATE OR REPLACE FUNCTION recipe_version_lines_guard() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
DECLARE
    v uuid;
    s text;
BEGIN
    IF TG_OP = 'DELETE' AND pg_trigger_depth() > 1 THEN
        RETURN OLD;
    END IF;
    -- Başvurulan malzeme kalıcı silinince yabancı anahtar eylemi `ingredient_id`'yi boşaltır
    -- (adr/0007 › 6.1; satır değerleri zaten kopyadır). Başka alan değişmez. Su eklemesi
    -- satırında `ingredient_id` yoktur: `to_jsonb` ile okunur.
    IF TG_OP = 'UPDATE' AND pg_trigger_depth() > 1
       AND to_jsonb(NEW) ? 'ingredient_id'
       AND to_jsonb(NEW) ->> 'ingredient_id' IS NULL
       AND to_jsonb(OLD) ->> 'ingredient_id' IS NOT NULL
       AND (to_jsonb(NEW) - ARRAY['ingredient_id', 'version', 'updated_at'])
           = (to_jsonb(OLD) - ARRAY['ingredient_id', 'version', 'updated_at']) THEN
        RETURN NEW;
    END IF;
    FOR v IN
        SELECT DISTINCT x FROM unnest(ARRAY[
            CASE WHEN TG_OP <> 'INSERT' THEN OLD.recipe_version_id END,
            CASE WHEN TG_OP <> 'DELETE' THEN NEW.recipe_version_id END]) x
        WHERE x IS NOT NULL
        ORDER BY x
    LOOP
        SELECT status INTO s FROM recipe_versions
        WHERE id = v AND workspace_id = coalesce(NEW.workspace_id, OLD.workspace_id)
        FOR SHARE;
        IF s IS NOT NULL AND s <> 'draft' THEN
            RAISE EXCEPTION 'lines of a published recipe version are immutable (% rejected)', TG_OP
                USING ERRCODE = 'integrity_constraint_violation';
        END IF;
    END LOOP;
    RETURN CASE TG_OP WHEN 'DELETE' THEN OLD ELSE NEW END;
END
$$;

RESET ROLE;
