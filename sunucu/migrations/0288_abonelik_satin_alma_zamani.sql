-- #890: erişimi veren App Store işleminin satın alma zamanı. İade edilen satırdan sonra satın
-- alınmış bir işlem, bildirimi iadeden önce imzalanmış olsa da uygulanır.
SET LOCAL ROLE app_owner;

ALTER TABLE subscriptions ADD COLUMN store_purchased_at timestamptz;

RESET ROLE;
