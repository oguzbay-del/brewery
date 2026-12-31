-- Şikayet ve iade (0306): şikayet kartı ve sabit durum akışı, müşteri iadesi, ayrı bekleme
-- stoğu ve iade kararı.
-- Veri düzeyinde korunan kurallar:
--   1) İade ürünü karar verilmeden mamul stoğa girmez. Bekleyen paketler iade satırındadır
--      (`customer_return_lines.quantity_held`), `finished_goods_lots` içinde değildir. Miktar
--      yalnız eklenen `customer_return_movements` defteriyle değişir. Kararlar satır ve adet
--      başınadır: aynı iadenin bir paketi satılabilir, öbürü imha olabilir.
--   2) Şikayet akışı: yeni > inceleniyor > karar > uygulanıyor > kapatıldı; adım atlanmaz.
--   3) İade akışı: beklenen > depoya giriş > karar verildi. Yalnız beklenen iade iptal edilir;
--      depodaki ürün karar bekler.
-- Fotoğraflar `attachments` tablosundadır (0314).
SET LOCAL ROLE app_owner;

-- complaints ---------------------------------------------------------------------------------
CREATE TABLE complaints (
    id                    uuid PRIMARY KEY,
    workspace_id          uuid NOT NULL REFERENCES workspaces (id) ON DELETE CASCADE,
    number                text NOT NULL CHECK (number ~ '^SK-[0-9]{4}-[0-9]{5,}$'),
    customer_id           uuid NOT NULL,
    delivery_point_id     uuid,
    product_id            uuid,
    lot_id                uuid,
    container_id          uuid,
    kind                  text NOT NULL CHECK (kind IN (
                              'taste', 'carbonation', 'cloudiness', 'leak', 'damage', 'delivery',
                              'other')),
    severity              text NOT NULL DEFAULT 'medium'
                          CHECK (severity IN ('low', 'medium', 'high', 'critical')),
    status                text NOT NULL DEFAULT 'new'
                          CHECK (status IN ('new', 'reviewing', 'decision', 'applying', 'closed')),
    description           text CHECK (char_length(description) <= 4000),
    occurred_at           timestamptz,
    -- Çözüm süresi: `resolved_at - reported_at`.
    reported_at           timestamptz NOT NULL DEFAULT now(),
    resolved_at           timestamptz,
    resolution            text CHECK (char_length(btrim(resolution)) BETWEEN 1 AND 2000),
    deviation_id          uuid,
    -- Telafi yalnız bilgidir: değişim siparişi ya da alacak. Muhasebe kaydı değildir.
    compensation_kind     text NOT NULL DEFAULT 'none'
                          CHECK (compensation_kind IN ('none', 'replacement', 'credit')),
    compensation_amount   numeric(19,4) CHECK (compensation_amount > 0),
    compensation_currency char(3) CHECK (compensation_currency ~ '^[A-Z]{3}$'),
    compensation_note     text CHECK (char_length(compensation_note) <= 500),
    created_at            timestamptz NOT NULL DEFAULT now(),
    updated_at            timestamptz NOT NULL DEFAULT now(),
    deleted_at            timestamptz,
    version               bigint NOT NULL DEFAULT 1,
    created_by            uuid REFERENCES users (id),
    updated_by            uuid REFERENCES users (id),
    UNIQUE (workspace_id, id),
    -- İade, şikayetine müşterisiyle birlikte bağlanır.
    UNIQUE (workspace_id, customer_id, id),
    -- Belge numarası silinmiş satırda da bir kez verilir.
    UNIQUE (workspace_id, number),
    -- Teslimat şikayetinin (geç teslim) ürünü olmayabilir.
    CHECK (kind = 'delivery' OR num_nonnulls(product_id, lot_id, container_id) > 0),
    CHECK ((status = 'closed') = (resolved_at IS NOT NULL)),
    CHECK ((status = 'closed') = (resolution IS NOT NULL)),
    CHECK ((compensation_kind = 'credit') = (compensation_amount IS NOT NULL)),
    CHECK ((compensation_kind = 'credit') = (compensation_currency IS NOT NULL)),
    FOREIGN KEY (workspace_id, customer_id) REFERENCES customers (workspace_id, id),
    FOREIGN KEY (workspace_id, customer_id, delivery_point_id)
        REFERENCES customer_delivery_points (workspace_id, customer_id, id),
    -- Ürün, lot ve kap kartı uygulamadan kalıcı silinmez.
    FOREIGN KEY (workspace_id, product_id) REFERENCES finished_products (workspace_id, id),
    FOREIGN KEY (workspace_id, lot_id) REFERENCES finished_goods_lots (workspace_id, id),
    FOREIGN KEY (workspace_id, container_id) REFERENCES container (workspace_id, id),
    FOREIGN KEY (workspace_id, deviation_id) REFERENCES deviations (workspace_id, id)
        ON DELETE SET NULL (deviation_id)
);
CREATE INDEX complaints_customer_idx
    ON complaints (workspace_id, customer_id, id) WHERE deleted_at IS NULL;
