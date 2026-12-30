-- Talep ve üretim planlama (0307; `belgeler/modul-satin-alma-satis-dagitim.md` › 9 "Planlama",
-- `tools/module-gen/spec/n.md` › 2.16).
--
-- İhtiyaç listesi üç kaynaktan toplanır: açık satış siparişi satırı (0301), sabit haftalık
-- sipariş ve ürünün minimum mamul stoku. Üçü de `plan_demand_items` altında ürün ve hafta
-- bazında tutulur; bu satırlar hesap motorunun anlık görüntüsüdür, yeniden hesapta üstüne
-- yazılır, kaynak satır silinirse ihtiyaç da kalkar. Demleme önerisi `plan_brew_suggestions`
-- tablosundadır: ürün, hacim, önerilen tarih ve uygun tank. Öneri kabul edilirse taslak parti
-- bağlanır, otomatik başlatılmaz (parti akışı ayrı işlemdedir).
--
-- Kurallar:
-- - Sayıları hesap motoru üretir; bu göç yalnız saklama biçimini tanımlar.
-- - Veri yetersizse tarih uydurulmaz: `suggested_on` ve `needed_by` boş kalabilir, `basis`
--   hesabın hangi veriyle yapıldığını açıklar; "hesaplanamadı" ekrandan buradan okunur.
-- - Hacim litre olarak `double precision` tutulur (mamul hacmi 0305'te böyle); para burada yok.
-- - Silme yoktur: pasifleştirme ve durum değişikliği kullanılır. Tek istisna türetilmiş ihtiyaç
--   satırlarıdır (`plan_demand_items`): yeniden hesap eski satırı silebilir.
SET LOCAL ROLE app_owner;

-- plan_product_minimums ---------------------------------------------------------------------
-- Ürün başına planlama hedefi: minimum mamul stok (litre) ve planlama günleri. Değerleri
-- kullanıcı yazar; ihtiyaç satırı ve önerilen tarih bunlardan hesap motoruyla üretilir.
CREATE TABLE plan_product_minimums (
    id                  uuid PRIMARY KEY,
    workspace_id        uuid NOT NULL REFERENCES workspaces (id) ON DELETE CASCADE,
    finished_product_id uuid NOT NULL,
    -- Minimum mamul stok, litre. 0 = hedef yok.
    min_volume_l        double precision NOT NULL DEFAULT 0 CHECK (min_volume_l >= 0),
    -- Demleme ve paketleme için siparihten önce gereken gün sayısı.
    brew_lead_days      integer NOT NULL DEFAULT 0 CHECK (brew_lead_days >= 0),
    packaging_lead_days integer NOT NULL DEFAULT 0 CHECK (packaging_lead_days >= 0),
    active              boolean NOT NULL DEFAULT true,
    notes               text,
    created_at          timestamptz NOT NULL DEFAULT now(),
    updated_at          timestamptz NOT NULL DEFAULT now(),
    deleted_at          timestamptz,
    version             bigint NOT NULL DEFAULT 1,
    created_by          uuid REFERENCES users (id),
    updated_by          uuid REFERENCES users (id),
    UNIQUE (workspace_id, id),
    FOREIGN KEY (workspace_id, finished_product_id)
        REFERENCES finished_products (workspace_id, id)
);
CREATE UNIQUE INDEX plan_product_minimums_product_idx
    ON plan_product_minimums (workspace_id, finished_product_id) WHERE deleted_at IS NULL;
CREATE INDEX plan_product_minimums_active_idx
    ON plan_product_minimums (workspace_id, active) WHERE deleted_at IS NULL;

-- plan_standing_orders ----------------------------------------------------------------------
-- Sabit haftalık sipariş: her hafta aynı ürün, aynı hacim, aynı gün. `ends_on` boşsa açık
-- kalır; bitirmek `active = false` ile yapılır, satır silinmez.
CREATE TABLE plan_standing_orders (
    id                  uuid PRIMARY KEY,
    workspace_id        uuid NOT NULL REFERENCES workspaces (id) ON DELETE CASCADE,
    finished_product_id uuid NOT NULL,
    -- Boş olabilir: müşteriye değil, depoya sipariş de olabilir.
    customer_id         uuid,
    name                text NOT NULL CHECK (char_length(btrim(name)) BETWEEN 1 AND 200),
    -- Haftada bir kez teslim edilen hacim, litre.
    volume_l            double precision NOT NULL CHECK (volume_l > 0),
    -- ISO gün: 1 = Pazartesi, 7 = Pazar.
    weekday             integer NOT NULL CHECK (weekday BETWEEN 1 AND 7),
    starts_on           date NOT NULL DEFAULT current_date,
    ends_on             date,
    active              boolean NOT NULL DEFAULT true,
    notes               text,
    created_at          timestamptz NOT NULL DEFAULT now(),
    updated_at          timestamptz NOT NULL DEFAULT now(),
    deleted_at          timestamptz,
    version             bigint NOT NULL DEFAULT 1,
    created_by          uuid REFERENCES users (id),
    updated_by          uuid REFERENCES users (id),
    UNIQUE (workspace_id, id),
    CHECK (ends_on IS NULL OR ends_on >= starts_on),
    FOREIGN KEY (workspace_id, finished_product_id)
        REFERENCES finished_products (workspace_id, id),
    FOREIGN KEY (workspace_id, customer_id) REFERENCES customers (workspace_id, id)
);
CREATE INDEX plan_standing_orders_product_idx
    ON plan_standing_orders (workspace_id, finished_product_id) WHERE deleted_at IS NULL;
CREATE INDEX plan_standing_orders_active_idx
    ON plan_standing_orders (workspace_id, active) WHERE deleted_at IS NULL;
CREATE INDEX plan_standing_orders_customer_idx
    ON plan_standing_orders (workspace_id, customer_id) WHERE customer_id IS NOT NULL;

-- plan_demand_items ------------------------------------------------------------------------
-- İhtiyaç listesi. Bir satır bir ürünün bir haftadaki ihtiyacını tutar; `kind` kaynağı
-- gösterir. Kaynak bağı türle birlikte zorunludur, bu yüzden üç ayrı benzersiz indeks vardır
-- (yeniden hesapta aynı ihtiyaç iki kez eklenmez).
CREATE TABLE plan_demand_items (
    id                       uuid PRIMARY KEY,
    workspace_id             uuid NOT NULL REFERENCES workspaces (id) ON DELETE CASCADE,
    finished_product_id      uuid NOT NULL,
    kind                     text NOT NULL CHECK (kind IN (
                                 'open_order', 'standing_order', 'min_stock')),
    -- ISO haftanın Pazartesi günü.
    planned_week             date NOT NULL CHECK (extract(isodow FROM planned_week) = 1),
    volume_l                 double precision NOT NULL CHECK (volume_l > 0),
    -- Karşılanması gereken en geç gün (sipariş tarihi ya da hafta sonu); hesaplanamadıysa boş.
    needed_by                date,
    status                   text NOT NULL DEFAULT 'open' CHECK (status IN (
                                 'open', 'covered', 'closed')),
    -- Bu ihtiyacı karşılayan hacim (rezervasyon, planlanan dolum); silinmez, güncellenir.
    covered_volume_l         double precision NOT NULL DEFAULT 0 CHECK (covered_volume_l >= 0),
    source_order_line_id     uuid,
    source_standing_order_id uuid,
    source_minimum_id        uuid,
    computed_at              timestamptz NOT NULL DEFAULT now(),
    notes                    text,
    created_at               timestamptz NOT NULL DEFAULT now(),
    updated_at               timestamptz NOT NULL DEFAULT now(),
    deleted_at               timestamptz,
    version                  bigint NOT NULL DEFAULT 1,
    created_by               uuid REFERENCES users (id),
    updated_by               uuid REFERENCES users (id),
    UNIQUE (workspace_id, id),
    CHECK (covered_volume_l <= volume_l),
    -- Kaynak bağı yalnız kendi türünde doludur.
    CHECK ((kind = 'open_order') = (source_order_line_id IS NOT NULL)),
    CHECK ((kind = 'standing_order') = (source_standing_order_id IS NOT NULL)),
    CHECK ((kind = 'min_stock') = (source_minimum_id IS NOT NULL)),
    -- Türetilmiş satır: kaynak silinirse ihtiyaç da silinir (SET NULL değil, CHECK ile çelişirdi).
    FOREIGN KEY (workspace_id, finished_product_id)
        REFERENCES finished_products (workspace_id, id),
    FOREIGN KEY (workspace_id, source_order_line_id)
        REFERENCES sales_order_lines (workspace_id, id) ON DELETE CASCADE,
    FOREIGN KEY (workspace_id, source_standing_order_id)
        REFERENCES plan_standing_orders (workspace_id, id) ON DELETE CASCADE,
    FOREIGN KEY (workspace_id, source_minimum_id)
        REFERENCES plan_product_minimums (workspace_id, id) ON DELETE CASCADE
);
CREATE UNIQUE INDEX plan_demand_items_order_key_idx
    ON plan_demand_items (workspace_id, finished_product_id, planned_week, source_order_line_id)
    WHERE kind = 'open_order' AND deleted_at IS NULL;
CREATE UNIQUE INDEX plan_demand_items_standing_key_idx
    ON plan_demand_items (workspace_id, finished_product_id, planned_week, source_standing_order_id)
    WHERE kind = 'standing_order' AND deleted_at IS NULL;
CREATE UNIQUE INDEX plan_demand_items_minimum_key_idx
    ON plan_demand_items (workspace_id, finished_product_id, planned_week)
    WHERE kind = 'min_stock' AND deleted_at IS NULL;
CREATE INDEX plan_demand_items_week_idx
    ON plan_demand_items (workspace_id, planned_week) WHERE deleted_at IS NULL;
CREATE INDEX plan_demand_items_product_idx
    ON plan_demand_items (workspace_id, finished_product_id, planned_week)
    WHERE deleted_at IS NULL;
CREATE INDEX plan_demand_items_status_idx
    ON plan_demand_items (workspace_id, status) WHERE deleted_at IS NULL;
CREATE INDEX plan_demand_items_order_line_idx
    ON plan_demand_items (workspace_id, source_order_line_id)
    WHERE source_order_line_id IS NOT NULL;
CREATE INDEX plan_demand_items_standing_order_idx
    ON plan_demand_items (workspace_id, source_standing_order_id)
    WHERE source_standing_order_id IS NOT NULL;
CREATE INDEX plan_demand_items_source_minimum_idx
    ON plan_demand_items (workspace_id, source_minimum_id)
    WHERE source_minimum_id IS NOT NULL;

-- plan_brew_suggestions --------------------------------------------------------------------
-- Demleme önerisi. `suggested_on` boşsa tarih hesaplanamamıştır (uydrulmaz); `basis` yöntemi
-- ve veri yeterliğini açıklar. Kabul edilince `accepted_batch_id` taslak partiye bağlanır.
CREATE TABLE plan_brew_suggestions (
    id                  uuid PRIMARY KEY,
    workspace_id        uuid NOT NULL REFERENCES workspaces (id) ON DELETE CASCADE,
    finished_product_id uuid NOT NULL,
    recipe_id           uuid,
    demand_item_id      uuid,
    volume_l            double precision NOT NULL CHECK (volume_l > 0),
    suggested_on        date,
    -- Uygun tank; hesap tank verisine göre seçer, boş bırakılabilir.
    vessel_id           uuid,
    status              text NOT NULL DEFAULT 'proposed' CHECK (status IN (
                            'proposed', 'accepted', 'rejected', 'expired')),
    -- Hesabın dayanağı (veri kaynağı, yöntem, eksik veri uyarısı).
    basis               text CHECK (char_length(basis) <= 2000),
    computed_at         timestamptz,
    accepted_by         uuid REFERENCES users (id),
    accepted_at         timestamptz,
    accepted_batch_id   uuid,
    rejected_by         uuid REFERENCES users (id),
    rejected_at         timestamptz,
    reject_reason       text,
    notes               text,
    created_at          timestamptz NOT NULL DEFAULT now(),
    updated_at          timestamptz NOT NULL DEFAULT now(),
    deleted_at          timestamptz,
    version             bigint NOT NULL DEFAULT 1,
    created_by          uuid REFERENCES users (id),
    updated_by          uuid REFERENCES users (id),
    UNIQUE (workspace_id, id),
    CHECK (accepted_at IS NULL OR rejected_at IS NULL),
    CHECK ((accepted_by IS NULL) = (accepted_at IS NULL)),
    CHECK ((rejected_by IS NULL) = (rejected_at IS NULL)),
    -- Kabul edilmiş öneri taslak partiyi gösterir; parti silinirse bağ boşalır, kayıt kalır.
    CHECK ((status = 'accepted') = (accepted_at IS NOT NULL)),
    CHECK ((status = 'rejected') = (rejected_at IS NOT NULL)),
    CHECK (accepted_batch_id IS NULL OR status = 'accepted'),
    CHECK (status <> 'rejected' OR (
        rejected_at IS NOT NULL
        AND char_length(btrim(coalesce(reject_reason, ''))) > 0)),
    FOREIGN KEY (workspace_id, finished_product_id)
        REFERENCES finished_products (workspace_id, id),
    FOREIGN KEY (workspace_id, recipe_id) REFERENCES recipes (workspace_id, id),
    FOREIGN KEY (workspace_id, vessel_id) REFERENCES vessels (workspace_id, id),
    FOREIGN KEY (workspace_id, accepted_batch_id)
        REFERENCES batches (workspace_id, id) ON DELETE SET NULL (accepted_batch_id),
    FOREIGN KEY (workspace_id, demand_item_id)
        REFERENCES plan_demand_items (workspace_id, id) ON DELETE SET NULL (demand_item_id)
);
CREATE INDEX plan_brew_suggestions_status_idx
    ON plan_brew_suggestions (workspace_id, status, suggested_on) WHERE deleted_at IS NULL;
CREATE INDEX plan_brew_suggestions_product_idx
    ON plan_brew_suggestions (workspace_id, finished_product_id) WHERE deleted_at IS NULL;
CREATE INDEX plan_brew_suggestions_vessel_idx
    ON plan_brew_suggestions (workspace_id, vessel_id) WHERE vessel_id IS NOT NULL;
CREATE INDEX plan_brew_suggestions_recipe_idx
    ON plan_brew_suggestions (workspace_id, recipe_id) WHERE recipe_id IS NOT NULL;
-- Bir taslak parti tek bir öneriden doğar.
CREATE UNIQUE INDEX plan_brew_suggestions_batch_idx
    ON plan_brew_suggestions (workspace_id, accepted_batch_id)
    WHERE accepted_batch_id IS NOT NULL;
CREATE INDEX plan_brew_suggestions_demand_idx
    ON plan_brew_suggestions (workspace_id, demand_item_id) WHERE demand_item_id IS NOT NULL;

-- Öneri `proposed` açılır ve bir kez sonuçlanır; süresi geçmiş öneri kabul edilmez. Kabul bilgisi
-- sonradan değişmez: eş zamanlı ikinci kabul (`accepted` > `accepted`) ikinci bir taslak parti
-- bağlayamaz. Parti kalıcı silinirse yabancı anahtar eylemi bağı boşaltır.
CREATE FUNCTION plan_brew_suggestions_guard_status() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
    IF TG_OP = 'INSERT' THEN
        IF NEW.status <> 'proposed' THEN
            RAISE EXCEPTION 'a brew suggestion starts as proposed'
                USING ERRCODE = 'integrity_constraint_violation';
        END IF;
        RETURN NEW;
    END IF;
    IF OLD.status = 'proposed' OR pg_trigger_depth() >= 2 THEN
        RETURN NEW;
    END IF;
    IF NEW.status <> OLD.status THEN
        RAISE EXCEPTION 'an accepted, rejected or expired brew suggestion does not change status'
            USING ERRCODE = 'integrity_constraint_violation';
    END IF;
    IF (NEW.accepted_by, NEW.accepted_at, NEW.rejected_by, NEW.rejected_at)
       IS DISTINCT FROM (OLD.accepted_by, OLD.accepted_at, OLD.rejected_by, OLD.rejected_at)
       OR (OLD.accepted_batch_id IS NOT NULL
           AND NEW.accepted_batch_id IS DISTINCT FROM OLD.accepted_batch_id) THEN
        RAISE EXCEPTION 'the decision on a brew suggestion does not change'
            USING ERRCODE = 'integrity_constraint_violation';
    END IF;
    RETURN NEW;
END
$$;
CREATE TRIGGER a_guard_status BEFORE INSERT OR UPDATE ON plan_brew_suggestions
    FOR EACH ROW EXECUTE FUNCTION plan_brew_suggestions_guard_status();
REVOKE ALL ON FUNCTION plan_brew_suggestions_guard_status() FROM PUBLIC;

SELECT secure_workspace_table(t, 'standard', 'SELECT, INSERT, UPDATE') FROM unnest(ARRAY[
    'plan_product_minimums', 'plan_standing_orders', 'plan_brew_suggestions']) t;
SELECT secure_workspace_table('plan_demand_items');

RESET ROLE;
