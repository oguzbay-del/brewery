-- Şikayet ve iade (0306): şikayet kartı ve sabit durum akışı, müşteri iadesi, ayrı bekleme
-- stoğu ve iade kararı.
-- İki kural burada veri düzeyinde korunur:
--   1) İade ürünü karar verilmeden satılabilir stoğa girmez. Bekleme stoğu mamul stoktan
--      (`finished_goods_lots`) ayrıdır: `return_holdings`. Bekleme stoğu yalnız
--      `return_holding_movements` defterine eklemeyle değişir ve karar türüne uymayan bir
--      hareket reddedilir.
--   2) Şikayet durumu sabit akışı izler: yeni > inceleniyor > karar > uygulanıyor > kapatıldı.
-- Rapor (tür, ürün, lot, müşteri, çözüm süresi) indekslerle desteklenir. Şikayet,
-- mevcut sapma kaydına (0009 `deviations`) `deviation_id` ile bağlanır.
-- Şikayeti veya iadesi olan mamul lotu ve fıçı kalıcı silinmez (NO ACTION, izlenebilirlik).
SET LOCAL ROLE app_owner;

-- check_lot_product --------------------------------------------------------------------------
-- Hem lot hem ürün yazılmışsa ürün, lotun ürünü olmalıdır; yoksa lot ve ürün raporları çelişir.
CREATE FUNCTION check_lot_product() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
    IF NEW.lot_id IS NOT NULL AND NEW.product_id IS NOT NULL AND EXISTS (
        SELECT 1 FROM finished_goods_lots l
         WHERE l.workspace_id = NEW.workspace_id AND l.id = NEW.lot_id
           AND l.finished_product_id <> NEW.product_id) THEN
        RAISE EXCEPTION 'the lot belongs to another finished product'
            USING ERRCODE = 'integrity_constraint_violation';
    END IF;
    RETURN NEW;
END
$$;
REVOKE ALL ON FUNCTION check_lot_product() FROM PUBLIC;

-- complaints ---------------------------------------------------------------------------------
-- Bir müşterinin bir ürün, bir lot veya okutulan bir fıçı hakkında açtığı şikayet. Ürün, lot
-- ve fıçıdan en az biri doludur (şikayet sözlü kalamaz). `photos` dosya
-- kimliklerinin jsonb dizisidir; fotoğraf kişisel veri içerebilir, bu yüzden yalnız kimlik
-- saklanır. Aynı lottan birden fazla şikayet uyarı içindir, kısıt değildir:
-- `complaints_lot_idx` sayımı ucuz tutar.
CREATE TABLE complaints (
    id                uuid PRIMARY KEY,
    workspace_id      uuid NOT NULL REFERENCES workspaces (id) ON DELETE CASCADE,
    number            text NOT NULL CHECK (number ~ '^[A-Z]{2,4}-[0-9]{4}-[0-9]{5}$'),
    customer_id       uuid NOT NULL,
    delivery_point_id uuid,
    product_id        uuid,
    lot_id            uuid,
    container_id      uuid,
    deviation_id      uuid,
    kind              text NOT NULL CHECK (kind IN (
                          'taste', 'carbonation', 'cloudiness', 'leak', 'damage', 'delivery',
                          'other')),
    severity          text NOT NULL DEFAULT 'medium'
                      CHECK (severity IN ('low', 'medium', 'high', 'critical')),
    state             text NOT NULL DEFAULT 'new'
                      CHECK (state IN ('new', 'reviewing', 'decision', 'applying', 'closed')),
    subject           text CHECK (char_length(subject) <= 200),
    description       text,
    photos            jsonb NOT NULL DEFAULT '[]'::jsonb
                      CHECK (jsonb_typeof(photos) = 'array' AND jsonb_array_length(photos) <= 10),
    occurred_at       timestamptz,
    reported_at       timestamptz NOT NULL DEFAULT now(),
    -- Çözüm süresi raporu `resolved_at - reported_at` üzerinden hesaplanır.
    resolved_at       timestamptz,
    resolution        text,
    created_at        timestamptz NOT NULL DEFAULT now(),
    updated_at        timestamptz NOT NULL DEFAULT now(),
    deleted_at        timestamptz,
    version           bigint NOT NULL DEFAULT 1,
    created_by        uuid REFERENCES users (id),
    updated_by        uuid REFERENCES users (id),
    UNIQUE (workspace_id, id),
    UNIQUE (workspace_id, customer_id, id),
    CHECK (product_id IS NOT NULL OR lot_id IS NOT NULL OR container_id IS NOT NULL),
    CHECK ((resolved_at IS NULL) = (resolution IS NULL)),
    CHECK (state <> 'closed' OR resolved_at IS NOT NULL),
    CHECK (resolved_at IS NULL OR resolved_at >= reported_at),
    FOREIGN KEY (workspace_id, customer_id) REFERENCES customers (workspace_id, id),
    FOREIGN KEY (workspace_id, customer_id, delivery_point_id)
        REFERENCES customer_delivery_points (workspace_id, customer_id, id)
        ON DELETE SET NULL (delivery_point_id),
    FOREIGN KEY (workspace_id, product_id)
        REFERENCES finished_products (workspace_id, id)
        ON DELETE SET NULL (product_id),
    FOREIGN KEY (workspace_id, lot_id)
        REFERENCES finished_goods_lots (workspace_id, id),
    FOREIGN KEY (workspace_id, container_id)
        REFERENCES container (workspace_id, id),
    FOREIGN KEY (workspace_id, deviation_id)
        REFERENCES deviations (workspace_id, id)
        ON DELETE SET NULL (deviation_id)
);
CREATE TRIGGER check_lot_product BEFORE INSERT OR UPDATE OF lot_id, product_id ON complaints
    FOR EACH ROW EXECUTE FUNCTION check_lot_product();
