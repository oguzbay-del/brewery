-- Müşteri ekipmanı ve musluk/hat servisi (0308, gereksinim 2.17).
-- Ekipman kartı (tür, seri no, QR, durum); müşteriye zimmet ve iade ile imzalı teslim tutanağı;
-- aralığı ayarlanabilir hat temizliği planı ve geciken listesi; servis talebi (açık > atandı >
-- ziyaret edildi > çözüldü > kapatıldı); ziyaret kaydı (yapılan iş, kullanılan parça, fotoğraf,
-- müşteri imzası) ve müşteri bazında servis geçmişi.
-- Kurallar: her tablo `secure_workspace_table` ile RLS alır; çalışma alanlar arası bağlar
-- bileşik dış anahtardır ((workspace_id, ...)); tutanak ve durum olayı defter gibidir, yalnız
-- eklenir; para `numeric(19,4)` + `char(3)`; zamanlar UTC saklanır.
SET LOCAL ROLE app_owner;

-- customer_equipment ------------------------------------------------------------------------------
-- Ekipman kartı: soğutucu, kule, musluk, CO2 tüpü, regülatör. `qr_code` çalışma alanı başına
-- benzersizdir. Etiket hasarında yeni QR basılır, kart pasife alınır (`active = false`); kart
-- silinmez, zimmet geçmişi korunur.
CREATE TABLE customer_equipment (
    id             uuid PRIMARY KEY,
    workspace_id   uuid NOT NULL REFERENCES workspaces (id) ON DELETE CASCADE,
    kind           text NOT NULL
        CHECK (kind IN ('refrigerator', 'tower', 'faucet', 'co2_cylinder', 'regulator', 'other')),
    code           text NOT NULL CHECK (char_length(code) BETWEEN 1 AND 100),
    name           text NOT NULL DEFAULT '' CHECK (char_length(name) <= 200),
    manufacturer   text CHECK (char_length(manufacturer) <= 200),
    model          text CHECK (char_length(model) <= 200),
    serial_number  text CHECK (char_length(serial_number) BETWEEN 1 AND 100),
    qr_code        text NOT NULL CHECK (char_length(qr_code) BETWEEN 1 AND 100),
    -- Durum: depoda, zimmetli, serviste, iade alındı, hurda, kayıp.
    status         text NOT NULL DEFAULT 'in_stock'
        CHECK (status IN ('in_stock', 'assigned', 'maintenance', 'returned', 'retired', 'lost')),
    purchase_cost  numeric(19,4) CHECK (purchase_cost >= 0),
    cost_currency  char(3) CHECK (cost_currency ~ '^[A-Z]{3}$'),
    purchased_on   date,
    warranty_until date,
    active         boolean NOT NULL DEFAULT true,
    notes          text,
    search         tsvector GENERATED ALWAYS AS (
                       to_tsvector('simple', code || ' ' || name || ' '
                           || coalesce(serial_number, '') || ' '
                           || coalesce(manufacturer, '') || ' ' || coalesce(model, ''))
                   ) STORED,
    created_at     timestamptz NOT NULL DEFAULT now(),
    updated_at     timestamptz NOT NULL DEFAULT now(),
    deleted_at     timestamptz,
    version        bigint NOT NULL DEFAULT 1,
    created_by     uuid REFERENCES users (id),
    updated_by     uuid REFERENCES users (id),
    UNIQUE (workspace_id, id),
    CHECK ((purchase_cost IS NULL) = (cost_currency IS NULL))
);
CREATE UNIQUE INDEX customer_equipment_code_idx
    ON customer_equipment (workspace_id, lower(code)) WHERE deleted_at IS NULL;
CREATE UNIQUE INDEX customer_equipment_qr_idx
    ON customer_equipment (workspace_id, qr_code) WHERE deleted_at IS NULL;
CREATE UNIQUE INDEX customer_equipment_serial_idx
    ON customer_equipment (workspace_id, serial_number)
    WHERE serial_number IS NOT NULL AND deleted_at IS NULL;
