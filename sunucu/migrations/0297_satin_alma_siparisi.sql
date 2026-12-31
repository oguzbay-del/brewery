-- Satın alma siparişi (0297): talepler, siparişler, satırlar, revizyonlar ve onay ayarları.
-- Tüm tablolar çalışma alanına aittir ve RLS altındadır. Sipariş numarası sayaçları
-- `document_number_counters` üzerinden uygulama tarafından üretilir (SA-YYYY-NNNNN).
SET LOCAL ROLE app_owner;

-- purchase_requests -------------------------------------------------------------------------
-- Satın alma talebi. Talep onaylanıp siparişe dönüştürüldüğünde `purchase_orders.request_id`
-- bu kayda bağlanır. Tutarlar talep para biriminde, `base_amount` ise ana para karşılığıdır.
CREATE TABLE purchase_requests (
    id                  uuid PRIMARY KEY,
    workspace_id        uuid NOT NULL REFERENCES workspaces (id) ON DELETE CASCADE,
    request_number      text NOT NULL CHECK (char_length(request_number) BETWEEN 1 AND 40),
    title               text NOT NULL CHECK (char_length(title) BETWEEN 1 AND 200),
    description         text,
    supplier_id         uuid,
    warehouse_id        uuid,
    requested_by        uuid REFERENCES users (id),
    needed_by           date,
    currency            char(3) NOT NULL DEFAULT 'TRY' CHECK (currency ~ '^[A-Z]{3}$'),
    base_currency       char(3) NOT NULL DEFAULT 'TRY' CHECK (base_currency ~ '^[A-Z]{3}$'),
    exchange_rate       numeric(19,6) NOT NULL DEFAULT 1 CHECK (exchange_rate > 0),
    subtotal            numeric(19,4) NOT NULL DEFAULT 0 CHECK (subtotal >= 0),
    tax_total           numeric(19,4) NOT NULL DEFAULT 0 CHECK (tax_total >= 0),
    total_amount        numeric(19,4) NOT NULL DEFAULT 0 CHECK (total_amount >= 0),
    base_amount         numeric(19,4) NOT NULL DEFAULT 0 CHECK (base_amount >= 0),
    status              text NOT NULL DEFAULT 'draft' CHECK (status IN (
                            'draft', 'submitted', 'approved', 'rejected', 'converted', 'cancelled')),
    submitted_at        timestamptz,
    approved_by         uuid REFERENCES users (id),
    approved_at         timestamptz,
    self_approval_reason text CHECK (char_length(self_approval_reason) <= 500),
    rejected_by         uuid REFERENCES users (id),
    rejected_at         timestamptz,
    rejection_reason    text,
    notes               text,
    created_at          timestamptz NOT NULL DEFAULT now(),
    updated_at          timestamptz NOT NULL DEFAULT now(),
    deleted_at          timestamptz,
    version             bigint NOT NULL DEFAULT 1,
    created_by          uuid REFERENCES users (id),
    updated_by          uuid REFERENCES users (id),
    UNIQUE (workspace_id, id),
    CHECK ((approved_by IS NULL) = (approved_at IS NULL)),
    CHECK ((rejected_by IS NULL) = (rejected_at IS NULL)),
    CHECK (approved_by IS NULL OR rejected_by IS NULL),
    CHECK (approved_by IS NULL OR created_by IS NULL OR approved_by <> created_by
           OR char_length(btrim(coalesce(self_approval_reason, ''))) > 0),
    CHECK (rejected_by IS NULL OR created_by IS NULL OR rejected_by <> created_by),
    CHECK (currency <> base_currency OR exchange_rate = 1),
    FOREIGN KEY (workspace_id, supplier_id) REFERENCES suppliers (workspace_id, id)
        ON DELETE SET NULL (supplier_id),
    FOREIGN KEY (workspace_id, warehouse_id) REFERENCES warehouses (workspace_id, id)
        ON DELETE SET NULL (warehouse_id)
);
CREATE UNIQUE INDEX purchase_requests_number_idx
    ON purchase_requests (workspace_id, request_number) WHERE deleted_at IS NULL;
CREATE INDEX purchase_requests_status_idx
    ON purchase_requests (workspace_id, status, created_at) WHERE deleted_at IS NULL;
CREATE INDEX purchase_requests_supplier_idx
    ON purchase_requests (workspace_id, supplier_id) WHERE deleted_at IS NULL;
CREATE INDEX purchase_requests_needed_idx
    ON purchase_requests (workspace_id, needed_by) WHERE deleted_at IS NULL;

