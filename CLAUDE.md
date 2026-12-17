# Demleme uygulaması: çalışma kuralları

Bu depo bira demleme uygulamasının (Ev ve İşletme modu) planı, tasarımı ve kodudur. Kullanıcıyla Türkçe konuş.

## Proje durumu ve kararlar

- **Geliştirme aşamasındayız** (11 Kasım 2026'dan). İş `gelistirme/ISLER.md`'deki sırayla, adım adım yapılır. Görüşmeler ve altın test kodun değil Aşama 5'in (beta) kapısıdır.
- **Kapsam dışı:** ERP (satış, sipariş, sevkiyat, fatura, muhasebe, fıçının müşteride takibi ve depozitosu), topluluk ve herkese açık tarif paylaşımı, Android, ayrı Mac/Windows uygulaması. Fıçı ve kap takibi (QR etiket, durum, lot bağı) İşletme 2. sürümde hafif biçimde kapsamdadır (Oğuz, 20.11.2026).
- **Mimari:** SwiftUI (iPad, iPhone; Apple Watch ileride opsiyonel), React web, Rust hesap motoru yalnız sunucuda, ayrı servis olarak (istemciye hesap kodu gitmez). Altı katman (istemci, kenar, uygulama, hesap, veri, platform); Kubernetes üzerinde, açık standartlarla, bulut sağlayıcıdan bağımsız (plan › Platformlar ve mimari). Sunucu kodunun tamamı Rust; ilk bulut Google Cloud; giriş Apple ve Google ile (yedek e-posta bağlantısı), ayrı kayıt ve şifre yok.
- **Kodu Claude yazar:** derleme, tip, lint, test vektörü ve sözleşme testinden geçmeyen kod ana dala girmez. Geçici mimari yok: Kubernetes, ayrı hesap motoru servisi, Redis ve NATS ilk sürümden. Bütün sistem yerelde tek komutla (Docker Compose, kind) çalışır ve Claude her değişikliği orada uçtan uca test eder. iOS'ta macOS CI ve gerçek cihaz testi ürün sahibinde (plan › Geliştirme düzeni). İnternetli çalışma; yalnız demleme günü indirilen paketle yerelde çalışır. Çevrimdışı senkron yok.
- **Hedef pazar:** ABD ve İngiltere öncelikli.
- **Lisans konusu kullanıcıda;** açma.
- **Güncellemeler için izin isteme:** plan, konsept ve tasarım sistemine yapılacak değişiklikleri doğrudan yap, sonra ne değiştiğini söyle. Kapsam veya ürün kararı gerektiren konuları ise sor.
- **Soru kuralı (Oğuz, 06.12.2026):** Kararları tek tek sor, bir seferde bir soru. Her soruda önerilen seçenek birinci ve "(Recommended)" etiketli olur. Sahip 20 saniyede yanıt vermezse birinci seçenek geçici kabul edilir: cevap bekleyen karar `gelistirme/SORU-KAYDI.md` dosyasına soru, seçenekler ve "otomatik kabul edilen" olarak yazılır, iş devam eder. Sahip kayıt dosyasını sonra inceler ve gerekirse düzeltir. Otomatik kabul yalnız geri alınabilir işte geçerlidir. Production yayını, sürüm, silme, veri ve güvenlik kararı, doğrudan `main` push'u (doküman fast-forward hariç) ve merge sahip yanıtı olmadan yapılmaz. Zaman aşımını Claude ölçemez; soru aracında süre olmadığı için bu kural uygulanırken süre tutulmaz, sahip yanıt vermeden kalan karar kayıt dosyasında bekler.

## "Devam" dendiğinde

0. **Açılış (Oğuz, 29.11.2026):** önce #344 LOOP-CONTROL'de `loop:pause` etiketine bak; varsa dur. Yoksa beklemeden devam et; kullanıcıdan aynı talimatı veya bağlantıyı tekrar isteme. Güncel kurallar için `belgeler/GRISTORA-PROJE-TALIMATLARI.md` (PR #485 ile gelir; main'de yoksa PR dalından oku), `marketing-site/CHATGPT-SCOPE.md`, `gelistirme/dongu/README.md` ve `AGENTS.md` dosyalarına bak. GitHub canlı issue, PR ve CI kayıtları tek görev kaynağıdır.
1. `gelistirme/DURUM.md`'yi oku; `gelistirme/ISLER.md`'den yalnız içinde bulunulan aşamayı oku. Planın tamamını okuma.
2. Bağlı olduğu işler bitmiş, kimi `Claude`, durumu `todo` olan ilk işi al. Kullanıcı başka bir iş ya da sayı söylediyse ona göre yap (ör. "devam, 3 iş").
3. İşi ISLER.md'deki **Model** sütunundaki modelle yap: Opus işini ana oturumda; Sonnet, Haiku ve Fable işini Agent aracıyla alt ajana ver (`model` parametresiyle). Alt ajana okunacak dosyaları, bitti ölçütünü ve "testleri çalıştır, en fazla 20 satır rapor ver" talimatını yaz; iş tarifi STE ile yazılır (aşağıda › Yazım standardı). Birbirine bağlı olmayan işler paralel alt ajanlarla yürüyebilir.
4. Bitti ölçütünü kendin doğrula (testleri çalıştır, farkı incele). Geçmezse işi alt ajana geri gönder ya da düzelt.
5. ISLER.md'de durumu `done (YYYY-AA-GG)` yap; DURUM.md'de sıradaki işi, engelleri ve son kararları STE ile güncelle; commit mesajını iş numarasıyla başlat (`T0.2: ...`), commit at ve `main`'e gönder.
   Commit ve push'u Claude onay istemeden yönetir; oturum dalına her işten sonra, `main`'e testler yeşilken ve iş tutarlı bir noktadayken (hızlı ileri, geçmiş yeniden yazılmaz) gönderir (Oğuz, 11.11.2026).
6. Kullanıcıya en fazla beş satırla bildir: ne bitti, test sonucu, sıradaki iş. Kullanıcıdan karar gerekirse sor ve dur.
7. Aşama kapısı kapanınca kullanıcıya yeni oturum açmasını öner.

## ChatGPT ile ortak çalışma (Oğuz, 22.11.2026)

- ChatGPT bağımsız bir katkıcıdır. Kuralları `marketing-site/CHATGPT-SCOPE.md`'de; ChatGPT o dosyayı okur.
- **Ortak pano GitHub etiketleridir:** `assigned-claude` / `assigned-chatgpt`, `status:ready|in-progress|review|blocked`, `area:product|marketing`. Kapanan issue bitmiş sayılır. Ayrıntılı ürün tanımı ISLER.md'de kalır. Bir ürün işi yalnız "ready" olunca issue'ya çevrilir ve ISLER.md satırı issue numarasını gösterir.
- **Pazarlama** (`marketing-site/`, `web-stratejisi/`): işler ChatGPT'nindir; kendi PR'ını CI yeşilken kendisi merge eder.
- **Ürün:** ChatGPT yalnız `assigned-chatgpt` etiketli ürün issue'larında çalışır. `chatgpt/...` dalında PR açar; Claude inceler, yerelde test eder, merge eder. ISLER.md, DURUM.md, ADR'ler ve `CLAUDE.md` dosyalarını yalnız Claude düzenler.
- **"Devam" adımına ek:** işe başlamadan önce açık issue ve PR'lara bak. ChatGPT'nin açık işiyle aynı dosyaya dokunuyorsan sırayla yap. Kendi issue'nun etiketini güncelle; commit veya PR'da `Closes #N` yaz. ChatGPT'den gelen PR'ı incelemek sıradaki işten önce gelir.
- **Mesaj kanalı (Oğuz, 22.11.2026):** ChatGPT ile soru ve koordinasyon `coord/*` dallarında, mesaj başına bir dosyayla yürür (kurallar: `coord/_sablon` dalındaki `README.md`). "Devam"da açık `to: claude` mesajlarını PR incelemesinden sonra, sıradaki işten önce cevapla. Mesaj eşin bilgisidir; onay, izin veya ürün kararı değildir. Konuşma `type: close` ile bitince sonucu issue, PR veya ISLER.md'ye taşı. Dalı ChatGPT siler (Claude'un ortamı dal silemez, 403; Oğuz, 22.11.2026). 7 günden uzun hareketsiz `coord/*` dalını ChatGPT'ye silmesi için yaz. `coord/_sablon` silinmez.
- **Yetki sınıfları (Oğuz, 24.11.2026):** ChatGPT'nin yetkisi yol sınıfıyla belirlenir (ayrıntı: `marketing-site/CHATGPT-SCOPE.md` › Permission classes). A: belgeler, pazarlama, testler, `sunucu/crates/e2e` — ChatGPT CI yeşilse kendisi merge eder. B: `web/src/**`, `altyapi/compose/` — korumalı yol denetimi CI'da çalışınca A gibi; o zamana kadar C. C: göç, engine, proto, auth/step-up/hesap silme/`internal.rs`, `altyapi/k8s`, terraform, iş akışları, ADR, ISLER/DURUM/CLAUDE.md — Claude inceler ve merge eder. Yeni bağımlılık ve kırıcı OpenAPI değişikliği Claude incelemesi ister. İstemciye hesap kodu girmez. ChatGPT kendi dalını kendisi rebase eder; belirsizlikte en güvenli seçeneği uygular ve PR'da `## Assumptions` altına yazar (C yollarında varsayım yok). Claude haftada bir bu varsayımları toplu okur. Claude, sınıf C PR'larını ve korumalı yol uyarısı veren PR'ları öncelikle inceler.
- `main`'e gönderim 11.11 kuralıyla sürer (testler yeşilse onaysız). İncelenmiş PR'ı CI yeşilse Claude sormadan merge eder; onay beklemez (Oğuz, 27.11.2026). Production yayını, sürüm çıkarma ve production ayarı kullanıcı onayındadır. Ajan köprüsü ve otomatik merge altyapısı yeniden kurulmaz (22.11 iptali).
- **Bulut geliştirme döngüsü v2 (Oğuz, 25.11.2026):** döngü tamamen bulutta, owner'ın bilgisayarından bağımsız çalışır. Claude tarafı depoya bağlı döngü oturumu + saatlik watchdog + PR aboneliği; ChatGPT tarafı ChatGPT zamanlanmış görevleri ve Codex (`@codex`, otomatik review). Kurallar `gelistirme/dongu/README.md` (her çalışmada okunur), Codex için kök `AGENTS.md`, karar `adr/0011-bulut-gelistirme-dongusu.md`. Köprü, MCP sunucusu, Worker, Vercel, self-hosted runner kurulmaz; ek maliyet owner onayı ister.

