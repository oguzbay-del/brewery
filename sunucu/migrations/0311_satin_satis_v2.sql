-- Satin alma ve satis-dagitim v2 degisiklikleri (0311).
-- v2 kararlari (belgeler/modul-satin-alma-satis-dagitim.md > "Kapsam v2", tools/module-gen/spec/d.md):
--   * Kredi limiti kontrolu yoktur: `customers.credit_limit` ve `customers.credit_currency`
--     kaldirilir. Musteri elle "sevke kapali" yapilir ve nedeni zorunludur.
--   * Tedarikci yillik anlasmasi ve parca cagri (SA-07): toplam, cagirilan, kalan.
--   * Teslimat noktasinda teslim saat aralıkları ve giris notu tutulur.
--   * Satin alma onayi (SA-01) uc basinakli matris degil, tek ve calismaalani basina
--     ayarlanabilir limittir: limitin alti otomatik, ustu yonetici onayi ister.
-- Bu goc yalniz daha dusuk numarali goclerin tablolarina baglanır: workspaces, users,
-- suppliers, purchase_items, purchase_orders, customers, customer_delivery_points.
SET LOCAL ROLE app_owner;

-- A) Tedarikci yillik anlasmalari ve parca cagrıları (SA-07) --------------------------------
-- Anlasma bir donem icin toplam miktari ve toplam tutari tasır. `called_quantity` yalniz
-- cagri satırlarının toplamıdır: dogrudan degistirilemez, `supplier_contract_call_offs`
-- tetikleyicisi yazar (stock_lots.quantity duzeni, 0010). `remaining_quantity` turetilmis
-- sutundur (kalan = toplam - cagırılan). Cagirilan toplam anlasma toplamini asamaz.
CREATE TABLE supplier_contracts (
    id                 uuid PRIMARY KEY,
    workspace_id       uuid NOT NULL REFERENCES workspaces (id) ON DELETE CASCADE,
    supplier_id        uuid NOT NULL,
    contract_number    text NOT NULL CHECK (char_length(contract_number) BETWEEN 1 AND 40),
    title              text NOT NULL CHECK (char_length(title) BETWEEN 1 AND 200),
    -- Baglı satın alma kalemi (opsiyonel); kalem silinirse baglantı bosalır.
    item_id            uuid,
    currency           char(3) NOT NULL DEFAULT 'TRY' CHECK (currency ~ '^[A-Z]{3}$'),
    unit               text NOT NULL DEFAULT 'kg' CHECK (char_length(unit) BETWEEN 1 AND 20),
    valid_from         date NOT NULL DEFAULT CURRENT_DATE,
    valid_to           date NOT NULL,
    status             text NOT NULL DEFAULT 'open'
                       CHECK (status IN ('draft', 'open', 'closed', 'cancelled')),
    total_quantity     numeric(19,4) NOT NULL CHECK (total_quantity >= 0),
    total_amount       numeric(19,4) CHECK (total_amount >= 0),
    called_quantity    numeric(19,4) NOT NULL DEFAULT 0 CHECK (called_quantity >= 0),
    remaining_quantity numeric(19,4) GENERATED ALWAYS AS (total_quantity - called_quantity) STORED,
    notes              text,
    created_at         timestamptz NOT NULL DEFAULT now(),
    updated_at         timestamptz NOT NULL DEFAULT now(),
    deleted_at         timestamptz,
    version            bigint NOT NULL DEFAULT 1,
    created_by         uuid REFERENCES users (id),
    updated_by         uuid REFERENCES users (id),
    UNIQUE (workspace_id, id),
    CHECK (valid_to >= valid_from),
    CONSTRAINT supplier_contracts_called_within_total CHECK (called_quantity <= total_quantity),
    FOREIGN KEY (workspace_id, supplier_id) REFERENCES suppliers (workspace_id, id),
    FOREIGN KEY (workspace_id, item_id) REFERENCES purchase_items (workspace_id, id)
        ON DELETE SET NULL (item_id)
);
CREATE UNIQUE INDEX supplier_contracts_number_idx
    ON supplier_contracts (workspace_id, lower(contract_number)) WHERE deleted_at IS NULL;
CREATE INDEX supplier_contracts_supplier_idx
    ON supplier_contracts (workspace_id, supplier_id) WHERE deleted_at IS NULL;
