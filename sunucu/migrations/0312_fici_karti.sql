-- Fici karti (0312), kapsam: tools/module-gen/spec/s9.md "Ficilar (genisleme)".
-- Mevcut kap tablolari yeniden kullanilir: `container` kart alani ve durum listesi,
-- `container_event` olay baglantilari, `container_loss_records` yonetici onayi.
-- Yalnisi iki yeni tablo eklenir: yikama gecmisi ve bakim gecmisi.
-- Tum tablolar calisma alanina aittir, RLS altindadir, nesneler `app_owner`'a aittir
-- ve PUBLIC'e hak verilmez. Bu goc yeni bir ortak (shared) tablo ya da pre-login
-- fonksiyonu tablosu eklemez; bu yuzden `crates/db/tests/catalog.rs` listeleri
-- (CROSS_WORKSPACE, SHARED, OWNER_LOOKUP, OWNER_SEED) degismez. Yalnisi append-only
-- yikama tablosu icin sag iddialari ayni dosyada dogrulanir.
SET LOCAL ROLE app_owner;

-- 1. Kart alanlari -------------------------------------------------------------------------
-- Seri numarasi mevcut `container.serial_number` alanidir (0250; calisma alaninda benzersiz).
-- volume_liters: nominal hacim, litre.
-- connection_type: baglanti tipi (sankey, u_hook, spear, pin_lock, other).
-- ownership: sahibin kim oldugu: kendi,ficimiz (own), kiralik (leased), musterinin (customer).
-- purchased_on: alim tarihi (UTC gun).
ALTER TABLE container
    ADD COLUMN IF NOT EXISTS volume_liters   numeric(19,4) CHECK (volume_liters > 0),
    ADD COLUMN IF NOT EXISTS connection_type text
        CHECK (connection_type IN ('sankey', 'u_hook', 'spear', 'pin_lock', 'other')),
    ADD COLUMN IF NOT EXISTS ownership       text NOT NULL DEFAULT 'own'
        CHECK (ownership IN ('own', 'leased', 'customer')),
    ADD COLUMN IF NOT EXISTS purchased_on    date;

CREATE INDEX IF NOT EXISTS container_ownership_idx
    ON container (workspace_id, ownership) WHERE deleted_at IS NULL;

-- 2. Durum listesi --------------------------------------------------------------------------
-- Durum akisi: bos kirli > temiz > dolu > sevke ayrildi > aracta > musteride > iade yolunda
-- > bos kirli. Yan durumlar: bakimda, kayip, hurda. 0250'deki degerler korunur ve ayni durum
-- ikinci bir adla eklenmez:
--   dirty = bos kirli, clean = temiz, filled = dolu, maintenance = bakimda, retired = hurda,
--   out = disarida (musteri takibi olmayan cikis).
-- Eksik durumlar eklenir: allocated (sevke ayrildi), on_vehicle (aracta), with_customer
-- (musteride), return_transit (iade yolunda), lost (kayip). Olay gecmisi ayni listeyi tasir.
-- Liste sabittir: veriye bakilarak kurulmaz, her veritabaninda ayni sonucu verir.
ALTER TABLE container
    DROP CONSTRAINT container_status_check,
    ADD CONSTRAINT container_status_check CHECK (status IN (
        'clean', 'filled', 'out', 'dirty', 'maintenance', 'retired',
        'allocated', 'on_vehicle', 'with_customer', 'return_transit', 'lost'));
ALTER TABLE container_event
    DROP CONSTRAINT container_event_old_status_check,
    DROP CONSTRAINT container_event_new_status_check,
    ADD CONSTRAINT container_event_old_status_check CHECK (old_status IN (
        'clean', 'filled', 'out', 'dirty', 'maintenance', 'retired',
        'allocated', 'on_vehicle', 'with_customer', 'return_transit', 'lost')),
    ADD CONSTRAINT container_event_new_status_check CHECK (new_status IN (
        'clean', 'filled', 'out', 'dirty', 'maintenance', 'retired',
        'allocated', 'on_vehicle', 'with_customer', 'return_transit', 'lost'));

-- Dolum korumasi (0250) yeni durumlari da kapsar. `allocated` ve `on_vehicle` serbesttir:
-- ayirma iptali ve teslim edilmeden donen dolu fici yeniden `filled` olur.
CREATE OR REPLACE FUNCTION container_fill_guard() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
    IF NEW.status = 'filled' THEN
        IF TG_OP = 'INSERT' THEN
            RAISE EXCEPTION 'a new container cannot start filled'
                USING ERRCODE = 'integrity_constraint_violation';
        ELSIF OLD.status IN ('dirty', 'maintenance', 'retired', 'with_customer',
                             'return_transit', 'lost') THEN
            RAISE EXCEPTION 'a % container cannot be filled', OLD.status
                USING ERRCODE = 'integrity_constraint_violation';
        END IF;
    END IF;
    RETURN NEW;
