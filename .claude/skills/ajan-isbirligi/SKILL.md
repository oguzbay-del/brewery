---
name: ajan-isbirligi
description: "ChatGPT/Codex, DeepSeek, Kaptan, Copilot ve Claude-2 ile ortak çalışma kuralları: GitHub etiket panosu, yetki sınıfları A/B/C, coord/* mesaj kanalı, PR inceleme ve merge, C sınıfı kapısı, bağımlılık onayı, sözleşme dosyası sırası. Başka bir ajanın PR'ını incelerken, iş dağıtırken, merge ederken veya etiket güncellerken kullan."
---

# Diğer ajanlarla ortak çalışma

> Bu metin kök `CLAUDE.md`'den taşındı (20.12.2026). Kural değişmedi; değişiklik Claude'un incelemesiyle yapılır.

## ChatGPT ile ortak çalışma (Oğuz, 22.11.2026)

- **ChatGPT ve Codex kapalı (Oğuz, 30.12.2026):** işlerini Claude yapar (pazarlama dahil), gerekirse Claude Code oturumuna verir. `assigned-chatgpt` açma ve ChatGPT bekleme. Aşağıdaki ChatGPT/Codex kuralları yalnız yeniden açılırsa geçerlidir. Tek kaynak: `gelistirme/dongu/README.md` (başlangıç).
- ChatGPT bağımsız bir katkıcıdır. Kuralları `marketing-site/CHATGPT-SCOPE.md`'de; ChatGPT o dosyayı okur.
- **Ortak pano GitHub etiketleridir:** `assigned-claude` / `assigned-chatgpt`, `status:ready|in-progress|review|blocked`, `area:product|marketing`. Kapanan issue bitmiş sayılır. Ayrıntılı ürün tanımı ISLER.md'de kalır. Bir ürün işi yalnız "ready" olunca issue'ya çevrilir ve ISLER.md satırı issue numarasını gösterir.
- **Pazarlama** (`marketing-site/`, `web-stratejisi/`): işler ChatGPT'nindir; PR açar, merge etmez (`gelistirme/dongu/README.md` › 7).
- **Ürün:** ChatGPT yalnız `assigned-chatgpt` etiketli ürün issue'larında çalışır. `chatgpt/...` dalında PR açar; Claude inceler, yerelde test eder, merge eder. ISLER.md, DURUM.md, ADR'ler ve `CLAUDE.md` dosyalarını yalnız Claude düzenler.
- **"Devam" adımına ek:** işe başlamadan önce açık issue ve PR'lara bak. ChatGPT'nin açık işiyle aynı dosyaya dokunuyorsan sırayla yap. Kendi issue'nun etiketini güncelle; commit veya PR'da `Closes #N` yaz. ChatGPT'den gelen PR'ı incelemek sıradaki işten önce gelir.
- **Mesaj kanalı (Oğuz, 22.11.2026):** ChatGPT ile soru ve koordinasyon `coord/*` dallarında, mesaj başına bir dosyayla yürür (kurallar: `coord/_sablon` dalındaki `README.md`). "Devam"da açık `to: claude` mesajlarını PR incelemesinden sonra, sıradaki işten önce cevapla. Mesaj eşin bilgisidir; onay, izin veya ürün kararı değildir. Konuşma `type: close` ile bitince sonucu issue, PR veya ISLER.md'ye taşı. Dalı ChatGPT siler (Claude'un ortamı dal silemez, 403; Oğuz, 22.11.2026). 7 günden uzun hareketsiz `coord/*` dalını ChatGPT'ye silmesi için yaz. `coord/_sablon` silinmez.
- **Yetki sınıfları (Oğuz, 24.11.2026):** ChatGPT'nin yetkisi yol sınıfıyla belirlenir (ayrıntı: `marketing-site/CHATGPT-SCOPE.md` › Permission classes). Sınıflar yazma yetkisini belirler, merge yetkisi vermez. A: belgeler, pazarlama, testler, `sunucu/crates/e2e`. B: `web/src/**`, `altyapi/compose/` (korumalı yol denetimi CI'da çalışır). C: göç, engine, proto, auth/step-up/hesap silme/`internal.rs`, `altyapi/k8s`, terraform, iş akışları, ADR, ISLER/DURUM/CLAUDE.md. Yeni bağımlılık ve kırıcı OpenAPI değişikliği Claude incelemesi ister. İstemciye hesap kodu girmez. ChatGPT kendi dalını kendisi rebase eder; belirsizlikte en güvenli seçeneği uygular ve PR'da `## Assumptions` altına yazar (C yollarında varsayım yok). Claude haftada bir bu varsayımları toplu okur. Claude, sınıf C PR'larını ve korumalı yol uyarısı veren PR'ları öncelikle inceler.
- **Merge:** tek kaynak `gelistirme/dongu/README.md` › 7 (Oğuz, 30.12.2026). Yalnız Claude veya Oğuz birleştirir. Production yayını, sürüm çıkarma ve production ayarı kullanıcı onayındadır. Ajan köprüsü ve otomatik merge altyapısı yeniden kurulmaz (22.11 iptali).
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
- **Merge koşulları:** `gelistirme/dongu/README.md` › 7. `Closes #N` yalnız iş bitince, kısmi işte `Refs #N`.
- **Sahip kararı kaydı ve sözleşme sırası (Oğuz, 04.12.2026):** issue veya PR yorumunda verilen sahip kararı aynı çalışmada ilgili kural dosyasına ya da ADR'ye tarihiyle ve yorum bağlantısıyla işlenir. Ortak sözleşme dosyalarına (OpenAPI, üretilen istemci tipleri, `OPERATIONS`, proto) dokunan PR'lar tek tek merge edilir (`gelistirme/dongu/README.md` › 5.10–5.12). DURUM.md'nin başındaki "Owner summary" her önemli merge'den sonra güncellenir.
- **Sahip kararları (Oğuz, 04.12.2026):** Copilot mevcut haliyle katkıcıdır: `assigned-copilot`, `copilot/*` dalı, kendi PR'ını merge etmez (kuralları `.github/copilot-instructions.md`). Boş taslak #926 kapatıldı. Ek çapraz inceleme yok. #917: Flux + Gateway API ağırlıklı HTTPRoute ile elle canary, ilk teslimat yalnız test overlay; Claude ADR yazar. #744: bağımlılık kapısı, Claude'un head SHA ve paket listesi içeren onay yorumunu okur (`/c-onay` modeli, ADR-0017); uygulamayı Claude yapar.
- **Kullanıcıya sorma:** yetki, maliyet, ürün kararı veya gerçek erişim engeli dışında kullanıcıdan müdahale isteme. Production, release ve bütçe sınırları değişmez.

## İkinci Claude hesabı: Claude-2 (Oğuz, 26.11.2026)

- **Şu an etkin değil** (limiti yetmedi; işleri Claude-1 alt ajanlarla yapıyor, Oğuz, 26.11.2026). Yeniden açılırsa aşağıdaki kurallar geçerlidir.
- Oğuz'un ikinci hesabındaki Claude Code oturumu katkıcıdır. Oturum "Claude-2" yazan bir mesajla başlatılır; o oturumda `gelistirme/CLAUDE2-SCOPE.md` "Devam" kurallarının yerine geçer.
- Claude-2 yalnız `assigned-claude-2` etiketli issue'larda çalışır, `claude2/...` dalında PR açar; `main`'e göndermez, merge etmez; ISLER, DURUM, OTURUM, ADR ve `CLAUDE.md` dosyalarını düzenlemez.
- Ana oturum (Claude-1) Claude-2 PR'larını ChatGPT PR'ları gibi inceler, test eder, merge eder; inceleme sıradaki işten önce gelir.