-- purchase_request_lines --------------------------------------------------------------------
CREATE TABLE purchase_request_lines (
    id                  uuid PRIMARY KEY,
    workspace_id        uuid NOT NULL REFERENCES workspaces (id) ON DELETE CASCADE,
    request_id          uuid NOT NULL,
    line_no             integer NOT NULL CHECK (line_no > 0),
    item_id             uuid,
    description         text NOT NULL DEFAULT '' CHECK (char_length(description) <= 500),
    quantity            numeric(19,4) NOT NULL CHECK (quantity > 0),
    unit                text NOT NULL CHECK (char_length(unit) BETWEEN 1 AND 20),
    unit_price          numeric(19,4) NOT NULL DEFAULT 0 CHECK (unit_price >= 0),
    discount_pct        numeric(5,2) NOT NULL DEFAULT 0 CHECK (discount_pct BETWEEN 0 AND 100),
    tax_rate            numeric(5,2) NOT NULL DEFAULT 0 CHECK (tax_rate BETWEEN 0 AND 100),
    line_subtotal       numeric(19,4) NOT NULL DEFAULT 0 CHECK (line_subtotal >= 0),
    line_tax            numeric(19,4) NOT NULL DEFAULT 0 CHECK (line_tax >= 0),
    line_total          numeric(19,4) NOT NULL DEFAULT 0 CHECK (line_total >= 0),
    notes               text,
    created_at          timestamptz NOT NULL DEFAULT now(),
    updated_at          timestamptz NOT NULL DEFAULT now(),
    deleted_at          timestamptz,
    version             bigint NOT NULL DEFAULT 1,
    created_by          uuid REFERENCES users (id),
    updated_by          uuid REFERENCES users (id),
    UNIQUE (workspace_id, id),
    CHECK (item_id IS NOT NULL OR char_length(btrim(description)) > 0),
    FOREIGN KEY (workspace_id, request_id) REFERENCES purchase_requests (workspace_id, id)
        ON DELETE CASCADE,
    FOREIGN KEY (workspace_id, item_id) REFERENCES purchase_items (workspace_id, id)
        ON DELETE SET NULL (item_id)
);
CREATE UNIQUE INDEX purchase_request_lines_line_idx
    ON purchase_request_lines (workspace_id, request_id, line_no) WHERE deleted_at IS NULL;
CREATE INDEX purchase_request_lines_item_idx
    ON purchase_request_lines (workspace_id, item_id) WHERE deleted_at IS NULL;