CREATE INDEX customer_equipment_status_idx
    ON customer_equipment (workspace_id, status) WHERE deleted_at IS NULL;
CREATE INDEX customer_equipment_search_idx
    ON customer_equipment USING gin (search);

-- customer_equipment_assignments -------------------------------------------------------------------
-- Zimmet: bir ekipman aynı anda bir müşteriye (varsa bir teslimat noktasına) verilir.
-- `returned_at` dolu ise iade edilmiştir. Tutulanak değil, zimmet kaydıdır; iade tarihi sonradan
-- işlenir.
CREATE TABLE customer_equipment_assignments (
    id                uuid PRIMARY KEY,
    workspace_id      uuid NOT NULL REFERENCES workspaces (id) ON DELETE CASCADE,
    equipment_id      uuid NOT NULL,
    customer_id       uuid NOT NULL,
    delivery_point_id uuid,
    assignment_no     text CHECK (char_length(assignment_no) BETWEEN 1 AND 100),
    assigned_at       timestamptz NOT NULL DEFAULT now(),
    assigned_by       uuid REFERENCES users (id),
    returned_at       timestamptz,
    returned_by       uuid REFERENCES users (id),
    condition_on_out  text CHECK (char_length(condition_on_out) <= 2000),
    condition_on_in   text CHECK (char_length(condition_on_in) <= 2000),
    notes             text,
    created_at        timestamptz NOT NULL DEFAULT now(),
    updated_at        timestamptz NOT NULL DEFAULT now(),
    deleted_at        timestamptz,
    version           bigint NOT NULL DEFAULT 1,
    created_by        uuid REFERENCES users (id),
    updated_by        uuid REFERENCES users (id),
    UNIQUE (workspace_id, id),
    CHECK (returned_at IS NULL OR returned_at >= assigned_at),
    FOREIGN KEY (workspace_id, equipment_id)
        REFERENCES customer_equipment (workspace_id, id),
    FOREIGN KEY (workspace_id, customer_id)
        REFERENCES customers (workspace_id, id),
    FOREIGN KEY (workspace_id, customer_id, delivery_point_id)
        REFERENCES customer_delivery_points (workspace_id, customer_id, id)
        ON DELETE SET NULL (delivery_point_id)
);
CREATE UNIQUE INDEX customer_equipment_assignments_no_idx
    ON customer_equipment_assignments (workspace_id, assignment_no)
    WHERE assignment_no IS NOT NULL AND deleted_at IS NULL;
-- Açık zimmet başına yalnız bir kayıt.
CREATE UNIQUE INDEX customer_equipment_assignments_open_idx
    ON customer_equipment_assignments (workspace_id, equipment_id)
    WHERE returned_at IS NULL AND deleted_at IS NULL;
CREATE INDEX customer_equipment_assignments_customer_idx
    ON customer_equipment_assignments (workspace_id, customer_id, assigned_at DESC)
    WHERE deleted_at IS NULL;
CREATE INDEX customer_equipment_assignments_equipment_idx
    ON customer_equipment_assignments (workspace_id, equipment_id) WHERE deleted_at IS NULL;

-- Hurda, kayıp, pasif veya silinmiş ekipman zimmetlenmez (ekipman satırı kilitlenir: eş zamanlı
-- hurdaya ayırma sıraya girer). Zimmetin ekipmanı ve müşterisi değişmez, iade geri alınmaz:
-- imzalı tutanak bu satırı gösterir. Yeni teslim yeni zimmettir.
CREATE FUNCTION customer_equipment_assignments_guard() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
DECLARE
    item record;
