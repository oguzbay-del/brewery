-- E58: hesap silme, başka üyesi olan Ev çalışma alanını silmez.
--
-- 0221'deki koşul (`HAVING count(*) = 1`) yalnız silinen kullanıcının üyelik satırını sayıyordu ve
-- her zaman doğruydu; Ev'deki herhangi bir üyenin hesabı silinince çalışma alanının tamamı
-- silinirdi. İşletmeden Ev'e geçen çalışma alanında personel kaldığı için bu yol artık açıktır.
-- Üç kural:
--   * Yalnız etkin üyeler sayılır: devre dışı üye çalışma alanını silinmekten korumaz, kendisi
--     de başkasının çalışma alanını sildirmez.
--   * Başka etkin üyesi olan Ev çalışma alanının tek yöneticisi, İşletme'deki gibi `last_owner`
--     alır. Yoksa mod Ev'e çevrilerek personel yöneticisiz bırakılabilirdi.
--   * Silinmeyen her Ev çalışma alanında kullanıcının üyeliği kapanır.
-- İşlevin geri kalanı 0221 ile aynıdır; haklar korunur (CREATE OR REPLACE).
SET LOCAL ROLE app_owner;

CREATE OR REPLACE FUNCTION account_deletion_soft_delete_home(p_user_id uuid)
    RETURNS SETOF uuid
    LANGUAGE plpgsql VOLATILE SECURITY DEFINER
    SET search_path = pg_catalog, public, pg_temp
    AS $$
DECLARE
    v_workspace_id uuid;
    v_purged uuid[] := '{}';
BEGIN
    PERFORM 1
    FROM account_deletion_requests r
    WHERE r.user_id = p_user_id AND r.status = 'pending' AND r.purge_at <= now()
    FOR UPDATE;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'due_pending_deletion_required'
            USING ERRCODE = 'insufficient_privilege';
    END IF;

    -- The only administrator cannot leave the other active members (as in
    -- account_deletion_leave_business).
    IF EXISTS (
        SELECT 1
        FROM workspaces w
        JOIN workspace_members m ON m.workspace_id = w.id
        WHERE w.mode = 'home'
          AND w.deleted_at IS NULL
          AND m.user_id = p_user_id
          AND m.status = 'active'
          AND m.deleted_at IS NULL
          AND EXISTS (
              SELECT 1
              FROM workspace_members other_member
              WHERE other_member.workspace_id = w.id
                AND other_member.user_id <> p_user_id
                AND other_member.status = 'active'
                AND other_member.deleted_at IS NULL
          )
          -- The administrators are this user and nobody else.
          AND (
              SELECT array_agg(DISTINCT admin_member.user_id)
              FROM workspace_members admin_member
              JOIN role_assignments ra
                ON ra.workspace_id = admin_member.workspace_id
               AND ra.member_id = admin_member.id
               AND ra.deleted_at IS NULL
               AND ra.scope_kind IS NULL
              JOIN roles r
                ON r.workspace_id = ra.workspace_id AND r.id = ra.role_id
               AND r.deleted_at IS NULL
              JOIN role_permissions rp
                ON rp.workspace_id = r.workspace_id AND rp.role_id = r.id
               AND rp.permission = 'users.manage'
              WHERE admin_member.workspace_id = w.id
                AND admin_member.status = 'active'
                AND admin_member.deleted_at IS NULL
          ) = ARRAY[p_user_id]
    ) THEN
        RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'last_owner';
    END IF;

    -- A Home workspace with only this active member can be purged immediately after the request
    -- grace period. Shared Home workspaces remain; only this user's membership is disabled.
    FOR v_workspace_id IN
        SELECT w.id
        FROM workspaces w
        JOIN workspace_members m ON m.workspace_id = w.id
        WHERE w.mode = 'home'
          AND m.user_id = p_user_id
          AND m.status = 'active'
          AND m.deleted_at IS NULL
          AND NOT EXISTS (
              SELECT 1
              FROM workspace_members other_member
              WHERE other_member.workspace_id = w.id
                AND other_member.user_id <> p_user_id
                AND other_member.status = 'active'
                AND other_member.deleted_at IS NULL
          )
        ORDER BY w.id
    LOOP
        UPDATE workspaces
        SET deleted_at = COALESCE(deleted_at, now())
        WHERE id = v_workspace_id;
        v_purged := v_purged || v_workspace_id;
        RETURN NEXT v_workspace_id;
    END LOOP;

    UPDATE workspace_members m
    SET status = 'disabled', deleted_at = now()
    FROM workspaces w
    WHERE w.id = m.workspace_id
      AND w.mode = 'home'
      AND m.user_id = p_user_id
      AND m.deleted_at IS NULL
      AND m.workspace_id <> ALL (v_purged);
END
$$;

RESET ROLE;
