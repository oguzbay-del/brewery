-- #1568 (E64): davet belirteciyle salt okunur önizleme. Çalışma alanı adı, rol adı, bitiş ve durum
-- döner. Süresi dolmuş davet 'expired' görünür; kabul edilmiş, iptal edilmiş, silinmiş ya da
-- bilinmeyen davet bulunmaz (404). find_invitation_by_token_hash değişmez: kabul süresi dolmuş
-- daveti hâlâ 404 sayar (adr/0009 › 6.3). Sahip kararı #1152 (06.12.2026 ve 12.12.2026).
SET LOCAL ROLE app_owner;

CREATE FUNCTION preview_invitation_by_token_hash(p_token_hash bytea)
    RETURNS TABLE (workspace_name text, role_name text, expires_at timestamptz, status text)
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path = pg_catalog, public, pg_temp
    AS $$
    SELECT w.name, r.name, i.expires_at,
           CASE WHEN i.expires_at > now() THEN 'pending' ELSE 'expired' END
    FROM invitations i
    JOIN workspaces w ON w.id = i.workspace_id AND w.deleted_at IS NULL
    JOIN roles r ON r.workspace_id = i.workspace_id AND r.id = i.role_id AND r.deleted_at IS NULL
    WHERE i.token_hash = p_token_hash
      AND i.accepted_at IS NULL AND i.revoked_at IS NULL AND i.deleted_at IS NULL
$$;

REVOKE ALL ON FUNCTION preview_invitation_by_token_hash(bytea) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION preview_invitation_by_token_hash(bytea) TO app_api;

RESET ROLE;