BEGIN
    IF TG_OP = 'UPDATE' THEN
        IF (NEW.equipment_id, NEW.customer_id) IS DISTINCT FROM (OLD.equipment_id, OLD.customer_id)
           OR (OLD.returned_at IS NOT NULL AND NEW.returned_at IS DISTINCT FROM OLD.returned_at)
        THEN
            RAISE EXCEPTION 'an assignment keeps its equipment, customer and return time'
                USING ERRCODE = 'integrity_constraint_violation';
        END IF;
        RETURN NEW;
    END IF;
    SELECT e.status, e.active, e.deleted_at INTO item
      FROM customer_equipment e
     WHERE e.workspace_id = NEW.workspace_id AND e.id = NEW.equipment_id
       FOR NO KEY UPDATE;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'the equipment does not exist' USING ERRCODE = 'foreign_key_violation';
    END IF;
    IF item.status IN ('retired', 'lost') OR NOT item.active OR item.deleted_at IS NOT NULL THEN
        RAISE EXCEPTION 'retired, lost or inactive equipment is not assigned'
            USING ERRCODE = 'integrity_constraint_violation';
    END IF;
    RETURN NEW;
END
$$;
CREATE TRIGGER a_guard BEFORE INSERT OR UPDATE ON customer_equipment_assignments
    FOR EACH ROW EXECUTE FUNCTION customer_equipment_assignments_guard();

-- customer_equipment_handovers ---------------------------------------------------------------------
-- İmzalı teslim tutanağı (defter): zimmet ve iade anı, tutanak numarası, imza ve fotoğraf.
-- Yalnız eklenir; düzeltme yeni bir tutanak satırıdır. `signature_file_id` ve `photo_file_id`
-- `files` satırının kimliğidir (0011); dosyayı depolama katmanı tutar, bu yüzden dış anahtar yok.
CREATE TABLE customer_equipment_handovers (
    id                 uuid PRIMARY KEY,
    workspace_id       uuid NOT NULL REFERENCES workspaces (id) ON DELETE CASCADE,
    assignment_id      uuid NOT NULL,
    kind               text NOT NULL CHECK (kind IN ('assign', 'return')),
    record_no          text CHECK (char_length(record_no) BETWEEN 1 AND 100),
    handed_over_at     timestamptz NOT NULL DEFAULT now(),
    handed_over_by     uuid REFERENCES users (id),
    signer_name        text NOT NULL CHECK (char_length(signer_name) BETWEEN 1 AND 200),
    signature_file_id  uuid,
    photo_file_id      uuid,
    notes              text,
    created_at         timestamptz NOT NULL DEFAULT now(),
    created_by         uuid REFERENCES users (id),
    UNIQUE (workspace_id, id),
    -- Zimmet tutanağı imzasız kapanmaz.
    CHECK (kind <> 'assign' OR signature_file_id IS NOT NULL),
    FOREIGN KEY (workspace_id, assignment_id)
        REFERENCES customer_equipment_assignments (workspace_id, id) ON DELETE CASCADE
);
CREATE UNIQUE INDEX customer_equipment_handovers_record_idx
    ON customer_equipment_handovers (workspace_id, record_no)
    WHERE record_no IS NOT NULL;
CREATE INDEX customer_equipment_handovers_assignment_idx
    ON customer_equipment_handovers (workspace_id, assignment_id, handed_over_at);

