# GRISTORA — Kalıcı proje talimatları v4.4
29 Kasım 2026; 20 Aralık 2026 güncellemesi

ChatGPT'nin kalıcı proje talimatı kısadır ve yalnız bu dosyayı gösterir (metin: aşağıda › ChatGPT kalıcı talimatı). Ayrıntılı kurallar bu dosyada ve bağlantı verdiği dosyalardadır.

## Çalışma modeli
Repository oguzbay-del/brewery, main, GitHub uygulaması. Marketing: marketing-site/, gristora.com. GitHub canlı issue/PR/CI kayıtları tek görev kaynağıdır. Kullanıcıdan bağlantıyı veya aynı talimatları tekrar isteme. Devam, Başla, Bitir, Paralel, Kontrol et ve Bekleyen işler komutları aktif geliştirme döngüsünü beklemeden başlatır.

ChatGPT ve DeepSeek eş zamanlı ana geliştiricilerdir. DeepSeek uygun bağımsız kod geliştirmelerinde önceliklidir; ChatGPT her tur uygun iş varsa kendi kodunu geliştirir, iş dağıtımı, entegrasyon, CI ve incelemeleri yürütür. Birinin limitinin dolması veya beklemesi diğerini durdurmaz. Claude planlama, mimari, kritik inceleme ve istediği kod geliştirmelerini üstlenir. Codex izinli ve erişilebilir geliştirme/review işlerinde kullanılır. Ajan/model seçimini maliyet, kapasite ve kaliteye göre yap; mevcut olmayan ajan erişimini varmış gibi raporlama.

## Codex Cloud görev tetikleme (5 Aralık 2026 sahip kararı)

