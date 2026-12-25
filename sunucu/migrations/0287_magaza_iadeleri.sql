-- #890: iade ya da iptal edilen mağaza işlemleri. İadeden önce imzalanmış bir StoreKit işlemi
-- hâlâ doğrulanır; worker bu kayda bakar ve iade edilmiş dönemi yeniden açmaz. Kayıt, iade
-- güncel dönemi bitirmese de yazılır. Çalışma alanı silinince kayıt da silinir.
SET LOCAL ROLE app_owner;

CREATE TABLE store_refunds (
    id                   uuid PRIMARY KEY,
    workspace_id         uuid NOT NULL REFERENCES workspaces (id) ON DELETE CASCADE,
    source               text NOT NULL CHECK (source IN ('app_store', 'web')),
    -- Mağazadaki abonelik kimliği (App Store originalTransactionId).
    external_id          text NOT NULL CHECK (char_length(external_id) BETWEEN 1 AND 255),
    store_transaction_id text NOT NULL CHECK (char_length(store_transaction_id) BETWEEN 1 AND 100),
    -- Mağazanın iadeyi imzaladığı an (en son iade).
    refunded_at          timestamptz NOT NULL,
    created_at           timestamptz NOT NULL DEFAULT now(),
    UNIQUE (workspace_id, id),
    UNIQUE (source, external_id, store_transaction_id)
);

SELECT secure_workspace_table('store_refunds', 'append', 'SELECT, INSERT');
-- API bu tabloyu görmez: eşitleme isteğini yalnız kuyruğa yazar, kararı worker verir.
REVOKE ALL ON store_refunds FROM app_api;
-- Aynı işlem yeniden iade edilirse yalnız zaman ilerler.
GRANT UPDATE (refunded_at) ON store_refunds TO app_worker;

RESET ROLE;