-- purchase_orders ---------------------------------------------------------------------------
-- Satın alma siparişi. `approval_level` onay matrisinin bu sipariş için uyguladığı seviyeyi
-- taşır; kendi siparişini onaylama veritabanı kısıtıyla da engellenir (SA-02). Tek yöneticili
-- işletmede kendi onayı yalnız `self_approval_reason` yazılarak, kayıt altında yapılabilir.
-- `confirmed_date` tedarikçinin teyit ettiği teslim tarihidir.
CREATE TABLE purchase_orders (
    id                      uuid PRIMARY KEY,
    workspace_id            uuid NOT NULL REFERENCES workspaces (id) ON DELETE CASCADE,
    order_number            text NOT NULL CHECK (char_length(order_number) BETWEEN 1 AND 40),
    request_id              uuid,
    supplier_id             uuid NOT NULL,
    warehouse_id            uuid,
    order_date              date NOT NULL DEFAULT CURRENT_DATE,
    expected_date           date,
    confirmed_date          date,
    currency                char(3) NOT NULL DEFAULT 'TRY' CHECK (currency ~ '^[A-Z]{3}$'),
    base_currency           char(3) NOT NULL DEFAULT 'TRY' CHECK (base_currency ~ '^[A-Z]{3}$'),
    exchange_rate           numeric(19,6) NOT NULL DEFAULT 1 CHECK (exchange_rate > 0),
    subtotal                numeric(19,4) NOT NULL DEFAULT 0 CHECK (subtotal >= 0),
    tax_total               numeric(19,4) NOT NULL DEFAULT 0 CHECK (tax_total >= 0),
    total_amount            numeric(19,4) NOT NULL DEFAULT 0 CHECK (total_amount >= 0),
    base_amount             numeric(19,4) NOT NULL DEFAULT 0 CHECK (base_amount >= 0),
    status                  text NOT NULL DEFAULT 'draft' CHECK (status IN (
                                'draft', 'pending_approval', 'approved', 'rejected', 'sent', 'confirmed',
                                'partially_received', 'received', 'cancelled', 'closed')),
    approval_level          text NOT NULL DEFAULT 'none' CHECK (approval_level IN (
                                'none', 'single', 'manager')),
    approved_by             uuid REFERENCES users (id),
    approved_at             timestamptz,
    self_approval_reason    text CHECK (char_length(self_approval_reason) <= 500),
    rejected_by             uuid REFERENCES users (id),
    rejected_at             timestamptz,
    rejection_reason        text,
    payment_terms           text,
    delivery_terms          text,
    notes                   text,
    created_at              timestamptz NOT NULL DEFAULT now(),
    updated_at              timestamptz NOT NULL DEFAULT now(),
    deleted_at              timestamptz,
    version                 bigint NOT NULL DEFAULT 1,
    created_by              uuid REFERENCES users (id),
    updated_by              uuid REFERENCES users (id),
    UNIQUE (workspace_id, id),
    CHECK (expected_date IS NULL OR expected_date >= order_date),
    CHECK ((approved_by IS NULL) = (approved_at IS NULL)),
    CHECK ((rejected_by IS NULL) = (rejected_at IS NULL)),
    CHECK (approved_by IS NULL OR rejected_by IS NULL),
    CHECK (approved_by IS NULL OR created_by IS NULL OR approved_by <> created_by
           OR char_length(btrim(coalesce(self_approval_reason, ''))) > 0),
    CHECK (rejected_by IS NULL OR created_by IS NULL OR rejected_by <> created_by),
    CHECK (currency <> base_currency OR exchange_rate = 1),
    CHECK (approval_level = 'none'
           OR status IN ('draft', 'pending_approval', 'rejected', 'cancelled')
           OR approved_by IS NOT NULL),
    FOREIGN KEY (workspace_id, request_id) REFERENCES purchase_requests (workspace_id, id)
        ON DELETE SET NULL (request_id),
    FOREIGN KEY (workspace_id, supplier_id) REFERENCES suppliers (workspace_id, id),
    FOREIGN KEY (workspace_id, warehouse_id) REFERENCES warehouses (workspace_id, id)
        ON DELETE SET NULL (warehouse_id)
);
CREATE UNIQUE INDEX purchase_orders_number_idx
    ON purchase_orders (workspace_id, order_number) WHERE deleted_at IS NULL;
CREATE INDEX purchase_orders_status_idx
    ON purchase_orders (workspace_id, status, order_date) WHERE deleted_at IS NULL;
CREATE INDEX purchase_orders_supplier_idx
    ON purchase_orders (workspace_id, supplier_id) WHERE deleted_at IS NULL;
CREATE INDEX purchase_orders_request_idx
    ON purchase_orders (workspace_id, request_id) WHERE request_id IS NOT NULL AND deleted_at IS NULL;

-- purchase_order_lines ----------------------------------------------------------------------
CREATE TABLE purchase_order_lines (
    id                      uuid PRIMARY KEY,
    workspace_id            uuid NOT NULL REFERENCES workspaces (id) ON DELETE CASCADE,
    order_id                uuid NOT NULL,
    line_no                 integer NOT NULL CHECK (line_no > 0),
    item_id                 uuid,
    description             text NOT NULL DEFAULT '' CHECK (char_length(description) <= 500),
    quantity                numeric(19,4) NOT NULL CHECK (quantity > 0),
    unit                    text NOT NULL CHECK (char_length(unit) BETWEEN 1 AND 20),
    unit_price              numeric(19,4) NOT NULL DEFAULT 0 CHECK (unit_price >= 0),
    discount_pct            numeric(5,2) NOT NULL DEFAULT 0 CHECK (discount_pct BETWEEN 0 AND 100),
    tax_rate                numeric(5,2) NOT NULL DEFAULT 0 CHECK (tax_rate BETWEEN 0 AND 100),
    line_subtotal           numeric(19,4) NOT NULL DEFAULT 0 CHECK (line_subtotal >= 0),
    line_tax                numeric(19,4) NOT NULL DEFAULT 0 CHECK (line_tax >= 0),
    line_total              numeric(19,4) NOT NULL DEFAULT 0 CHECK (line_total >= 0),
    received_quantity       numeric(19,4) NOT NULL DEFAULT 0 CHECK (received_quantity >= 0),
    notes                   text,
    created_at              timestamptz NOT NULL DEFAULT now(),
    updated_at              timestamptz NOT NULL DEFAULT now(),
    deleted_at              timestamptz,
    version                 bigint NOT NULL DEFAULT 1,
    created_by              uuid REFERENCES users (id),
    updated_by              uuid REFERENCES users (id),
    UNIQUE (workspace_id, id),
    CHECK (item_id IS NOT NULL OR char_length(btrim(description)) > 0),
    FOREIGN KEY (workspace_id, order_id) REFERENCES purchase_orders (workspace_id, id)
        ON DELETE CASCADE,
    FOREIGN KEY (workspace_id, item_id) REFERENCES purchase_items (workspace_id, id)
        ON DELETE SET NULL (item_id)
);
CREATE UNIQUE INDEX purchase_order_lines_line_idx
    ON purchase_order_lines (workspace_id, order_id, line_no) WHERE deleted_at IS NULL;