CREATE INDEX complaints_deviation_idx
    ON complaints (workspace_id, deviation_id) WHERE deviation_id IS NOT NULL;
CREATE UNIQUE INDEX complaints_number_idx
    ON complaints (workspace_id, number) WHERE deleted_at IS NULL;
CREATE INDEX complaints_customer_idx
    ON complaints (workspace_id, customer_id, reported_at DESC) WHERE deleted_at IS NULL;
-- Aynı lottan (veya aynı fıçıdan) açılan şikayetlerin sayımı ve uyarısı.
CREATE INDEX complaints_lot_idx
    ON complaints (workspace_id, lot_id) WHERE lot_id IS NOT NULL AND deleted_at IS NULL;
CREATE INDEX complaints_container_idx
    ON complaints (workspace_id, container_id)
    WHERE container_id IS NOT NULL AND deleted_at IS NULL;
CREATE INDEX complaints_product_idx
    ON complaints (workspace_id, product_id) WHERE product_id IS NOT NULL AND deleted_at IS NULL;
CREATE INDEX complaints_state_idx
    ON complaints (workspace_id, state) WHERE deleted_at IS NULL;
CREATE INDEX complaints_kind_idx
    ON complaints (workspace_id, kind) WHERE deleted_at IS NULL;

-- complaints_guard_state ----------------------------------------------------------------------
-- Durum akışı tek yönlüdür ve bir adımı atlamaz; şikayet `new` olarak açılır. Kapatılmış
-- şikayetin konusu ve çözümü değişmez (yabancı anahtar eylemi dışında).
CREATE FUNCTION complaints_guard_state() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
DECLARE
    old_rank integer;
    new_rank integer;
BEGIN
    IF TG_OP = 'INSERT' THEN
        IF NEW.state <> 'new' THEN
            RAISE EXCEPTION 'a complaint starts as new'
                USING ERRCODE = 'integrity_constraint_violation';
        END IF;
        RETURN NEW;
    END IF;
    IF NEW.state = OLD.state THEN
        IF OLD.state = 'closed' AND pg_trigger_depth() < 2
           AND (NEW.customer_id, NEW.product_id, NEW.lot_id, NEW.container_id,
                NEW.reported_at, NEW.resolved_at, NEW.resolution)
               IS DISTINCT FROM
               (OLD.customer_id, OLD.product_id, OLD.lot_id, OLD.container_id,
                OLD.reported_at, OLD.resolved_at, OLD.resolution) THEN
            RAISE EXCEPTION 'a closed complaint keeps its subject and resolution'
                USING ERRCODE = 'integrity_constraint_violation';
        END IF;
        RETURN NEW;
    END IF;
    IF OLD.state = 'closed' THEN
        RAISE EXCEPTION 'a closed complaint stays closed'
            USING ERRCODE = 'integrity_constraint_violation';
    END IF;
    old_rank := CASE OLD.state
                    WHEN 'new' THEN 0
                    WHEN 'reviewing' THEN 1
                    WHEN 'decision' THEN 2
                    WHEN 'applying' THEN 3
                    ELSE 4 END;
    new_rank := CASE NEW.state
                    WHEN 'new' THEN 0
                    WHEN 'reviewing' THEN 1
                    WHEN 'decision' THEN 2
                    WHEN 'applying' THEN 3
                    ELSE 4 END;
    IF new_rank <> old_rank + 1 THEN
        RAISE EXCEPTION 'the complaint state follows new > reviewing > decision > applying > closed'
            USING ERRCODE = 'integrity_constraint_violation';
    END IF;
    IF NEW.state = 'closed' AND NEW.resolved_at IS NULL THEN
        RAISE EXCEPTION 'closing a complaint sets resolved_at'
            USING ERRCODE = 'integrity_constraint_violation';
    END IF;
    RETURN NEW;
