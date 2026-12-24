-- #890: App Store iadesi tek bir işlemi geri alır. Satır, erişimi veren işlemin kimliğini tutar:
-- eski bir işlemin iadesi güncel dönemi bitirmez (plan değişikliğinden sonra da).
SET LOCAL ROLE app_owner;

ALTER TABLE subscriptions
    ADD COLUMN store_transaction_id text CHECK (char_length(store_transaction_id) <= 100);

RESET ROLE;
