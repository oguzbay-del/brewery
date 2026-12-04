# Döngü v3 başlangıç durumu (baz)

Karar: [`adr/0018-loop-v3.md`](../../adr/0018-loop-v3.md). Tarih: 2026-12-04T20:34Z. Kaynak: `main` `6bf60df41bf80629100f6e0f1159f0fd066eede0`. Her satır yanındaki komut veya API çağrısıyla doğrulandı. Doğrulanmayan bilgi bu dosyaya yazılmaz.

## Tetikleyiciler

| Bilgi | Doğrulama |
|---|---|
| Issue veya yorum olayıyla çalışan tek workflow `deepseek-agent.yml`dir (`issues: [labeled]`, `issue_comment: [created]`). | `grep -nE "issue_comment\|issues:" .github/workflows/*.yml` |
| Hiçbir workflow `schedule` veya `workflow_run` tetikleyicisi kullanmaz. | `grep -nE "schedule:\|workflow_run" .github/workflows/*.yml` sonuç vermez. |
| `pull_request_target` kullanılmaz. | aynı grep, `pull_request_target` |
| Elle tetikleme (`workflow_dispatch`) yalnız `marketing-site-pages.yml`dedir. | `grep -n workflow_dispatch .github/workflows/*.yml` |
| Diğer workflow'lar `push` ve `pull_request` ile, yol filtreli çalışır. `yetki.yml` her `pull_request`te çalışır. | `on:` blokları |

## DeepSeek workflow'u

| Bilgi | Doğrulama |
|---|---|
| İş süresi sınırı 20 dakikadır (`timeout-minutes: 20`). | `.github/workflows/deepseek-agent.yml` satır 49; README › 12 "Cost limits" |
| Eşzamanlılık grubu issue başınadır (`deepseek-<issue>-work`); kuyruktaki koşu iptal edilmez. | aynı dosya satır 20–25 |
| PR, workflow belirteciyle (`GH_TOKEN: ${{ github.token }}`, `gh pr create`) açılır. | aynı dosya satır 28 ve 438 |
| Workflow belirteciyle gönderilen PR CI'ı kendiliğinden başlatmaz; PR kapatılıp açılır veya başka hesaptan commit gönderilir. | `gelistirme/dongu/README.md` satır 336 ("Known limit") |

## Kapılar ve koruma

| Bilgi | Doğrulama |
|---|---|
| `main` dalında branch protection yoktur. | `gh api repos/oguzbay-del/brewery/branches/main/protection` → 404 "Branch not protected" |
| Depoda ruleset yoktur. | `gh api repos/oguzbay-del/brewery/rulesets` → `[]` |
| `yetki.yml` korumalı yol denetimi yalnız uyarı yazar (`exit 0`) ve `claude/` dallarında çalışmaz. Bağımlılık denetimi de `claude/` dallarında çalışmaz. | `.github/workflows/yetki.yml` (`if: !startsWith(github.head_ref, 'claude/')`, `::warning`) |
| Bağımlılık denetimi PR head'ini güncel base ile merge base üzerinden karşılaştırır. | `yetki.yml` `dependency-guard.py check --base-ref`; README › 12 "Stale base" |

## Etiketler ve denetim issue'su

| Bilgi | Doğrulama |
|---|---|
| #344 `LOOP-CONTROL` açıktır; etiketi yalnız `area:product`. | `gh api repos/oguzbay-del/brewery/issues/344` |
| `loop:pause` etiketi depoda tanımlı değildir. Mevcut döngü etiketleri: `loop:fix-requested`, `loop:needs-owner`. | `gh api repos/oguzbay-del/brewery/labels --paginate` |
| Sahip etiketleri: `assigned-claude`, `assigned-claude-2`, `assigned-chatgpt`, `assigned-deepseek`, `assigned-copilot`, `assigned-grok`, `assigned-meta`. Ayrıca `ai-code`, `class:c`, dört `status:*`. | aynı çağrı |

## Sınırlar (mevcut metin)

| Bilgi | Doğrulama |
|---|---|
| Dağıtım turu başına en çok 33 yeni DeepSeek işi (#708, kapalı). | README › 12 "Dispatch target"; `chatgpt-deepseek-gorev.md` satır 9; `belgeler/GRISTORA-PROJE-TALIMATLARI.md` satır 33 ve 55 |
| En çok iki otomatik DeepSeek düzeltme turu. | `belgeler/GRISTORA-PROJE-TALIMATLARI.md` satır 33 ve 56 |
| v2 düzeltme isteği sınırı PR başına 3 turdur. | README › 5.4; `marketing-site/CHATGPT-SCOPE.md` satır 7 |
| Claude çalışması başına en çok 33 inceleme (README › 5.8); `claude-gorev.md` ise en çok 3 PR incelemesi der. | README satır 85; `gelistirme/dongu/claude-gorev.md` satır 19 |

## Açık PR anlık görüntüsü

2026-12-04T20:34Z: 7 açık PR (6 `claude/`, 1 `copilot/`; 1 taslak). En eski açık PR #926 (2026-12-02T15:10Z). Doğrulama: `gh api repos/oguzbay-del/brewery/pulls?state=open --paginate`.

## Ölçülmedi (bilinmiyor)

Aşağıdaki ölçüler Aşama 0'da toplanmadı. Tahmin yazılmaz; ölçülünce bu bölüm güncellenir: günlük merge sayısı, merge'e kadar süre, CI hata ve yeniden deneme sayısı, mükerrer dağıtım sayısı, araç çağrısı ve girdi/çıktı token'ı, GitHub Actions dakikası, sağlayıcı kullanımı ve maliyeti.