END
$$;

-- 3. Yikama gecmisi (append only) -----------------------------------------------------------
-- Yikama kaydi yalnisi eklenir, silinmez ve degistirilmez; duzeltme yeni kaydir.
-- `cip_record_id` mevcut CIP kaydini (`cip_run`, 0264) gosterir.
CREATE TABLE container_wash_records (
    id               uuid PRIMARY KEY,
    workspace_id     uuid NOT NULL REFERENCES workspaces (id) ON DELETE CASCADE,
    container_id     uuid NOT NULL,
    cip_record_id    uuid,
    washed_at        timestamptz NOT NULL DEFAULT now(),
    method           text NOT NULL DEFAULT 'cip'
                     CHECK (method IN ('cip', 'hand', 'steam', 'chemical', 'other')),
    result           text NOT NULL DEFAULT 'clean'
                     CHECK (result IN ('clean', 'rework', 'failed')),
    duration_minutes integer CHECK (duration_minutes >= 0),
    chemical         text CHECK (char_length(chemical) <= 200),
    notes            text,
    created_at       timestamptz NOT NULL DEFAULT now(),
    created_by       uuid REFERENCES users (id),
    UNIQUE (workspace_id, id),
    FOREIGN KEY (workspace_id, container_id) REFERENCES container (workspace_id, id)
        ON DELETE CASCADE,
    FOREIGN KEY (workspace_id, cip_record_id) REFERENCES cip_run (workspace_id, id)
        ON DELETE SET NULL (cip_record_id)
);
CREATE INDEX container_wash_records_container_idx
    ON container_wash_records (workspace_id, container_id, washed_at);
CREATE INDEX container_wash_records_cip_idx
    ON container_wash_records (workspace_id, cip_record_id) WHERE cip_record_id IS NOT NULL;

-- 4. Bakim gecmisi ---------------------------------------------------------------------------
-- Bakim kaydi acilip kapanabilir; bu yuzden guncelleme hakkı vardir ve ortak sutunlari
-- tasir. Ayni anda bir kapta yalnisi bir acik bakim kaydi olur.
CREATE TABLE container_maintenance_records (
    id             uuid PRIMARY KEY,
    workspace_id   uuid NOT NULL REFERENCES workspaces (id) ON DELETE CASCADE,
    container_id   uuid NOT NULL,
    kind           text NOT NULL DEFAULT 'repair'
                   CHECK (kind IN ('inspection', 'repair', 'part_replacement',
                                   'recertification', 'deep_clean', 'other')),
    status         text NOT NULL DEFAULT 'open'
                   CHECK (status IN ('open', 'in_progress', 'closed', 'cancelled')),
    opened_at      timestamptz NOT NULL DEFAULT now(),
    closed_at      timestamptz,
    description    text NOT NULL CHECK (char_length(btrim(description)) BETWEEN 1 AND 1000),
    cost           numeric(19,4) CHECK (cost >= 0),
    cost_currency  char(3) CHECK (cost_currency ~ '^[A-Z]{3}$'),
    technician     text CHECK (char_length(technician) <= 200),
    notes          text,
    created_at     timestamptz NOT NULL DEFAULT now(),
    updated_at     timestamptz NOT NULL DEFAULT now(),
    deleted_at     timestamptz,
    version        bigint NOT NULL DEFAULT 1,
    created_by     uuid REFERENCES users (id),
    updated_by     uuid REFERENCES users (id),
    UNIQUE (workspace_id, id),
    FOREIGN KEY (workspace_id, container_id) REFERENCES container (workspace_id, id)
        ON DELETE CASCADE,
    CHECK ((cost IS NULL) = (cost_currency IS NULL)),
    CHECK (closed_at IS NULL OR closed_at >= opened_at),
    CHECK ((status IN ('closed', 'cancelled')) = (closed_at IS NOT NULL))
);
CREATE UNIQUE INDEX container_maintenance_records_open_idx
    ON container_maintenance_records (workspace_id, container_id)
    WHERE status IN ('open', 'in_progress') AND deleted_at IS NULL;
CREATE INDEX container_maintenance_records_opened_idx
    ON container_maintenance_records (workspace_id, opened_at) WHERE deleted_at IS NULL;

