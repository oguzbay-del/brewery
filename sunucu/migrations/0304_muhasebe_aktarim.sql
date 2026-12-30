-- Muhasebeye aktarım (0304): satış-dağıtım verisinin muhasebeye xlsx/CSV aktarımı.
--
-- Dört tablo:
--   accounting_export_batches            aktarım partisi (kayıt türü, dönem ve müşteri filtresi,
--                                        dosya türü, durum),
--   accounting_export_column_mappings    çalışma alanı başına sütun eşleme ayarı,
--   accounting_export_marks              aktarılan kaydın işareti (defter, yalnız eklenir),
--   accounting_export_correction_rows    düzeltilen kayıt için üretilen düzeltme satırı.
--
-- Kapsam dışı (belgeler/modul-satin-alma-satis-dagitim.md, kapsam v2): tedarikçi faturası,
-- fatura eşleştirme, ödeme, tahsilat, irsaliye ve cari bakiye tutulmaz. Bu yüzden bu göçte
-- fatura tablosu yok ve `export_kind` yalnız `delivery`, `return`, `deposit` değerlerini alır.
--
-- İşaretler ve düzeltme satırları defter gibidir: `append` kipi yalnız SELECT ve INSERT hakkı
-- verir, güncelleme ve silme yoktur. Bir parti iptal edilirse partinin `status` alanı değişir;
-- üretilmiş satırlar ve işaretler geri alınmaz (kayıt silinmez).
--
-- `record_id` kaynak kaydın kimliğidir. Teslimat, iade ve depozito hareketi farklı tablolarda
-- durur ve iade kaydı sonraki bir göçle gelir; bu yüzden çok biçimli bir dış anahtar
-- kurulamaz. Türü `export_kind`, bütünlüğü sunucu denetler.
SET LOCAL ROLE app_owner;

-- accounting_export_batches -------------------------------------------------------------------
-- Bir aktarım çalışması. Aktarılan satırlar burada sayılır only; kendisi
-- `accounting_export_marks` ve `accounting_export_correction_rows` tablolarında durur.
CREATE TABLE accounting_export_batches (
    id               uuid PRIMARY KEY,
    workspace_id     uuid NOT NULL REFERENCES workspaces (id) ON DELETE CASCADE,
    -- Kayıt türü: teslimat, iade, depozito hareketi. Fatura ve tahsilat türü yok.
    export_kind      text NOT NULL CHECK (export_kind IN ('delivery', 'return', 'deposit')),
    file_format      text NOT NULL DEFAULT 'xlsx' CHECK (file_format IN ('xlsx', 'csv')),
    -- Dönem filtresi: aktarılan kayıtların tarih aralığı (son gün dahil).
    period_start     date NOT NULL,
    period_end       date NOT NULL,
    -- Müşteri filtresi; NULL ise tüm müşterilerin kayıtları aktarılır.
    customer_id      uuid,
    status           text NOT NULL DEFAULT 'draft'
                         CHECK (status IN ('draft', 'ready', 'sent', 'void')),
    file_name        text CHECK (char_length(file_name) BETWEEN 1 AND 300),
    row_count        integer NOT NULL DEFAULT 0 CHECK (row_count >= 0),
    correction_count integer NOT NULL DEFAULT 0 CHECK (correction_count >= 0),
    generated_at     timestamptz,
    sent_at          timestamptz,
    notes            text,
    created_at       timestamptz NOT NULL DEFAULT now(),
    updated_at       timestamptz NOT NULL DEFAULT now(),
    deleted_at       timestamptz,
    version          bigint NOT NULL DEFAULT 1,
    created_by       uuid REFERENCES users (id),
    updated_by       uuid REFERENCES users (id),
    UNIQUE (workspace_id, id),
    FOREIGN KEY (workspace_id, customer_id) REFERENCES customers (workspace_id, id),
    CHECK (period_end >= period_start),
    CHECK (status <> 'sent' OR sent_at IS NOT NULL)
);
CREATE INDEX accounting_export_batches_kind_idx
    ON accounting_export_batches (workspace_id, export_kind, period_start)
    WHERE deleted_at IS NULL;