CREATE INDEX supplier_contracts_validity_idx
    ON supplier_contracts (workspace_id, valid_from, valid_to) WHERE deleted_at IS NULL;

-- Parça cagırı: anlasmadan cekilen miktar satırı. Bir leser bir sevk edilmiştir; `order_id`
-- siparis varsa buraya baglanır, siparis silinirse baglantı bosalır (kayit kalır).
CREATE TABLE supplier_contract_call_offs (
    id            uuid PRIMARY KEY,
    workspace_id  uuid NOT NULL REFERENCES workspaces (id) ON DELETE CASCADE,
    contract_id   uuid NOT NULL,
    call_number   text NOT NULL CHECK (char_length(call_number) BETWEEN 1 AND 40),
    called_on     date NOT NULL DEFAULT CURRENT_DATE,
    quantity      numeric(19,4) NOT NULL CHECK (quantity > 0),
    -- Anlasmann birimiyle ayni olmalidir (tetikleyici denetler).
    unit          text NOT NULL CHECK (char_length(unit) BETWEEN 1 AND 20),
    unit_price    numeric(19,4) CHECK (unit_price >= 0),
    amount        numeric(19,4) CHECK (amount >= 0),
    order_id      uuid,
    notes         text,
    created_at    timestamptz NOT NULL DEFAULT now(),
    updated_at    timestamptz NOT NULL DEFAULT now(),
    deleted_at    timestamptz,
    version       bigint NOT NULL DEFAULT 1,
    created_by    uuid REFERENCES users (id),
    updated_by    uuid REFERENCES users (id),
    UNIQUE (workspace_id, id),
    FOREIGN KEY (workspace_id, contract_id) REFERENCES supplier_contracts (workspace_id, id)
        ON DELETE CASCADE,
    FOREIGN KEY (workspace_id, order_id) REFERENCES purchase_orders (workspace_id, id)
        ON DELETE SET NULL (order_id)
);
CREATE UNIQUE INDEX supplier_contract_call_offs_number_idx
    ON supplier_contract_call_offs (workspace_id, contract_id, lower(call_number))
    WHERE deleted_at IS NULL;
CREATE INDEX supplier_contract_call_offs_contract_idx
    ON supplier_contract_call_offs (workspace_id, contract_id, called_on)
    WHERE deleted_at IS NULL;
CREATE INDEX supplier_contract_call_offs_order_idx
    ON supplier_contract_call_offs (workspace_id, order_id)
    WHERE order_id IS NOT NULL AND deleted_at IS NULL;

-- Birim anlasmanin birimiyle ayni olmali; yeni cagri yalniz acik anlasmaya yazilir. Anlasma
-- satiri kilitlenir: kapatma ve birim degisikligi es zamanli cagriyla yarismaz.
CREATE FUNCTION supplier_contract_call_offs_check_contract() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
DECLARE
    contract supplier_contracts%ROWTYPE;
BEGIN
    -- NO KEY UPDATE, yabanci anahtarin KEY SHARE kilidiyle cakismaz (kilitlenme olmaz).
    SELECT * INTO contract
      FROM supplier_contracts c
     WHERE c.workspace_id = NEW.workspace_id AND c.id = NEW.contract_id
       FOR NO KEY UPDATE;
    IF NOT FOUND THEN
        RETURN NEW; -- yabanci anahtar reddeder
    END IF;
    IF contract.unit <> NEW.unit THEN
        RAISE EXCEPTION 'supplier_contract_call_offs.unit must match the contract unit'
            USING ERRCODE = 'check_violation';
    END IF;
    IF (TG_OP = 'INSERT' OR NEW.contract_id IS DISTINCT FROM OLD.contract_id)
       AND (contract.status <> 'open' OR contract.deleted_at IS NOT NULL) THEN
        RAISE EXCEPTION 'a call-off needs an open supplier contract'
            USING ERRCODE = 'check_violation';
    END IF;
    RETURN NEW;
END
$$;
CREATE TRIGGER check_contract BEFORE INSERT OR UPDATE OF unit, contract_id, workspace_id
    ON supplier_contract_call_offs
    FOR EACH ROW EXECUTE FUNCTION supplier_contract_call_offs_check_contract();

