-- Muhasebeye aktarım (0304, #2272): teslimat, iade, depozito hareketi ve mal kabul satırlarının
-- xlsx/CSV dosyası olarak dışarı verilmesi. Fatura, irsaliye, tahsilat, ödeme ve cari bakiye yok.
--
--   accounting_export_mappings   kayıt türü başına sütun eşleştirme ayarı,
--   accounting_export_batches    bir aktarım: tür, dönem ve müşteri/tedarikçi filtresi,
--   accounting_export_rows       aktarımın satırları. Satır aynı zamanda kaydın "aktarıldı"
--                                işaretidir; dosya her indirmede bu satırlardan yazılır.
--
-- Aktarım ve satırlar yalnız eklenir. Bir kaydın tek `record` satırı olur: yinelenen aktarım
-- kaydı ikinci kez işaretleyemez. Kayıt sonradan düzeltilirse sonraki aktarım eski satırı bir
-- `reversal` ile geri alır ve yeni değeri `replacement` ile yazar; bir satır bir kez geri alınır.
SET LOCAL ROLE app_owner;

CREATE TABLE accounting_export_mappings (
    id                uuid PRIMARY KEY,
    workspace_id      uuid NOT NULL REFERENCES workspaces (id) ON DELETE CASCADE,
    export_kind       text NOT NULL
                      CHECK (export_kind IN ('delivery', 'return', 'deposit', 'purchase')),
    -- Sıralı sütunlar: [{"header", "field" | "constant"}]. İçeriği sunucu denetler.
    columns           jsonb NOT NULL CHECK (jsonb_typeof(columns) = 'array'
                          AND jsonb_array_length(columns) BETWEEN 1 AND 60),
    date_format       text NOT NULL DEFAULT 'iso' CHECK (date_format IN ('iso', 'dmy', 'mdy')),
    decimal_separator text NOT NULL DEFAULT 'dot' CHECK (decimal_separator IN ('dot', 'comma')),
    created_at        timestamptz NOT NULL DEFAULT now(),
    updated_at        timestamptz NOT NULL DEFAULT now(),
    deleted_at        timestamptz,
    version           bigint NOT NULL DEFAULT 1,
    created_by        uuid REFERENCES users (id),
    updated_by        uuid REFERENCES users (id),
    UNIQUE (workspace_id, id),
    UNIQUE (workspace_id, export_kind)
);

CREATE TABLE accounting_export_batches (
    id           uuid PRIMARY KEY,
    workspace_id uuid NOT NULL REFERENCES workspaces (id) ON DELETE CASCADE,
    export_kind  text NOT NULL
                 CHECK (export_kind IN ('delivery', 'return', 'deposit', 'purchase')),
    -- Dönem; iki gün de dahildir ve işletmenin saat dilimindedir.
    period_start date NOT NULL,
    period_end   date NOT NULL,
    customer_id  uuid,
    supplier_id  uuid,
    created_at   timestamptz NOT NULL DEFAULT now(),
    created_by   uuid REFERENCES users (id),
    UNIQUE (workspace_id, id),
    UNIQUE (workspace_id, id, export_kind),
    CHECK (period_end >= period_start),
    CHECK (customer_id IS NULL OR export_kind <> 'purchase'),
    CHECK (supplier_id IS NULL OR export_kind = 'purchase'),
    FOREIGN KEY (workspace_id, customer_id) REFERENCES customers (workspace_id, id),
    FOREIGN KEY (workspace_id, supplier_id) REFERENCES suppliers (workspace_id, id)
);

-- `record_id` türüne göre farklı bir tablodadır (`record_kind`), bu yüzden dış anahtarı yoktur;
-- satırları yalnız sunucu, kaynak kayıtları okuyarak yazar.
CREATE TABLE accounting_export_rows (
    id           uuid PRIMARY KEY,
    workspace_id uuid NOT NULL REFERENCES workspaces (id) ON DELETE CASCADE,
    batch_id     uuid NOT NULL,
    export_kind  text NOT NULL,
    row_no       integer NOT NULL CHECK (row_no > 0),
    row_type     text NOT NULL CHECK (row_type IN ('record', 'reversal', 'replacement')),
    record_kind  text NOT NULL CHECK (record_kind IN (
                     'delivery_line', 'return_line', 'return_credit', 'complaint_credit',
                     'deposit', 'purchase_line')),
    record_id    uuid NOT NULL,
    -- Müşteri veya tedarikçi.
    party_id     uuid,
    -- Karşılaştırılan değerler: biri değişirse düzeltme satırı üretilir. Ad değişikliği üretmez.
    booked       jsonb NOT NULL,
    -- Dosyaya yazılan değerler (alan -> metin).
    details      jsonb NOT NULL,
    reverses_id  uuid,
    created_at   timestamptz NOT NULL DEFAULT now(),
    created_by   uuid REFERENCES users (id),
    UNIQUE (workspace_id, id),
    UNIQUE (workspace_id, batch_id, row_no),
    CHECK ((row_type = 'reversal') = (reverses_id IS NOT NULL)),
    FOREIGN KEY (workspace_id, batch_id, export_kind)
        REFERENCES accounting_export_batches (workspace_id, id, export_kind) ON DELETE CASCADE,
    FOREIGN KEY (workspace_id, reverses_id) REFERENCES accounting_export_rows (workspace_id, id)
);
CREATE UNIQUE INDEX accounting_export_rows_record_once_idx
    ON accounting_export_rows (workspace_id, record_kind, record_id) WHERE row_type = 'record';
CREATE UNIQUE INDEX accounting_export_rows_reversed_once_idx
    ON accounting_export_rows (workspace_id, reverses_id) WHERE reverses_id IS NOT NULL;
CREATE INDEX accounting_export_rows_record_idx
    ON accounting_export_rows (workspace_id, export_kind, record_kind, record_id);

SELECT secure_workspace_table('accounting_export_mappings', 'standard', 'SELECT, INSERT, UPDATE');
SELECT secure_workspace_table(t, 'append', 'SELECT, INSERT') FROM unnest(ARRAY[
    'accounting_export_batches', 'accounting_export_rows']) t;

RESET ROLE;
