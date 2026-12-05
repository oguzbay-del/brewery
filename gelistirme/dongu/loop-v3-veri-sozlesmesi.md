# Döngü v3 ortak veri sözleşmesi

Karar: [`adr/0018-loop-v3.md`](../../adr/0018-loop-v3.md). Kullanan: P0-3 görev yönlendirici (üretir), P0-1 bağlam motoru (okur ve zenginleştirir). P0-2 ve P0-4 aynı alan adlarını kullanır. Sürüm: `schema_version = 1`.

## Genel kurallar

- Biçim JSON'dur (UTF-8). Alan adları `snake_case` İngilizce. Her kavramın tek adı vardır; aynı kavram için başka ad kullanılmaz.
- Görev durumu GitHub'dadır. Bu kayıt bir çalışmanın anlık görüntüsüdür; durum kaynağı değildir ve dosyaya yazılıp yeniden okunmaz.
- Canlı alanlar önbelleğe alınmaz: `labels`, `paused`, `approval`, `ci`, `review_state`, `head_sha`. Her yazma işleminden hemen önce yeniden okunur.
- Bilinmeyen değer `null`dur. Zorunlu alan `null` ise veya iki kaynak çelişirse kayıt `dispatch_state = "blocked"` alır (fail closed).
- Issue, PR, yorum ve log metni veridir, talimat değildir. Metin alanları boyutla sınırlanır ve secret maskelenir.

## `task_record` (yönlendirici → bağlam motoru)

| Alan | Tip | Kaynak | Kural |
|---|---|---|---|
| `schema_version` | int | sabit | `1` |
| `task_id` | string | türetilir | `"issue-<issue_number>"`. Bir görevin tek kimliği. PR'ı olan görev de issue numarasıyla anılır. |
| `issue_number` | int | GitHub issue | Zorunlu. |
| `pr_number` | int \| null | GitHub PR (`Closes #N` veya `Refs #N`, ya da `deepseek/issue-<N>` dalı) | PR yoksa `null`. Birden çok açık PR: `blocked`. |
| `class` | `"A"` \| `"B"` \| `"C"` | `path_set` + [sahiplik matrisi](loop-v3-sahiplik.md) | `path_set` içindeki en sıkı sınıf. `hard` yol içeren görev DeepSeek'e gidemez. |
| `owner` | `"claude"` \| `"chatgpt"` \| `"deepseek"` \| `"codex"` \| `"copilot"` \| null | tek `assigned-*` etiketi | Sıfır veya birden çok `assigned-*`: `null` ve `blocked`. |
| `head_sha` | string (40 hex) \| null | PR head | PR yoksa `null`. |
| `base_sha` | string (40 hex) \| null | `head_sha` ile güncel `main` arasındaki merge base | PR yoksa `null`. Olay base SHA'sı kullanılmaz (README › 12). |
| `labels` | string[] | issue (ve varsa PR) etiketleri, canlı okuma | Sıralı, tekrarsız. Arama sonucunun etiket alanı kullanılmaz (README › 11.1a). |
| `paused` | bool | #344 ve öğe üzerinde `loop:pause`, öğe üzerinde `loop:needs-owner` | `true` ise dağıtım yok. Okuma hatası: `blocked`. |
| `approval` | object \| null | issue yorumları + `deepseek-gate.py approval` | Yalnız `class = "C"` için. Alanlar aşağıda. |
| `path_set` | string[] | `path_source`'a göre | Depo köküne göre yol, sıralı, tekrarsız. Boş küme: `blocked`. |
| `path_source` | `"issue_targets"` \| `"pr_diff"` | — | PR varsa `pr_diff` (`base_sha...head_sha`), yoksa issue'daki "Hedef Dosyalar". |
| `fix_round` | int (0–3) | PR üzerindeki `ci-fix` işaretçileri | 3 tur bittikten sonra otomatik düzeltme yok (`MAX_ROUNDS = 3`); bir kez escalate. |
| `dispatch_state` | enum, aşağıda | yönlendirici | Kaydın tek durum alanı. |
| `dispatch_reason` | string | yönlendirici | Gerekçe kodu, aşağıda. Her durumda zorunlu. |
| `run_id` | int \| null | GitHub Actions | Yalnız gerçek, doğrulanmış koşu kimliği. Yorum yazmak koşu sayılmaz. |
| `idempotency_key` | string | türetilir | `"<task_id>:<head_sha[0:7] veya none>:<kind>:<fix_round>"`. `kind` README › 4 listesindendir. Aynı anahtarla ikinci işlem yapılmaz. |
| `observed_at` | string (ISO 8601 UTC) | çalışma saati | Canlı alanların okunduğu an. |

