-- "Ajandan gelenler" kutusu (M6): bir kullanıcının kendi ajanıyla yazdığı kayıtlar denetim
-- izinden okunur. Kısmi dizin yalnız OAuth yazmalarını tutar, diğer denetim satırlarına yük olmaz.
SET LOCAL ROLE app_owner;

CREATE INDEX audit_log_oauth_write_idx ON audit_log (workspace_id, actor_id, created_at DESC)
    WHERE action = 'oauth.write';

RESET ROLE;
