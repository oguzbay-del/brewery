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

## Kapsam v2 (Oğuz, 30.12.2026)

Kaynak: [urun-kapsami-v2.md](urun-kapsami-v2.md). Bu belgenin eski maddeleriyle çelişirse v2 geçerlidir:

- Fatura eşleştirme, tedarikçi faturası, ödeme ve tahsilat yoktur. Muhasebeye yalnız xlsx/CSV aktarım vardır.
- Kredi limiti kontrolü yoktur; müşteri elle "sevke kapalı" yapılır.
- Satın alma onayı: ayarlanabilir limit; altı otomatik, üstü yönetici; kimse kendi siparişini onaylayamaz. Bu kural yukarıdaki üç basamaklı onay matrisinin yerine geçer.
- Paketleme ve mamul lot, satıştan önce gelir.
- Yeni roller: satış, saha satış, şoför, satın alma, teknik servis.

## Aşamalar

| Aşama (v2) | Göç | İçerik | Kabul ölçütü |
| --- | --- | --- | --- |
| 1 Roller, yetkiler, ayarlar | 0295, 0310 | kalemler, depo, mamul kartı, yetkiler, onay limitleri | rol yalnız izinli ekranı görür |
| 2 Tedarikçi ve satın alma siparişi | 0296, 0297, 0311 | tedarikçi, talep, sipariş, onay, anlaşma, PDF | talepten siparişe, onay |
| 3 Mal kabul bağlantısı | 0298 | kabul, ters kayıt, tolerans %5 | 100'e 60 kabul kalan 40; tekrar bir kez |
| 4 Paketleme ve mamul lot | 0300, 0305 | ürün kataloğu, iş emri, dolum, lot, hareket defteri | tanktan fıçıya dolum, lot oluşur |
| 5 Müşteri, fiyat, sipariş | 0299, 0301, 0311 | müşteri, fiyat listesi, rezervasyon | son birim iki siparişe verilmez |
| 6 Sevkiyat ve teslimat | 0302 | sefer, durak, yükleme, teslim | yüklenen = teslim + dönen |
| 7 Fıçı müşteri takibi ve depozito | 0303 | müşterideki fıçı, depozito, yaşlandırma | teslimde borç, iadede alacak |
| 8 Şikayet ve iade | 0306 | şikayet, iade, karar | karar verilmeden iade satılmaz |
| 9 Planlama | 0307 | vaat edilebilir stok, demleme önerisi | siparişten öneri |
| 10 Müşteri ekipmanı ve servis | 0308 | ekipman, zimmet, temizlik, ziyaret | zimmet, temizlik, ziyaret |
| 11 Talimat ve kontrol listeleri | 0309 | talimat, şablon, görev, imza | zorunlu adım boşsa kapanmaz |
| 12 Ajan ve API genişletmesi | – | okuma ve taslak ekleme | onay denemesi reddedilir |

0304 göçü muhasebeye aktarım ve raporlar içindir. Göç numaraları birleştirmeden önce yeniden verilebilir.

## Teslim ve birleştirme

Kod `claude/satin-alma-satis-moduller` dalında birikir. `main`'e girmeden önce: `cargo fmt`,
`clippy -D warnings`, `db` ve modül testleri, `make gen` farkı, web lint/type/test ve Claude
incelemesi (C sınıfı yol: `db`, `authz`). Üretim yayını ve ayarı sahip onayındadır.
