# ADR-0017: DeepSeek ajanı için C sınıfı kapısı

**Durum:** kabul · **Tarih:** 29 Kasım 2026 · **Karar:** Oğuz (29.11.2026: "C sınıfı Ok"; ChatGPT proje talimatı v4.1) · **Uygulayan:** Claude · **İş:** DS-C1

## Bağlam

DeepSeek ajanı (ADR-0011, README 12) yalnız A ve B sınıfı işleri yapıyordu; kapı C yollarını ve her bağımlılık değişikliğini reddediyordu. Owner 29.11.2026'da DeepSeek'in küçük, orta ve büyük A, B ve C işlerini yapabilmesini istedi (ChatGPT proje talimatı v4.1, PR #485). Şart: C izni doğrulanabilir olmalı, issue metni tek başına yetki vermemeli, ajan kendi güvenlik kontrolünü veya secret erişimini değiştirememeli, yeni bağımlılık Claude mimari onayı istemeli.

## Karar

1. **Yol sınıfları:** `free` (c, hard ve deps dışındaki her yol), `c` (yalnız korumalı liste ve ek liste; `yetki.yml` ile aynı liste), `hard` (hiçbir onayın açmadığı yollar), `deps` (bağımlılık dosyaları). 
2. **Kapalı yollar:** `.github/**`, `CLAUDE.md` dosyaları, `AGENTS.md`, `OTURUM.md`, `adr/**`, `gelistirme/**`, `CHATGPT-SCOPE.md`, proje talimatı, snapshot ve baseline dosyaları, `.env`. Gerekçe: ajan kendi kapısını, workflow'unu, kurallarını ve karar kayıtlarını değiştirememeli; baseline yalnız onaylı CI işi üretir.
3. **C onayı:** issue'da `/c-onay <hash>` yorumu. Yazar yazma yetkili olmalı, bot sayılmaz, yorum düzenlenmemiş olmalı, `<hash>` issue gövdesinin SHA-256 özetinin ilk 12 karakteridir. Gövde onaydan sonra değişirse onay düşer (TOCTOU kapalı). Bağımlılık dosyası için yorumda ek `bagimlilik` sözcüğü gerekir.
4. **Güvenilir kapı:** workflow gate script'ini ve C listesini varsayılan daldan okur (`git show origin/<default>:...`), ajan dalından değil. Issue gövdesi bir kez okunur; onay, prompt ve kapı aynı kopyayı kullanır.
5. **Ajanın kendi dosyaları:** `.github/scripts/**` korumalı listeye eklendi. `yetki.yml` bunu C sayar; gate testleri `belgeler.yml` içinde koşar.
6. **Merge:** C sınıfı DeepSeek PR'ı `class:c` etiketi alır; yalnız Claude veya owner inceler ve merge eder. Ajan ve Codex merge etmez. `yetki.yml` korumalı yol denetimi sürer.
7. **Maliyet sınırları (29.11.2026 sahip kararı):** repository düzeyindeki günlük 15 koşu sınırı kaldırıldı. Koşu başına 20 dakika, yalnız `deepseek-flash`, en çok iki otomatik düzeltme turu ve sağlayıcı limitleri korunur.

## Sınırlar ve riskler

- Claude, ChatGPT ve owner aynı GitHub hesabıyla yazar (ADR-0011). Onay yorumunu kimin yazdığı kimlikten ayırt edilemez. Koruma kuraldır (yalnız Claude veya owner `/c-onay` yazar; ChatGPT yazmaz) ve asıl güvence C PR'ının insan veya Claude incelemesinden geçmeden merge edilmemesidir. Owner ileride ayrı bir onay hesabı açarsa kapı `writers` listesini o hesaba daraltır.
- Aider ve litellm uyumu `deepseek-flash` ile hâlâ `to be verified`. C işlerinin ilk koşusu küçük bir iş olmalı.
- Kapı eski davranışı korur: listede olmayan yol serbesttir (owner kararı, 29.11.2026: "Her şey C değil"). CHATGPT-SCOPE'taki "diğer tüm yollar C" kuralı ChatGPT içindir; DeepSeek kapısı liste tabanlıdır.

## Sonuçlar

- Değişen dosyalar: `.github/scripts/deepseek-gate.py`, `.github/scripts/test_deepseek_gate.py`, `.github/workflows/deepseek-agent.yml`, `.github/workflows/belgeler.yml`, `.github/korumali-yollar.txt`, issue şablonu, README 12, CHATGPT-SCOPE, `AGENTS.md`, `gelistirme/dongu/chatgpt-deepseek-gorev.md`.
- Doğrulama: gate birim testleri (23); workflow ilk gerçek koşuda denenir. Workflow yalnız `issues` ve `issue_comment` olaylarıyla çalıştığı için yerelde uçtan uca koşturulamadı.

## Değişiklik: C onayı kaldırıldı (06.12.2026, DS-C2, PR #1079)

- **Karar:** Sahip (Oğuz, 06.12.2026) C sınıfı yollar için `/c-onay <hash>` şartını kaldırdı. Bu ADR'nin 3. ve 5. maddeleri C yolları için artık geçerli değildir.
- **Kalan kurallar:** Bağımlılık dosyaları için `/c-onay <hash> bagimlilik` gerekir. Kapalı yollar (`.github/**`, `adr/**`, `gelistirme/**`, `CLAUDE.md`, `AGENTS.md`, baseline ve snapshot) hiçbir onayla açılmaz. C sınıfı PR'ı yalnız Claude veya owner inceler ve merge eder (6. madde aynen geçerli).
- **Uygulama:** `.github/scripts/deepseek-gate.py` içinde C yolu reddi kaldırıldı; `resolve_approval` C sınıfını her zaman açık döndürür. Testler güncellendi (28 test).
- **Kanıt:** PR #1079, squash merge `6ae54fe`.