-- Aynı lottan açılan şikayetlerin sayımı ve uyarısı.
CREATE INDEX complaints_lot_idx
    ON complaints (workspace_id, lot_id) WHERE lot_id IS NOT NULL AND deleted_at IS NULL;
CREATE INDEX complaints_status_idx
    ON complaints (workspace_id, status, id) WHERE deleted_at IS NULL;
CREATE INDEX complaints_reported_idx
    ON complaints (workspace_id, reported_at) WHERE deleted_at IS NULL;

CREATE FUNCTION complaints_guard_status() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
DECLARE
    steps constant text[] := ARRAY['new', 'reviewing', 'decision', 'applying', 'closed'];
BEGIN
    IF TG_OP = 'INSERT' THEN
        IF NEW.status <> 'new' THEN
            RAISE EXCEPTION 'a complaint starts as new'
                USING ERRCODE = 'integrity_constraint_violation';
        END IF;
    ELSIF NEW.status <> OLD.status
          AND array_position(steps, NEW.status) <> array_position(steps, OLD.status) + 1 THEN
        RAISE EXCEPTION 'a complaint goes new > reviewing > decision > applying > closed'
            USING ERRCODE = 'integrity_constraint_violation';
    END IF;
    RETURN NEW;
END
$$;
CREATE TRIGGER a_guard_status BEFORE INSERT OR UPDATE OF status ON complaints
    FOR EACH ROW EXECUTE FUNCTION complaints_guard_status();

-- complaint_events ---------------------------------------------------------------------------
-- Şikayetin durum geçmişi: yalnız eklenir.
CREATE TABLE complaint_events (
    id            uuid PRIMARY KEY,
    workspace_id  uuid NOT NULL REFERENCES workspaces (id) ON DELETE CASCADE,
    complaint_id  uuid NOT NULL,
    status        text NOT NULL
                  CHECK (status IN ('new', 'reviewing', 'decision', 'applying', 'closed')),
    note          text CHECK (char_length(note) <= 2000),
    created_at    timestamptz NOT NULL DEFAULT now(),
    created_by    uuid REFERENCES users (id),
    -- Akış geri dönmez; her adım bir kez yazılır.
    UNIQUE (workspace_id, complaint_id, status),
    FOREIGN KEY (workspace_id, complaint_id) REFERENCES complaints (workspace_id, id)
        ON DELETE CASCADE
);

-- customer_returns ---------------------------------------------------------------------------
CREATE TABLE customer_returns (
    id                    uuid PRIMARY KEY,
    workspace_id          uuid NOT NULL REFERENCES workspaces (id) ON DELETE CASCADE,
    number                text NOT NULL CHECK (number ~ '^IA-[0-9]{4}-[0-9]{5,}$'),
    customer_id           uuid NOT NULL,
    complaint_id          uuid,
    -- Ürünlerin karar beklediği depo.
    warehouse_id          uuid,
    status                text NOT NULL DEFAULT 'expected'
                          CHECK (status IN ('expected', 'received', 'decided', 'cancelled')),
    expected_on           date,
    received_at           timestamptz,
    decided_at            timestamptz,
    cancel_reason         text CHECK (char_length(btrim(cancel_reason)) BETWEEN 1 AND 500),
    notes                 text CHECK (char_length(notes) <= 2000),
    compensation_kind     text NOT NULL DEFAULT 'none'
                          CHECK (compensation_kind IN ('none', 'replacement', 'credit')),
    compensation_amount   numeric(19,4) CHECK (compensation_amount > 0),
    compensation_currency char(3) CHECK (compensation_currency ~ '^[A-Z]{3}$'),
    compensation_note     text CHECK (char_length(compensation_note) <= 500),
    created_at            timestamptz NOT NULL DEFAULT now(),
    updated_at            timestamptz NOT NULL DEFAULT now(),
    deleted_at            timestamptz,
    version               bigint NOT NULL DEFAULT 1,
    created_by            uuid REFERENCES users (id),
    updated_by            uuid REFERENCES users (id),
    UNIQUE (workspace_id, id),
    UNIQUE (workspace_id, number),
    CHECK ((status IN ('received', 'decided')) = (received_at IS NOT NULL)),
    CHECK (received_at IS NULL OR warehouse_id IS NOT NULL),
    CHECK ((status = 'decided') = (decided_at IS NOT NULL)),
    CHECK ((status = 'cancelled') = (cancel_reason IS NOT NULL)),
    CHECK ((compensation_kind = 'credit') = (compensation_amount IS NOT NULL)),
    CHECK ((compensation_kind = 'credit') = (compensation_currency IS NOT NULL)),
    FOREIGN KEY (workspace_id, customer_id) REFERENCES customers (workspace_id, id),
    FOREIGN KEY (workspace_id, customer_id, complaint_id)
        REFERENCES complaints (workspace_id, customer_id, id),
    FOREIGN KEY (workspace_id, warehouse_id) REFERENCES warehouses (workspace_id, id)
);
CREATE INDEX customer_returns_customer_idx
    ON customer_returns (workspace_id, customer_id, id) WHERE deleted_at IS NULL;
