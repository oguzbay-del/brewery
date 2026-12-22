-- Kayıtlı pano görünümleri (E56, #994; sahip kararları 06.12.2026 ve K44).
-- Görünüm kişiseldir: yalnız sahibi üye görür ve değiştirir (API `member_id` ile süzer).
-- Ayrı kaynak; her görünümün kendi sürümü vardır. Yalnız İşletme modu yazar (API denetler).
-- Üye başına en çok 10 görünüm (API denetler). Varsayılanı kullanıcı seçer; aynı sayfada en çok
-- bir varsayılan olur. `cards`: [{card_type, position, config}] dizisi, sunucu tam doğrular.
SET LOCAL ROLE app_owner;

CREATE TABLE dashboard_views (
    id            uuid PRIMARY KEY,
    workspace_id  uuid NOT NULL REFERENCES workspaces (id) ON DELETE CASCADE,
    member_id     uuid NOT NULL,
    name          text NOT NULL CHECK (char_length(name) BETWEEN 1 AND 100),
    page          text NOT NULL CHECK (page IN ('dashboard', 'today')),
    cards         jsonb NOT NULL DEFAULT '[]' CHECK (jsonb_typeof(cards) = 'array'),
    is_default    boolean NOT NULL DEFAULT false,
    created_at    timestamptz NOT NULL DEFAULT now(),
    updated_at    timestamptz NOT NULL DEFAULT now(),
    deleted_at    timestamptz,
    version       bigint NOT NULL DEFAULT 1,
    created_by    uuid REFERENCES users (id),
    updated_by    uuid REFERENCES users (id),
    UNIQUE (workspace_id, id),
    FOREIGN KEY (workspace_id, member_id) REFERENCES workspace_members (workspace_id, id)
        ON DELETE CASCADE
);
CREATE INDEX dashboard_views_member_idx ON dashboard_views (workspace_id, member_id, page, id)
    WHERE deleted_at IS NULL;
CREATE UNIQUE INDEX dashboard_views_default_idx ON dashboard_views (member_id, page)
    WHERE is_default AND deleted_at IS NULL;
SELECT secure_workspace_table('dashboard_views', 'standard', 'SELECT, INSERT, UPDATE');

RESET ROLE;