END
$$;
CREATE TRIGGER a_guard_state BEFORE INSERT OR UPDATE ON complaints
    FOR EACH ROW EXECUTE FUNCTION complaints_guard_state();

-- complaint_events ---------------------------------------------------------------------------
-- Şikayet durum geçmişi: yalnız eklenir, silinmez ve güncellenmez. Bir geçmişi düzeltmek için
-- yeni bir satır yazılır.
CREATE TABLE complaint_events (
    id            uuid PRIMARY KEY,
    workspace_id  uuid NOT NULL REFERENCES workspaces (id) ON DELETE CASCADE,
    complaint_id  uuid NOT NULL,
    from_state    text CHECK (from_state IN ('new', 'reviewing', 'decision', 'applying', 'closed')),
    to_state      text NOT NULL
                  CHECK (to_state IN ('new', 'reviewing', 'decision', 'applying', 'closed')),
    note          text,
    occurred_at   timestamptz NOT NULL DEFAULT now(),
    created_at    timestamptz NOT NULL DEFAULT now(),
    created_by    uuid REFERENCES users (id),
    FOREIGN KEY (workspace_id, complaint_id) REFERENCES complaints (workspace_id, id)
        ON DELETE CASCADE,
    CHECK (from_state IS DISTINCT FROM to_state)
);
CREATE INDEX complaint_events_complaint_idx
    ON complaint_events (workspace_id, complaint_id, occurred_at);

-- customer_returns ---------------------------------------------------------------------------
-- Müşteri iadesi başlığı. Akış: beklenen iade (`expected`) > depoya giriş (`received`) >
-- karar (`decided`); iptal `expected` ve `received` durumlarından yapılabilir.
-- `decision` bir kez yazılır ve değişmez. Telafi (`compensation_*`) muhasebeye aktarılır:
-- değişim siparişi veya alacak bilgisi.
CREATE TABLE customer_returns (
    id                    uuid PRIMARY KEY,
    workspace_id          uuid NOT NULL REFERENCES workspaces (id) ON DELETE CASCADE,
    number                text NOT NULL CHECK (number ~ '^[A-Z]{2,4}-[0-9]{4}-[0-9]{5}$'),
    complaint_id          uuid,
    customer_id           uuid NOT NULL,
    warehouse_id          uuid,
    state                 text NOT NULL DEFAULT 'expected'
                          CHECK (state IN ('expected', 'received', 'decided', 'cancelled')),
    decision              text CHECK (decision IN ('resellable', 'destroy', 'reprocess')),
    decision_note         text,
    decided_at            timestamptz,
    decided_by            uuid REFERENCES users (id),
    compensation_kind     text NOT NULL DEFAULT 'none'
                          CHECK (compensation_kind IN ('none', 'replacement_order', 'credit_note')),
    compensation_amount   numeric(19,4) CHECK (compensation_amount >= 0),
    compensation_currency char(3) NOT NULL DEFAULT 'TRY' CHECK (compensation_currency ~ '^[A-Z]{3}$'),
    notes                 text,
    created_at            timestamptz NOT NULL DEFAULT now(),
    updated_at            timestamptz NOT NULL DEFAULT now(),
    deleted_at            timestamptz,
    version               bigint NOT NULL DEFAULT 1,
    created_by            uuid REFERENCES users (id),
    updated_by            uuid REFERENCES users (id),
    UNIQUE (workspace_id, id),
    CHECK ((decision IS NULL) = (decided_at IS NULL)),
    CHECK ((decision IS NULL) = (decided_by IS NULL)),
    CHECK ((state = 'decided') = (decision IS NOT NULL)),
    CHECK ((compensation_kind = 'none') = (compensation_amount IS NULL)),
    -- İade, aynı müşterinin şikayetine bağlanır.
    FOREIGN KEY (workspace_id, customer_id, complaint_id)
        REFERENCES complaints (workspace_id, customer_id, id)
        ON DELETE SET NULL (complaint_id),
    FOREIGN KEY (workspace_id, customer_id) REFERENCES customers (workspace_id, id),
    FOREIGN KEY (workspace_id, warehouse_id) REFERENCES warehouses (workspace_id, id)
        ON DELETE SET NULL (warehouse_id)
);
CREATE UNIQUE INDEX customer_returns_number_idx
    ON customer_returns (workspace_id, number) WHERE deleted_at IS NULL;