-- line_cleaning_plans ------------------------------------------------------------------------------
-- Hat temizliği planı. `interval_days` ayarlanabilir aralıktır. `next_due_on` önbellektir:
-- `last_cleaned_at` + aralık. Aktif değilse ya da hiç temizlik yapılmadıysa NULL kalır;
-- uygulama bu planı "hemen yapılacak" sayar. Geciken liste `next_due_on < now()` sorgusudur.
CREATE TABLE line_cleaning_plans (
    id                uuid PRIMARY KEY,
    workspace_id      uuid NOT NULL REFERENCES workspaces (id) ON DELETE CASCADE,
    customer_id       uuid NOT NULL,
    delivery_point_id uuid,
    equipment_id      uuid,
    code              text NOT NULL CHECK (char_length(code) BETWEEN 1 AND 100),
    name              text NOT NULL DEFAULT '' CHECK (char_length(name) <= 200),
    line_kind         text NOT NULL DEFAULT 'beer_line'
        CHECK (line_kind IN ('beer_line', 'water_line', 'gas_line', 'other')),
    interval_days     integer NOT NULL DEFAULT 14 CHECK (interval_days BETWEEN 1 AND 365),
    last_cleaned_at   timestamptz,
    next_due_on       timestamptz,
    active            boolean NOT NULL DEFAULT true,
    notes             text,
    created_at        timestamptz NOT NULL DEFAULT now(),
    updated_at        timestamptz NOT NULL DEFAULT now(),
    deleted_at        timestamptz,
    version           bigint NOT NULL DEFAULT 1,
    created_by        uuid REFERENCES users (id),
    updated_by        uuid REFERENCES users (id),
    UNIQUE (workspace_id, id),
    FOREIGN KEY (workspace_id, customer_id) REFERENCES customers (workspace_id, id),
    FOREIGN KEY (workspace_id, customer_id, delivery_point_id)
        REFERENCES customer_delivery_points (workspace_id, customer_id, id)
        ON DELETE SET NULL (delivery_point_id),
    FOREIGN KEY (workspace_id, equipment_id)
        REFERENCES customer_equipment (workspace_id, id)
);
CREATE UNIQUE INDEX line_cleaning_plans_code_idx
    ON line_cleaning_plans (workspace_id, lower(code)) WHERE deleted_at IS NULL;
CREATE INDEX line_cleaning_plans_due_idx
    ON line_cleaning_plans (workspace_id, next_due_on)
    WHERE next_due_on IS NOT NULL AND deleted_at IS NULL;
CREATE INDEX line_cleaning_plans_customer_idx
    ON line_cleaning_plans (workspace_id, customer_id) WHERE deleted_at IS NULL;

CREATE INDEX line_cleaning_plans_equipment_idx
    ON line_cleaning_plans (workspace_id, equipment_id) WHERE equipment_id IS NOT NULL;

CREATE FUNCTION line_cleaning_plans_due_date() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
    NEW.next_due_on := CASE
        WHEN NEW.active AND NEW.last_cleaned_at IS NOT NULL
            THEN NEW.last_cleaned_at + make_interval(days => NEW.interval_days)
        ELSE NULL
    END;
    RETURN NEW;
END
$$;
CREATE TRIGGER set_due_date BEFORE INSERT OR UPDATE OF active, interval_days, last_cleaned_at
    ON line_cleaning_plans
    FOR EACH ROW EXECUTE FUNCTION line_cleaning_plans_due_date();

