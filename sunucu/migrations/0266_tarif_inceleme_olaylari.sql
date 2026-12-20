-- #1605, #1606 (E20, İşletme tarif inceleme ve yayın akışı): inceleme geçmişi.
-- Sahip kararları: K27 (yeni `recipe_review_events` tablosu, 14.12.2026), K19 (yayın onaydan ayrı
-- adım), K35 (ikinci onaylayan yok; kim ve ne zaman bu tabloya ve denetim kaydına yazılır).
-- Her geçiş (gönderim, onay, ret, yayın) bir satır ekler. Satırlar API için yalnız eklenir.
SET LOCAL ROLE app_owner;

CREATE TABLE recipe_review_events (
    id                 uuid PRIMARY KEY,
    workspace_id       uuid NOT NULL REFERENCES workspaces (id) ON DELETE CASCADE,
    recipe_version_id  uuid NOT NULL,
    -- Olaydan sonraki durum.
    state              text NOT NULL CHECK (state IN ('in_review', 'approved', 'rejected', 'released')),
    actor_id           uuid NOT NULL REFERENCES users (id),
    -- Gönderim ve onay notu ya da ret gerekçesi.
    note               text CHECK (note IS NULL OR char_length(note) <= 2000),
    -- Yalnız yayında: sürümün kullanıma girdiği gün.
    effective_from     date CHECK (effective_from IS NULL OR state = 'released'),
    created_at         timestamptz NOT NULL DEFAULT now(),
    UNIQUE (workspace_id, id),
    FOREIGN KEY (workspace_id, recipe_version_id)
        REFERENCES recipe_versions (workspace_id, id) ON DELETE CASCADE
);
CREATE INDEX recipe_review_events_version_idx
    ON recipe_review_events (workspace_id, recipe_version_id, created_at);

SELECT secure_workspace_table('recipe_review_events', 'append', 'SELECT, INSERT');

RESET ROLE;
