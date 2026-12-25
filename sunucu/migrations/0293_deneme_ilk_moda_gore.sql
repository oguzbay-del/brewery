-- Deneme süresi ilk seçilen moda göre sayılır (K79; Oğuz, 25.12.2026). E58 ile mod her an
-- değişebildiği için süre güncel moda bağlanamaz: 1. aydan sonra İşletme'ye geçen Ev denemesi
-- hemen biterdi.
--
-- `trial_mode` boş: mod hiç değişmedi, `mode` geçerlidir. İlk mod değişikliğinde eski mod yazılır
-- ve sonra değişmez. Böylece eski satır ve ekleme yolu değişmez, geri doldurma gerekmez.
SET LOCAL ROLE app_owner;

ALTER TABLE workspaces
    ADD COLUMN trial_mode text CHECK (trial_mode IN ('home', 'business'));

CREATE FUNCTION workspaces_keep_trial_mode() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path = pg_catalog, public, pg_temp
    AS $$
BEGIN
    NEW.trial_mode := COALESCE(OLD.trial_mode,
        CASE WHEN NEW.mode IS DISTINCT FROM OLD.mode THEN OLD.mode END);
    RETURN NEW;
END
$$;

CREATE TRIGGER keep_trial_mode BEFORE UPDATE ON workspaces
    FOR EACH ROW EXECUTE FUNCTION workspaces_keep_trial_mode();

CREATE OR REPLACE FUNCTION billing_trial_candidates(
    p_now timestamptz, p_home_months integer, p_business_months integer,
    p_limit integer DEFAULT 1000)
    RETURNS TABLE (workspace_id uuid, created_at timestamptz, mode text)
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path = pg_catalog, public, pg_temp
    AS $$
    -- `mode`: deneme süresini belirleyen mod.
    SELECT w.id, w.created_at, COALESCE(w.trial_mode, w.mode) FROM workspaces w
    WHERE w.deleted_at IS NULL
      AND w.created_at + make_interval(months => CASE WHEN COALESCE(w.trial_mode, w.mode) = 'home'
                                                      THEN p_home_months
                                                      ELSE p_business_months END)
          BETWEEN p_now AND p_now + interval '8 days'
    LIMIT p_limit
$$;

RESET ROLE;