CREATE INDEX customer_returns_complaint_idx
    ON customer_returns (workspace_id, complaint_id) WHERE complaint_id IS NOT NULL;
CREATE INDEX customer_returns_status_idx
    ON customer_returns (workspace_id, status, id) WHERE deleted_at IS NULL;

-- customer_return_lines ----------------------------------------------------------------------
CREATE TABLE customer_return_lines (
    id                uuid PRIMARY KEY,
    workspace_id      uuid NOT NULL REFERENCES workspaces (id) ON DELETE CASCADE,
    return_id         uuid NOT NULL,
    line_no           integer NOT NULL CHECK (line_no > 0),
    product_id        uuid,
    -- Lot sonradan (girişte ya da kararda) öğrenilebilir.
    lot_id            uuid,
    quantity_expected integer NOT NULL CHECK (quantity_expected > 0),
    -- İkisi de önbellektir; yalnız `customer_return_movements` tetikleyicisiyle değişir.
    quantity_received integer NOT NULL DEFAULT 0 CHECK (quantity_received >= 0),
    quantity_held     integer NOT NULL DEFAULT 0 CHECK (quantity_held >= 0),
    created_at        timestamptz NOT NULL DEFAULT now(),
    updated_at        timestamptz NOT NULL DEFAULT now(),
    deleted_at        timestamptz,
    version           bigint NOT NULL DEFAULT 1,
    created_by        uuid REFERENCES users (id),
    updated_by        uuid REFERENCES users (id),
    UNIQUE (workspace_id, id),
    CHECK (product_id IS NOT NULL OR lot_id IS NOT NULL),
    FOREIGN KEY (workspace_id, return_id) REFERENCES customer_returns (workspace_id, id)
        ON DELETE CASCADE,
    FOREIGN KEY (workspace_id, product_id) REFERENCES finished_products (workspace_id, id),
    FOREIGN KEY (workspace_id, lot_id) REFERENCES finished_goods_lots (workspace_id, id)
);
CREATE UNIQUE INDEX customer_return_lines_no_idx
    ON customer_return_lines (workspace_id, return_id, line_no) WHERE deleted_at IS NULL;
CREATE INDEX customer_return_lines_lot_idx
    ON customer_return_lines (workspace_id, lot_id) WHERE lot_id IS NOT NULL;

CREATE FUNCTION customer_return_lines_guard_quantity() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
    IF (TG_OP = 'INSERT' AND (NEW.quantity_received <> 0 OR NEW.quantity_held <> 0))
       OR (TG_OP = 'UPDATE' AND pg_trigger_depth() < 2
           AND (NEW.quantity_received <> OLD.quantity_received
                OR NEW.quantity_held <> OLD.quantity_held)) THEN
        RAISE EXCEPTION 'the held quantity changes only through customer_return_movements'
            USING ERRCODE = 'integrity_constraint_violation';
    END IF;
    RETURN NEW;
END
$$;
CREATE TRIGGER a_guard_quantity BEFORE INSERT OR UPDATE ON customer_return_lines
    FOR EACH ROW EXECUTE FUNCTION customer_return_lines_guard_quantity();

