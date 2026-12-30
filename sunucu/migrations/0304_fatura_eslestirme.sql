-- Fatura eslestirme (0304): tedarikci faturası, fatura satırları ve üçlü eslestirme sonuclari.
-- Üclü eslestirme siparis – mal kabul – fatura arasındaki farkı ölçer; varsayılan tolerans %2'dir.
-- Fark tolerans dışındaysa fatura bloke edilir; bu kararı uygulama verir, burada yalnızca sonuç
-- satırı ve bütünlük kısıtları tutulur. Tüm tablolar çalışma alanına aittir ve RLS altındadır.
SET LOCAL ROLE app_owner;

-- supplier_invoices ---------------------------------------------------------------------------
-- Tedarikci faturası başlığı. Fatura numarası çalışma alanında tekildir. `purchase_order_id`
-- isteğe bağlıdır: bir fatura tek siparisi kaplayabilir ya da çok satırdan gelebilir.
CREATE TABLE supplier_invoices (
    id                uuid PRIMARY KEY,
    workspace_id      uuid NOT NULL REFERENCES workspaces (id) ON DELETE CASCADE,
    supplier_id       uuid NOT NULL,
    purchase_order_id uuid,
    invoice_number    text NOT NULL CHECK (char_length(invoice_number) BETWEEN 1 AND 100),
    invoice_date      date NOT NULL,
    due_date          date,
    currency          char(3) NOT NULL CHECK (currency ~ '^[A-Z]{3}$'),
    exchange_rate     numeric(19,6) CHECK (exchange_rate > 0),
    net_amount        numeric(19,4) NOT NULL DEFAULT 0 CHECK (net_amount >= 0),
    tax_amount        numeric(19,4) NOT NULL DEFAULT 0 CHECK (tax_amount >= 0),
    gross_amount      numeric(19,4) NOT NULL DEFAULT 0 CHECK (gross_amount >= 0),
    -- `blocked`: eslestirme farkı tolerans dışındadır ve onay beklenemez.
    status            text NOT NULL DEFAULT 'draft' CHECK (status IN (
        'draft', 'imported', 'matched', 'blocked', 'approved', 'paid', 'cancelled')),
    source            text NOT NULL DEFAULT 'manual' CHECK (source IN ('manual', 'csv', 'api')),
    imported_at       timestamptz,
    notes             text,
    created_at        timestamptz NOT NULL DEFAULT now(),
    updated_at        timestamptz NOT NULL DEFAULT now(),
    deleted_at        timestamptz,
    version           bigint NOT NULL DEFAULT 1,
    created_by        uuid REFERENCES users (id),
    updated_by        uuid REFERENCES users (id),
    UNIQUE (workspace_id, id),
    CHECK (due_date IS NULL OR due_date >= invoice_date),
    FOREIGN KEY (workspace_id, supplier_id) REFERENCES suppliers (workspace_id, id),
    FOREIGN KEY (workspace_id, purchase_order_id) REFERENCES purchase_orders (workspace_id, id)
        ON DELETE SET NULL (purchase_order_id)
);
CREATE UNIQUE INDEX supplier_invoices_number_idx
    ON supplier_invoices (workspace_id, lower(invoice_number)) WHERE deleted_at IS NULL;
CREATE INDEX supplier_invoices_supplier_idx
    ON supplier_invoices (workspace_id, supplier_id) WHERE deleted_at IS NULL;
CREATE INDEX supplier_invoices_status_idx
    ON supplier_invoices (workspace_id, status) WHERE deleted_at IS NULL;

