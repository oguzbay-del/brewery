-- Üye listesinde görünen ad (#1007, E57). `users` satırlarını RLS yalnız sahibine gösterir;
-- bu işlev yalnız isteğin çalışma alanındaki üyelerin görünen adını verir (e-posta vermez).
-- Yetki denetimi API'dedir (`members_list`: users.manage).
SET LOCAL ROLE app_owner;

CREATE FUNCTION workspace_member_names(p_workspace_id uuid)
    RETURNS TABLE (user_id uuid, display_name text)
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path = pg_catalog, public, pg_temp
    AS $$
    SELECT u.id, u.display_name
    FROM workspace_members m
    JOIN users u ON u.id = m.user_id AND u.deleted_at IS NULL
    WHERE m.workspace_id = p_workspace_id
      AND p_workspace_id = (SELECT app_workspace_id())
      AND m.deleted_at IS NULL
      AND u.display_name <> ''
$$;

REVOKE ALL ON FUNCTION workspace_member_names(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION workspace_member_names(uuid) TO app_api;

RESET ROLE;