CREATE FUNCTION customer_returns_guard_status() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
    IF TG_OP = 'INSERT' THEN
        IF NEW.status <> 'expected' THEN
            RAISE EXCEPTION 'a return starts as expected'
                USING ERRCODE = 'integrity_constraint_violation';
        END IF;
    ELSIF NEW.status <> OLD.status AND NOT (
              (OLD.status = 'expected' AND NEW.status IN ('received', 'cancelled'))
              OR (OLD.status = 'received' AND NEW.status = 'decided')) THEN
        RAISE EXCEPTION 'a return goes expected > received > decided'
            USING ERRCODE = 'integrity_constraint_violation';
    ELSIF NEW.status = 'decided' AND OLD.status = 'received' AND EXISTS (
              SELECT 1 FROM customer_return_lines
               WHERE workspace_id = NEW.workspace_id AND return_id = NEW.id
                 AND deleted_at IS NULL AND quantity_held > 0) THEN
        RAISE EXCEPTION 'a decided return holds no goods'
            USING ERRCODE = 'integrity_constraint_violation';
    END IF;
    RETURN NEW;
END
$$;
CREATE TRIGGER a_guard_status BEFORE INSERT OR UPDATE OF status ON customer_returns
    FOR EACH ROW EXECUTE FUNCTION customer_returns_guard_status();

-- customer_return_movements ------------------------------------------------------------------
-- Bekleme stoğu defteri: depoya giriş bir kez, sonra kararlar. Miktar paket adedidir ve her
-- zaman artıdır; tür yönü belirler.
CREATE TABLE customer_return_movements (
    id             uuid PRIMARY KEY,
    workspace_id   uuid NOT NULL REFERENCES workspaces (id) ON DELETE CASCADE,
    return_line_id uuid NOT NULL,
    kind           text NOT NULL CHECK (kind IN (
                       'receive', 'resellable', 'destroy', 'reprocess')),
    quantity       integer NOT NULL CHECK (quantity > 0),
    reason         text CHECK (char_length(reason) <= 500),
    occurred_at    timestamptz NOT NULL DEFAULT now(),
    created_at     timestamptz NOT NULL DEFAULT now(),
    created_by     uuid REFERENCES users (id),
    UNIQUE (workspace_id, id),
    FOREIGN KEY (workspace_id, return_line_id)
        REFERENCES customer_return_lines (workspace_id, id) ON DELETE CASCADE
);
CREATE INDEX customer_return_movements_line_idx
    ON customer_return_movements (workspace_id, return_line_id, occurred_at);
CREATE UNIQUE INDEX customer_return_movements_receive_idx
    ON customer_return_movements (workspace_id, return_line_id) WHERE kind = 'receive';

CREATE FUNCTION customer_return_movements_apply() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
DECLARE
    arrives constant boolean := NEW.kind = 'receive';
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM customer_return_lines l
          JOIN customer_returns r ON r.workspace_id = l.workspace_id AND r.id = l.return_id
         WHERE l.workspace_id = NEW.workspace_id AND l.id = NEW.return_line_id
           AND l.deleted_at IS NULL AND r.status = 'received') THEN
        RAISE EXCEPTION 'goods move only in a received return'
            USING ERRCODE = 'integrity_constraint_violation';
    END IF;
    UPDATE customer_return_lines
       SET quantity_received = quantity_received + CASE WHEN arrives THEN NEW.quantity ELSE 0 END,
           quantity_held = quantity_held + CASE WHEN arrives THEN NEW.quantity ELSE -NEW.quantity END,
           updated_by = NEW.created_by
     WHERE workspace_id = NEW.workspace_id AND id = NEW.return_line_id;
    RETURN NULL;
END
$$;
CREATE TRIGGER apply AFTER INSERT ON customer_return_movements
    FOR EACH ROW EXECUTE FUNCTION customer_return_movements_apply();

-- Belgeler silinmez: silme, yalnız eklenen defterleri de silerdi.
SELECT secure_workspace_table(t, 'standard', 'SELECT, INSERT, UPDATE') FROM unnest(ARRAY[
    'complaints', 'customer_returns', 'customer_return_lines']) t;
SELECT secure_workspace_table(t, 'append', 'SELECT, INSERT') FROM unnest(ARRAY[
    'complaint_events', 'customer_return_movements']) t;

RESET ROLE;