CREATE INDEX customer_returns_customer_idx
    ON customer_returns (workspace_id, customer_id) WHERE deleted_at IS NULL;
CREATE INDEX customer_returns_complaint_idx
    ON customer_returns (workspace_id, complaint_id) WHERE complaint_id IS NOT NULL;
CREATE INDEX customer_returns_state_idx
    ON customer_returns (workspace_id, state) WHERE deleted_at IS NULL;

-- customer_returns_guard_state ---------------------------------------------------------------
-- İade akışı ve karar tekliği. Karar yalnız iade `decided` durumuna geçerken yazılabilir ve
-- sonra değişmez; karar zamanı ve kararı veren kişi zorunludur. İade `expected` olarak açılır:
-- kararı olmayan bir `decided` satırı bekleme stoğundan çıkışa izin verirdi. Bekleme stoğunda
-- ürün varken iade iptal edilmez, yoksa ürün kararsız kalırdı.
CREATE FUNCTION customer_returns_guard_state() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
    IF TG_OP = 'INSERT' THEN
        IF NEW.state <> 'expected' THEN
            RAISE EXCEPTION 'a return starts as expected'
                USING ERRCODE = 'integrity_constraint_violation';
        END IF;
        RETURN NEW;
    END IF;
    IF OLD.state = 'decided'
       AND (NEW.customer_id, NEW.decided_at, NEW.decided_by)
           IS DISTINCT FROM (OLD.customer_id, OLD.decided_at, OLD.decided_by) THEN
        RAISE EXCEPTION 'a decided return keeps its customer, decision time and decider'
            USING ERRCODE = 'integrity_constraint_violation';
    END IF;
    IF NEW.state <> OLD.state THEN
        IF NOT (
            (OLD.state = 'expected' AND NEW.state IN ('received', 'cancelled'))
            OR (OLD.state = 'received' AND NEW.state IN ('decided', 'cancelled'))
        ) THEN
            RAISE EXCEPTION 'the return follows expected > received > decided'
                USING ERRCODE = 'integrity_constraint_violation';
        END IF;
        IF NEW.state = 'cancelled' AND EXISTS (
            SELECT 1 FROM return_holdings h
              JOIN customer_return_lines l
                ON l.workspace_id = h.workspace_id AND l.id = h.return_line_id
             WHERE l.workspace_id = NEW.workspace_id AND l.return_id = NEW.id
               AND h.quantity > 0) THEN
            RAISE EXCEPTION 'a return with goods in the holding stock is not cancelled'
                USING ERRCODE = 'integrity_constraint_violation';
        END IF;
        IF NEW.state = 'decided' AND NEW.decision IS NULL THEN
            RAISE EXCEPTION 'a decided return carries a decision'
                USING ERRCODE = 'integrity_constraint_violation';
        END IF;
    END IF;

    IF NEW.decision IS DISTINCT FROM OLD.decision THEN
        IF OLD.decision IS NOT NULL THEN
            RAISE EXCEPTION 'a return decision does not change'
                USING ERRCODE = 'integrity_constraint_violation';
        END IF;
        IF NEW.state <> 'decided' THEN
            RAISE EXCEPTION 'the decision is written when the return is decided'
                USING ERRCODE = 'integrity_constraint_violation';
        END IF;
        IF NEW.decided_at IS NULL OR NEW.decided_by IS NULL THEN
            RAISE EXCEPTION 'the decision needs decided_at and decided_by'
                USING ERRCODE = 'integrity_constraint_violation';
        END IF;
    END IF;

    RETURN NEW;