CREATE INDEX purchase_order_lines_item_idx
    ON purchase_order_lines (workspace_id, item_id) WHERE deleted_at IS NULL;

-- purchase_order_revisions ------------------------------------------------------------------
-- Siparişin her revizyonu değişmez bir anlık görüntüdür (snapshot). Yalnız eklenir; düzeltme
-- yeni revizyon satırıdır.
CREATE TABLE purchase_order_revisions (
    id              uuid PRIMARY KEY,
    workspace_id    uuid NOT NULL REFERENCES workspaces (id) ON DELETE CASCADE,
    order_id        uuid NOT NULL,
    revision_no     integer NOT NULL CHECK (revision_no > 0),
    order_version   bigint NOT NULL CHECK (order_version > 0),
    reason          text,
    snapshot        jsonb NOT NULL,
    created_at      timestamptz NOT NULL DEFAULT now(),
    created_by      uuid REFERENCES users (id),
    UNIQUE (workspace_id, id),
    FOREIGN KEY (workspace_id, order_id) REFERENCES purchase_orders (workspace_id, id)
        ON DELETE CASCADE
);
CREATE UNIQUE INDEX purchase_order_revisions_unique_idx
    ON purchase_order_revisions (workspace_id, order_id, revision_no);
CREATE INDEX purchase_order_revisions_order_idx
    ON purchase_order_revisions (workspace_id, order_id, created_at);

-- purchase_approval_settings ----------------------------------------------------------------
-- Çalışma alanı başına tek etkin onay matrisi. Eşikler ana para birimindedir; dövizli
-- siparişlerde siparişin `base_amount` değeri esas alınır.
CREATE TABLE purchase_approval_settings (
    id                          uuid PRIMARY KEY,
    workspace_id                uuid NOT NULL REFERENCES workspaces (id) ON DELETE CASCADE,
    base_currency               char(3) NOT NULL DEFAULT 'TRY' CHECK (base_currency ~ '^[A-Z]{3}$'),
    auto_approve_limit          numeric(19,4) NOT NULL DEFAULT 25000
                                    CHECK (auto_approve_limit >= 0),
    single_approval_limit       numeric(19,4) NOT NULL DEFAULT 250000
                                    CHECK (single_approval_limit >= auto_approve_limit),
    manager_approval_required   boolean NOT NULL DEFAULT true,
    notes                       text,
    created_at                  timestamptz NOT NULL DEFAULT now(),
    updated_at                  timestamptz NOT NULL DEFAULT now(),
    deleted_at                  timestamptz,
    version                     bigint NOT NULL DEFAULT 1,
    created_by                  uuid REFERENCES users (id),
    updated_by                  uuid REFERENCES users (id),
    UNIQUE (workspace_id, id)
);
CREATE UNIQUE INDEX purchase_approval_settings_workspace_idx
    ON purchase_approval_settings (workspace_id) WHERE deleted_at IS NULL;

SELECT secure_workspace_table(t) FROM unnest(ARRAY[
    'purchase_request_lines', 'purchase_order_lines']) t;
-- Belgeler kalıcı silinmez (iptal edilir): siparişin silinmesi değişmez revizyon defterini
-- zincirleme siler.
SELECT secure_workspace_table(t, 'standard', 'SELECT, INSERT, UPDATE') FROM unnest(ARRAY[
    'purchase_requests', 'purchase_orders', 'purchase_approval_settings']) t;

-- Revizyon kayıtları değişmez defterdir; uygulama yalnız okur ve ekler.
SELECT secure_workspace_table('purchase_order_revisions', 'append', 'SELECT, INSERT');

RESET ROLE;
