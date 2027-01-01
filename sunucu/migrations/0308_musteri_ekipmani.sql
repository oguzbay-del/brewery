-- Müşteri ekipmanı ve musluk servisi (0308, kapsam v2 › 2.17).
--
-- Ekipman kartı, müşteriye zimmet ve iade (tutanakla), hat temizliği planı ve kaydı, servis talebi
-- ve ziyaret. Tutanak, talep olayı ve temizlik kaydı yalnız eklenir. Hiçbir kayıt silinmez.
-- İmza ve fotoğraf dosyaları `attachments` satırlarıdır (0319).
SET LOCAL ROLE app_owner;

-- customer_equipment ------------------------------------------------------------------------
-- Soğutucu, kule, musluk, CO2 tüpü, regülatör. Etiket bozulursa karta yeni `qr_code` verilir;
-- kart ve geçmişi aynı kalır.
CREATE TABLE customer_equipment (
    id            uuid PRIMARY KEY,
    workspace_id  uuid NOT NULL REFERENCES workspaces (id) ON DELETE CASCADE,
    kind          text NOT NULL
                  CHECK (kind IN ('cooler', 'tower', 'tap', 'co2_cylinder', 'regulator')),
    code          text NOT NULL CHECK (char_length(code) BETWEEN 1 AND 100),
    name          text NOT NULL CHECK (char_length(name) BETWEEN 1 AND 200),
    serial_number text CHECK (char_length(serial_number) BETWEEN 1 AND 100),
    qr_code       text NOT NULL CHECK (char_length(qr_code) BETWEEN 1 AND 100),
    -- `assigned` yalnız açık zimmetle birlikte doğrudur; uygulama ikisini aynı işlemde yazar.
    status        text NOT NULL DEFAULT 'in_stock'
                  CHECK (status IN ('in_stock', 'assigned', 'maintenance', 'retired', 'lost')),
    notes         text CHECK (char_length(notes) <= 2000),
    created_at    timestamptz NOT NULL DEFAULT now(),
    updated_at    timestamptz NOT NULL DEFAULT now(),
    deleted_at    timestamptz,
    version       bigint NOT NULL DEFAULT 1,
    created_by    uuid REFERENCES users (id),
    updated_by    uuid REFERENCES users (id),
    UNIQUE (workspace_id, id)
);
CREATE UNIQUE INDEX customer_equipment_code_idx
    ON customer_equipment (workspace_id, lower(code)) WHERE deleted_at IS NULL;
CREATE UNIQUE INDEX customer_equipment_qr_idx
    ON customer_equipment (workspace_id, qr_code) WHERE deleted_at IS NULL;
CREATE UNIQUE INDEX customer_equipment_serial_idx
    ON customer_equipment (workspace_id, kind, lower(serial_number))
    WHERE serial_number IS NOT NULL AND deleted_at IS NULL;
CREATE INDEX customer_equipment_status_idx
    ON customer_equipment (workspace_id, status) WHERE deleted_at IS NULL;

-- customer_equipment_assignments ------------------------------------------------------------
-- Zimmet: ekipman aynı anda tek müşteridedir. `returned_at` dolunca kapanır.
CREATE TABLE customer_equipment_assignments (
    id                uuid PRIMARY KEY,
    workspace_id      uuid NOT NULL REFERENCES workspaces (id) ON DELETE CASCADE,
    equipment_id      uuid NOT NULL,
    customer_id       uuid NOT NULL,
    delivery_point_id uuid,
    assigned_at       timestamptz NOT NULL,
    returned_at       timestamptz,
    created_at        timestamptz NOT NULL DEFAULT now(),
    updated_at        timestamptz NOT NULL DEFAULT now(),
    deleted_at        timestamptz,
    version           bigint NOT NULL DEFAULT 1,
    created_by        uuid REFERENCES users (id),
    updated_by        uuid REFERENCES users (id),
    UNIQUE (workspace_id, id),
    CHECK (returned_at >= assigned_at),
    FOREIGN KEY (workspace_id, equipment_id) REFERENCES customer_equipment (workspace_id, id),
    FOREIGN KEY (workspace_id, customer_id) REFERENCES customers (workspace_id, id),
    -- Nokta zimmetin müşterisine aittir.
    FOREIGN KEY (workspace_id, customer_id, delivery_point_id)
        REFERENCES customer_delivery_points (workspace_id, customer_id, id)
);
CREATE UNIQUE INDEX customer_equipment_assignments_open_idx
    ON customer_equipment_assignments (workspace_id, equipment_id)
    WHERE returned_at IS NULL AND deleted_at IS NULL;
CREATE INDEX customer_equipment_assignments_equipment_idx
    ON customer_equipment_assignments (workspace_id, equipment_id, assigned_at);