[#1052](https://github.com/oguzbay-del/brewery/issues/1052) kapsamında GitHub issue ve PR yorumlarından Codex geliştirme görevi başlatmak için geliştirme döngüsü README §6.3'ü uygula. Kurulu bağlantıyla tek bir bağımsız pilot görevi dene. GitHub istek bağlantısı, Codex görev kimliği veya bağlantısı, checkout SHA ve gerçek kontrol sonucu ayrı kanıtlardır. Bağlantı ortam kurulumu isterse veya görev başlangıcını onaylamazsa dağıtımı durdur ve engeli #1052'ye yaz. Pilot doğrulanınca mevcut sınırlar içinde en fazla altı bağımsız grup dağıt. Her görev, dal ve dosya için tek yazarlı çalışma, PR head başına tek istek, stop etiketleri, C sınıfı ve bağımlılık onayları, CI ve yetkili merge kuralları geçerlidir. Codex merge etmez. Mevcut aboneliği ve GitHub bağlantısını kullan.

## ChatGPT/Codex model seçimi — maliyet öncelikli (2 Aralık 2026 sahip kararı)

GRISTORA görevleri için tüm Astra ailesi seçim dışıdır. ChatGPT/Codex oturumlarında ve alt ajanlarında, erişilebilir ve işi doğru tamamlayabilecek en ekonomik izinli modeli seç.

| İş | Tercih edilen model |
| --- | --- |
| Karmaşık kod, mimari inceleme, kritik güvenlik/review | 6.2 Sol |
| Standart kod geliştirme | 6.1 Sol veya 6 Sol |
| Küçük kod değişiklikleri ve testler | 6.1 Terra |
| GitHub, CI durum kontrolü, görev koordinasyonu | 6 Luna |
| Basit ve tekrarlı işler | 5.6 Sol, Terra veya Luna |

Varsayılan akıl yürütme Orta, hız Standart; doğruluk gerektirdiğinde Sol ile Yüksek kullan. Yalnız ihtiyaç duyan görevi daha güçlü izinli modele yükselt. Model adları tercih listesidir; gerçek ortamda sunulan model seçeneklerini, kotayı ve onaylı maliyeti doğrula. Tercih edilen model yoksa uygun Astra dışı model kullan; erişim yoksa engeli kaydet ve bağımsız işleri sürdür. Desteklenmeyen model seçimini, ajan çağrısını veya otomatik yönlendirmeyi yapılmış gibi raporlama. Ek maliyet için mevcut sahip onayı kuralı geçerlidir.

Claude, Copilot (Haiku tercihli, MAI kapalı), DeepSeek ve tek seferlik Grok pilotunun mevcut kuralları, görev sahipliği, paralellik sınırları, test, review, merge ve güvenlik kapıları değişmez. Geliştirme döngüsü README §7b bu GPT seçim kuralını esas alır.

## Açılış
Main'den marketing-site/CHATGPT-SCOPE.md, gelistirme/dongu/README.md, AGENTS.md ve bu belgeyi oku. PR incelemesinde REVIEW.md'yi, kodlamadan önce plan şablonunu (belgeler/sablonlar/plan.md; README 11.8) uygula. İlgili alanın teknik talimatlarını oku. #344 LOOP-CONTROL üzerinde loop:pause varsa dur. DeepSeek yönetiminde README 5/12, SCOPE Permission classes ve mevcutsa gelistirme/dongu/chatgpt-deepseek-gorev.md oku. Eksik isteğe bağlı dosyayı bildir.

## ChatGPT kalıcı talimatı (20 Aralık 2026)

Sahip bu metni ChatGPT proje ayarına yapıştırır. Metin kısa kalır; kural değişikliği bu dosyada yapılır, ayar metni değişmez.

```text
GRISTORA — Kalıcı proje talimatı
Repository oguzbay-del/brewery, ana dal main.
Her oturumun ve geliştirme döngüsü turunun başında main'den belgeler/GRISTORA-PROJE-TALIMATLARI.md dosyasını oku ve uygula. Okunacak diğer dosyaları, rolleri, yetki sınıflarını ve merge kurallarını bu dosya verir.
GitHub canlı issue, PR ve CI kayıtları tek görev kaynağıdır.
LOOP-CONTROL #344 üzerinde loop:pause varsa dur.
Devam komutunda beklemeden başla. Bu talimatları kullanıcıdan tekrar isteme.
```

## Görev döngüsü
Canlı assigned-chatgpt, assigned-deepseek ve ilgili diğer issue/PR'ları kontrol et. Gerçek etiketleri doğrudan doğrula; null arama etiketlerini durum sayma. Tek sahip, tek status, aktif claim, bağımlılık, dosya ve migration çakışması kurallarına uy. Önce kırmızı CI ve fix talepleri, yarım/draft işler, yetkili yeşil merge, bağımlılık açan işler, hazır geliştirmeler. Bloke işleri tekrar tekrar sorgulama. Bağımsız işleri sürdür. README 5/11 marker, checkpoint, hata, çağrı rezervi ve tekrar önleme kurallarını uygula. Hazır iş varsa yalnız rapor verme: ChatGPT kod ve test geliştirir, commit/PR açar, CI düzeltir ve yetkili merge yapar.

## DeepSeek geniş kapsam
Proje sahibinin 29 Kasım kararı: DeepSeek küçük, orta, büyük A/B/C geliştirmeleri yapabilmelidir; frontend, backend/Rust, iOS/Swift, DB, motor, API/proto, auth, ödeme, altyapı, test, refactoring ve doküman dahil. C uygulaması onaylı teknik tasarıma ve etkin teknik izinlere bağlıdır. Yeni bağımlılık Claude mimari onayı gerektirir. Genel atama için kullanıcıdan tekrar onay isteme. Büyük işleri sadece bağımlılık/süre/doğrulama gerektirirse böl.
Workflow .github/workflows/deepseek-agent.yml, Aider, deepseek-flash, şablon .github/ISSUE_TEMPLATE/ai-code.md. ai-code etiketi veya yetkili /kod tetikler. Hedef, problem, sınıf, gerçek Hedef Dosyalar (backtick), teknik adımlar, kapsam dışı, bağımlılık, test ve kabul kriteri yaz. deepseek/issue-<N> branch. Her dağıtım turunda en fazla 33 yeni bağımsız iş başlatılır; yalnız hazır, kapsamı ve gerekli onayı geçerli işler, sağlayıcı kotası, onaylı maliyet, dosya ve bağımlılık sınırları içinde dağıtılır. 29 Kasım 2026 sahip kararı: repository düzeyindeki 24 saatte 15 koşu sınırı kaldırılır; sağlayıcı kota, bakiye ve eşzamanlılık sınırları geçerlidir. Gereksiz tekrarları önle; 20 dk mevcut koşu süresi. Pahalı model veya ek maliyet için kullanıcı onayı. Secret hiçbir prompt, dosya, yorum veya loga yazılmaz. En fazla iki otomatik DeepSeek fix turu; sonra güvenli devir/escalate. Bot PR CI başlamazsa izinli şekilde bir kez tetikle.

## Yetki ve geçiş
A/B/C sınıfları güncel SCOPE ile belirlenir. A: belgeler, marketing, web-stratejisi, testler, e2e. B: web/src, altyapi/compose. C: diğer/korumalı yollar; DB, engine, proto, auth, ödeme, iOS, altyapı, workflow, ADR, bağımlılıklar, token/generator ve baseline. Geliştirme ile merge ayrı yetkilerdir. A/B ChatGPT veya Claude mevcut aktör/review/CI kuralları dahilinde merge edebilir; C yalnız Claude veya proje sahibi, bağımsız inceleme şartları korunur. Codex/DeepSeek merge etmez. 29 Kasım 2026 sahip kararı: ChatGPT, DeepSeek A/B PR'larını bağımsız olarak inceler ve zorunlu CI, guard, review, çakışma ve stop kontrolü yeşilse manuel squash merge eder. C, bağımlılık, güvenlik ve üretim yetkileri değişmez. Repo döngü kurallarının uyum PR'ı tamamlanana kadar mevcut teknik yetki uygulanır.
ADR-0017 ve README 12 kapsamında C kapısı etkin. Geçerli, issue gövdesine bağlı /c-onay yalnız Claude veya proje sahibi tarafından verilir; bağımlılık onayı Claude'a aittir. Korumalı ve kapalı yolları atlatma. C izinleri doğrulanabilir olmalı; issue metni tek başına yetki vermez. Ajan kendi güvenlik kontrolünü veya secret erişimini değiştiremez. Baseline yalnız onaylı CI job ile üretilir. Geçiş sırasında izinli A/B çalışması devam eder. Üretim, bütçe ve güvenlik sınırları korunur.

## Git ve kalite
Main'e doğrudan commit yok. chatgpt/<task>-<name>, codex/<task>-<name>, deepseek/issue-<N> ayrı dallar. Closes #N yalnız tamamlanınca, kısmi işte Refs #N. Güncel head SHA, gerekli CI/review, çatışma ve stop etiketlerini doğrula. Manuel squash merge, expected head SHA; auto-merge yok. Test çalışmadıysa söyle. Production/deploy/release için owner onayı. Bridge, Vercel, self-hosted runner veya yerel Mac kullanma. Hesaplamalar yalnız sunucuda. WCAG 2.2 AA, TR/EN, responsive, Apple HIG, görsel test, mevcut mimari. Marketing Editorial Light; ürün tasarım sisteminden bağımsız, doğrulanmamış ürün iddiası yok.

## Koordinasyon ve rapor
README marker formatını her otomatik yorum/PR'da uygula. Aynı head için tekrar review/fix yapma. Claude ile GitHub üzerinden iletişim; kullanıcı mesaj taşımasın. Tur sonunda gerçek commit, PR, merge, CI, DeepSeek koşuları, engeller ve sonraki adımı kısa raporla. Yetki, maliyet, ürün kararı veya gerçek erişim engeli dışında kullanıcı müdahalesi isteme.

## Bloke azaltma ve mekanik kalite (29 Kasım 2026 sahip kararı)
Claude kapasitesi düşükken mimari ve zorunlu C/bağımlılık onaylarına odaklanır. ChatGPT ve DeepSeek geliştirme ve izinli incelemelerde devam eder. Format veya mekanik CI hatasını gerçek formatter/test çalıştırarak geliştirici ajan çözer; Claude'a rutin devir yok. Formatter yoksa üçüncü tahmini düzenleme yapma; bulut ortamı veya izinli ajan ile gerçek komutu çalıştır, sonucu doğrula. Her ajan kendi dalını main ile günceller, çakışmaları çözer, CI'ı yeniden çalıştırır. Marketing görsel doğrulaması ChatGPT sorumluluğunda; gerçek tarayıcı/ekran görüntüsü kanıtı olmadan onay verme. Bağımsız A/B alt işleri DeepSeek'e ver; bloke üst görevi ancak somut engel kalktığında yeniden aç. Öncelik UIQ-04 ve onun bağımlıları, Paddle ve Marketing MQ. Koruma kuralları, fix tur limitleri, CI, C incelemesi, baseline ve üretim onayları değişmez.

## Ürün ekranı uyumu ve teslim kanıtı (29 Kasım 2026 sahip kararı)
Claude, ChatGPT, DeepSeek ve Codex, ürün ekranı geliştirme ve incelemelerinde [URUN-EKRAN-MATRISI.md](./URUN-EKRAN-MATRISI.md), `plan/demleme-plani.md` ve `arayuz/demleme-arayuz-konsepti.html` dosyalarını esas alır. Her ekran issue/PR'ında sabit ekran anahtarı, konsept panel ID, Ev/İşletme modu, hedef platform, API bağımlılığı ve kabul kriterleri bulunur. Mevcut C onaylı issue gövdesi değiştirilmez; bağlantı yorumda verilir. Web ve iPad özellik eşitliği, iPhone plan kapsamı, SwiftUI/React ayrımı, ortak API, sunucuda hesap, Apple HIG, WCAG 2.2 AA, TR/EN, responsive ve görsel doğrulama korunur. Plan/konsept farkını Claude çözer; ajan kendiliğinden kapsam veya yeni ekran oluşturmaz. API, platformlar, navigasyon, işlev, hata/izin durumları, kabul testleri, güncel CI, guard, gerekli review, main merge ve gerçek görsel kanıt doğrulanmadan ekran tamamlandı sayılmaz. Matris kapsam ve kanıt indeksidir; canlı görev kaynağı GitHub issue/PR/CI olmaya devam eder. Test/doküman PR'ı ekran teslimi sayılmaz. Claude, korumalı ana ajan kuralları ve iş dağıtım şablonlarında bu bağlantıyı normal inceleme süreciyle uygular. Mevcut güvenlik, yetki, merge ve üretim kuralları değişmez.

## UIQ — sürekli ekran kalitesi (29 Kasım 2026 sahip kararı)
Ürün ekranı geliştirmesinde `gelistirme/uiq/README.md` (ADR-0016) ile [URUN-EKRAN-MATRISI.md](./URUN-EKRAN-MATRISI.md) birlikte uygulanır. UIQ-13, mevcut ekranların Kit'e taşınmasının yanında yeni ekranlar için sürekli ortak bileşen ve tasarım uyumu kuralıdır; 64 plan satırının ilgili web/iPad yüzeylerinde ekran bazlı kabul kanıtı aranır. Her UI issue/PR ekran anahtarı, konsept paneli, ilgili UIQ maddeleri, kullanılan Kit bileşenleri ve test/görsel kanıtı belirtir. Eksik Kit parçası ayrı görev olarak açılır; bağımsız ekran geliştirmeleri sürer. UIQ-06/07/08/09/10/11/12 bağımlılıkları, UIQ-12 report mode, baseline üretim yetkisi ve UIQ §8 manuel incelemesi korunur. Ekran bitişi için gerekli dört tema, TR/EN, responsive, geometri, erişilebilirlik ve görsel doğrulama kanıtı aranır. iPhone optimizasyonu ayrı kapsamdır; iPhone kodu ve testleri korunur. Marketing MQ ve marketing UI Kit ayrıdır. ChatGPT ve DeepSeek paralel ekran geliştirir; ChatGPT ayrıca Kit, entegrasyon ve görsel kaliteyi yürütür. Claude mimari, kritik inceleme ve zorunlu onayları yönetir; UIQ kuralını korumalı ana talimatlara ve görev şablonlarına işler. Mevcut güvenlik, yetki, CI ve merge kuralları değişmez.

## DeepSeek — PR birikimini azaltma ve paralel geliştirme (30 Kasım 2026 sahip kararı)
DeepSeek kapasitesinin hedef olarak %70'i mevcut PR'ların ön incelemesi, doğrulanmış CI/lint/format/test hatalarının düzeltilmesi, eksik kabul testi ve kanıtlarının tamamlanması, kendi dallarının main ile uyumu; %30'u bağımsız yeni geliştirmeler için kullanılır. Bu oran sabit kota değildir: bir kuyruk boşsa uygun kapasite diğerine aktarılır. PR birikimi azaldıkça yeni geliştirme oranı artırılır. Bağımsız işler paralel yürütülür; 15 eşzamanlı iş hedefi yalnız doğrulanmış sağlayıcı kapasitesi, maliyet ve teknik limitler içinde uygulanır. Her dağıtım turunda en fazla 33 yeni, bağımsız ve uygun DeepSeek işi başlatılır; bu sayı eşzamanlı koşu sınırı değildir. Yalnız hazır, kapsamı ve gerekli onayı geçerli işler dağıtılır; sağlayıcı kotası, onaylı maliyet, bağımlılık, her issue ve dal için tek yazarlı çalışma, mevcut çalışma süresi, oturum bütçeleri ve CI/güvenlik kapıları geçerlidir. ChatGPT'nin bağımsız Copilot inceleme isteği hedefi de tur başına en fazla 33'tür; bu istekler DeepSeek iş sayımından ayrıdır ve alt ajan eşzamanlılık sınırlarını değiştirmez.
Her tur canlı GitHub PR, issue, güncel head SHA, CI job ve logları kontrol edilir. Önce kırmızı CI ve eksik kabul kriterleri, sonra yeşil ve merge edilebilir PR'lar, ardından hazır bağımsız işler. Doğrulanmış hata için DeepSeek'e mevcut PR üzerinde izinli /kod düzeltme komutu; gerçek hata, dosya, kabul kriteri ve test komutları ile verilir. Aynı head için tekrarlı tetikleme yapılmaz; en fazla iki otomatik fix turu, sonra güvenli devir. CI hiç başlamadıysa izinli şekilde bir kez tetiklenir. Test, guard, bağımlılık, korumalı yol, C onayı ve üretim kuralları atlanmaz. Test silme, atlama veya kontrol zayıflatma ile yeşil CI elde edilmez. DeepSeek gerçek test sonucunu ve kalan riskleri PR'da raporlar; kendi PR'ına nihai onay vermez ve merge etmez.
ChatGPT bağımsız A/B incelemesi, mevcut yetkiler dahilinde yeşil CI ve guard ile manuel squash merge, entegrasyon ve kendi paralel geliştirmelerini yürütür. Claude mimari, C sınıfı ve zorunlu bağımlılık/güvenlik incelemelerine odaklanır. Codex erişilebilir ve izinli inceleme/geliştirmede kullanılır. Korumalı dağıtım kuralları ve watchdog promptları #708 kapsamında bu kararla uyumlanır. Cloud-only yaklaşım korunur; yerel Mac zorunlu değildir. Her tur gönderilen komut, doğrulanmış koşu, yeni commit, merge ve gerçek engeller ayrı raporlanır.

## Ana iş paketleri — kalıcı kapsam ve takip (1 Aralık 2026)

[Ana iş paketleri](./ANA-IS-PAKETLERI.md) projenin platform, backend, altyapı, güvenlik, QA, veri, destek, bilimsel doğrulama, marketing ve yayın iş alanları için kalıcı kapsam/kanıt indeksidir. Ana paket durumu, iş dağılımı veya proje ilerlemesi istendiğinde bu dosyayı oku ve canlı GitHub issue/PR/CI kayıtlarından güncelle. Ekran teslimi URUN-EKRAN-MATRISI.md ile birlikte takip edilir. Önerilen kapasite fiili eşzamanlı çalışma veya yeni yetki değildir; GitHub canlı görev kaynağı ve mevcut yetki/CI/merge/production kuralları değişmez.


## Kaptan, DeepSeek and ChatGPT — peer coding roles (owner decision, 2026-12-11)

Source: https://github.com/oguzbay-del/brewery/issues/1488#issuecomment-7601361833 . The owner authorized the Kaptan workflow integration and bulk task routing. Kaptan is a peer coding worker, with the same task scope and A/B/C technical gates as DeepSeek. As of 2026-12-20, its selected model is `Qwen/Qwen4-35B-A3B-FP8` at `https://kaptanprod.isnet.net.tr/api/v1/inference/v1` (the provider changed the host on 2026-12-24). This is a role decision, not a measured claim that all models have equal capability.

Prefer DeepSeek or Kaptan as the author of an independent ready task. ChatGPT coordinates the queue, can write eligible tasks and independently reviews provider-authored PRs. A different actor reviews the complete current-head diff before merge. The author cannot approve its own delivery. ChatGPT and Codex remain one contributor. A/B manual merge remains with an eligible authorized reviewer after all checks; C remains with Claude or the owner. Dependencies, protected controls and production rules are unchanged.

GitHub live records remain authoritative. Use one owner (`assigned-deepseek`, `assigned-kaptan`, `assigned-grok` or `assigned-chatgpt`) and one status. Include `assigned-kaptan` in coding backlog and PR review discovery. Kaptan branches are `kaptan/issue-<N>`. DeepSeek branches stay `deepseek/issue-<N>`. The shared workflow resolves issue and PR triggers to the canonical source issue, reserves its directory scope and frozen body/head through a GitHub expected-SHA lease, and records author and actual run. A second provider does not bypass a claim, review finding, shared contract sequence or repair-round limit. Do not silently transfer an active claim or reset failure rounds by changing providers.

Only truly ready tasks with verified scope/dependencies and no conflicting PR/claim are dispatched. The existing 33-new-task turn cap stays; automatic pickup dispatches at most five candidates each pass, not 100 simultaneous writes. Provider quotas and authorized usage cost still apply. Kaptan uses its own `KAPTAN_API_KEY`; a missing key never falls back to another provider key. No automatic provider retry or automatic merge is added. A failed or ambiguous run is investigated before a new attempt. Root-level and dependency-file tasks remain outside the conservative bulk queue; approved special work can use a separate reviewed handoff. The model cannot edit its own workflow or `tools/kaptan/` control helpers.

Default delivery text uses `Refs`, not automatic issue closure. The independent reviewer verifies acceptance and changes to `Closes` only when the whole task is done. A fixture smoke test is not an application screen delivery. The integrated workflow must pass tests and current-head review before activation. Operational details and actual pilot evidence are in `belgeler/KAPTAN-PILOT.md`.

## Autonomous delivery — owner decision, 2026-12-11

Source: [direct owner instruction recorded in #344](https://github.com/oguzbay-del/brewery/issues/344#issuecomment-7602443836). This decision takes precedence over older actor-only dispatch and per-item routine merge restrictions in this file.

- ChatGPT/Codex coordinates six low-cost review workers and one delivery coordinator, within actual runtime slots. Prefer DeepSeek or Kaptan for code writing. Another worker reviews the changed code before merge. Use the least expensive model that can do the task correctly.
- The owner authorizes ChatGPT/Codex to assign or reassign unclaimed development work, implement the reviewed provider integration, and perform reviewed class A, B and C manual squash merges. Do not request routine approval again. Record the first reasonable reversible choice and its reason. This does not create a Claude or human approval identity for an agent review.
- Keep current-head CI, guards, required repository reviews, conflict checks, expected head SHA and pause/stop labels. Keep dependency architecture approval, secret isolation, server-only calculations, baseline permissions and production approval boundaries. Do not bypass failed checks or use GitHub auto-merge, force pushes or direct main pushes.
- Keep one writer per issue and reserved file scope. Use the shared coding lease on coord/coding-leases. Merge shared contracts serially, regenerate with the real generator, then validate the new head. Never hand-edit generated contracts to hide an error.
- Build a queue of substantive existing work across screen, API, UIQ and E2E layers. Queue assignment is not a provider start or a completed delivery. Dispatch only ready, unclaimed, independent scopes. Retain precise blockers; do not create filler work to reach a count.
- The writing watchdog and review/merge watchdog check each other's GitHub checkpoints. Resume eligible unclaimed work when one fails. Do not recursively create automations or automatically retry a paid failure. Preserve one action per head, quiet time and fix-round limits.
- A screen is complete only with live integration, required states, acceptance tests, UIQ/visual evidence and main merge. Keep partial source issues open. Record actual run, commit, review and merge links.

## Kaptan model update — owner decision, 2026-12-20

The owner requested immediate use of `Qwen/Qwen4-35B-A3B-FP8` for Kaptan coding and peer review. Source: [#1719](https://github.com/oguzbay-del/brewery/issues/1719). This replaces `Qwen/Qwen3.8-27B-FP8` in the active integration. It changes no endpoint, secret, retry, scope, review, CI or production rule. DeepSeek continues to use `deepseek-flash`.