END
$$;
CREATE TRIGGER a_guard_state BEFORE INSERT OR UPDATE ON customer_returns
    FOR EACH ROW EXECUTE FUNCTION customer_returns_guard_state();

-- customer_return_lines ----------------------------------------------------------------------
-- Beklenen iade satırı: bir mamul ve (biliniyorsa) bir lot, beklenen paket adedi ve birim
-- fiyat. Ürün ya da lot bilgisi en az biri doludur.
CREATE TABLE customer_return_lines (
    id                uuid PRIMARY KEY,
    workspace_id      uuid NOT NULL REFERENCES workspaces (id) ON DELETE CASCADE,
    return_id         uuid NOT NULL,
    product_id        uuid,
    lot_id            uuid,
    quantity_expected integer NOT NULL CHECK (quantity_expected > 0),
    unit_price        numeric(19,4) NOT NULL DEFAULT 0 CHECK (unit_price >= 0),
    currency          char(3) NOT NULL DEFAULT 'TRY' CHECK (currency ~ '^[A-Z]{3}$'),
    notes             text,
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
    FOREIGN KEY (workspace_id, product_id)
        REFERENCES finished_products (workspace_id, id)
        ON DELETE SET NULL (product_id),
    FOREIGN KEY (workspace_id, lot_id)
        REFERENCES finished_goods_lots (workspace_id, id)
);
CREATE TRIGGER check_lot_product
    BEFORE INSERT OR UPDATE OF lot_id, product_id ON customer_return_lines
    FOR EACH ROW EXECUTE FUNCTION check_lot_product();
-- Lotu bilinmeyen satır da bir kez yazılır (NULL eşit sayılır).
CREATE UNIQUE INDEX customer_return_lines_position_idx
    ON customer_return_lines (workspace_id, return_id, product_id, lot_id) NULLS NOT DISTINCT
    WHERE deleted_at IS NULL;
CREATE INDEX customer_return_lines_lot_idx
    ON customer_return_lines (workspace_id, lot_id) WHERE lot_id IS NOT NULL;
CREATE INDEX customer_return_lines_product_idx
    ON customer_return_lines (workspace_id, product_id) WHERE product_id IS NOT NULL;

-- return_holdings ----------------------------------------------------------------------------
-- Ayrı bekleme stoğu. Mamul stoktan (`finished_goods_lots`) ayrıdır: buradaki miktar
-- satılabilir stok sayılmaz. Bir iade satırı için tek satır vardır; `quantity` önbellektir ve
-- yalnız `return_holding_movements` tetikleyicisiyle değişir. `status` de aynı tetikleyiciyle
-- karar türüne göre ilerler.
CREATE TABLE return_holdings (
    id              uuid PRIMARY KEY,
    workspace_id    uuid NOT NULL REFERENCES workspaces (id) ON DELETE CASCADE,
    return_line_id  uuid NOT NULL,
    product_id      uuid,
    lot_id          uuid,
    warehouse_id    uuid,
    quantity        integer NOT NULL DEFAULT 0 CHECK (quantity >= 0),
    status          text NOT NULL DEFAULT 'held'
                    CHECK (status IN ('held', 'released', 'destroyed', 'reprocessed')),
    notes           text,
    created_at      timestamptz NOT NULL DEFAULT now(),
    updated_at      timestamptz NOT NULL DEFAULT now(),
    deleted_at      timestamptz,
    version         bigint NOT NULL DEFAULT 1,
    created_by      uuid REFERENCES users (id),
    updated_by      uuid REFERENCES users (id),
    UNIQUE (workspace_id, id),
    FOREIGN KEY (workspace_id, return_line_id)
        REFERENCES customer_return_lines (workspace_id, id) ON DELETE CASCADE,
    FOREIGN KEY (workspace_id, product_id)
        REFERENCES finished_products (workspace_id, id)
        ON DELETE SET NULL (product_id),
    FOREIGN KEY (workspace_id, lot_id)
        REFERENCES finished_goods_lots (workspace_id, id),
    FOREIGN KEY (workspace_id, warehouse_id)
        REFERENCES warehouses (workspace_id, id) ON DELETE SET NULL (warehouse_id)
);
CREATE TRIGGER check_lot_product BEFORE INSERT OR UPDATE OF lot_id, product_id ON return_holdings
    FOR EACH ROW EXECUTE FUNCTION check_lot_product();
