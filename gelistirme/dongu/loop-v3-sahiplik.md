# Döngü v3 sahiplik matrisi

Karar: [`adr/0018-loop-v3.md`](../../adr/0018-loop-v3.md). Bu dosya yeni sınıf tanımlamaz; mevcut üç kaynaktaki sınıfları tek tabloda toplar:

- `marketing-site/CHATGPT-SCOPE.md` › Permission classes (ChatGPT sınıfı: A, B, C; listede olmayan her yol C).
- `.github/korumali-yollar.txt` (korumalı liste; `yetki.yml` uyarısı ve DeepSeek `c` sınıfı).
- `.github/scripts/deepseek-gate.py` (DeepSeek sınıfı: `free`, `c`, `deps`, `hard`; `EXTRA_CLASS_C`, `HARD_DENY`, `DEPENDENCY_FILES`).

Kaynak: `main` `6bf60df` (04.12.2026). Çelişkide kaynak dosya geçerlidir.

## Öncelik kuralı

Bir yol birden çok satıra uyarsa en sıkı satır geçerlidir: `hard` > korumalı C > `deps` > C > B > A. Örnek: `sunucu/crates/db/tests/**` test dosyasıdır (A), ama korumalı listede olduğu için C'dir.

## Matris

Sütunlar: **SCOPE** = ChatGPT sınıfı; **Gate** = DeepSeek kapısının sınıfı; **Yazabilir** = dalında değişiklik yapabilen ajan; **Merge** = merge yetkisi. Claude her yolu yazabilir; tabloda ayrıca yazılmaz.