CREATE INDEX customer_equipment_assignments_customer_idx
    ON customer_equipment_assignments (workspace_id, customer_id, assigned_at);

-- customer_equipment_handovers --------------------------------------------------------------
-- Teslim tutanağı: bir zimmetin verme ve geri alma anı. İmza yoksa nedeni yazılır (ör. eski
-- ekipmanın ilk envanteri). Yalnız eklenir.
CREATE TABLE customer_equipment_handovers (
    id                uuid PRIMARY KEY,
    workspace_id      uuid NOT NULL REFERENCES workspaces (id) ON DELETE CASCADE,
    assignment_id     uuid NOT NULL,
    kind              text NOT NULL CHECK (kind IN ('assign', 'return')),
    record_number     text NOT NULL CHECK (char_length(record_number) BETWEEN 1 AND 40),
    handed_over_at    timestamptz NOT NULL,
    condition         text CHECK (char_length(condition) <= 2000),
    signer_name       text CHECK (char_length(btrim(signer_name)) BETWEEN 1 AND 200),
    signature_file_id uuid,
    unsigned_reason   text CHECK (char_length(btrim(unsigned_reason)) BETWEEN 1 AND 500),
    photo_file_id     uuid,
    created_at        timestamptz NOT NULL DEFAULT now(),
    created_by        uuid REFERENCES users (id),
    UNIQUE (workspace_id, id),
    UNIQUE (workspace_id, record_number),
    UNIQUE (workspace_id, assignment_id, kind),
    CHECK ((signature_file_id IS NULL) = (unsigned_reason IS NOT NULL)),
    CHECK (signature_file_id IS NULL OR signer_name IS NOT NULL),
    FOREIGN KEY (workspace_id, assignment_id)
        REFERENCES customer_equipment_assignments (workspace_id, id) ON DELETE CASCADE
);
CREATE INDEX customer_equipment_handovers_signature_idx
    ON customer_equipment_handovers (signature_file_id) WHERE signature_file_id IS NOT NULL;
CREATE INDEX customer_equipment_handovers_photo_idx
    ON customer_equipment_handovers (photo_file_id) WHERE photo_file_id IS NOT NULL;

-- line_cleaning_plans -----------------------------------------------------------------------
-- Hat temizliği planı. Sıradaki gün: son temizlik + aralık; hiç temizlenmediyse `starts_on`.
CREATE TABLE line_cleaning_plans (
    id                uuid PRIMARY KEY,
    workspace_id      uuid NOT NULL REFERENCES workspaces (id) ON DELETE CASCADE,
    customer_id       uuid NOT NULL,
    delivery_point_id uuid,
    equipment_id      uuid,
    name              text NOT NULL CHECK (char_length(name) BETWEEN 1 AND 200),
    interval_days     integer NOT NULL CHECK (interval_days BETWEEN 1 AND 365),
    starts_on         date NOT NULL,
    -- `line_cleaning_records` tetikleyicisi yazar.
    last_cleaned_on   date,
    next_due_on       date NOT NULL
                      GENERATED ALWAYS AS (coalesce(last_cleaned_on + interval_days, starts_on)) STORED,
    active            boolean NOT NULL DEFAULT true,
    notes             text CHECK (char_length(notes) <= 2000),
    created_at        timestamptz NOT NULL DEFAULT now(),
    updated_at        timestamptz NOT NULL DEFAULT now(),
    deleted_at        timestamptz,
    version           bigint NOT NULL DEFAULT 1,
    created_by        uuid REFERENCES users (id),
    updated_by        uuid REFERENCES users (id),
    UNIQUE (workspace_id, id),
    FOREIGN KEY (workspace_id, customer_id) REFERENCES customers (workspace_id, id),
    FOREIGN KEY (workspace_id, customer_id, delivery_point_id)
        REFERENCES customer_delivery_points (workspace_id, customer_id, id),
    FOREIGN KEY (workspace_id, equipment_id) REFERENCES customer_equipment (workspace_id, id)
);
CREATE INDEX line_cleaning_plans_due_idx
    ON line_cleaning_plans (workspace_id, next_due_on) WHERE active AND deleted_at IS NULL;
CREATE INDEX line_cleaning_plans_customer_idx
    ON line_cleaning_plans (workspace_id, customer_id);
CREATE INDEX line_cleaning_plans_equipment_idx
    ON line_cleaning_plans (workspace_id, equipment_id) WHERE equipment_id IS NOT NULL;

