-- #2306 (E04): demleme gününde adım ekleme ve sırasını değiştirme (plan › Demleme günü ›
-- Düzeltmeler). `plan_position`, adımın tarif planındaki sırasıdır ve değişmez; `position`
-- gerçekleşen sıradır. Planda olmayan, sonradan eklenen adımda `plan_position` boştur ve süresi
-- `planned_duration_min` alanındadır.
SET LOCAL ROLE app_owner;

ALTER TABLE batch_steps
    ADD COLUMN plan_position integer,
    ADD COLUMN planned_duration_min double precision;

-- Var olan adımların hepsi plandan gelir. Tabloyu yeniden yazmak satır politikasından ve sürüm
-- tetikleyicisinden bağımsızdır: hiçbir adımın sürümü (ETag) değişmez.
ALTER TABLE batch_steps ALTER COLUMN plan_position TYPE integer USING position;

ALTER TABLE batch_steps
    ADD CONSTRAINT batch_steps_plan_position_check CHECK (plan_position >= 0),
    ADD CONSTRAINT batch_steps_planned_duration_check CHECK (planned_duration_min > 0);

RESET ROLE;