-- service_tickets ----------------------------------------------------------------------------------
-- Servis talebi. Durum sırası: open > assigned > visited > resolved > closed. Talep `open` açılır; durum geri
-- gitmez ve adım atlamaz.
-- Ara durum sütunu, o duruma giriş zamanını taşır; `CHECK` satırı duruma göre zorunlu sütunu
-- tutar, `guard_status` tetikleyicisi sırayı korur.
CREATE TABLE service_tickets (
    id                uuid PRIMARY KEY,
    workspace_id      uuid NOT NULL REFERENCES workspaces (id) ON DELETE CASCADE,
    ticket_no         text CHECK (char_length(ticket_no) BETWEEN 1 AND 100),
    customer_id       uuid NOT NULL,
    delivery_point_id uuid,
    equipment_id      uuid,
    status            text NOT NULL DEFAULT 'open'
        CHECK (status IN ('open', 'assigned', 'visited', 'resolved', 'closed')),
    priority          text NOT NULL DEFAULT 'normal'
        CHECK (priority IN ('low', 'normal', 'high', 'urgent')),
    subject           text NOT NULL DEFAULT '' CHECK (char_length(subject) <= 200),
    description       text,
    assigned_to       uuid REFERENCES users (id),
    opened_at         timestamptz NOT NULL DEFAULT now(),
    assigned_at       timestamptz,
    visited_at        timestamptz,
    resolved_at       timestamptz,
    closed_at         timestamptz,
    closed_by         uuid REFERENCES users (id),
    resolution        text,
    search            tsvector GENERATED ALWAYS AS (
                          to_tsvector('simple', coalesce(ticket_no, '') || ' ' || subject || ' '
                              || coalesce(description, ''))
                      ) STORED,
    created_at        timestamptz NOT NULL DEFAULT now(),
    updated_at        timestamptz NOT NULL DEFAULT now(),
    deleted_at        timestamptz,
    version           bigint NOT NULL DEFAULT 1,
    created_by        uuid REFERENCES users (id),
    updated_by        uuid REFERENCES users (id),
    UNIQUE (workspace_id, id),
    UNIQUE (workspace_id, customer_id, id),
    CHECK (status = 'open' OR (assigned_at IS NOT NULL AND assigned_to IS NOT NULL)),
    CHECK (status NOT IN ('visited', 'resolved', 'closed') OR visited_at IS NOT NULL),
    CHECK (status NOT IN ('resolved', 'closed') OR resolved_at IS NOT NULL),
    CHECK (status <> 'closed' OR closed_at IS NOT NULL),
    FOREIGN KEY (workspace_id, customer_id) REFERENCES customers (workspace_id, id),
    FOREIGN KEY (workspace_id, customer_id, delivery_point_id)
        REFERENCES customer_delivery_points (workspace_id, customer_id, id)
        ON DELETE SET NULL (delivery_point_id),
    FOREIGN KEY (workspace_id, equipment_id)
        REFERENCES customer_equipment (workspace_id, id)
);
CREATE UNIQUE INDEX service_tickets_no_idx
    ON service_tickets (workspace_id, ticket_no)
    WHERE ticket_no IS NOT NULL AND deleted_at IS NULL;
-- Müşteri bazında servis geçmişi.
CREATE INDEX service_tickets_customer_idx
    ON service_tickets (workspace_id, customer_id, opened_at DESC) WHERE deleted_at IS NULL;
CREATE INDEX service_tickets_status_idx
    ON service_tickets (workspace_id, status, priority) WHERE deleted_at IS NULL;
CREATE INDEX service_tickets_assignee_idx
    ON service_tickets (workspace_id, assigned_to)
    WHERE assigned_to IS NOT NULL AND deleted_at IS NULL;
CREATE INDEX service_tickets_equipment_idx
    ON service_tickets (workspace_id, equipment_id) WHERE equipment_id IS NOT NULL;
CREATE INDEX service_tickets_search_idx
    ON service_tickets USING gin (search);

CREATE FUNCTION service_tickets_status_rank(ticket_status text) RETURNS integer
    LANGUAGE sql
    IMMUTABLE
    AS $$
    SELECT CASE ticket_status
               WHEN 'open' THEN 1
               WHEN 'assigned' THEN 2
               WHEN 'visited' THEN 3
               WHEN 'resolved' THEN 4
               WHEN 'closed' THEN 5
               ELSE 0
           END
$$;

CREATE FUNCTION service_tickets_guard_status() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
    IF TG_OP = 'INSERT' THEN
        IF NEW.status <> 'open' THEN
            RAISE EXCEPTION 'a service ticket starts as open'
                USING ERRCODE = 'integrity_constraint_violation';
        END IF;
        RETURN NEW;
    END IF;
    IF NEW.status <> OLD.status
       AND service_tickets_status_rank(NEW.status) <> service_tickets_status_rank(OLD.status) + 1
    THEN
        RAISE EXCEPTION
            'the ticket status follows open > assigned > visited > resolved > closed'
            USING ERRCODE = 'integrity_constraint_violation';
    END IF;
    RETURN NEW;
END
$$;
CREATE TRIGGER guard_status BEFORE INSERT OR UPDATE OF status ON service_tickets
    FOR EACH ROW EXECUTE FUNCTION service_tickets_guard_status();

