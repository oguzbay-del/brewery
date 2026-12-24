-- #890 (K65): bir mağaza aboneliği tek satırdır (UNIQUE source, external_id). RLS başka çalışma
-- alanının satırını göstermez; bu iki dar işlev yalnız gereken tek bilgiyi verir.
SET LOCAL ROLE app_owner;

CREATE POLICY owner_read ON subscriptions FOR SELECT TO app_owner USING (true);

-- API: abonelik başka bir çalışma alanında hâlâ erişim veriyor mu? Yalnız evet ya da hayır.
CREATE FUNCTION subscription_live_elsewhere(p_source text, p_external_id text, p_workspace_id uuid)
    RETURNS boolean
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path = pg_catalog, public, pg_temp
    AS $$
    SELECT EXISTS (
        SELECT 1 FROM subscriptions s
        WHERE s.source = p_source AND s.external_id = p_external_id
          AND p_workspace_id = (SELECT app_workspace_id())
          AND s.workspace_id <> p_workspace_id
          AND s.deleted_at IS NULL AND s.status IN ('active', 'grace')
          AND (s.period_ends_at IS NULL OR s.period_ends_at > now()))
$$;

-- Worker: aboneliğin satırı hangi çalışma alanında? Taşıma o alanın RLS bağlamında yapılır.
CREATE FUNCTION subscription_holder(p_source text, p_external_id text)
    RETURNS uuid
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path = pg_catalog, public, pg_temp
    AS $$
    SELECT s.workspace_id FROM subscriptions s
    WHERE s.source = p_source AND s.external_id = p_external_id
$$;

REVOKE ALL ON FUNCTION subscription_live_elsewhere(text, text, uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION subscription_holder(text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION subscription_live_elsewhere(text, text, uuid) TO app_api;
GRANT EXECUTE ON FUNCTION subscription_holder(text, text) TO app_worker;

RESET ROLE;