CREATE UNIQUE INDEX return_holdings_line_idx
    ON return_holdings (workspace_id, return_line_id) WHERE deleted_at IS NULL;
CREATE INDEX return_holdings_product_idx
    ON return_holdings (workspace_id, product_id) WHERE product_id IS NOT NULL;
CREATE INDEX return_holdings_lot_idx
    ON return_holdings (workspace_id, lot_id) WHERE lot_id IS NOT NULL;
CREATE INDEX return_holdings_status_idx
    ON return_holdings (workspace_id, status) WHERE deleted_at IS NULL;

-- `quantity` ve `status` yalnız hareket tetikleyicisiyle değişir (iç içe tetikleyici derinliği
-- >= 2); satır boş (`held`, 0) açılır. Hareketi olan satırın iade satırı, ürünü ve bilinen lotu
-- değişmez; dolu satır silinmiş sayılmaz.
CREATE FUNCTION return_holdings_guard_quantity() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
    IF TG_OP = 'INSERT' THEN
        IF NEW.quantity <> 0 OR NEW.status <> 'held' THEN
            RAISE EXCEPTION 'a return holding starts empty and held'
                USING ERRCODE = 'integrity_constraint_violation';
        END IF;
        RETURN NEW;
    END IF;
    IF pg_trigger_depth() >= 2 THEN
        RETURN NEW;
    END IF;
    IF (NEW.quantity, NEW.status) IS DISTINCT FROM (OLD.quantity, OLD.status) THEN
        RAISE EXCEPTION 'return_holdings changes only through return_holding_movements'
            USING ERRCODE = 'integrity_constraint_violation';
    END IF;
    IF NEW.deleted_at IS NOT NULL AND NEW.quantity > 0 THEN
        RAISE EXCEPTION 'a return holding with goods is not deleted'
            USING ERRCODE = 'integrity_constraint_violation';
    END IF;
    IF (NEW.return_line_id <> OLD.return_line_id
        OR (OLD.product_id IS NOT NULL AND NEW.product_id IS DISTINCT FROM OLD.product_id)
        OR (OLD.lot_id IS NOT NULL AND NEW.lot_id IS DISTINCT FROM OLD.lot_id))
       AND EXISTS (SELECT 1 FROM return_holding_movements m
                    WHERE m.workspace_id = OLD.workspace_id AND m.holding_id = OLD.id) THEN
        RAISE EXCEPTION 'a return holding with movements keeps its line, product and lot'
            USING ERRCODE = 'integrity_constraint_violation';
    END IF;
    RETURN NEW;
END
$$;
CREATE TRIGGER a_guard_quantity BEFORE INSERT OR UPDATE ON return_holdings
    FOR EACH ROW EXECUTE FUNCTION return_holdings_guard_quantity();

-- return_holding_movements -------------------------------------------------------------------
-- Bekleme stoğu defteri: yalnız eklenir. İşaretli miktar: depoya giriş +, karar sonrası
-- çıkış -. Karar gerektiren üç tür vardır (`release_sellable`, `destroy`, `reprocess`); her
-- biri iade kararına uymalıdır. Karar yoksa stoktan çıkış reddedilir, yani iade ürünü karar
-- verilmeden satılabilir stoğa girmez.
CREATE TABLE return_holding_movements (
    id             uuid PRIMARY KEY,
    workspace_id   uuid NOT NULL REFERENCES workspaces (id) ON DELETE CASCADE,
    holding_id     uuid NOT NULL,
    kind           text NOT NULL CHECK (kind IN (
                       'receive', 'release_sellable', 'destroy', 'reprocess', 'adjust')),
    quantity       integer NOT NULL,
    occurred_at    timestamptz NOT NULL DEFAULT now(),
    reason         text,
    reference_kind text CHECK (char_length(reference_kind) BETWEEN 1 AND 40),
    reference_id   uuid,
    created_at     timestamptz NOT NULL DEFAULT now(),
    created_by     uuid REFERENCES users (id),
    FOREIGN KEY (workspace_id, holding_id) REFERENCES return_holdings (workspace_id, id)
        ON DELETE CASCADE,
    CHECK (kind <> 'receive' OR quantity > 0),
    CHECK (kind NOT IN ('release_sellable', 'destroy', 'reprocess') OR quantity < 0),
    CHECK (kind = 'adjust' OR quantity <> 0),
    CHECK ((reference_kind IS NULL) = (reference_id IS NULL))
);
CREATE INDEX return_holding_movements_holding_idx
    ON return_holding_movements (workspace_id, holding_id, occurred_at);

