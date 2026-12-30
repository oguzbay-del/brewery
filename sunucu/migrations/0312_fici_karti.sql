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
-- seri_number: uretici seri numarasi, calisma alaninda benzersiz (silinmisler hariç).
-- volume_liters: nominal hacim, litre.
-- connection_type: baglanti tipi (sankey, u_hook, spear, pin_lock, other).
-- ownership: sahibin kim oldugu: kendi,ficimiz (own), kiralik (leased), musterinin (customer).
-- purchased_on: alim tarihi (UTC gun).
ALTER TABLE container
    ADD COLUMN IF NOT EXISTS serial_number   text
        CHECK (char_length(btrim(serial_number)) BETWEEN 1 AND 64),
    ADD COLUMN IF NOT EXISTS volume_liters   numeric(19,4) CHECK (volume_liters > 0),
    ADD COLUMN IF NOT EXISTS connection_type text
        CHECK (connection_type IN ('sankey', 'u_hook', 'spear', 'pin_lock', 'other')),
    ADD COLUMN IF NOT EXISTS ownership       text NOT NULL DEFAULT 'own'
        CHECK (ownership IN ('own', 'leased', 'customer')),
    ADD COLUMN IF NOT EXISTS purchased_on    date;

CREATE UNIQUE INDEX IF NOT EXISTS container_serial_number_idx
    ON container (workspace_id, lower(btrim(serial_number)))
    WHERE serial_number IS NOT NULL AND deleted_at IS NULL;
CREATE INDEX IF NOT EXISTS container_ownership_idx
    ON container (workspace_id, ownership) WHERE deleted_at IS NULL;

-- 2. Durum listesi --------------------------------------------------------------------------
-- Durum akisi: bos kirli > temiz > dolu > sevkeye ayrildi > arac > musteri > iade yolunda
-- > bos kirli. Yan durumlar: bakimda, kayip, hurda. Mevcut durum degerleri korunur;
-- eksik olanlar eklenir. Kisinin adi ve icerigi degistirmeden yeniden kurulur: once
-- veride bulunan degerler, sonra kisinin eski sabitleri, sonra yeni durumlar alinir.
DO $$
DECLARE
    state_column text;
    v            text;
    names        text[];
    conname      text;
    rec          record;
    combined     text[] := ARRAY[]::text[];
    value_list   text;
    rebuilt      integer := 0;
    spec_states  text[] := ARRAY[
        'empty_dirty',    -- bos kirli
        'clean',          -- temiz
        'full',           -- dolu
        'allocated',      -- sevkeye ayrildi
        'on_vehicle',     -- arac
        'with_customer',  -- musteri
        'return_transit', -- iade yolunda
        'maintenance',    -- bakimda
        'lost',           -- kayip
        'scrapped'        -- hurda
    ];
BEGIN
    SELECT c INTO state_column
      FROM unnest(ARRAY['status', 'state', 'current_state']) AS c
     WHERE EXISTS (SELECT 1
                     FROM pg_attribute a
                    WHERE a.attrelid = 'container'::regclass
                      AND a.attname = c
                      AND NOT a.attisdropped)
     LIMIT 1;

    IF state_column IS NULL THEN
        ALTER TABLE container ADD COLUMN status text NOT NULL DEFAULT 'empty_dirty';
        state_column := 'status';
    END IF;

    -- Veride bulunan degerler listede kalir: kisit mevcut satirlari kirmaz.
    FOR v IN EXECUTE format('SELECT DISTINCT %I FROM container WHERE %I IS NOT NULL',
                             state_column, state_column)
        LOOP
            IF NOT (v = ANY(combined)) THEN
                combined := combined || v;
            END IF;
        END LOOP;

    FOREACH v IN ARRAY spec_states LOOP
        IF NOT (v = ANY(combined)) THEN
            combined := combined || v;
        END IF;
    END LOOP;

    -- Durum kisinini bulan sabitler (kumesel bicim, = ANY ve IN bicimi).
    SELECT array_agg(c.conname ORDER BY c.conname) INTO names
      FROM pg_constraint c
     WHERE c.conrelid = 'container'::regclass
       AND c.contype = 'c'
       AND (pg_get_constraintdef(c.oid) ~* ('\y' || state_column || '\M::[a-z_ ]+ *= *ANY')
            OR pg_get_constraintdef(c.oid) ~* ('\y' || state_column || '\M += *ANY')
            OR pg_get_constraintdef(c.oid) ~* ('\y' || state_column || '\M +IN *\('));

    SELECT string_agg(quote_literal(x), ', ' ORDER BY ord) INTO value_list
      FROM unnest(combined) WITH ORDINALITY AS t(x, ord);

    FOREACH conname IN ARRAY coalesce(names, ARRAY[]::text[]) LOOP
        EXECUTE format('ALTER TABLE container DROP CONSTRAINT %I', conname);
        EXECUTE format(
            'ALTER TABLE container ADD CONSTRAINT %I CHECK (%I IS NULL OR %I::text = ANY (ARRAY[%s]))',
            conname, state_column, state_column, value_list);
        rebuilt := rebuilt + 1;
    END LOOP;

    IF rebuilt = 0 THEN
        EXECUTE format(
            'ALTER TABLE container ADD CONSTRAINT container_state_check
                 CHECK (%I IS NULL OR %I::text = ANY (ARRAY[%s]))',
            state_column, state_column, value_list);
    END IF;

    -- Durum sutununu anan ama yeniden kurulmayan sabitler bildirilir (sessiz kayip olmasin).
    FOR rec IN
        SELECT c.conname
          FROM pg_constraint c
         WHERE c.conrelid = 'container'::regclass
           AND c.contype = 'c'
           AND pg_get_constraintdef(c.oid) ~* ('\y' || state_column || '\M')
           AND NOT (c.conname = ANY (coalesce(names, ARRAY[]::text[])))
    LOOP
        RAISE NOTICE 'container check not rebuilt: %', rec.conname;
    END LOOP;

    RAISE NOTICE 'container.% allows % states', state_column, coalesce(array_length(combined, 1), 0);