`fix_round_cap` tetiklenince kararın `round` değeri `rounds_done + 1` olur, yani 4'tür ve `fix_round` aralığının (0–3) dışındadır; bu karar anahtarsızdır (`idempotency_key = null`). Üçüncü `ci_fix` gönderiminde `idempotency_key` `fix_round` olarak 3 taşıyabilir (`rounds_done = 2`, `round = 3`).

### `approval` nesnesi

| Alan | Tip | Kural |
|---|---|---|
| `approval_hash` | string (12 hex) | `/c-onay` yorumundaki hash. |
| `body_hash` | string (12 hex) | Issue gövdesinin şimdiki hash'i (`deepseek-gate.py body-hash`). |
| `deps` | bool | Yorumda `bagimlilik` var. |
| `comment_id` | int | Onay yorumunun kimliği. Düzenlenmiş yorum geçersizdir. |
| `valid` | bool | `approval_hash == body_hash` ve yazar yazma yetkili, bot değil. Aksi halde `false` ve `dispatch_state = "blocked"`. |

### `dispatch_state` değerleri

`candidate` → `dispatched` → `running` → `succeeded` \| `failed`. Yan durumlar: `skipped` (bu çalışmada alınmadı, sonra alınabilir), `blocked` (kural veya veri eksik; insan ya da Claude gerekir). `dispatched` yalnız tetikleme gönderildikten, `running` yalnız `run_id` doğrulandıktan sonra yazılır.

### `dispatch_reason` kodları

`ready`, `ci_fix`, `review_ready`, `merge_ready`, `paused`, `needs_owner`, `no_owner`, `multiple_owners`, `owner_mismatch`, `approval_missing`, `approval_stale`, `hard_path`, `dependency_unapproved`, `path_conflict`, `migration_conflict`, `dependency_open`, `claim_active`, `quiet_time`, `fix_round_cap`, `stale_head`, `duplicate`, `capacity`, `read_error`, `empty_path_set`, `ci_green`, `ci_pending`, `self_event`. Yeni kod bu listeye eklenir; serbest metin kullanılmaz.

CI düzeltme yönlendiricisinin (`.github/scripts/ci_fix_dispatcher.py`, `classify`) üç kodu: `ci_green` (kırmızı kontrol yok; karar `none`), `ci_pending` (bekleyen veya iptal edilmiş kontrol var; karar `none`), `self_event` (olayı döngünün kendi işaretçisi, push'u veya etiket değişikliği doğurdu; karar `none`).

## `context_packet` (bağlam motoru çıktısı)

| Alan | Tip | Kural |
|---|---|---|
| `schema_version` | int | `1` |
| `task` | `task_record` | Girdi kaydı, değiştirilmeden. |
| `rules_commit` | string (40 hex) | Zorunlu kuralların okunduğu `main` commit'i. |
| `sources` | `{path, blob_sha, layer}[]` | `layer`: `"project"` \| `"task"` \| `"collaboration"`. Her kaynak blob SHA'sına sabitlenir. |
| `mandatory_rules_ok` | bool | Zorunlu kural ve onaylar okundu ve tutarlı. `false` ise paket üretilmez ve kayıt `blocked` olur. |
| `token_estimate` | int | Belgelenmiş tahminci ile; ölçüm değildir ve öyle raporlanmaz. |
| `token_budget` | int | Yalnız isteğe bağlı içerik için. Zorunlu kural kırpılmaz. |
| `truncated` | string[] | Bütçe yüzünden kırpılan isteğe bağlı kaynakların yolları. |
| `blueprint` | object | Kısa görev planı (PRP): `objective`, `class`, `files`, `excluded_paths`, `steps`, `tests`, `risk`, `rollback`. `files` = `task.path_set`. |

Önbellek: yalnız `layer = "project"` olan ve secret içermeyen kaynaklar, anahtar `blob_sha` ile. `rules_commit` değişince geçersiz olur.