-- `called_quantity` yalniz cagri satirlarindan hesaplanir. Toplam, anlasma satiri kilitlendikten
-- sonra alinir: es zamanli iki cagri birbirinin miktarini kaybetmez. Cagri baska anlasmaya
-- tasinirsa iki anlasma da (kimlik sirasiyla) yeniden hesaplanir.
CREATE FUNCTION supplier_contract_call_offs_apply() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
DECLARE
    v_scope    uuid := coalesce(NEW.workspace_id, OLD.workspace_id);
    v_contract uuid;
    v_total    numeric(19,4);
BEGIN
    FOR v_contract IN
        SELECT DISTINCT t.id FROM unnest(ARRAY[OLD.contract_id, NEW.contract_id]) AS t (id)
        WHERE t.id IS NOT NULL ORDER BY t.id
    LOOP
        PERFORM 1 FROM supplier_contracts c
         WHERE c.workspace_id = v_scope AND c.id = v_contract FOR NO KEY UPDATE;
        SELECT coalesce(sum(q.quantity), 0) INTO v_total
          FROM supplier_contract_call_offs q
         WHERE q.workspace_id = v_scope AND q.contract_id = v_contract AND q.deleted_at IS NULL;
        UPDATE supplier_contracts c SET called_quantity = v_total
         WHERE c.workspace_id = v_scope AND c.id = v_contract
           AND c.called_quantity <> v_total;
    END LOOP;
    RETURN NULL;
END
$$;
CREATE TRIGGER apply AFTER INSERT OR UPDATE OR DELETE ON supplier_contract_call_offs
    FOR EACH ROW EXECUTE FUNCTION supplier_contract_call_offs_apply();

-- Onbellek yalniz tetikleyiciyle degisir (ice ice tetikleyici derinligi >= 2) ve yeni anlasma
-- sifirla baslar. Cagrisi olan anlasmanin birimi degismez.
CREATE FUNCTION supplier_contracts_guard_called() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
    IF pg_trigger_depth() < 2
       AND NEW.called_quantity IS DISTINCT FROM
           (CASE WHEN TG_OP = 'UPDATE' THEN OLD.called_quantity ELSE 0 END) THEN
        RAISE EXCEPTION 'supplier_contracts.called_quantity changes only through supplier_contract_call_offs'
            USING ERRCODE = 'integrity_constraint_violation';
    END IF;
    IF TG_OP = 'UPDATE' AND NEW.unit <> OLD.unit AND EXISTS (
        SELECT 1 FROM supplier_contract_call_offs q
         WHERE q.workspace_id = OLD.workspace_id AND q.contract_id = OLD.id) THEN
        RAISE EXCEPTION 'the unit of a supplier contract with call-offs is immutable'
            USING ERRCODE = 'integrity_constraint_violation';
    END IF;
    RETURN NEW;
END
$$;
CREATE TRIGGER a_guard_called BEFORE INSERT OR UPDATE ON supplier_contracts
    FOR EACH ROW EXECUTE FUNCTION supplier_contracts_guard_called();

-- B) Satin alma onay limiti (SA-01) ---------------------------------------------------------
-- v2: uc basinakli onay matrisi yerine tek, calismaalani basina ayarlanabilir limit kalır.
-- `base_amount` ana para biriminde karsılıgı ile karsılastırılır.
ALTER TABLE purchase_approval_settings
    DROP COLUMN single_approval_limit,
    DROP COLUMN manager_approval_required;
ALTER TABLE purchase_approval_settings
    RENAME COLUMN auto_approve_limit TO approval_limit;

-- C) Musteri: kredi limiti yok, sevke kapalı durumu ve nedeni -------------------------------
-- v2: kredi limiti kontrolu yoktur, alanlar kaldirılır.
ALTER TABLE customers
    DROP COLUMN credit_limit,
    DROP COLUMN credit_currency;

ALTER TABLE customers
    ADD COLUMN status text NOT NULL DEFAULT 'active'
        CHECK (status IN ('candidate', 'active', 'sales_blocked', 'passive')),
    ADD COLUMN blocked_reason text CHECK (char_length(blocked_reason) <= 500),
    ADD COLUMN blocked_at timestamptz,
    ADD COLUMN blocked_by uuid REFERENCES users (id);