END
$$;

-- 3. Yikama gecmisi (append only) -----------------------------------------------------------
-- Yikama kaydi yalnisi eklenir, silinmez ve degistirilmez; duzeltme yeni kaydir.
-- `cip_record_id` mevcut CIP kaydini gosterir (bkz. bolum 5).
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
        ON DELETE CASCADE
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
    CHECK (status NOT IN ('closed', 'cancelled') OR closed_at IS NOT NULL)
);
CREATE UNIQUE INDEX container_maintenance_records_open_idx
    ON container_maintenance_records (workspace_id, container_id)
    WHERE status IN ('open', 'in_progress') AND deleted_at IS NULL;
CREATE INDEX container_maintenance_records_opened_idx
    ON container_maintenance_records (workspace_id, opened_at) WHERE deleted_at IS NULL;

-- 5. Yikama kaydinin CIP baglantisi ---------------------------------------------------------
-- CIP kaydi tablosu baska bir gocde tanimlidir. Bu veritabaninda bulunur ve
-- (workspace_id, id) anahtarini tasirsa bag veritabaninda denetlenir; bulunmazsa
-- bagi sunucu dogrular ve bu sutun bos birakilir.
DO $$
DECLARE
    candidate text;
    rel       oid;
BEGIN
    FOREACH candidate IN ARRAY ARRAY['cip_records', 'cip_runs', 'cleaning_records', 'cleaning_runs']
        LOOP
            rel := to_regclass('public.' || candidate);
            IF rel IS NULL THEN
                CONTINUE;
            END IF;
            IF NOT EXISTS (SELECT 1 FROM pg_attribute a
                            WHERE a.attrelid = rel AND a.attname = 'workspace_id'
                              AND NOT a.attisdropped)
               OR NOT EXISTS (SELECT 1 FROM pg_attribute a
                               WHERE a.attrelid = rel AND a.attname = 'id'
                                 AND NOT a.attisdropped)
               OR NOT EXISTS (SELECT 1 FROM pg_constraint k
                               WHERE k.conrelid = rel AND k.contype = 'u'
                                 AND (SELECT count(*) FROM pg_attribute a
                                       WHERE a.attrelid = k.conrelid
                                         AND a.attnum = ANY (k.conkey)
                                         AND a.attname IN ('workspace_id', 'id')) = 2)
            THEN
                CONTINUE;
            END IF;
            EXECUTE format(
                'ALTER TABLE container_wash_records
                 ADD CONSTRAINT container_wash_records_cip_record_fk
                 FOREIGN KEY (workspace_id, cip_record_id)
                 REFERENCES %I (workspace_id, id)
                 ON DELETE SET NULL (cip_record_id)', candidate);
            RETURN;
        END LOOP;
    RAISE NOTICE 'CIP record table not found; container_wash_records.cip_record_id is checked by the API';
END
$$;

-- 6. Kayip ve hasar: yonetici onayi ---------------------------------------------------------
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
        CHECK (approval_status = 'pending'
               OR (approved_by IS NOT NULL AND approved_at IS NOT NULL)),
    ADD CONSTRAINT container_loss_records_approver_check
        CHECK (approved_by IS NULL OR created_by IS NULL OR approved_by <> created_by),
    ADD CONSTRAINT container_loss_records_approval_time_check
        CHECK (approved_at IS NULL OR approved_at >= lost_at);

CREATE INDEX IF NOT EXISTS container_loss_records_pending_idx
    ON container_loss_records (workspace_id, lost_at)
    WHERE approval_status = 'pending' AND deleted_at IS NULL;

-- 7. Olay gecmisinde yeni baglantilar -------------------------------------------------------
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

-- 8. RLS ve haklar --------------------------------------------------------------------------
-- Bakim kaydi calisma alani tablosudur (secme, ekleme, guncelleme politikasi).
SELECT secure_workspace_table('container_maintenance_records');
-- Yikama kaydi append-only defterdir: secme ve ekleme disinda hak yoktur.
SELECT secure_workspace_table('container_wash_records', 'append', 'SELECT, INSERT');

RESET ROLE;
