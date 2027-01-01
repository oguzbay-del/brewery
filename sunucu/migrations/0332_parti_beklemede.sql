-- #2306 (E43): elle açılan sapma partiyi beklemeye alır (plan › Ekran akışı › Parti durumları).
-- Bekleme ayrı bir aşama değildir: parti kaldığı aşamada durur, karar verilince oradan sürer
-- (`return`) ya da imha edilir (`dispose`). Beklemede olmak açık ve `holds_batch` olan kayıttan
-- okunur. Kendiliğinden açılan malzeme sapmaları partiyi bekletmez.
SET LOCAL ROLE app_owner;

ALTER TABLE deviations
    ADD COLUMN holds_batch boolean NOT NULL DEFAULT false,
    ADD COLUMN decision text CHECK (decision IN ('return', 'dispose'));

ALTER TABLE deviations ADD CONSTRAINT deviations_hold_decision_check
    CHECK ((holds_batch AND status = 'closed') = (decision IS NOT NULL)) NOT VALID;
ALTER TABLE deviations VALIDATE CONSTRAINT deviations_hold_decision_check;

CREATE INDEX deviations_hold_idx ON deviations (workspace_id, batch_id)
    WHERE holds_batch AND status = 'open' AND deleted_at IS NULL;

RESET ROLE;
