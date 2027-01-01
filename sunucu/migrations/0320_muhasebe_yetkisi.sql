-- Muhasebeye aktarım yetkisi (0320, #2272): `accounting.export`.
-- `reports.export` yetmez: Brewmaster ve İzleyici de ona sahiptir, ama fiyat ve depozito görmez.
SET LOCAL ROLE app_owner;

-- 1) role_permissions permission CHECK: eski ifade korunur, yeni kod eklenir.
DO $$
DECLARE
    c          record;
    inner_expr text;
    added      text := quote_literal('accounting.export');
    new_def    text;
BEGIN
    SELECT conname, pg_get_constraintdef(oid) AS def
      INTO c
      FROM pg_constraint
     WHERE conrelid = 'role_permissions'::regclass
       AND contype = 'c'
       AND pg_get_constraintdef(oid) LIKE '%permission%'
     ORDER BY (conname = 'role_permissions_permission_check') DESC, conname
     LIMIT 1;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'role_permissions permission check constraint not found';
    END IF;

    -- pg_get_constraintdef biçimi: CHECK (<ifade>)
    inner_expr := substr(c.def, 8, length(c.def) - 8);
    new_def := format(
        'CHECK ((%s) OR (permission IN (%s)))',
        inner_expr,
        added
    );
    EXECUTE format('ALTER TABLE role_permissions DROP CONSTRAINT %I', c.conname);
    EXECUTE format('ALTER TABLE role_permissions ADD CONSTRAINT %I %s', c.conname, new_def);
END
$$;

-- 2) Tam yetkili yönetici rolleri. 0310 sonrası tam yönetici 41 yetkiye sahiptir; 0252 öncesinden
--    kalan, kap yetkisi olmayan Ev yöneticisi 38 yetkiye. Kısıtlanmış roller değişmez.
INSERT INTO role_permissions (workspace_id, role_id, permission, created_by)
SELECT r.workspace_id, r.id, 'accounting.export', r.created_by
FROM roles r
CROSS JOIN LATERAL (
    SELECT count(*) AS held,
           count(*) FILTER (WHERE rp.permission IN (
               'field.view', 'container.status', 'container.manage')) AS containers
    FROM role_permissions rp
    WHERE rp.workspace_id = r.workspace_id AND rp.role_id = r.id
) p
WHERE r.template_key = 'admin' AND r.deleted_at IS NULL
  AND (p.held = 41 OR (p.held = 38 AND p.containers = 0))
ON CONFLICT DO NOTHING;

-- 3) Hazır yetkileri değiştirilmemiş muhasebe rolleri.
INSERT INTO role_permissions (workspace_id, role_id, permission, created_by)
SELECT r.workspace_id, r.id, 'accounting.export', r.created_by
FROM roles r
WHERE r.template_key = 'accounting' AND r.deleted_at IS NULL
  AND (SELECT array_agg(rp.permission::text ORDER BY rp.permission::text COLLATE "C")
         FROM role_permissions rp
        WHERE rp.workspace_id = r.workspace_id AND rp.role_id = r.id)
      = ARRAY['cost.view', 'purchasing.view', 'reports.export', 'sales.view']
ON CONFLICT DO NOTHING;

RESET ROLE;
