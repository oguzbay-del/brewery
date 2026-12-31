-- Yetki matrisi v2 (0310): paketleme, planlama, servis, şikayet ve kontrol listesi yetkileri.
-- Yeni kodlar `role_permissions` CHECK kısıtına eklenir; var olan tam yetkili yönetici rolleri
-- yeni yetkileri alır. Kısıtlanmış yönetici rolleri ve diğer roller değişmez. Yeni hazır roller
-- (`technical_service`) çalışma alanı oluşturulurken `authz::seed_roles` ile eklenir.
SET LOCAL ROLE app_owner;

-- 1) role_permissions permission CHECK: eski ifade korunur, yeni kodlar eklenir.
DO $$
DECLARE
    c          record;
    inner_expr text;
    added      text := quote_literal('purchasing.request') || ', ' ||
                        quote_literal('packaging.view') || ', ' ||
                        quote_literal('packaging.manage') || ', ' ||
                        quote_literal('planning.view') || ', ' ||
                        quote_literal('planning.manage') || ', ' ||
                        quote_literal('service.view') || ', ' ||
                        quote_literal('service.manage') || ', ' ||
                        quote_literal('complaints.view') || ', ' ||
                        quote_literal('complaints.create') || ', ' ||
                        quote_literal('complaints.manage') || ', ' ||
                        quote_literal('complaints.return') || ', ' ||
                        quote_literal('checklists.view') || ', ' ||
                        quote_literal('checklists.manage');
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

-- 2) Var olan tam yetkili yönetici rolleri yeni yetkileri alır. 0295 sonrası tam yönetici 28
--    yetkiye sahiptir; kısıtlanmış yönetici rollerinin sayısı farklıdır ve dokunulmaz.
INSERT INTO role_permissions (workspace_id, role_id, permission, created_by)
SELECT r.workspace_id, r.id, p.code, r.created_by
FROM roles r
CROSS JOIN unnest(ARRAY[
    'purchasing.request',
    'packaging.view', 'packaging.manage',
    'planning.view', 'planning.manage',
    'service.view', 'service.manage',
    'complaints.view', 'complaints.create', 'complaints.manage', 'complaints.return',
    'checklists.view', 'checklists.manage'
]::text[]) AS p(code)
WHERE r.template_key = 'admin'
  AND r.deleted_at IS NULL
  AND (
      (SELECT count(*)
       FROM role_permissions rp
       WHERE rp.workspace_id = r.workspace_id AND rp.role_id = r.id) = 28
      -- 0252 öncesinden kalan Ev yöneticisi: kap yetkisi yoktur, 0295 sonrası 25 yetkisi vardır.
      OR (
          (SELECT count(*)
           FROM role_permissions rp
           WHERE rp.workspace_id = r.workspace_id AND rp.role_id = r.id) = 25
          AND NOT EXISTS (
              SELECT 1
              FROM role_permissions rp
              WHERE rp.workspace_id = r.workspace_id
                AND rp.role_id = r.id
                AND rp.permission IN ('field.view', 'container.status', 'container.manage')
          )
      )
  )
ON CONFLICT DO NOTHING;

RESET ROLE;