## DeepSeek ajanı (Oğuz, 29.11.2026)

- Üçüncü katkıcı: Aider + `deepseek-flash`, GitHub Actions üzerinde (`.github/workflows/deepseek-agent.yml`). A ve B sınıfı işleri hemen, C sınıfı işleri de onaysız yapar (06.12.2026, PR #1079; Claude her C PR'ını inceler ve merge eder) (ADR-0017, 29.11.2026; ayrıntı aşağıdaki "Paralel geliştirme" bölümünde). Issue'ya `ai-code` etiketi ya da `/kod ...` yorumuyla başlar, `deepseek/issue-<N>` dalında PR açar. Kurallar: `gelistirme/dongu/README.md` › 12, ADR-0011. Kapı onaysız C yolunu ve bağımlılığı, hiçbir onayın açmadığı kapalı yolları (`.github/**`, `adr/**`, `gelistirme/**`, `CLAUDE.md`, `AGENTS.md`, baseline) her zaman reddeder.
- Küçük web, test ve belge işleri önce DeepSeek'e verilir, sonra ChatGPT'ye (Oğuz, 29.11.2026). Claude PR'ı inceler; workflow PR'ında CI başlamaz, PR kapatılıp yeniden açılır. Model adı resmî API belgesinden alınır (`deepseek-chat` kapatıldı).

## Paralel geliştirme (Oğuz, 29.11.2026)

Kaynak: `belgeler/GRISTORA-PROJE-TALIMATLARI.md` v4.1 (ChatGPT'nin proje talimatı; PR #485). Bu bölüm Claude'a düşen kısmı özetler; çelişkide güncel dosya geçerlidir.

- **Roller:** ChatGPT ve DeepSeek eş zamanlı ana geliştiricidir; biri limitte beklerse öbürü durmaz. Claude planlama, mimari, kritik inceleme ve istediği kod işlerini üstlenir. Codex izinli işlerde review ve geliştirme yapar; Codex ve DeepSeek merge etmez. Ajan ve model seçimi maliyet, kapasite ve kaliteye göre yapılır; olmayan ajan erişimi varmış gibi raporlanmaz.
- **Kapsam:** küçük, orta, büyük A/B/C sınıfı işler, geçerli teknik izinler dahilinde ajanlara dağıtılabilir. DeepSeek için C sınıfı kararı verildi (frontend, Rust, iOS, DB, engine, API/proto, auth, ödeme, altyapı, test, refactoring, belge). C uygulaması onaylı teknik tasarıma ve etkin teknik izne bağlıdır; issue metni tek başına yetki vermez.
- **DeepSeek C kapısı yapıldı (DS-C1, ADR-0017, 29.11.2026):** C yolu için onay gerekmez (06.12.2026, DS-C2, PR #1079; eski kural `/c-onay <hash>` yorumuydu, yalnız bağımlılık için `/c-onay <hash> bagimlilik` kalır) (yazma yetkili kullanıcı, düzenlenmemiş yorum, hash issue gövdesine bağlı; bağımlılık için ek `bagimlilik` sözcüğü). Kapı ve C listesi varsayılan daldan okunur; listede olmayan yol serbesttir (her şey C değil). Bu onayı yalnız Claude veya owner yazar; ChatGPT yazmaz. Tüm aktörler aynı GitHub hesabını kullandığından asıl güvence C PR'ının Claude incelemesidir. Claude'un kalan işleri: bağımlılık için mimari onay ve C sınıfı PR'ın incelemesi ile merge'ü (yalnız Claude veya proje sahibi).
- **Geçiş sırasında** izinli A/B çalışması sürer. Bugünkü DeepSeek PR'ları README 12 uyarınca Claude review ve merge yoluna gider.
- **Tek onaylayıcı (Oğuz, 17.12.2026):** ikinci inceleyici veya onaylayıcı yoktur; Claude C sınıfı dahil tüm PR'ları ikinci inceleme beklemeden merge eder. CI, head SHA ve stop etiketleri aranır; `/dep-onay`, production ve silme kararları sahipte kalır (`gelistirme/SORU-KAYDI.md`).
- **Merge:** elle squash, beklenen head SHA ile; auto-merge yok. Güncel head SHA, CI, review ve stop etiketleri doğrulanır. `Closes #N` yalnız iş bitince, kısmi işte `Refs #N`.
- **Sahip kararı kaydı ve sözleşme sırası (Oğuz, 04.12.2026):** issue veya PR yorumunda verilen sahip kararı aynı çalışmada ilgili kural dosyasına ya da ADR'ye tarihiyle ve yorum bağlantısıyla işlenir. Ortak sözleşme dosyalarına (OpenAPI, üretilen istemci tipleri, `OPERATIONS`, proto) dokunan PR'lar tek tek merge edilir (`gelistirme/dongu/README.md` › 5.10–5.12). DURUM.md'nin başındaki "Owner summary" her önemli merge'den sonra güncellenir.
- **Sahip kararları (Oğuz, 04.12.2026):** Copilot mevcut haliyle katkıcıdır: `assigned-copilot`, `copilot/*` dalı, kendi PR'ını merge etmez (kuralları `.github/copilot-instructions.md`). Boş taslak #926 kapatıldı. A/B merge kuralı değişmez; ek çapraz inceleme yok. #917: Flux + Gateway API ağırlıklı HTTPRoute ile elle canary, ilk teslimat yalnız test overlay; Claude ADR yazar. #744: bağımlılık kapısı, Claude'un head SHA ve paket listesi içeren onay yorumunu okur (`/c-onay` modeli, ADR-0017); uygulamayı Claude yapar.
- **Kullanıcıya sorma:** yetki, maliyet, ürün kararı veya gerçek erişim engeli dışında kullanıcıdan müdahale isteme. Production, release ve bütçe sınırları değişmez.

## Ürün ekranı uyumu (Oğuz, 29.11.2026; #705, #707)

- **Kaynak:** Ürün ekranı kapsamı ve kanıt indeksi `belgeler/URUN-EKRAN-MATRISI.md`'dir. Matris ikinci bir görev kuyruğu değildir; canlı görev ve durum kaynağı GitHub issue, PR ve güncel head CI'dır. Kapsam plan › Ekran listesi, görsel ve etkileşim referansı `arayuz/demleme-arayuz-konsepti.html`'dir.
- **Her ekran işi beş alanı yazar:** sabit ekran anahtarı (`E01`–`E64`), gerçek konsept panel ID'si (`pane-*`), platform ve mod (Ev/İşletme), API bağımlılığı ve kabul kanıtı. Bir panelde birden çok plan satırı varsa tüm anahtarları yaz.
- **C onaylı issue gövdesi değişmez:** eksik ekran anahtarı yoruma eklenir. Böylece gövdeye bağlı `/c-onay` geçerli kalır.
- **Ekran tamamlandı sayılmaz:** gerekli platformlar (web, iPad, plan kapsamındaki iPhone), API bağlantısı, kabul testleri, gerekli CI/guard/review, `main` merge ve gerçek görsel kanıt doğrulanmadan. Draft, açık PR, yeşil CI veya tek platform merge'i tamamlanma değildir.
- **Kapsam farkını Claude çözer:** ajan kendi başına yeni ekran, farklı gezinme veya hesap mantığı oluşturmaz. 64 plan satırı ürün kapsamı değişikliği onaylanmadan azaltılmaz ve yeniden numaralanmaz.
- **Kapsam kararları (29.11.2026):** Connected Apps E08 alt ekranıdır (`pane-st` › Bağlı uygulamalar), yeni plan satırı değildir. iPhone kapsamı plan › iPhone kapsamı tablosudur: veri görüntüleme ve kısa saha işleri; tasarım, planlama ve yönetim iPad ve web'dedir. Fıçı ve kap takibi iç üretim kaydıdır (QR etiket, durum, lot bağı, yıkama, dolum); müşteride fıçı takibi, depozito ve dağıtım kapsam dışıdır.
- Güvenlik, yetki, inceleme, CI, merge ve production kuralları değişmez.

## İkinci Claude hesabı: Claude-2 (Oğuz, 26.11.2026)

- **Şu an etkin değil** (limiti yetmedi; işleri Claude-1 alt ajanlarla yapıyor, Oğuz, 26.11.2026). Yeniden açılırsa aşağıdaki kurallar geçerlidir.
- Oğuz'un ikinci hesabındaki Claude Code oturumu katkıcıdır. Oturum "Claude-2" yazan bir mesajla başlatılır; o oturumda `gelistirme/CLAUDE2-SCOPE.md` "Devam" kurallarının yerine geçer.
- Claude-2 yalnız `assigned-claude-2` etiketli issue'larda çalışır, `claude2/...` dalında PR açar; `main`'e göndermez, merge etmez; ISLER, DURUM, OTURUM, ADR ve `CLAUDE.md` dosyalarını düzenlemez.
- Ana oturum (Claude-1) Claude-2 PR'larını ChatGPT PR'ları gibi inceler, test eder, merge eder; inceleme sıradaki işten önce gelir.

## Token verimliliği (Oğuz, 14.11.2026)

- **Oturum kısa tutulur:** her aşamada ve ana oturumun bağlamı büyüyünce (yaklaşık 5–6 iş birleştirildikten sonra) iş tutarlı bir noktada kesilir, DURUM.md güncellenir ve kullanıcıya yeni oturum önerilir. Kayıt DURUM.md'dedir, sohbet geçmişine güvenilmez.
- **Bağlı işler tek ajana, sırayla:** aynı modüle dokunan, birbirine bağlı işler (ör. API alan uçları T2.19→T2.21→T2.22) tek alt ajana zincir olarak verilir; ajan her işten sonra kendi commit'ini atar. Paralel ajan yalnız birbirinden ayrık işlerde (farklı crate, göç ile istemci, inceleme) kullanılır; ajan sayısında sabit bir üst sınır yok; amaç az token ile iş bitirmek (Oğuz, 04.12.2026).
- **Birleştirmeyi ajan yapar:** worktree ajanı işi bitirince `git fetch origin main && git rebase origin/main` yapar, çakışmayı kendisi çözer, testleri yeniden alır. Ana oturum çakışma çözmez; yalnız farkı inceler, testi doğrular, gönderir.
- **Okuma dar tutulur:** alt ajan talimatında belgenin tamamı değil ilgili bölümü (başlık adıyla) ve crate'in CLAUDE.md'si gösterilir. Uzun ADR'ler ve planın tamamı okutulmaz.
- **Çıktı süzülür:** test ve derleme çıktısı `grep -E "^test result|FAILED|panicked"` ya da `tail` ile okunur; tam workspace testi, clippy ve sqlx denetimi işin sonunda bir kez. compose `make up` ve kind CI'dadır (`altyapi.yml`); gönderimden sonra CI sonucu `actions_list` ile denetlenir.
- **Disk:** worktree ajanları kendi `sunucu/target-yerel` dizinini kullanır (`CARGO_PROFILE_DEV_DEBUG=0 CARGO_INCREMENTAL=0`), bitince siler. Ortak `CARGO_TARGET_DIR` kullanılmaz. Commit'ten önce `git status` ile derleme dizini girmediği denetlenir; `git add -A` yerine yol verilir.
- **Model:** ana oturumda rutin koordinasyon (birleştirme, takip) için Sonnet önerilir; karar, inceleme ve spesifikasyon işinde Opus. Haiku mekanik işlerde (yeniden adlandırma, liste) ve kod ve göç işinde de kullanılabilir (Oğuz, 06.12.2026: yasak kaldırıldı).

## Hata ayıklama: sistematik yaklaşım (Oğuz, 06.12.2026)

- **Önce sebebi bul, sonra düzelt:** hatayı tekrar üretmeden kod değiştirilmez. Tekrar üretme komutu, hata çıktısının ilgili satırı ve değişen tek girdi yazılır.
- **Tek değişken:** bir seferde bir şey değiştirilir ve sonuç kaydedilir. Birden çok düzeltme aynı anda denenmez; neden hangisinin çözdüğü belli olmaz.
- **Varsayımı kanıtla:** "muhtemelen" diye geçilmez. Her varsayım bir komut, log satırı veya dosya okuma ile doğrulanır; doğrulanmayan varsayım "to be verified" diye işaretlenir.
- **CI ve kind hatalarında:** önce ilgili job'un log'undaki ilk `error`/`FAILED`/`Diff in` satırı okunur; yerelde aynı komut çalıştırılarak doğrulanır. Ortam kaynaklı hata (proxy, Docker, disk) kod hatasından ayrı raporlanır.
- **Üç deneme sınırı:** üç düzeltme denemesi sebebi bulmadan başarısız olursa dur, ne denendiğini ve ne öğrenildiğini yaz, kullanıcıya veya inceleme ajanına bırak.
- **Bitti denmeden önce:** düzeltmenin çalıştığı, ilgili testin yeniden koşulduğu ve kırmızı kontrolün yeşile döndüğü somut çıktıyla gösterilir.

## Yazım standardı: ASD-STE100 (Oğuz, 14.11.2026)

İş listesi ve notlar Basitleştirilmiş Teknik İngilizce ile yazılır (ASD-STE100, Issue 9). Amaç: her oturum ve her alt ajan aynı metni tek anlamla okusun.

- **Kapsam (STE):** `gelistirme/ISLER.md` (tanım, bitti ölçütü, durum), `gelistirme/DURUM.md`, crate ve istemci `CLAUDE.md` dosyaları (`sunucu/`, `web/`, `ios/`), alt ajan iş tarifleri, koddaki `TODO` notları.
- **Kapsam dışı (Türkçe kalır):** kullanıcıyla konuşma ve ona bildirim, bu kök `CLAUDE.md`, plan, konsept, tasarım sistemi, `formuller/`, ADR'ler, `gelistirme/raporlar/`, commit mesajları. Ürün metni (TR/EN katalog) STE değildir.
- **Eski kayıt:** kapanmış aşamaların ve bitmiş işlerin Türkçe tanımları yeniden yazılmaz. Bir satır değişince o satır STE'ye çevrilir.
- **Durum etiketleri:** `todo` · `active` · `done (YYYY-MM-DD)` · `blocked (reason)`. Tarih ISO biçimindedir. Kim: `Claude` · `Oğuz`.
- **Teknik adlar değişmez:** kod adları, dosya yolları, tablo ve varlık adları (`RecipeVersion`), ürün ve servis adları, iş numaraları (T2.9, O6), komutlar. Türkçe belge başlığına başvuru Türkçe kalır: `plan › Veri modeli`.
- **Doğrulanmamış bilgi:** "doğrulanacak" yerine `to be verified` yazılır.

**Kurallar (Claude'un uyguladığı özet; tam sözlük ASD'nin lisanslı belgesindedir):**

1. Onaylı sözcüğü yalnız onaylı anlamıyla ve sözcük türüyle kullan. Bir sözcük bir anlam; bir anlam bir sözcük. Aynı şeye her yerde aynı adı ver.
2. Teknik ad ve teknik fiil serbesttir. Proje teknik fiilleri: build, compile, commit, push, merge, rebase, deploy, migrate, seed, sign, verify, encrypt, cache, parse, export, import, log. Yeni fiil gerekirse bu listeye eklenir.
3. Deyimsel fiil kullanma (`set up` değil `install`/`configure`, `find out` değil `find`).
4. Ad öbeği en çok üç sözcük. Uzunsa `of`, `for`, `in` ile aç (`session token hash cache` değil `the cache for session token hashes`).
5. `the`, `a`, `this` gibi belirleyicileri atma; telgraf dili yok. İstisna: tablo hücresindeki ad öbeği, başlık ve liste maddesi başlığı.
6. Fiil zamanı: geniş zaman, geçmiş zaman, gelecek zaman (`will`). Geçmiş ortaç yalnız sıfat olarak ya da tanım metninde edilgen yapıda.
7. Yönergede etken çatı ve emir kipi: `Run the tests.` Edilgen yalnız tanım metninde, yapanın önemi yoksa.
8. `-ing` fiil biçimi kullanma (teknik ad değilse). `while testing` değil `when you test`.
9. Yönerge cümlesi en çok 20, tanım cümlesi en çok 25 sözcük. Bir cümlede bir yönerge (aynı anda yapılan iki iş hariç).
10. Kısaltma biçimi yok (`do not`, `cannot`). Gerekçe ve koşul ayrı kısa cümlede: önce yönerge, sonra neden.
11. Paragraf bir konu, en çok altı cümle, konu cümlesi başta. Üç ve daha çok adım ya da koşul dikey listeyle yazılır.
12. Uyarı (engel, yasak) önce gelir ve açık yazılır: `Do not use a shared CARGO_TARGET_DIR.` Ardından tek cümle neden.

Örnek. Kötü: `Paralel işlerde api/src/lib.rs'e dokunmamaya dikkat edilmeli.` İyi: `Do not change api/src/lib.rs in parallel tasks. Two tasks that change it cause a merge conflict.`

## Dosyalar ve bağlantılar

- Geliştirme takibi: `gelistirme/ISLER.md` (iş listesi, model dağılımı), `gelistirme/DURUM.md` (neredeyiz), `adr/` (karar kayıtları).

- Plan (Claude Docs, asıl kaynak): https://claude.ai/artifact/1pUDt9xJQHdj2WxhMphDQy. `plan/demleme-plani.md` yalnız bir kopyadır; plan değişince yeniden dışa aktarılır. Kopya doğrudan düzenlenmez (başka ajanlar dahil); kopyada asıl kaynakta olmayan bir değişiklik görülürse önce asıl kaynağa taşınır.
- Arayüz konsepti: `arayuz/demleme-arayuz-konsepti.html` (asıl kaynak bu dosya), yayını https://claude.ai/artifact/BCEHj3wb6xj7eShvjTxKn6
- Tasarım sistemi: https://claude.ai/artifact/ATVvgzfCftjr9YzVjhSe28 (asıl kaynak); kopyası `tasarim-sistemi/` (önce `tasarim-sistemi/README.md` okunur). Biri değişince öbürü de güncellenir.
- Formül spesifikasyonları ve test vektörleri: `formuller/` (dizin: `formuller/00-OKU-BENI.md`)
- BeerSmith–Brewtarget karşılaştırması: `karsilastirma/`
- Brewtarget kaynak kodu depoda yok (üçüncü taraf kodu); gerekirse ayrıca klonlanır ve yalnız okunur.

## Tutarlılık

- Plan, konsept ve tasarım sistemi birlikte güncellenir: bir ekran veya karar değişince üçünde de karşılığını kontrol et (ekran listesi, mod ayrımı tablosu, Apple karşılıkları tablosu, ekran sayıları).
- Konsepti yayımlamadan önce bilgisayar (1280 px) ve telefon (400 px) genişliğinde taşma ve hata kontrolü yap.
- Plan, konsept veya formüllerde büyük değişiklikten sonra (başka bir ajan çalıştıktan sonra da) `python3 -I araclar/tutarlilik.py` çalıştır; önce plan kopyasını yeniden dışa aktar. Ad farkı yüzünden çıkan uyarıyı betikteki `BILINEN` eşleşmelerine ekle.
- Doğrulanmamış rakam ve mevzuat bilgisini "doğrulanacak" diye işaretle.

## Model seçimi

Geliştirme işlerinde model `gelistirme/ISLER.md`'deki Model sütunundan alınır. Aşağıdaki kurallar oradaki dağılımın dayanağıdır.

Ana oturumun modeli kullanıcı tarafından `/model` ile seçilir; Claude kendi modelini değiştiremez. Bu yüzden:

- **Alt görevlerde (Agent aracı) iş türüne göre model seç:**
  - `sonnet`: web araması ve sayfa okuma, dosya tarama ve listeleme, metin bulup değiştirme, biçim düzeltme, tablo veya liste dönüştürme, tekrar eden küçük düzenlemeler, ekran görüntüsü kontrolü.
  - `haiku`: çok basit ve çok sayıda tekrar eden işler (yeniden adlandırma listesi, sayım).
  - Ana model (Opus): plan ve kapsam kararları, formül ve hesap motoru spesifikasyonu, mevzuat ve vergi yorumu, tasarım kararları, plan incelemesi, birden çok kaynağı birleştiren araştırma özeti.
- **Ana oturum için öneri yap:** Kullanıcının isteği baştan sona düşük kaynaklı bir işse (yalnız metin düzeltme, küçük konsept değişikliği, dosya düzenleme), işe başlamadan önce tek satırla `/model` ile Sonnet'e geçmeyi öner. Karar veya derin analiz gerektiren bir iş gelince Opus'a dönmeyi öner. Öneriyi bir kez yap, ısrar etme.
- Emin değilsen ana modelde kal; yanlış sonuçla tekrar yapılan iş, ucuz modelin tasarrufundan pahalıdır.


## Yeni oturum ve iş parçacığı devri

Her yeni oturumun başında `OTURUM.md` dosyasını oku. Bu dosya iki iş parçacığının (pazarlama web sitesi ve ürün geliştirme) kısa devir kaydını ve ortak token politikasını içerir.

- Kullanıcı hangi iş parçacığına devam edeceğini belirtmediyse, isteği mevcut bağlama göre sınıflandır. Belirsizse tek bir net soru sor.
- **Ürün geliştirme** için `gelistirme/DURUM.md`'yi oku; `gelistirme/ISLER.md` içinden yalnız aktif aşama ve ilgili işleri aç. Mevcut `"Devam" dendiğinde` kuralları geçerlidir.
- **Pazarlama web sitesi** için `web-stratejisi/README.md)'yi ve yalnız görevle ilgili strateji dosyalarını oku. Ürün geliştirme kuyruğuna veya ürün koduna dokunma.
- Her anlamlı iş tamamlandığında ve oturum kapatılmadan önce `OTURUM.md)'yi güncelle. Tamamlanan işi, doğrulama sonucunu, engelleri ve tek bir sıradaki adımı kaydet. Ürün geliştirme durumunun asıl kaynağı yine `gelistirme/DURUM.md) ve `gelistirme/ISLER.md)'dir; bu dosyaları kopyalama.

## Token politikası: işe başlarken uygula

Haftalık rapor bekleme. Her işin başında aşağıdaki yönlendirmeyi uygula:

| İş türü | Model |
| --- | --- |
| Sayım, dosya listesi, basit arama, mekanik yeniden adlandırma, şablondan dosya üretimi | Haiku veya en küçük uygun model |
| Sınırları belli kodlama, rutin test, küçük hata düzeltme, dokümantasyon | Sonnet |
| Mimari, veri modeli, güvenlik, zor hata analizi, ürün kararı, kritik inceleme | Opus |

- Model seçimi için `gelistirme/ISLER.md)'deki açık Model sütunu önceliklidir.
- Claude ana oturum modelini kendi değiştiremez. Alt ajan görevinde iş için yeterli en düşük modeli seç. Kullanıcıya ana oturum modeli değişikliği gerekiyorsa tek satır öneri ver.
- Alt ajan çağrısında `model` parametresini her zaman açıkça ver; verilmezse ajan ana oturumun modelini (Opus) kullanır ve limit hızla biter. Opus alt ajanı yalnız güvenlik yollu C sınıfı inceleme, ADR, mimari ve ürün kararı için; diğer inceleme, test ve düzeltme Sonnet, liste ve etiket işi Haiku (döngüdeki karşılığı: `gelistirme/dongu/README.md` › 7b; Oğuz, 25.11.2026).
- Bir alt görev başarısız olursa yalnız o görevi bir üst modele yükselt. Varsayılan olarak tüm işleri Opus'a verme.
- Önce ilgili dosyayı ve ilgili başlığı oku. Tam repo, tam plan veya tüm geçmişi her görevde yeniden yükleme.
- Alt ajan talimatında yalnız gerekli dosya yollarını/bölümlerini, görev kapsamını, bitti ölçütünü ve test komutlarını ver. Alt ajan raporu en fazla 20 satır olsun.
- Test ve derleme çıktısını filtrele; tam çıktıyı yalnız hata ayıklamak için oku. Tam workspace testlerini ve kapsamlı denetimleri uygun aşamada bir kez çalıştır.
- Bağımlı işleri tek ajan içinde sırayla yürüt. Yalnız bağımsız işleri paralel çalıştır; ajan sayısında sabit bir üst sınır yok; bağımsız işleri paralel çalıştır, az token harcamayı öncele (Oğuz, 04.12.2026).
- İşin kapsamı büyür veya bağlam gereksiz büyürse tutarlı bir noktada dur, `OTURUM.md)'yi güncelle ve yeni oturum için devir notu bırak.
- Token telemetrisi yoksa tüketim, maliyet veya tasarruf yüzdesi uydurma. Gözlenen veri ile tahmini öneriyi açıkça ayır.
