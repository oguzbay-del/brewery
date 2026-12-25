-- #2071: başka çalışma alanında canlı olduğu için uygulanmayan mağaza aboneliği bir destek talebi
-- bırakır. Aboneliği tutan alan bitince worker onu yeniden uygular. Bu işlev yalnız artık
-- uygulanabilecek talepleri verir.
SET LOCAL ROLE app_owner;

CREATE FUNCTION subscription_requests_now_free()
    RETURNS TABLE (workspace_id uuid, id uuid, external_id text)
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path = pg_catalog, public, pg_temp
    AS $$
    SELECT r.workspace_id, r.id, r.diagnostics ->> 'external_id'
    FROM support_requests r
    WHERE r.deleted_at IS NULL
      -- Yalnız sistemin açtığı talep: üye kendi talebine bu `diagnostics` değerlerini yazabilir.
      AND r.created_by IS NULL
      AND r.topic = 'subscription'
      AND r.status IN ('open', 'answered')
      AND r.diagnostics ->> 'kind' = 'other_workspace'
      AND r.diagnostics ->> 'source' = 'app_store'
      AND r.diagnostics ->> 'external_id' IS NOT NULL
      -- Bir kez uygulanan talep yeniden açılsa da ikinci kez uygulanmaz.
      AND r.diagnostics ->> 'applied_at' IS NULL
      AND NOT EXISTS (
          SELECT 1 FROM subscriptions s
          WHERE s.source = 'app_store' AND s.external_id = r.diagnostics ->> 'external_id'
            AND s.workspace_id <> r.workspace_id
            AND s.deleted_at IS NULL AND s.status IN ('active', 'grace')
            AND (s.period_ends_at IS NULL OR s.period_ends_at > now()))
      -- Alanda başka canlı abonelik varken uygulama reddedilir ve ikinci bir talep açılır.
      AND NOT EXISTS (
          SELECT 1 FROM subscriptions s
          WHERE s.workspace_id = r.workspace_id
            AND (s.source <> 'app_store' OR s.external_id <> r.diagnostics ->> 'external_id')
            AND s.deleted_at IS NULL AND s.status IN ('active', 'grace')
            AND (s.period_ends_at IS NULL OR s.period_ends_at > now()))
    -- Her saat başka sıra: uygulanamayan 100 talep sonrakileri bekletmez.
    ORDER BY md5(r.id::text || date_trunc('hour', now())::text)
    LIMIT 100
$$;

REVOKE ALL ON FUNCTION subscription_requests_now_free() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION subscription_requests_now_free() TO app_worker;

RESET ROLE;