| Yol (glob) | SCOPE | Gate | Yazabilir | Merge |
|---|---|---|---|---|
| `belgeler/**` (aşağıdaki istisna dışında) | A | free | ChatGPT, DeepSeek | ChatGPT (CI yeşil) |
| `marketing-site/**` (aşağıdaki istisna dışında) | A | free | ChatGPT, DeepSeek | ChatGPT (CI yeşil) |
| `web-stratejisi/**` | A | free | ChatGPT, DeepSeek | ChatGPT (CI yeşil) |
| `**/tests/**`, `web/e2e/**`, `*.test.ts` (korumalı yol dışında) | A | free | ChatGPT, DeepSeek | ChatGPT (CI yeşil) |
| `sunucu/crates/e2e/**` | A | free | ChatGPT, DeepSeek | ChatGPT (CI yeşil) |
| `web/src/**` | B | free | ChatGPT, DeepSeek | ChatGPT (CI ve guard yeşil) |
| `altyapi/compose/**` | B | free | ChatGPT, DeepSeek | ChatGPT (CI ve guard yeşil) |
| `sunucu/crates/db/**` | C korumalı | c | ChatGPT (issue'su varsa), DeepSeek (`/c-onay`) | Claude, owner |
| `sunucu/crates/engine*/**` | C korumalı | c | ChatGPT (issue'su varsa), DeepSeek (`/c-onay`) | Claude, owner |
| `sozlesme/proto/**` | C korumalı | c | ChatGPT (issue'su varsa), DeepSeek (`/c-onay`) | Claude, owner |
| `sunucu/crates/api/src/auth/**`, `*step_up*`, `*account_deletion*`, `internal.rs`, `internal/**` | C korumalı | c | ChatGPT (issue'su varsa), DeepSeek (`/c-onay`) | Claude, owner |
| `sunucu/crates/worker/src/*account_deletion*` | C korumalı | c | ChatGPT (issue'su varsa), DeepSeek (`/c-onay`) | Claude, owner |
| `altyapi/k8s/**`, `altyapi/terraform/**` | C korumalı | c | ChatGPT (issue'su varsa), DeepSeek (`/c-onay`) | Claude, owner |
| `tasarim-sistemi/tokens.json`, `web/scripts/gen-tokens.mjs`, `ios/scripts/gen_colors.py` | C korumalı | c (`EXTRA_CLASS_C`) | ChatGPT (issue'su varsa), DeepSeek (`/c-onay`) | Claude, owner |
| Bağımlılık dosyaları (`DEPENDENCY_FILES`: `package.json`, `Cargo.toml`, kilit dosyaları vb.) | C (SCOPE kural 2) | deps | ChatGPT (Claude incelemesiyle), DeepSeek (`/c-onay <hash> bagimlilik`) | Claude, owner |
| `.github/workflows/**`, `.github/scripts/**`, `.github/korumali-yollar.txt` | C korumalı | hard | yalnız Claude | Claude, owner |
| `.github/**` (diğer: `ISSUE_TEMPLATE` vb.) | C | hard | yalnız Claude | Claude, owner |
| `adr/**` | C korumalı | hard | yalnız Claude | Claude, owner |
| `gelistirme/ISLER.md`, `gelistirme/DURUM.md` | C korumalı | hard | yalnız Claude | Claude, owner |
| `gelistirme/**` (diğer, `gelistirme/dongu/**` dahil) | C | hard | yalnız Claude | Claude, owner |
| `CLAUDE.md`, `**/CLAUDE.md` | C korumalı | hard | yalnız Claude | Claude, owner |
| `AGENTS.md`, `OTURUM.md` | C | hard | yalnız Claude | Claude, owner |
| `marketing-site/CHATGPT-SCOPE.md` | A (yol `marketing-site/`) | hard | Claude; ChatGPT: `to be verified` | `to be verified` |
| `belgeler/GRISTORA-PROJE-TALIMATLARI.md` | A (yol `belgeler/`) | hard | Claude; ChatGPT: `to be verified` | `to be verified` |
| `**/*-snapshots/**`, `ios/DemlemeUITests/Baselines/**` | C korumalı (yalnız CI baseline işi üretir) | hard | yalnız CI işi; Claude commit eder | Claude, owner |
| `**/.env`, `**/.env.*` | C | hard | hiçbiri (secret) | yok |
| Diğer her yol (ör. `ios/**`, `sunucu/crates/api/src/**` korumalı olmayan, `sozlesme/openapi/**`, `altyapi/**` diğer, `araclar/**`, `plan/**`, `arayuz/**`, `formuller/**`) | C | free | ChatGPT (issue'su varsa), DeepSeek | Claude, owner |

Ek kurallar (değişmez):

- Kırıcı OpenAPI değişikliği Claude incelemesi ister (SCOPE kural 4). İstemciye (`web/`, `ios/`) hesap kodu girmez (SCOPE kural 3).
- Codex ve DeepSeek merge etmez. Copilot ve Codex incelemesi tavsiyedir; zorunlu onayın yerine geçmez.
- `yetki.yml` korumalı yol denetimi yalnız uyarı yazar ve `claude/` dallarında çalışmaz. C güvencesi Claude veya owner incelemesidir.
- Codex: yalnız inceleme ve ChatGPT PR'ında düzeltme (ADR-0011, README › 6.3). Copilot: yalnız inceleme isteği (README › 7b kural 8).

## Döngü v3 hedef yolları

| Bileşen | Saf mantık ve testler | Bağlantı |
|---|---|---|
| P0-1 Bağlam motoru | korumalı olmayan yol, `to be verified` | `.github/workflows/**` (Claude) |
| P0-2 CI düzeltme dağıtıcısı | sınıflandırıcı: korumalı olmayan yol, `to be verified` | `.github/workflows/**` (Claude) |
| P0-3 Görev yönlendirici | korumalı olmayan yol, `to be verified` | `.github/workflows/**` (Claude) |
| P0-4 Dal senkron denetimi | çakışma dedektörü: korumalı olmayan yol, `to be verified` | `.github/workflows/**`, `.github/scripts/dependency-guard.py` (Claude) |

Saf mantık `.github/scripts/**` altına konursa C ve `hard` olur; DeepSeek yazamaz.

## Doğrulanacaklar (`to be verified`)

1. `marketing-site/CHATGPT-SCOPE.md`: SCOPE yolu A sınıfına düşer, ama #712 dosyayı Claude'a, gate ise `hard`'a koyar. ChatGPT'nin yazma ve merge yetkisi.
2. `belgeler/GRISTORA-PROJE-TALIMATLARI.md`: SCOPE yolu A, gate `hard`; dosya ChatGPT'nin proje talimatıdır (PR #485). ChatGPT'nin yazma ve merge yetkisi.
3. Ödeme ve webhook imzası yolları (README › 7b güvenlik C sayar): korumalı listede yol adı yok.
4. `**/*-snapshots/**`, `ios/DemlemeUITests/Baselines/**` ve `tasarim-sistemi/tokens.json` ile üreticileri korumalı listede değildir; `yetki.yml` bunlar için uyarı vermez.
5. P0-1..P0-4 saf mantığının dizini (#712: "final filenames after inspection").
6. `assigned-copilot`, `assigned-grok`, `assigned-meta` etiketleri depoda vardır; bu ajanların yazma yetkisi kural dosyalarında tanımlı değildir.