-- service_tickets ---------------------------------------------------------------------------
-- Açık > Atandı > Ziyaret edildi > Çözüldü > Kapatıldı. Sıra uygulamadadır; tetikleyici geri
-- dönüşü engeller.
CREATE TABLE service_tickets (
    id                uuid PRIMARY KEY,
    workspace_id      uuid NOT NULL REFERENCES workspaces (id) ON DELETE CASCADE,
    ticket_number     text NOT NULL CHECK (char_length(ticket_number) BETWEEN 1 AND 40),
    customer_id       uuid NOT NULL,
    delivery_point_id uuid,
    equipment_id      uuid,
    status            text NOT NULL DEFAULT 'open'
                      CHECK (status IN ('open', 'assigned', 'visited', 'resolved', 'closed')),
    subject           text NOT NULL CHECK (char_length(subject) BETWEEN 1 AND 200),
    description       text CHECK (char_length(description) <= 4000),
    assigned_to       uuid REFERENCES users (id),
    -- Servis takvimindeki gün.
    planned_on        date,
    created_at        timestamptz NOT NULL DEFAULT now(),
    updated_at        timestamptz NOT NULL DEFAULT now(),
    deleted_at        timestamptz,
    version           bigint NOT NULL DEFAULT 1,
    created_by        uuid REFERENCES users (id),
    updated_by        uuid REFERENCES users (id),
    UNIQUE (workspace_id, id),
    UNIQUE (workspace_id, ticket_number),
    CHECK ((status = 'open') = (assigned_to IS NULL)),
    FOREIGN KEY (workspace_id, customer_id) REFERENCES customers (workspace_id, id),
    FOREIGN KEY (workspace_id, customer_id, delivery_point_id)
        REFERENCES customer_delivery_points (workspace_id, customer_id, id),
    FOREIGN KEY (workspace_id, equipment_id) REFERENCES customer_equipment (workspace_id, id)
);
CREATE INDEX service_tickets_customer_idx ON service_tickets (workspace_id, customer_id);
CREATE INDEX service_tickets_status_idx
    ON service_tickets (workspace_id, status) WHERE deleted_at IS NULL;
CREATE INDEX service_tickets_planned_idx
    ON service_tickets (workspace_id, planned_on)
    WHERE planned_on IS NOT NULL AND deleted_at IS NULL;
CREATE INDEX service_tickets_equipment_idx
    ON service_tickets (workspace_id, equipment_id) WHERE equipment_id IS NOT NULL;

CREATE FUNCTION service_tickets_guard_status() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
DECLARE
    steps constant text[] := ARRAY['open', 'assigned', 'visited', 'resolved', 'closed'];
BEGIN
    IF array_position(steps, NEW.status) < array_position(steps, OLD.status) THEN
        RAISE EXCEPTION 'a service ticket does not go back'
            USING ERRCODE = 'integrity_constraint_violation';
    END IF;
    RETURN NEW;
END
$$;
CREATE TRIGGER a_guard_status BEFORE UPDATE OF status ON service_tickets
    FOR EACH ROW EXECUTE FUNCTION service_tickets_guard_status();
REVOKE ALL ON FUNCTION service_tickets_guard_status() FROM PUBLIC;

-- service_ticket_events ---------------------------------------------------------------------
-- Talebin adımları. Yeniden atama o anki durumla yazılır. Yalnız eklenir.
CREATE TABLE service_ticket_events (
    id           uuid PRIMARY KEY,
    workspace_id uuid NOT NULL REFERENCES workspaces (id) ON DELETE CASCADE,
    ticket_id    uuid NOT NULL,
    status       text NOT NULL
                 CHECK (status IN ('open', 'assigned', 'visited', 'resolved', 'closed')),
    assigned_to  uuid REFERENCES users (id),
    note         text CHECK (char_length(note) <= 2000),
    created_at   timestamptz NOT NULL DEFAULT now(),
    created_by   uuid REFERENCES users (id),
    UNIQUE (workspace_id, id),
    FOREIGN KEY (workspace_id, ticket_id) REFERENCES service_tickets (workspace_id, id)
        ON DELETE CASCADE
);
CREATE INDEX service_ticket_events_ticket_idx
    ON service_ticket_events (workspace_id, ticket_id, created_at);