-- Hareketin iade durumu ve kararıyla uyumu. İade satırı paylaşımlı kilitlenir: eş zamanlı bir
-- iptal veya karar, hareketle aynı anda işlenmez.
CREATE FUNCTION return_holding_movements_check() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
DECLARE
    held record;
BEGIN
    SELECT rh.deleted_at, cr.state, cr.decision
      INTO held
      FROM return_holdings rh
      JOIN customer_return_lines rl
        ON rl.workspace_id = rh.workspace_id AND rl.id = rh.return_line_id
      JOIN customer_returns cr
        ON cr.workspace_id = rl.workspace_id AND cr.id = rl.return_id
     WHERE rh.workspace_id = NEW.workspace_id AND rh.id = NEW.holding_id
       FOR SHARE OF cr;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'the holding of the return does not exist'
            USING ERRCODE = 'foreign_key_violation';
    END IF;

    IF held.deleted_at IS NOT NULL THEN
        RAISE EXCEPTION 'a deleted return holding has no movement'
            USING ERRCODE = 'integrity_constraint_violation';
    END IF;

    IF NEW.kind = 'receive' THEN
        IF held.state <> 'received' THEN
            RAISE EXCEPTION 'returned goods arrive after the return is received'
                USING ERRCODE = 'integrity_constraint_violation';
        END IF;
    ELSIF NEW.kind = 'adjust' THEN
        IF held.state NOT IN ('received', 'decided') THEN
            RAISE EXCEPTION 'an expected or cancelled return has no holding movement'
                USING ERRCODE = 'integrity_constraint_violation';
        END IF;
    ELSE
        IF held.state <> 'decided' THEN
            RAISE EXCEPTION 'the holding leaves the stock only after the return decision'
                USING ERRCODE = 'integrity_constraint_violation';
        END IF;
        IF (NEW.kind = 'release_sellable' AND held.decision <> 'resellable')
            OR (NEW.kind = 'destroy' AND held.decision <> 'destroy')
            OR (NEW.kind = 'reprocess' AND held.decision <> 'reprocess')
        THEN
            RAISE EXCEPTION 'the holding movement does not match the return decision'
                USING ERRCODE = 'integrity_constraint_violation';
        END IF;
    END IF;

    RETURN NEW;
END
$$;
CREATE TRIGGER a_check BEFORE INSERT ON return_holding_movements
    FOR EACH ROW EXECUTE FUNCTION return_holding_movements_check();

-- Önbellek ve durum yalnız defterle değişir. Durum, stok sıfırlanınca ilerler: kısmi çıkışta
-- kalan ürün hâlâ beklemededir.
CREATE FUNCTION return_holding_movements_apply() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
    UPDATE return_holdings
       SET quantity = quantity + NEW.quantity,
           status = CASE
                        WHEN quantity + NEW.quantity > 0 THEN 'held'
                        WHEN NEW.kind = 'release_sellable' THEN 'released'
                        WHEN NEW.kind = 'destroy' THEN 'destroyed'
                        WHEN NEW.kind = 'reprocess' THEN 'reprocessed'
                        ELSE status
                    END
     WHERE workspace_id = NEW.workspace_id AND id = NEW.holding_id;
    RETURN NULL;
END
$$;
CREATE TRIGGER apply AFTER INSERT ON return_holding_movements
    FOR EACH ROW EXECUTE FUNCTION return_holding_movements_apply();

REVOKE ALL ON FUNCTION complaints_guard_state(), customer_returns_guard_state(),
    return_holdings_guard_quantity(), return_holding_movements_check(),
    return_holding_movements_apply() FROM PUBLIC;

-- DELETE hakkı verilmez: silme, zincirle yalnız eklenen geçmişi ve defteri de silerdi.
SELECT secure_workspace_table(t, 'standard', 'SELECT, INSERT, UPDATE') FROM unnest(ARRAY[
    'complaints', 'customer_returns', 'customer_return_lines', 'return_holdings']) t;
SELECT secure_workspace_table('complaint_events', 'append', 'SELECT, INSERT');
SELECT secure_workspace_table('return_holding_movements', 'append', 'SELECT, INSERT');

RESET ROLE;