-- service_ticket_events ----------------------------------------------------------------------------
-- Durum olay defteri: her geçiş, atama ve not aynı işlemin içinde bir satır açar. Yalnız eklenir.
CREATE TABLE service_ticket_events (
    id           uuid PRIMARY KEY,
    workspace_id uuid NOT NULL REFERENCES workspaces (id) ON DELETE CASCADE,
    ticket_id    uuid NOT NULL,
    kind         text NOT NULL
        CHECK (kind IN ('opened', 'assigned', 'visited', 'resolved', 'closed', 'note')),
    from_status  text CHECK (from_status IN ('open', 'assigned', 'visited', 'resolved', 'closed')),
    to_status    text CHECK (to_status IN ('open', 'assigned', 'visited', 'resolved', 'closed')),
    note         text,
    occurred_at  timestamptz NOT NULL DEFAULT now(),
    occurred_by  uuid REFERENCES users (id),
    created_at   timestamptz NOT NULL DEFAULT now(),
    created_by   uuid REFERENCES users (id),
    UNIQUE (workspace_id, id),
    FOREIGN KEY (workspace_id, ticket_id)
        REFERENCES service_tickets (workspace_id, id) ON DELETE CASCADE
);
CREATE INDEX service_ticket_events_ticket_idx
    ON service_ticket_events (workspace_id, ticket_id, occurred_at);

-- service_visits -----------------------------------------------------------------------------------
-- Ziyaret kaydı: yapılan iş, outcome, müşteri imzası ve fotoğraf. `ticket_id` boşsa planlı
-- bakım veya satış ziyaretidir. İmza dosyası varsa imzayı alan kişi yazılır.
CREATE TABLE service_visits (
    id                 uuid PRIMARY KEY,
    workspace_id       uuid NOT NULL REFERENCES workspaces (id) ON DELETE CASCADE,
    ticket_id          uuid,
    customer_id        uuid NOT NULL,
    delivery_point_id  uuid,
    equipment_id       uuid,
    kind               text NOT NULL DEFAULT 'service'
        CHECK (kind IN ('service', 'cleaning', 'inspection', 'installation', 'other')),
    visited_at         timestamptz NOT NULL DEFAULT now(),
    visited_by         uuid REFERENCES users (id),
    work_done          text NOT NULL DEFAULT '' CHECK (char_length(work_done) <= 4000),
    outcome            text CHECK (outcome IN ('resolved', 'pending', 'not_resolved', 'other')),
    signer_name        text CHECK (char_length(signer_name) <= 200),
    signature_file_id  uuid,
    photo_file_id      uuid,
    notes              text,
    created_at         timestamptz NOT NULL DEFAULT now(),
    updated_at         timestamptz NOT NULL DEFAULT now(),
    deleted_at         timestamptz,
    version            bigint NOT NULL DEFAULT 1,
    created_by         uuid REFERENCES users (id),
    updated_by         uuid REFERENCES users (id),
    UNIQUE (workspace_id, id),
    CHECK (signature_file_id IS NULL OR signer_name IS NOT NULL),
    -- Ziyaret, talebin müşterisine aittir.
    FOREIGN KEY (workspace_id, customer_id, ticket_id)
        REFERENCES service_tickets (workspace_id, customer_id, id),
    FOREIGN KEY (workspace_id, customer_id) REFERENCES customers (workspace_id, id),
    FOREIGN KEY (workspace_id, customer_id, delivery_point_id)
        REFERENCES customer_delivery_points (workspace_id, customer_id, id)
        ON DELETE SET NULL (delivery_point_id),
    FOREIGN KEY (workspace_id, equipment_id)
        REFERENCES customer_equipment (workspace_id, id)
);
CREATE INDEX service_visits_customer_idx
    ON service_visits (workspace_id, customer_id, visited_at DESC) WHERE deleted_at IS NULL;
CREATE INDEX service_visits_ticket_idx
    ON service_visits (workspace_id, ticket_id)
    WHERE ticket_id IS NOT NULL AND deleted_at IS NULL;
CREATE INDEX service_visits_equipment_idx
    ON service_visits (workspace_id, equipment_id) WHERE equipment_id IS NOT NULL;