CREATE INDEX accounting_export_batches_customer_idx
    ON accounting_export_batches (workspace_id, customer_id)
    WHERE customer_id IS NOT NULL AND deleted_at IS NULL;

-- accounting_export_column_mappings ----------------------------------------------------------
-- Çalışma alanı başına sütun eşleme ayarı. Bir satır, dosyadaki tek bir sütunun kaynağını
-- tutar: `source_field` kayıttan okunan alan, `constant_value` her satıra yazılan sabit
-- değerdir; ikisinden tam olarak biri doludur. `column_order` sütunun dosyadaki sırasıdır.
CREATE TABLE accounting_export_column_mappings (
    id             uuid PRIMARY KEY,
    workspace_id   uuid NOT NULL REFERENCES workspaces (id) ON DELETE CASCADE,
    export_kind    text NOT NULL CHECK (export_kind IN ('delivery', 'return', 'deposit')),
    target_column  text NOT NULL CHECK (char_length(target_column) BETWEEN 1 AND 64),
    source_field   text CHECK (char_length(source_field) BETWEEN 1 AND 64),
    constant_value text CHECK (char_length(constant_value) <= 200),
    column_order   integer NOT NULL DEFAULT 0 CHECK (column_order >= 0),
    date_format    text CHECK (date_format IN ('iso', 'yyyy_mm_dd', 'dd_mm_yyyy')),
    number_format  text CHECK (number_format IN ('dot_decimal', 'comma_decimal')),
    active         boolean NOT NULL DEFAULT true,
    notes          text,
    created_at     timestamptz NOT NULL DEFAULT now(),
    updated_at     timestamptz NOT NULL DEFAULT now(),
    deleted_at     timestamptz,
    version        bigint NOT NULL DEFAULT 1,
    created_by     uuid REFERENCES users (id),
    updated_by     uuid REFERENCES users (id),
    UNIQUE (workspace_id, id),
    CHECK ((source_field IS NULL) <> (constant_value IS NULL))
);
CREATE UNIQUE INDEX accounting_export_column_mappings_target_idx
    ON accounting_export_column_mappings (workspace_id, export_kind, lower(target_column))
    WHERE deleted_at IS NULL;
CREATE UNIQUE INDEX accounting_export_column_mappings_source_idx
    ON accounting_export_column_mappings (workspace_id, export_kind, lower(source_field))
    WHERE deleted_at IS NULL;
CREATE UNIQUE INDEX accounting_export_column_mappings_order_idx
    ON accounting_export_column_mappings (workspace_id, export_kind, column_order)
    WHERE deleted_at IS NULL;

-- accounting_export_marks --------------------------------------------------------------------
-- Aktarılan kayıt işareti. Bir kayıt kaç partide aktarıldıysa o kadar işaret satırı olur;
-- işaret sonradan değişmez ve silinmez. `record_version` kaydın aktarım anındaki sürümüdür:
-- kayıt sonra değişirse bir düzeltme satırı gerekir.
CREATE TABLE accounting_export_marks (
    id             uuid PRIMARY KEY,
    workspace_id   uuid NOT NULL REFERENCES workspaces (id) ON DELETE CASCADE,
    batch_id       uuid NOT NULL,
    export_kind    text NOT NULL CHECK (export_kind IN ('delivery', 'return', 'deposit')),
    record_id      uuid NOT NULL,
    record_version bigint NOT NULL CHECK (record_version >= 1),
    -- Dosyadaki satır numarası; başlık hariç, 1'den başlar.
    row_no         integer NOT NULL CHECK (row_no > 0),
    created_at     timestamptz NOT NULL DEFAULT now(),
    created_by     uuid REFERENCES users (id),
    UNIQUE (workspace_id, id),
    FOREIGN KEY (workspace_id, batch_id) REFERENCES accounting_export_batches (workspace_id, id)
        ON DELETE CASCADE
);
CREATE UNIQUE INDEX accounting_export_marks_batch_row_idx
    ON accounting_export_marks (workspace_id, batch_id, row_no);
