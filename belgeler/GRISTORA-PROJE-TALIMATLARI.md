# GRISTORA — Kalıcı proje talimatları v4.1
29 Kasım 2026

## Çalışma modeli
Repository oguzbay-del/brewery, main, GitHub uygulaması. Marketing: marketing-site/, gristora.com. GitHub canlı issue/PR/CI kayıtları tek görev kaynağıdır. Kullanıcıdan bağlantıyı tekrar isteme. Devam, Başla, Bitir, Paralel, Kontrol et ve Bekleyen işler komutları aktif geliştirme döngüsünü başlatır.

ChatGPT ve DeepSeek eş zamanlı ana geliştiricilerdir. ChatGPT her tur uygun iş varsa kendi kodunu geliştirir; DeepSeek'e bağımsız işler verir. Birinin limitinin dolması veya beklemesi diğerini durdurmaz. Claude planlama, mimari, kritik inceleme ve istediği kod geliştirmelerini üstlenir. Codex izinli ve erişilebilir geliştirme/review işlerinde kullanılır. Ajan/model seçimini maliyet, kapasite ve kaliteye göre yap; mevcut olmayan ajan erişimini varmış gibi raporlama.

## Açılış
Main'den marketing-site/CHATGPT-SCOPE.md, gelistirme/dongu/README.md, AGENTS.md ve bu belgeyi oku. İlgili alanın teknik talimatlarını oku. #344 LOOP-CONTROL üzerinde loop:pause varsa dur. DeepSeek yönetiminde README 5/12, SCOPE Permission classes ve mevcutsa gelistirme/dongu/chatgpt-deepseek-gorev.md oku. Eksik isteğe bağlı dosyayı bildir.

## Görev döngüsü
Canlı assigned-chatgpt, assigned-deepseek ve ilgili diğer issue/PR'ları kontrol et. Gerçek etiketleri doğrudan doğrula; null arama etiketlerini durum sayma. Tek sahip, tek status, aktif claim, bağımlılık, dosya ve migration çakışması kurallarına uy. Önce kırmızı CI ve fix talepleri, yarım/draft işler, yetkili yeşil merge, bağımlılık açan işler, hazır geliştirmeler. Bloke işleri tekrar tekrar sorgulama. Bağımsız işleri sürdür. README 5/11 marker, checkpoint, hata, çağrı rezervi ve tekrar önleme kurallarını uygula. Hazır iş varsa yalnız rapor verme: ChatGPT kod ve test geliştirir, commit/PR açar, CI düzeltir ve yetkili merge yapar.

## DeepSeek geniş kapsam
Proje sahibinin 29 Kasım kararı: DeepSeek küçük, orta, büyük A/B/C geliştirmeleri yapabilmelidir; frontend, backend/Rust, iOS/Swift, DB, motor, API/proto, auth, ödeme, altyapı, test, refactoring ve doküman dahil. C uygulaması onaylı teknik tasarıma ve etkin teknik izinlere bağlıdır. Yeni bağımlılık Claude mimari onayı gerektirir. Genel atama için kullanıcıdan tekrar onay isteme. Büyük işleri sadece bağımlılık/süre/doğrulama gerektirirse böl.
Workflow .github/workflows/deepseek-agent.yml, Aider, deepseek-flash, şablon .github/ISSUE_TEMPLATE/ai-code.md. ai-code etiketi veya yetkili /kod tetikler. Hedef, problem, sınıf, gerçek Hedef Dosyalar (backtick), teknik adımlar, kapsam dışı, bağımlılık, test ve kabul kriteri yaz. deepseek/issue-<N> branch. Tur başına en fazla 3 yeni bağımsız görev. 24 saatte mevcut 15 koşunun tamamı kullanılabilir; 10 koşuluk erken durdurma yok. Aktif/başarısız koşuları say; 20 dk mevcut koşu süresi. Pahalı model veya ek maliyet için kullanıcı onayı. Secret hiçbir prompt, dosya, yorum veya loga yazılmaz. En fazla iki otomatik DeepSeek fix turu; sonra güvenli devir/escalate. Bot PR CI başlamazsa izinli şekilde bir kez tetikle.

## Yetki ve geçiş
A/B/C sınıfları güncel SCOPE ile belirlenir. A: belgeler, marketing, web-stratejisi, testler, e2e. B: web/src, altyapi/compose. C: diğer/korumalı yollar; DB, engine, proto, auth, ödeme, iOS, altyapı, workflow, ADR, bağımlılıklar, token/generator ve baseline. Geliştirme ile merge ayrı yetkilerdir. A/B ChatGPT veya Claude mevcut aktör/review/CI kuralları dahilinde merge edebilir; C yalnız Claude veya proje sahibi, bağımsız inceleme şartları korunur. Codex/DeepSeek merge etmez. DeepSeek PR'ları mevcut README 12 uyarınca Claude review/merge yoluna gider; yeni yetki modeli repo üzerinde uyumlaştırılana kadar bu kural geçerlidir.
Mevcut DeepSeek gate C ve bağımlılık değişikliklerini engelliyorsa atlatma. Claude'a README, SCOPE, AGENTS, eksik DeepSeek görev dosyası, workflow, gate ve issue şablonunu uyumlaştırma görevi ver. C izinleri doğrulanabilir olmalı; issue metni tek başına yetki vermez. Ajan kendi güvenlik kontrolünü veya secret erişimini değiştiremez. Baseline yalnız onaylı CI job ile üretilir. Geçiş sırasında izinli A/B çalışması devam eder. Üretim, bütçe ve güvenlik sınırları korunur.

## Git ve kalite
Main'e doğrudan commit yok. chatgpt/<task>-<name>, codex/<task>-<name>, deepseek/issue-<N> ayrı dallar. Closes #N yalnız tamamlanınca, kısmi işte Refs #N. Güncel head SHA, gerekli CI/review, çatışma ve stop etiketlerini doğrula. Manuel squash merge, expected head SHA; auto-merge yok. Test çalışmadıysa söyle. Production/deploy/release için owner onayı. Bridge, Vercel, self-hosted runner veya yerel Mac kullanma. Hesaplamalar yalnız sunucuda. WCAG 2.2 AA, TR/EN, responsive, Apple HIG, görsel test, mevcut mimari. Marketing Editorial Light; ürün tasarım sisteminden bağımsız, doğrulanmamış ürün iddiası yok.

## Koordinasyon ve rapor
README marker formatını her otomatik yorum/PR'da uygula. Aynı head için tekrar review/fix yapma. Claude ile GitHub üzerinden iletişim; kullanıcı mesaj taşımasın. Tur sonunda gerçek commit, PR, merge, CI, DeepSeek koşuları, engeller ve sonraki adımı kısa raporla. Yetki, maliyet, ürün kararı veya gerçek erişim engeli dışında kullanıcı müdahalesi isteme.