CREATE INDEX service_visits_kind_idx
    ON service_visits (workspace_id, kind, visited_at DESC) WHERE deleted_at IS NULL;

-- service_visit_parts -----------------------------------------------------------------------------
-- Ziyarette kullanılan parça. `product_id` mamul kartına (0295) bağlanabilir; yoksa serbest
-- ad yazılır. Masraf `numeric(19,4)` + para birimiyle tutulur (kayıt silinmez).
CREATE TABLE service_visit_parts (
    id             uuid PRIMARY KEY,
    workspace_id   uuid NOT NULL REFERENCES workspaces (id) ON DELETE CASCADE,
    visit_id       uuid NOT NULL,
    name           text NOT NULL CHECK (char_length(name) BETWEEN 1 AND 200),
    product_id     uuid,
    quantity       numeric(19,4) NOT NULL DEFAULT 1 CHECK (quantity > 0),
    unit           text NOT NULL DEFAULT 'count' CHECK (char_length(unit) BETWEEN 1 AND 20),
    unit_cost      numeric(19,4) CHECK (unit_cost >= 0),
    cost_currency  char(3) CHECK (cost_currency ~ '^[A-Z]{3}$'),
    notes          text,
    created_at     timestamptz NOT NULL DEFAULT now(),
    updated_at     timestamptz NOT NULL DEFAULT now(),
    deleted_at     timestamptz,
    version        bigint NOT NULL DEFAULT 1,
    created_by     uuid REFERENCES users (id),
    updated_by     uuid REFERENCES users (id),
    UNIQUE (workspace_id, id),
    CHECK ((unit_cost IS NULL) = (cost_currency IS NULL)),
    FOREIGN KEY (workspace_id, visit_id)
        REFERENCES service_visits (workspace_id, id) ON DELETE CASCADE,
    FOREIGN KEY (workspace_id, product_id)
        REFERENCES finished_products (workspace_id, id)
);
CREATE INDEX service_visit_parts_visit_idx
    ON service_visit_parts (workspace_id, visit_id) WHERE deleted_at IS NULL;
CREATE INDEX service_visit_parts_product_idx
    ON service_visit_parts (workspace_id, product_id)
    WHERE product_id IS NOT NULL AND deleted_at IS NULL;

-- line_cleaning_records ---------------------------------------------------------------------------
-- Yapılan hat temizliği. Yalnız eklenir; yanlış kayıt `reverses_id` taşıyan bir ters kayıtla
-- geri alınır. `plan.last_cleaned_at` geri alınmamış en yeni `performed_at` ile tetikleyiciyle
-- güncellenir (stock_lots önbelleği gibi).
CREATE TABLE line_cleaning_records (
    id               uuid PRIMARY KEY,
    workspace_id     uuid NOT NULL REFERENCES workspaces (id) ON DELETE CASCADE,
    plan_id          uuid NOT NULL,
    visit_id         uuid,
    performed_at     timestamptz NOT NULL DEFAULT now(),
    performed_by     uuid REFERENCES users (id),
    duration_minutes integer CHECK (duration_minutes >= 0),
    solution         text CHECK (char_length(solution) <= 200),
    reverses_id      uuid,
    notes            text,
    created_at       timestamptz NOT NULL DEFAULT now(),
    created_by       uuid REFERENCES users (id),
    UNIQUE (workspace_id, id),
    FOREIGN KEY (workspace_id, reverses_id)
        REFERENCES line_cleaning_records (workspace_id, id),
    FOREIGN KEY (workspace_id, plan_id)
        REFERENCES line_cleaning_plans (workspace_id, id) ON DELETE CASCADE,
    FOREIGN KEY (workspace_id, visit_id)
        REFERENCES service_visits (workspace_id, id) ON DELETE SET NULL (visit_id)
);
CREATE INDEX line_cleaning_records_plan_idx
    ON line_cleaning_records (workspace_id, plan_id, performed_at DESC);
CREATE UNIQUE INDEX line_cleaning_records_reverses_idx
    ON line_cleaning_records (workspace_id, reverses_id) WHERE reverses_id IS NOT NULL;