CREATE UNIQUE INDEX accounting_export_marks_record_idx
    ON accounting_export_marks (workspace_id, export_kind, record_id, batch_id);
CREATE INDEX accounting_export_marks_source_idx
    ON accounting_export_marks (workspace_id, export_kind, record_id, created_at);

-- accounting_export_correction_rows ---------------------------------------------------------
-- Düzeltme satırı: aktarılmış bir kayıt sonra düzeltilince yeni partide üretilen satır.
-- Hangi işareti düzelttiği, kaydın yeni sürümü ve dosyaya yazılan değerler burada tutulur.
-- Yalnız eklenir; hatalı bir düzeltme yeni bir partide yeni bir düzeltme satırıyla giderilir.
CREATE TABLE accounting_export_correction_rows (
    id               uuid PRIMARY KEY,
    workspace_id     uuid NOT NULL REFERENCES workspaces (id) ON DELETE CASCADE,
    batch_id         uuid NOT NULL,
    export_kind      text NOT NULL CHECK (export_kind IN ('delivery', 'return', 'deposit')),
    record_id        uuid NOT NULL,
    record_version   bigint NOT NULL CHECK (record_version >= 1),
    corrects_mark_id uuid NOT NULL,
    -- `reversal`: önceki satırın değeri geri alınır; `adjustment`: fark yazılır.
    correction_kind  text NOT NULL CHECK (correction_kind IN ('reversal', 'adjustment')),
    -- Yalnız `adjustment` için: fark, para ondalık hata üretmeyen tipte ve para birimiyle.
    amount           numeric(19,4) CHECK (amount >= 0),
    currency         char(3) CHECK (currency ~ '^[A-Z]{3}$'),
    -- Dosyaya yazılan değerler (sütun adı -> değer).
    payload          jsonb NOT NULL DEFAULT '{}'::jsonb,
    row_no           integer NOT NULL CHECK (row_no > 0),
    reason           text,
    created_at       timestamptz NOT NULL DEFAULT now(),
    created_by       uuid REFERENCES users (id),
    UNIQUE (workspace_id, id),
    FOREIGN KEY (workspace_id, batch_id) REFERENCES accounting_export_batches (workspace_id, id)
        ON DELETE CASCADE,
    FOREIGN KEY (workspace_id, corrects_mark_id)
        REFERENCES accounting_export_marks (workspace_id, id) ON DELETE CASCADE,
    CHECK ((amount IS NULL) = (currency IS NULL)),
    CHECK (correction_kind <> 'adjustment' OR amount IS NOT NULL)
);
CREATE UNIQUE INDEX accounting_export_correction_rows_batch_row_idx
    ON accounting_export_correction_rows (workspace_id, batch_id, row_no);
CREATE INDEX accounting_export_correction_rows_mark_idx
    ON accounting_export_correction_rows (workspace_id, corrects_mark_id);
CREATE INDEX accounting_export_correction_rows_source_idx
    ON accounting_export_correction_rows (workspace_id, export_kind, record_id, created_at);

-- RLS, politikalar ve haklar: `secure_workspace_table` kurar, PUBLIC'e hak verilmez.
SELECT secure_workspace_table(t) FROM unnest(ARRAY[
    'accounting_export_batches', 'accounting_export_column_mappings']) t;
SELECT secure_workspace_table('accounting_export_marks', 'append', 'SELECT, INSERT');
SELECT secure_workspace_table('accounting_export_correction_rows', 'append', 'SELECT, INSERT');

RESET ROLE;
