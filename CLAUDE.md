# GRISTORA (demleme uygulaması): çalışma kuralları

Bu depo bira demleme uygulamasının (Ev ve İşletme modu) planı, tasarımı ve kodudur. Kullanıcıyla Türkçe konuş. Bu dosya bir sayfa civarında tutulur; ayrıntılı kurallar `.claude/skills/` altındadır (aşağıda › Skill'ler). Claude bir hatayı iki kez yaparsa düzeltme kısa bir satırla "Sık hatalar" bölümüne eklenir.

## Proje ve mimari

- **Geliştirme aşaması** (11.11.2026'dan). İş `gelistirme/ISLER.md`'deki sırayla, adım adım yapılır. Görüşmeler ve altın test kodun değil Aşama 5'in (beta) kapısıdır. Hedef pazar ABD ve İngiltere öncelikli. Lisans konusu kullanıcıda; açma.
- **Kapsam dışı:** fatura, muhasebe, resmi e-belge, tahsilat ve ödeme, e-ticaret, taproom kasası, bayi portalı, topluluk ve herkese açık tarif paylaşımı, Android, ayrı Mac/Windows uygulaması. Fıçı ve kap takibi (QR etiket, durum, lot bağı) İşletme 2. sürümde hafif biçimde kapsamdadır (Oğuz, 20.11.2026). Satın alma, satış-dağıtım, paketleme, planlama, servis, şikayet-iade ve kontrol listesi modülleri kapsamdadır (Oğuz, 30.12.2026; `belgeler/urun-kapsami-v2.md`).
- **Mimari:** SwiftUI (iPad, iPhone; Apple Watch ileride opsiyonel), React web, Rust hesap motoru yalnız sunucuda, ayrı servis olarak (istemciye hesap kodu gitmez). Altı katman (istemci, kenar, uygulama, hesap, veri, platform); Kubernetes üzerinde, açık standartlarla, bulut sağlayıcıdan bağımsız (plan › Platformlar ve mimari). Sunucu kodunun tamamı Rust; ilk bulut Google Cloud; giriş Apple ve Google ile (yedek e-posta bağlantısı), ayrı kayıt ve şifre yok.
- **Kodu Claude yazar:** derleme, tip, lint, test vektörü ve sözleşme testinden geçmeyen kod ana dala girmez. Geçici mimari yok: Kubernetes, ayrı hesap motoru servisi, Redis ve NATS ilk sürümden. Bütün sistem yerelde tek komutla (Docker Compose, kind) çalışır ve Claude her değişikliği orada uçtan uca test eder. iOS'ta macOS CI ve gerçek cihaz testi ürün sahibinde (plan › Geliştirme düzeni). İnternetli çalışma; yalnız demleme günü indirilen paketle yerelde çalışır. Çevrimdışı senkron yok.
- **Klasörler:** `sunucu/` (Rust), `web/` (React), `ios/` (SwiftUI), `sozlesme/` (üretilen API sözleşmesi), `altyapi/` (compose, k8s, terraform), `formuller/` (formül spesifikasyonu ve test vektörleri), `adr/` (kararlar), `gelistirme/` (iş listesi, durum, döngü).

## Komutlar

- `make up` / `make down` (yerel sistem), `make test` (sunucu testleri), `make lint` (biçim ve clippy), `make gen` (sözleşme ve istemci tipleri), `make kind-up` · `make kind-test` (kind duman testi). Tüm hedefler: `make help`.
- Alanın komutları alanın `CLAUDE.md` dosyasındadır: `sunucu/`, `web/`, `ios/`.
- `python3 -I araclar/tutarlilik.py` (plan, konsept, formül tutarlılığı), `python3 -I -m unittest discover -s .claude/hooks` (hook testleri).

## "Devam" dendiğinde

0. **Açılış (Oğuz, 29.11.2026):** önce #344 LOOP-CONTROL'de `loop:pause` etiketine bak; varsa dur. Yoksa beklemeden devam et; kullanıcıdan aynı talimatı veya bağlantıyı tekrar isteme. GitHub canlı issue, PR ve CI kayıtları tek görev kaynağıdır.
1. `devam-dongusu` skill'ini yükle ve adımlarını uygula: `gelistirme/DURUM.md`'yi oku, `ISLER.md`'den yalnız aktif aşamayı oku, ilk uygun işi al, Model sütunundaki modelle yap, doğrula, kaydet, en fazla beş satır raporla.

## Soru kuralı

Kararları tek tek sor, bir seferde bir soru; önerilen seçenek birinci ve "(Recommended)" etiketli. Cevap bekleyen karar `gelistirme/SORU-KAYDI.md`'ye yazılır, geri alınabilir işte birinci seçenekle devam edilir. Production yayını, sürüm, silme, veri ve güvenlik kararı, doğrudan `main` push'u (doküman fast-forward hariç) sahip yanıtı olmadan yapılmaz. PR birleştirme sorulmaz (`gelistirme/dongu/README.md` › 7). Tam metin: `sahip-kararlari` skill'i. Plan, konsept ve tasarım sistemi güncellemeleri için izin isteme; kapsam veya ürün kararını sor.

## Git, plan ve inceleme

- Commit ve push'u Claude onay istemeden yönetir: oturum dalına her işten sonra. Kod `main`'e yalnız PR ile girer; doğrudan push yalnız doküman hızlı ileri. Commit mesajı iş numarasıyla başlar (`T0.2: ...`). Geçmiş yeniden yazılmaz: force push yok.
- Kodlamadan önce değişikliğin planını yaz (`belgeler/sablonlar/plan.md`; dosyalar, sıra, riskler, kanıt testi). Durum ve atama yalnız GitHub etiketlerindedir (`assigned-*`, `status:*`).
- PR'ları `REVIEW.md` ile incele. Birleştirme kuralının tek kaynağı `gelistirme/dongu/README.md` › 7'dir (Oğuz, 30.12.2026): Claude incelenmiş ve CI'ı yeşil PR'ı sormadan birleştirir; diğer ajanlar birleştirmez. Production yayını, sürüm ve production ayarı sahip onayındadır.
- ChatGPT ve Codex kapalı (Oğuz, 30.12.2026): işlerini Claude yapar. Yetki sınıfları (A, B, C), DeepSeek, Kaptan, Copilot ve Claude-2 kuralları: `ajan-isbirligi` skill'i, `marketing-site/CHATGPT-SCOPE.md`, `gelistirme/dongu/README.md`, `AGENTS.md`. C sınıfı yollar: `.github/korumali-yollar.txt`.

## Ürün ekranı uyumu

Ekran kapsamı ve kanıt indeksi `belgeler/URUN-EKRAN-MATRISI.md`'dir; canlı görev kaynağı GitHub'dır. Her ekran işi ekran anahtarını (`E01`–`E64`), konsept panel ID'sini, platform ve modu, API bağımlılığını ve kabul kanıtını yazar. Tüm platformlar, API, kabul testleri, CI, review, `main` merge ve görsel kanıt olmadan ekran tamamlanmış sayılmaz. Ayrıntı: `ekran-uyumu` skill'i.

## Yazım standardı

İş listesi, durum notları, alan `CLAUDE.md` dosyaları, alt ajan iş tarifleri, `TODO` notları ve PR inceleme metni ASD-STE100 (Basitleştirilmiş Teknik İngilizce) ile yazılır. Kullanıcıyla konuşma, bu dosya, plan, konsept, tasarım sistemi, `formuller/`, ADR'ler, raporlar ve commit mesajları Türkçe kalır. Kapsam, durum etiketleri ve 12 kural: `ste-yazim` skill'i.

## Sık hatalar

- Alt ajanda `model` parametresini vermemek: ajan Opus ile çalışır ve limit hızla biter.
- Ortak `CARGO_TARGET_DIR` kullanmak ya da `git add -A` ile derleme dizinini commit'e almak. Yol ver, önce `git status`.
- Üretilen sözleşme dosyasını (`openapi.json`, `schema.d.ts`, katalog çıktıları) elle düzenlemek. `make gen` çalıştır.
- Hesap kodunu veya formülü `web/` ya da `ios/` içine koymak.
- Planın kopyasını (`plan/demleme-plani.md`) doğrudan düzenlemek. Asıl kaynak Claude Docs'taki plandır.
- Bir testi atlayarak veya silerek CI'ı yeşile çevirmek. Sebebi bul (`hata-ayiklama` skill'i).
- Workflow PR'ında CI başlamaz: PR'ı kapatıp yeniden aç. DeepSeek model adı resmî API belgesinden alınır (`deepseek-chat` kapatıldı).

## Hook'lar

`.claude/settings.json` hook'ları her Claude Code oturumunda çalışır (`.claude/hooks/gristora_hook.py`). Görsel baseline düzenlemesini, `--update-snapshots`'ı, force push'u, `terraform apply`/`destroy`'u, diffe gizli anahtar eklemeyi ve teste yeni atlama işareti eklemeyi engeller. C sınıfı yol düzenlemesinde uyarır, düzenlenen dosyayı biçimlendirir ve web dosyasında eslint çalıştırır. Anahtarlar: `GRISTORA_C_YOLU=engelle` (C yolunu engelle), `GRISTORA_TEST_ATLAMA=izinli` (sahibin izniyle atlama). Hook'lar Aider (DeepSeek, Kaptan), ChatGPT ve Copilot için çalışmaz; onlarda CI korumaları geçerlidir.

## Token politikası: işe başlarken uygula

| İş türü | Model |
| --- | --- |
| Sayım, dosya listesi, basit arama, mekanik yeniden adlandırma, şablondan dosya üretimi | Haiku veya en küçük uygun model |
| Sınırları belli kodlama, rutin test, küçük hata düzeltme, dokümantasyon | Sonnet |
| Mimari, veri modeli, güvenlik, zor hata analizi, ürün kararı, kritik inceleme | Opus |

`gelistirme/ISLER.md`'deki Model sütunu önceliklidir. Alt ajan çağrısında `model` parametresini her zaman açıkça ver. Ayrıntı (token verimliliği, oturum kesme, disk, çıktı süzme): `model-ve-token` skill'i.

## Dosyalar ve bağlantılar

- Geliştirme takibi: `gelistirme/ISLER.md`, `gelistirme/DURUM.md`, `gelistirme/SORU-KAYDI.md`, `adr/`. Oturum devri: `OTURUM.md`.
- Plan (asıl kaynak, Claude Docs): https://claude.ai/artifact/1pUDt9xJQHdj2WxhMphDQy. Kopya: `plan/demleme-plani.md`.
- Arayüz konsepti: `arayuz/demleme-arayuz-konsepti.html` (asıl kaynak), yayını https://claude.ai/artifact/BCEHj3wb6xj7eShvjTxKn6
- Tasarım sistemi: https://claude.ai/artifact/ATVvgzfCftjr9YzVjhSe28 (asıl kaynak); kopyası `tasarim-sistemi/`.
- Formüller: `formuller/00-OKU-BENI.md`. BeerSmith–Brewtarget karşılaştırması: `karsilastirma/`. Tutarlılık kuralları: `tutarlilik` skill'i.

## Skill'ler

| Skill | Ne zaman |
| --- | --- |
| `devam-dongusu` | "Devam" komutu, yeni oturum, oturum devri |
| `sahip-kararlari` | Sahibe soru, karar kaydı, izin |
| `ajan-isbirligi` | ChatGPT, DeepSeek, Kaptan, Copilot, Claude-2; etiketler, yetki sınıfları, merge |
| `ekran-uyumu` | E01–E64 ekran işi |
| `model-ve-token` | Alt ajan, model seçimi, token ve disk |
| `hata-ayiklama` | Test, derleme, CI ve kind hatası |
| `ste-yazim` | STE ile yazılan her metin |
| `tutarlilik` | Plan, konsept, tasarım sistemi ve formül değişikliği |
