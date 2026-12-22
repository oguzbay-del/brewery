-- Nöbet vardiyası listesinin sürümü (E57, #1867 incelemesi). `notificationshift_put` listenin
-- tamamını değiştirir; eski bir listeyle yazan yönetici başka bir yöneticinin vardiyasını sessizce
-- silmesin diye liste bir sürüm taşır: GET `ETag` gönderir, PUT `If-Match` ister. Satırı kilitleyen
-- yazım eşzamanlı iki PUT'u sıraya koyar (ikincisi `412` alır). Satır yokken liste sürümü 0 sayılır;
-- ilk yazım satırı 0 ile açar, güncelleme sürümü artırır (touch_row).
SET LOCAL ROLE app_owner;

CREATE TABLE notification_shift_schedules (
    workspace_id  uuid PRIMARY KEY REFERENCES workspaces (id) ON DELETE CASCADE,
    created_at    timestamptz NOT NULL DEFAULT now(),
    updated_at    timestamptz NOT NULL DEFAULT now(),
    deleted_at    timestamptz,
    version       bigint NOT NULL DEFAULT 0,
    created_by    uuid REFERENCES users (id),
    updated_by    uuid REFERENCES users (id)
);
SELECT secure_workspace_table('notification_shift_schedules', 'standard', 'SELECT, INSERT, UPDATE');

RESET ROLE;
