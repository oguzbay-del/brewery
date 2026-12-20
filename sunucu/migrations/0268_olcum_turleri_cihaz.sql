-- #1541 (BE-08): cihaz biçimlerinin yeni ölçüm türleri. PR #1560 ile ayrıştırıcılar
-- `aux_temp_c`, `ext_temp_c`, `battery_pct` ve `bpm` üretir; 0009'daki CHECK bunları reddediyordu
-- ve worker'daki ekleme başarısız oluyordu. Kısıt bölümlü üst tabloda değişir; bölümler kalıtır.
SET LOCAL ROLE app_owner;

ALTER TABLE measurements DROP CONSTRAINT measurements_kind_check;
ALTER TABLE measurements ADD CONSTRAINT measurements_kind_check CHECK (kind IN (
    'sg', 'temp_c', 'ph', 'pressure_bar', 'volume_l', 'abv_pct', 'battery_v', 'signal_dbm',
    'aux_temp_c', 'ext_temp_c', 'battery_pct', 'bpm'));

RESET ROLE;