-- supplier_invoice_lines ---------------------------------------------------------------------
-- Fatura satırı. `purchase_order_line_id` ve `purchase_item_id` isteğe bağlıdır; eslestirme bu
-- bağ üzerinden yürür. Mal kabul tarafı ayri bir fatura-satır baglantısı istemez; alınan miktar
-- eslestirme sonucundaki `received_quantity` olarak olculur.
CREATE TABLE supplier_invoice_lines (
    id                     uuid PRIMARY KEY,
    workspace_id           uuid NOT NULL REFERENCES workspaces (id) ON DELETE CASCADE,
    invoice_id             uuid NOT NULL,
    purchase_order_line_id uuid,
    purchase_item_id       uuid,
    line_number            integer NOT NULL DEFAULT 1 CHECK (line_number > 0),
    description            text NOT NULL CHECK (char_length(description) BETWEEN 1 AND 500),
    quantity               numeric(19,4) NOT NULL CHECK (quantity > 0),
    unit                   text NOT NULL CHECK (char_length(unit) BETWEEN 1 AND 20),
    unit_price             numeric(19,4) NOT NULL CHECK (unit_price >= 0),
    line_total             numeric(19,4) NOT NULL CHECK (line_total >= 0),
    tax_rate_pct           numeric(5,2) CHECK (tax_rate_pct >= 0 AND tax_rate_pct <= 100),
    created_at             timestamptz NOT NULL DEFAULT now(),
    updated_at             timestamptz NOT NULL DEFAULT now(),
    deleted_at             timestamptz,
    version                bigint NOT NULL DEFAULT 1,
    created_by             uuid REFERENCES users (id),
    updated_by             uuid REFERENCES users (id),
    UNIQUE (workspace_id, id),
    FOREIGN KEY (workspace_id, invoice_id) REFERENCES supplier_invoices (workspace_id, id)
        ON DELETE CASCADE,
    FOREIGN KEY (workspace_id, purchase_order_line_id)
        REFERENCES purchase_order_lines (workspace_id, id),
    FOREIGN KEY (workspace_id, purchase_item_id) REFERENCES purchase_items (workspace_id, id)
);
CREATE UNIQUE INDEX supplier_invoice_lines_number_idx
    ON supplier_invoice_lines (workspace_id, invoice_id, line_number) WHERE deleted_at IS NULL;
CREATE INDEX supplier_invoice_lines_order_idx
    ON supplier_invoice_lines (workspace_id, purchase_order_line_id)
    WHERE purchase_order_line_id IS NOT NULL;
CREATE INDEX supplier_invoice_lines_item_idx
    ON supplier_invoice_lines (workspace_id, purchase_item_id) WHERE purchase_item_id IS NOT NULL;

-- invoice_match_results ----------------------------------------------------------------------
-- Üclü eslestirme sonucu. Her çalıştırma yeni satır ekler (yalnız eklenir): beklenen (siparis),
-- alınan (mal kabul) ve faturalanan (fatura) miktar ile fiyatlar karsilastırılır. `tolerance_pct`
-- varsayılan %2; `within_tolerance` false ise `result` `blocked` olur ve fatura bloke edilir.
CREATE TABLE invoice_match_results (
    id                    uuid PRIMARY KEY,
    workspace_id          uuid NOT NULL REFERENCES workspaces (id) ON DELETE CASCADE,
    invoice_id            uuid NOT NULL,
    invoice_line_id       uuid NOT NULL,
    purchase_order_line_id uuid,
    match_kind            text NOT NULL CHECK (match_kind IN (
        'order', 'quantity', 'price', 'amount')),
    result                text NOT NULL CHECK (result IN ('match', 'variance', 'blocked')),
    expected_quantity     numeric(19,4) CHECK (expected_quantity >= 0),
    received_quantity     numeric(19,4) CHECK (received_quantity >= 0),
    billed_quantity       numeric(19,4) CHECK (billed_quantity >= 0),
    quantity_variance     numeric(19,4),
    expected_unit_price   numeric(19,4) CHECK (expected_unit_price >= 0),
    billed_unit_price     numeric(19,4) CHECK (billed_unit_price >= 0),
    price_variance        numeric(19,4),
    variance_amount       numeric(19,4),
    tolerance_pct         numeric(5,2) NOT NULL DEFAULT 2.00 CHECK (tolerance_pct >= 0),
    within_tolerance      boolean,
    notes                 text,
    created_at            timestamptz NOT NULL DEFAULT now(),
    created_by            uuid REFERENCES users (id),
    UNIQUE (workspace_id, id),
    FOREIGN KEY (workspace_id, invoice_id) REFERENCES supplier_invoices (workspace_id, id)
        ON DELETE CASCADE,
    FOREIGN KEY (workspace_id, invoice_line_id)
        REFERENCES supplier_invoice_lines (workspace_id, id) ON DELETE CASCADE,
    FOREIGN KEY (workspace_id, purchase_order_line_id)
        REFERENCES purchase_order_lines (workspace_id, id)
);
CREATE INDEX invoice_match_results_invoice_idx
    ON invoice_match_results (workspace_id, invoice_id);
CREATE INDEX invoice_match_results_line_idx
    ON invoice_match_results (workspace_id, invoice_line_id);
CREATE INDEX invoice_match_results_order_idx
    ON invoice_match_results (workspace_id, purchase_order_line_id)
    WHERE purchase_order_line_id IS NOT NULL;

SELECT secure_workspace_table(t) FROM unnest(ARRAY[
    'supplier_invoices', 'supplier_invoice_lines']) t;
-- Eslestirme sonuclari yalnız eklenir (düzeltme yeni satırdır).
SELECT secure_workspace_table('invoice_match_results', 'append', 'SELECT, INSERT');

RESET ROLE;
