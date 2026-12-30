# Modül planı: Satın Alma ve Satış-Dağıtım

Sahip kararı (Oğuz, 30.12.2026): iki modül yazılacak. Kaynak, sahibin "Satın Alma ve Satış-Dağıtım
Modülleri" gereksinim belgesidir (sürüm 1.0). Bu belge onu depoya uyarlar.

## Kapsam kararı ve farklar

- Bu karar `CLAUDE.md` içindeki "ERP kapsam dışı" satırının satış, sipariş, sevkiyat ve depozito
  kısmını bu iki modül için kaldırır. Muhasebe ve resmi e-belge gönderimi yine kapsam dışıdır.
  `CLAUDE.md` ve ana plan, kod `main`'e girerken güncellenir.
- Giriş: mevcut Apple/Google/e-posta bağlantısı, davet ve ortak cihaz PIN'i. Hercules Auth ve
  kullanıcı adı/şifre hesabı yapılmaz.
- Çevrimdışı senkron (saha teslimatı) mimari karara aykırıdır; iPad aşamasında ayrıca karar ister.
  İlk sürüm çevrimiçidir; sunucu işlemleri yine tekrar güvenlidir (idempotency).
- iPad ekranları (SwiftUI) sonraki dalgadır; Linux'ta derlenemez. İlk dalga: veritabanı, sunucu, web.
- Modüller yalnız İşletme modunda görünür. Diller TR ve EN.

## Mevcut yapıyla bağlantı (tekrar yazılmaz)

| İhtiyaç | Mevcut yapı |
| --- | --- |
| Kimlik, rol, kapsam | `crates/api/src/authz.rs` (`Permission`, `PRESETS`), `role_permissions` |
| İşlem geçmişi | `db::audit::append_audit`, `change_history` |
| Tekrar güvenliği | `idempotency_keys` ve `idempotent` sarmalayıcı |
| Hammadde stoğu ve mal kabul (E31) | `stock_lots`, `stock_movements`, `stock.rs` |
| Ambalaj kaydı, ürün lotu | `packaging_runs`, `packaging_run_lines`, `package_types` |
| Kalite serbest bırakma | `releases` |
| Fıçı ve QR (E23) | `container`, `scan_code`, `container_event`, `containers.rs` |
| Bildirim | `notifications`, `outbox` |
| Modül kaydı | `modules.rs` (`MODULE`), `gen-openapi`, `make gen` |

Kurallar: her tablo `secure_workspace_table` ile RLS alır; göç dosyası `SET LOCAL ROLE app_owner;`
ile başlar ve `RESET ROLE;` ile biter; silme yok (iptal/pasif, `deleted_at`); para `numeric(19,4)` +
`char(3)` para birimi; stok yalnız hareket kaydıyla değişir; numaralar `SA-YYYY-NNNNN`,
`SS-YYYY-NNNNN`, `SVK-YYYY-NNNNN` (çalışma alanı başına sayaç).

## Yeni yetkiler

`purchasing.view`, `purchasing.manage`, `purchasing.approve`, `sales.view`, `sales.manage`,
`sales.approve`, `delivery.perform`, `warehouse.manage`. Maliyet ve alış fiyatı `cost.view` ister.
Kimse kendi siparişini onaylayamaz. Hazır roller: yönetici hepsi; satın alma sorumlusu, satış ofisi,
saha satış, depo, şoför, muhasebe rolleri gereksinim belgesindeki tabloya göre eklenir.

## Aşamalar

Onay matrisi (ayarlanabilir): 25.000 altı otomatik; 25.000–250.000 bir onaylayıcı; üstü yönetici.
Dövizde ana para karşılığı esas alınır.

| Aşama | Göç | Sunucu | Web | Kabul ölçütü |
| --- | --- | --- | --- | --- |
| 1 Temel tanımlar ve roller | 0295 | kalemler, birim dönüşümü, depo, mamul kartı, yetkiler | Ayarlar: kalem, depo, mamul | rol ver, ürün ve depo tanımla |
| 2 Tedarikçi | 0296 | tedarikçi, iletişim, fiyat listesi, belge tarihi, durum | tedarikçiler | aynı vergi no ikinci kez açılmaz |
| 3 Satın alma siparişi | 0297 | talep, sipariş, satır, durum akışı, onay, revizyon | talepler, siparişler | talepten sipariş, onay |
| 4 Mal kabul bağlantısı | 0298 | kabul, ters kayıt, tolerans %5, stok hareketi | siparişte kabul paneli | 100'e 60 kabul kalan 40; aynı receiptId bir kez |
| 5 Müşteri | 0299 | müşteri, teslimat noktası, fiyat listesi, kredi limiti, ziyaret | müşteriler | limit ve belge tarihi kaydı |
| 6 Mamul stok | 0300 | mamul lot, hareket defteri, FEFO, bloke, izleme | mamul stok | lot bloke, hangi müşteriye gitti |
| 7 Satış siparişi | 0301 | sipariş, rezervasyon, onay kontrolleri | satış siparişleri | son birim iki siparişe verilmez |
| 8 Sevkiyat ve teslimat | 0302 | sefer, durak, yükleme, teslim, mutabakat | sevkiyat planı | yüklenen = teslim + dönen |
| 9 Fıçı takibi ve iadesi | 0303 | müşterideki fıçı, depozito, iade, yaşlandırma | fıçı bakiyeleri | teslimde borç, iadede alacak |
| 10 Fatura eşleştirme ve raporlar | 0304 | üçlü eşleştirme (%2), CSV aktarım, raporlar | fatura, raporlar | fark tolerans dışındaysa bloke |

Göç numaraları `main` bu sırada ilerlerse birleştirmeden önce yeniden verilir.

## Teslim ve birleştirme

Kod `claude/satin-alma-satis-moduller` dalında birikir. `main`'e girmeden önce: `cargo fmt`,
`clippy -D warnings`, `db` ve modül testleri, `make gen` farkı, web lint/type/test ve Claude
incelemesi (C sınıfı yol: `db`, `authz`). Üretim yayını ve ayarı sahip onayındadır.
