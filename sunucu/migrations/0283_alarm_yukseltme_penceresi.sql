-- Yükseltme zinciri "her bekleme penceresinde bir zincir" kuralını pencere numarası ve bekleme
-- süresiyle karşılaştırır (#1908): bekleme süresi değişince yeni alarmın zinciri bastırılmaz.
-- Eski satırlarda iki sütun da NULL kalır.
SET LOCAL ROLE app_owner;

ALTER TABLE alert_escalations
    ADD COLUMN cooldown_window bigint,
    ADD COLUMN cooldown_min bigint;

RESET ROLE;
