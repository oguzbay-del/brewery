-- Tahıl emilimi (#1925, formuller/05 §1.2). `grain_absorption_l_per_kg` artık su hesabına girer.
-- Varsayılan, spesifikasyondaki sabittir: 0.96 fl oz/oz = 1.0014485342423196 L/kg (ekranda 1.00).
-- Tam değer yazılır; böylece mevcut su sonuçları değişmez. Eski varsayılan 1.04 hesapta etkisizdi,
-- bu değerdeki satırlar yeni varsayılana geçer. Kullanıcının girdiği diğer değerler aynen kalır ve
-- bundan sonra etkili olur. Tarif sürümlerindeki ekipman kopyaları değişmez; eski kopyadaki 1.04
-- değerini API yok sayar (`recipes.rs`, `snapshot_absorption`).
SET LOCAL ROLE app_owner;

ALTER TABLE equipment
    ALTER COLUMN grain_absorption_l_per_kg SET DEFAULT 1.0014485342423196;

-- FORCE ROW LEVEL SECURITY tablo sahibine de uygulanır; güncelleme için aynı işlemde kaldırılıp
-- geri konur. `touch` tetikleyicisi satır sürümünü artırır (değişen değer yeni ETag ister).
ALTER TABLE equipment NO FORCE ROW LEVEL SECURITY;
UPDATE equipment SET grain_absorption_l_per_kg = DEFAULT WHERE grain_absorption_l_per_kg = 1.04;
ALTER TABLE equipment FORCE ROW LEVEL SECURITY;

RESET ROLE;
