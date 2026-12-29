-- Destek talebinin türü: soru, hata, iyileştirme, istek (geri bildirim, E63).
-- Eski istemciler tür göndermez; varsayılan 'question' olur.
SET LOCAL ROLE app_owner;

ALTER TABLE support_requests
    ADD COLUMN kind text NOT NULL DEFAULT 'question'
        CHECK (kind IN ('question', 'bug', 'improvement', 'request'));

RESET ROLE;