-- 5. Kayip ve hasar: yonetici onayi ---------------------------------------------------------
-- Kayip kaydi (0303) yalnisi onay alanlariyla genisler. Karar (onay veya red) verildiyse
-- karar vereni ve zamanini tasimak zorunludur. Kaydi bildiren kisi kendi kaydini
-- onaylayamaz; bu kural veritabani kitiyle de korunur.
ALTER TABLE container_loss_records
    ADD COLUMN IF NOT EXISTS approval_status  text NOT NULL DEFAULT 'pending',
    ADD COLUMN IF NOT EXISTS approved_by      uuid REFERENCES users (id),
    ADD COLUMN IF NOT EXISTS approved_at      timestamptz,
    ADD COLUMN IF NOT EXISTS rejection_reason text
        CHECK (char_length(rejection_reason) <= 500);

ALTER TABLE container_loss_records
    ADD CONSTRAINT container_loss_records_approval_status_check
        CHECK (approval_status IN ('pending', 'approved', 'rejected')),
    ADD CONSTRAINT container_loss_records_decision_check
        CHECK (CASE WHEN approval_status = 'pending'
                    THEN approved_by IS NULL AND approved_at IS NULL
                    ELSE approved_by IS NOT NULL AND approved_at IS NOT NULL END),
    ADD CONSTRAINT container_loss_records_approver_check
        CHECK (approved_by IS NULL OR created_by IS NULL OR approved_by <> created_by),
    ADD CONSTRAINT container_loss_records_approval_time_check
        CHECK (approved_at IS NULL OR approved_at >= lost_at);

CREATE INDEX IF NOT EXISTS container_loss_records_pending_idx
    ON container_loss_records (workspace_id, lost_at)
    WHERE approval_status = 'pending' AND deleted_at IS NULL;

-- 6. Olay gecmisinde yeni baglantilar -------------------------------------------------------
-- Olay satiri yeni tabloya kopyalanmaz; `container_event` satiri ilgili yikama veya
-- bakim kaydina baglanir. Kayit silinirse bag bosaltilir (NO ACTION birakilmaz).
ALTER TABLE container_event
    ADD COLUMN IF NOT EXISTS container_wash_record_id uuid,
    ADD COLUMN IF NOT EXISTS container_maintenance_record_id uuid;

ALTER TABLE container_event
    ADD CONSTRAINT container_event_wash_record_fk
        FOREIGN KEY (workspace_id, container_wash_record_id)
        REFERENCES container_wash_records (workspace_id, id)
        ON DELETE SET NULL (container_wash_record_id),
    ADD CONSTRAINT container_event_maintenance_record_fk
        FOREIGN KEY (workspace_id, container_maintenance_record_id)
        REFERENCES container_maintenance_records (workspace_id, id)
        ON DELETE SET NULL (container_maintenance_record_id);

-- `container_event` yalniz eklenir (0250); izinli tek degisiklik yabanci anahtarin bosaltmasidir.
-- 0303 ve bu gocun baglantilari listede olmazsa bagli kayit silinemez ve calisma alani silme
-- (`purge_workspace`) hata verir.
CREATE OR REPLACE FUNCTION container_event_reject_change() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
DECLARE
    links constant text[] := ARRAY[
        'container_id', 'scan_code_id', 'last_fill_line_id', 'last_lot_id', 'customer_id',
        'customer_container_position_id', 'container_loss_record_id',
        'customer_deposit_ledger_id', 'container_wash_record_id',
        'container_maintenance_record_id'];
BEGIN
    IF TG_OP = 'UPDATE' AND pg_trigger_depth() > 1
       AND (to_jsonb(NEW) - links) = (to_jsonb(OLD) - links)
       AND NOT EXISTS (
           SELECT 1 FROM unnest(links) AS l (name)
           WHERE to_jsonb(NEW) ->> l.name IS NOT NULL
             AND to_jsonb(NEW) ->> l.name IS DISTINCT FROM to_jsonb(OLD) ->> l.name) THEN
        RETURN NEW;
    END IF;
    IF TG_OP = 'DELETE' AND pg_trigger_depth() > 1 THEN
        RETURN OLD;
    END IF;
    RAISE EXCEPTION 'container_event is append-only (% rejected)', TG_OP
        USING ERRCODE = 'integrity_constraint_violation';
END
$$;

-- 7. RLS ve haklar --------------------------------------------------------------------------
-- Bakim kaydi calisma alani tablosudur (secme, ekleme, guncelleme politikasi).
SELECT secure_workspace_table('container_maintenance_records');
-- Yikama kaydi append-only defterdir: secme ve ekleme disinda hak yoktur.
SELECT secure_workspace_table('container_wash_records', 'append', 'SELECT, INSERT');

RESET ROLE;
