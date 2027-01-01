-- İşletme uyarıları (#2280, kapsam 2.9): bekleyen onay, geciken teslimat, biten belge, yetersiz
-- stok, reddedilen teslimat, yaklaşan son tüketim, müşteride süreyi aşan fıçı, geciken hat
-- temizliği, yeni şikayet ve geciken kontrol listesi. Worker düzenli aralıkla işletme
-- alanlarını sorar; yalnız kimlik döner. Kayıtları sonra çalışma alanı bağlamında okur.
SET LOCAL ROLE app_owner;

CREATE FUNCTION business_alert_workspaces()
    RETURNS SETOF uuid
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path = pg_catalog, public, pg_temp
    AS $$
    SELECT w.id FROM workspaces w WHERE w.mode = 'business' AND w.deleted_at IS NULL ORDER BY w.id
$$;
REVOKE ALL ON FUNCTION business_alert_workspaces() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION business_alert_workspaces() TO app_worker;

RESET ROLE;