CREATE INDEX line_cleaning_records_visit_idx
    ON line_cleaning_records (workspace_id, visit_id)
    WHERE visit_id IS NOT NULL;

-- Ters kayıt, aynı planın geri alınmamış bir temizliğini gösterir.
CREATE FUNCTION line_cleaning_records_check() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
    IF NEW.reverses_id IS NOT NULL AND NOT EXISTS (
        SELECT 1 FROM line_cleaning_records o
         WHERE o.workspace_id = NEW.workspace_id AND o.id = NEW.reverses_id
           AND o.plan_id = NEW.plan_id AND o.reverses_id IS NULL) THEN
        RAISE EXCEPTION 'a reverse row points at a cleaning of the same plan'
            USING ERRCODE = 'integrity_constraint_violation';
    END IF;
    RETURN NEW;
END
$$;
CREATE TRIGGER a_check BEFORE INSERT ON line_cleaning_records
    FOR EACH ROW EXECUTE FUNCTION line_cleaning_records_check();

CREATE FUNCTION line_cleaning_records_touch_plan() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
    IF NEW.reverses_id IS NOT NULL THEN
        -- Önce kilit, sonra yeni anlık görüntüyle hesap: eş zamanlı bir temizlik kaybolmaz.
        PERFORM 1 FROM line_cleaning_plans p
          WHERE p.workspace_id = NEW.workspace_id AND p.id = NEW.plan_id
            FOR NO KEY UPDATE;
        UPDATE line_cleaning_plans AS p
           SET last_cleaned_at = (
                   SELECT max(r.performed_at) FROM line_cleaning_records r
                    WHERE r.workspace_id = NEW.workspace_id AND r.plan_id = NEW.plan_id
                      AND r.reverses_id IS NULL
                      AND NOT EXISTS (
                          SELECT 1 FROM line_cleaning_records x
                           WHERE x.workspace_id = r.workspace_id AND x.reverses_id = r.id))
         WHERE p.workspace_id = NEW.workspace_id AND p.id = NEW.plan_id
           AND p.last_cleaned_at = (
                   SELECT o.performed_at FROM line_cleaning_records o
                    WHERE o.workspace_id = NEW.workspace_id AND o.id = NEW.reverses_id);
        RETURN NULL;
    END IF;
    UPDATE line_cleaning_plans AS p
       SET last_cleaned_at = CASE
               WHEN p.last_cleaned_at IS NULL OR p.last_cleaned_at < NEW.performed_at
                   THEN NEW.performed_at
               ELSE p.last_cleaned_at
           END
     WHERE p.workspace_id = NEW.workspace_id AND p.id = NEW.plan_id;
    RETURN NULL;
END
$$;
CREATE TRIGGER touch_plan AFTER INSERT ON line_cleaning_records
    FOR EACH ROW EXECUTE FUNCTION line_cleaning_records_touch_plan();

REVOKE ALL ON FUNCTION customer_equipment_assignments_guard(), line_cleaning_plans_due_date(),
    service_tickets_guard_status(), line_cleaning_records_check(),
    line_cleaning_records_touch_plan() FROM PUBLIC;

-- DELETE hakkı verilmez: silme, zincirle imzalı tutanağı ve olay defterini de silerdi.
SELECT secure_workspace_table(t, 'standard', 'SELECT, INSERT, UPDATE') FROM unnest(ARRAY[
    'customer_equipment', 'customer_equipment_assignments', 'line_cleaning_plans',
    'service_tickets', 'service_visits', 'service_visit_parts']) t;
-- Defter tablolari: yalniz eklenir, guncellenmez ve silinmez.
SELECT secure_workspace_table('customer_equipment_handovers', 'append', 'SELECT, INSERT');
SELECT secure_workspace_table('service_ticket_events', 'append', 'SELECT, INSERT');
SELECT secure_workspace_table('line_cleaning_records', 'append', 'SELECT, INSERT');

RESET ROLE;