-- Var olan satırlarda `active = false` olan musteriler 'passive' olur.
-- FORCE ROW LEVEL SECURITY tablo sahibine de uygulanir; guncelleme icin ayni islemde kaldirilip
-- geri konur (0280 duzeni). Aksi halde hicbir satir gorunmez.
ALTER TABLE customers NO FORCE ROW LEVEL SECURITY;
UPDATE customers SET status = 'passive' WHERE active IS FALSE AND status = 'active';
ALTER TABLE customers FORCE ROW LEVEL SECURITY;

CREATE INDEX customers_status_idx
    ON customers (workspace_id, status) WHERE deleted_at IS NULL;

-- `active` (0299) ile `status` tek gercegi anlatir: active = (status <> 'passive'). Hangisi
-- degisirse digeri ona uyar; ikisi birden degisirse `status` gecerlidir.
-- "Sevke kapalı" neden olmadan kurulamaz; durum birkadir neden ve kapama bilgisi temizlenir.
CREATE FUNCTION customers_sales_block_state() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
    IF TG_OP = 'INSERT' THEN
        IF NOT NEW.active AND NEW.status = 'active' THEN
            NEW.status := 'passive';
        END IF;
    ELSIF NEW.status = OLD.status AND NEW.active <> OLD.active THEN
        NEW.status := CASE WHEN NEW.active THEN 'active' ELSE 'passive' END;
    END IF;
    NEW.active := NEW.status <> 'passive';

    IF NEW.status = 'sales_blocked' THEN
        IF NEW.blocked_reason IS NULL OR btrim(NEW.blocked_reason) = '' THEN
            RAISE EXCEPTION 'A reason is required when a customer is sales blocked'
                USING ERRCODE = 'check_violation';
        END IF;
        IF NEW.blocked_at IS NULL THEN
            NEW.blocked_at := now();
        END IF;
        NEW.blocked_by := coalesce(NEW.blocked_by, NEW.updated_by, NEW.created_by);
    ELSE
        NEW.blocked_reason := NULL;
        NEW.blocked_at := NULL;
        NEW.blocked_by := NULL;
    END IF;
    RETURN NEW;
END
$$;
CREATE TRIGGER sales_block_state BEFORE INSERT OR UPDATE ON customers
    FOR EACH ROW EXECUTE FUNCTION customers_sales_block_state();

-- D) Teslimat noktası: giris notu ve teslim saat aralıkları ---------------------------------
-- Saat aralıkları yerel duvar saatidir (anlık degil); bir aralık ayni gun icindedir.
-- `day_of_week` ISO-8601 gun numarısıdır: 1 pazartesi ... 7 pazar.
ALTER TABLE customer_delivery_points
    ADD COLUMN entry_note text CHECK (char_length(entry_note) <= 500);

CREATE TABLE customer_delivery_point_windows (
    id                uuid PRIMARY KEY,
    workspace_id      uuid NOT NULL REFERENCES workspaces (id) ON DELETE CASCADE,
    delivery_point_id uuid NOT NULL,
    day_of_week       integer NOT NULL CHECK (day_of_week BETWEEN 1 AND 7),
    open_time         time NOT NULL,
    close_time        time NOT NULL,
    notes             text,
    created_at        timestamptz NOT NULL DEFAULT now(),
    updated_at        timestamptz NOT NULL DEFAULT now(),
    deleted_at        timestamptz,
    version           bigint NOT NULL DEFAULT 1,
    created_by        uuid REFERENCES users (id),
    updated_by        uuid REFERENCES users (id),
    UNIQUE (workspace_id, id),
    CHECK (close_time > open_time),
    FOREIGN KEY (workspace_id, delivery_point_id) REFERENCES customer_delivery_points (workspace_id, id)
        ON DELETE CASCADE
);
CREATE UNIQUE INDEX customer_delivery_point_windows_day_idx
    ON customer_delivery_point_windows (workspace_id, delivery_point_id, day_of_week)
    WHERE deleted_at IS NULL;
CREATE INDEX customer_delivery_point_windows_point_idx
    ON customer_delivery_point_windows (workspace_id, delivery_point_id)
    WHERE deleted_at IS NULL;

SELECT secure_workspace_table(t) FROM unnest(ARRAY[
    'supplier_contracts', 'supplier_contract_call_offs',
    'customer_delivery_point_windows']) t;

RESET ROLE;