-- service_visits ----------------------------------------------------------------------------
-- Ziyaret kaydı: yapılan iş, parçalar, fotoğraflar (ek dosya) ve müşteri imzası. İmza kaydı kapatır.
-- `ticket_id` boşsa planlı ziyarettir (ör. hat temizliği).
CREATE TABLE service_visits (
    id                uuid PRIMARY KEY,
    workspace_id      uuid NOT NULL REFERENCES workspaces (id) ON DELETE CASCADE,
    ticket_id         uuid,
    customer_id       uuid NOT NULL,
    equipment_id      uuid,
    visited_at        timestamptz NOT NULL,
    visited_by        uuid REFERENCES users (id),
    work_done         text NOT NULL CHECK (char_length(btrim(work_done)) BETWEEN 1 AND 4000),
    signer_name       text CHECK (char_length(btrim(signer_name)) BETWEEN 1 AND 200),
    signature_file_id uuid,
    signed_at         timestamptz,
    created_at        timestamptz NOT NULL DEFAULT now(),
    updated_at        timestamptz NOT NULL DEFAULT now(),
    deleted_at        timestamptz,
    version           bigint NOT NULL DEFAULT 1,
    created_by        uuid REFERENCES users (id),
    updated_by        uuid REFERENCES users (id),
    UNIQUE (workspace_id, id),
    CHECK ((signature_file_id IS NULL) = (signer_name IS NULL)),
    CHECK ((signature_file_id IS NULL) = (signed_at IS NULL)),
    FOREIGN KEY (workspace_id, ticket_id) REFERENCES service_tickets (workspace_id, id),
    FOREIGN KEY (workspace_id, customer_id) REFERENCES customers (workspace_id, id),
    FOREIGN KEY (workspace_id, equipment_id) REFERENCES customer_equipment (workspace_id, id)
);
CREATE INDEX service_visits_customer_idx ON service_visits (workspace_id, customer_id);
CREATE INDEX service_visits_ticket_idx
    ON service_visits (workspace_id, ticket_id) WHERE ticket_id IS NOT NULL;
CREATE INDEX service_visits_equipment_idx
    ON service_visits (workspace_id, equipment_id) WHERE equipment_id IS NOT NULL;

-- service_visit_parts -----------------------------------------------------------------------
-- Kullanılan parça. Maliyet tutulmaz; satırlar imzaya kadar silinip yeniden yazılır.
CREATE TABLE service_visit_parts (
    id           uuid PRIMARY KEY,
    workspace_id uuid NOT NULL REFERENCES workspaces (id) ON DELETE CASCADE,
    visit_id     uuid NOT NULL,
    line_no      integer NOT NULL CHECK (line_no > 0),
    name         text NOT NULL CHECK (char_length(name) BETWEEN 1 AND 200),
    quantity     numeric(19,4) NOT NULL CHECK (quantity > 0),
    unit         text NOT NULL CHECK (char_length(unit) BETWEEN 1 AND 20),
    created_at   timestamptz NOT NULL DEFAULT now(),
    created_by   uuid REFERENCES users (id),
    UNIQUE (workspace_id, id),
    UNIQUE (workspace_id, visit_id, line_no),
    FOREIGN KEY (workspace_id, visit_id) REFERENCES service_visits (workspace_id, id)
        ON DELETE CASCADE
);

-- line_cleaning_records ---------------------------------------------------------------------
-- Yapılan hat temizliği. Yalnız eklenir; planın son temizlik gününü ilerletir.
CREATE TABLE line_cleaning_records (
    id           uuid PRIMARY KEY,
    workspace_id uuid NOT NULL REFERENCES workspaces (id) ON DELETE CASCADE,
    plan_id      uuid NOT NULL,
    visit_id     uuid,
    cleaned_on   date NOT NULL,
    notes        text CHECK (char_length(notes) <= 2000),
    created_at   timestamptz NOT NULL DEFAULT now(),
    created_by   uuid REFERENCES users (id),
    UNIQUE (workspace_id, id),
    UNIQUE (workspace_id, plan_id, visit_id),
    FOREIGN KEY (workspace_id, plan_id) REFERENCES line_cleaning_plans (workspace_id, id)
        ON DELETE CASCADE,
    FOREIGN KEY (workspace_id, visit_id) REFERENCES service_visits (workspace_id, id)
);
CREATE INDEX line_cleaning_records_plan_idx
    ON line_cleaning_records (workspace_id, plan_id, cleaned_on);

CREATE FUNCTION line_cleaning_records_apply() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
    UPDATE line_cleaning_plans
       SET last_cleaned_on = greatest(last_cleaned_on, NEW.cleaned_on),
           updated_by = NEW.created_by
     WHERE workspace_id = NEW.workspace_id AND id = NEW.plan_id;
    RETURN NULL;
END
$$;
CREATE TRIGGER apply AFTER INSERT ON line_cleaning_records
    FOR EACH ROW EXECUTE FUNCTION line_cleaning_records_apply();
REVOKE ALL ON FUNCTION line_cleaning_records_apply() FROM PUBLIC;

SELECT secure_workspace_table(t, 'standard', 'SELECT, INSERT, UPDATE') FROM unnest(ARRAY[
    'customer_equipment', 'customer_equipment_assignments', 'line_cleaning_plans',
    'service_tickets', 'service_visits']) t;
SELECT secure_workspace_table('service_visit_parts', 'standard', 'SELECT, INSERT, DELETE');
SELECT secure_workspace_table(t, 'append', 'SELECT, INSERT') FROM unnest(ARRAY[
    'customer_equipment_handovers', 'service_ticket_events', 'line_cleaning_records']) t;

RESET ROLE;
