# Altyapı ve CI (#2125) — pilot

- **İncelenen commit:** `a9fff8b2425c3a5dabeee5e256740c7623e0e155`.
- **Yöntem:** Kaptan (Qwen4-35B) depoyu kendisi okuyamıyor. Kaynak dosyalar satır numaralarıyla 10 parça halinde gönderildi. Claude her adayı koddan doğruladı. Kod değiştirilmedi, test koşulmadı.
- **Kapsam:** 138 dosya, yaklaşık 700 KB, tamamı gönderildi: iş akışları, `.github/scripts`, `tools/kaptan` (testler hariç), `.circleci`, `Makefile`, `altyapi` (scripts, compose, k8s, terraform), `araclar`. `belgeler/` betikleri ve JSON ayarlar kapsam dışı.
- **Kullanım:** 262.968 girdi, 13.659 çıktı token.

## Sonuç

48 aday: **22 doğru**, **15 düşük değer**, **11 yanlış veya kanıtsız**. Alıntılanan satırların 44'ü dosyayla birebir tuttu; 4'ü boş ya da kaymıştı. Kaptan'ın öncelikleri şişikti: P0 yok, doğrulanan P1 yok.

Kaptan'ın kaçırdığı: çalışmayan test dosyaları (`08-tests.md`) ve `belgeler/dongu` altındaki ikinci betik kopyaları (`10-architecture.md`).

## Doğrulanan bulgular

### P2 · CI başlatma listesi elle tutuluyor ve iki liste farklı

- **Yer:** `.github/workflows/deepseek-agent.yml:962` (aday 2)
- **Kanıt:** `deepseek-agent.yml:962` dokuz iş akışını elle sayıyor. `ci-fix-dispatch.yml:8` başka bir liste tutuyor: `actionlint` ve `marketing-site` onda yok. Bu ikisi kırmızı olursa otomatik düzeltme isteği yazılmaz.
- **Öneri:** Listeyi tek yerde tut ya da iki listeyi karşılaştıran bir test ekle.
- **Risk / efor:** Düşük / S
- **Davranış değişir mi:** Evet, eksik iki akış eklenirse.
- **Regresyon testi:** Liste karşılaştırma testi.

### P2 · Action sürümleri ve sabitleme biçimi karışık

- **Yer:** `.github/workflows/actionlint.yml:22`, `.github/workflows/gcp-apply.yml:81` (aday 1, 9)
- **Kanıt:** `actions/checkout` hem `@v4`, `@v6`, `@v7` etiketleriyle hem de tam SHA ile kullanılıyor. GCP iş akışları bulut kimliğiyle çalışırken değişebilen etiket kullanıyor.
- **Öneri:** Tek sürüm seç; en azından gizli anahtar ve bulut kimliği kullanan işlerde SHA'ya sabitle.
- **Risk / efor:** Düşük / S
- **Davranış değişir mi:** Hayır.
- **Regresyon testi:** actionlint ve bir CI turu.

### P2 · Üç Kaptan pilot işi aynı blokları tekrarlıyor

- **Yer:** `.github/workflows/deepseek-agent.yml:1013`, `.github/workflows/deepseek-agent.yml:1091` (aday 7, 10)
- **Kanıt:** `deepseek-agent.yml` içinde `kaptan-pilot`, `kaptan-aider-pilot` ve `kaptan-diff-pilot` durdurma etiketi denetimini ve test doğrulama kodunu ayrı ayrı taşıyor.
- **Öneri:** Pilotlar artık gerekmiyorsa sil; gerekiyorsa ortak bir betiğe al.
- **Risk / efor:** Düşük / S
- **Davranış değişir mi:** Hayır (silinirse elle pilot seçeneği gider).
- **Regresyon testi:** `tools/kaptan/tests`.

### P2 · Xcode seçme bloğu üç yerde

- **Yer:** `.github/workflows/ios.yml:38` (aday 6)
- **Kanıt:** `ios.yml:38` ve `:93` ile `visual-baseline.yml:61` aynı döngüyü içeriyor.
- **Öneri:** Ortak composite action ya da `ios/scripts` altında tek betik.
- **Risk / efor:** Düşük / S
- **Davranış değişir mi:** Hayır.
- **Regresyon testi:** iOS iş akışı yeşil.

### P2 · Görev metni ayrıştırma iki betikte kopya

- **Yer:** `.github/scripts/context_builder.py:183`, `.github/scripts/context_builder.py:103` (aday 11, 12)
- **Kanıt:** `context_builder.py` içindeki `parse_targets` ve `body_hash`, `deepseek-gate.py` ile aynı gövdeye sahip. Yorum, kopyanın bilinçli olduğunu söylüyor. Ayrışırlarsa onay özeti tutmaz.
- **Öneri:** Ortak modül ya da iki işlevi karşılaştıran test.
- **Risk / efor:** Düşük / S
- **Davranış değişir mi:** Hayır.
- **Regresyon testi:** Aynı girdiyle iki işlevin eşitlik testi.

### P2 · CircleCI Python test listesi elle yazılı

- **Yer:** `.circleci/test-suites.yml:24` (aday 28)
- **Kanıt:** `.circleci/test-suites.yml:24` dosyaları tek tek sayıyor. Bazı test dosyaları listede yok (ayrıntı `08-tests.md`).
- **Öneri:** Listeyi `ls .github/scripts/test_*.py` gibi desenle üret.
- **Risk / efor:** Düşük / S
- **Davranış değişir mi:** Evet, daha çok test koşar.
- **Regresyon testi:** Eklenen testler geçmeli.

### P2 · Kanarya ağırlık yaması dizin numarasına bağlı

- **Yer:** `altyapi/k8s/kanarya/agirlik-genel.yaml:4` (aday 37)
- **Kanıt:** `agirlik-genel.yaml` `/spec/rules/1`, `agirlik-uygulama.yaml` `/spec/rules/0` yamalıyor. `op: test` koruması yok; kural sırası değişirse yanlış kural yamalanır. Yalnız `test-kanarya` kullanıyor.
- **Öneri:** Her yamanın başına kuralı doğrulayan `op: test` ekle.
- **Risk / efor:** Düşük / S
- **Davranış değişir mi:** Hayır.
- **Regresyon testi:** `kustomize build overlays/test-kanarya`.

### P2 · Terraform ortamları neredeyse aynı üç kopya

- **Yer:** `altyapi/terraform/envs/dev/main.tf:1`, `altyapi/terraform/envs/dev/outputs.tf:1`, `altyapi/terraform/envs/dev/main.tf:33` (aday 40, 41, 43)
- **Kanıt:** `dev`, `test`, `canli` dizinlerinde `main.tf` yaklaşık 180-190 satır; dev/test arasında 14, test/canli arasında 4 satır farklı. `outputs.tf` farkı tek satır açıklama. API listesi üçünde birebir aynı.
- **Öneri:** Ortak bir kök modül; ortam dizinlerinde yalnız değişken değerleri kalsın. Kaynak açılmadan önce yapmak ucuzdur (state taşıma gerekmez).
- **Risk / efor:** Orta / M
- **Davranış değişir mi:** Hayır.
- **Regresyon testi:** Üç ortamda `terraform validate`; açık kaynak varsa `plan` boş olmalı.

### P3 · Pazarlama sitesi main'de iki kez derleniyor

- **Yer:** `.github/workflows/marketing-site-pages.yml:41` (aday 8)
- **Kanıt:** `marketing-site.yml` ve `marketing-site-pages.yml` aynı yollarla `main` push'unda çalışıyor; ikisi de kurup derliyor.
- **Öneri:** Pages işini kontrol işinin çıktısını kullanacak biçimde birleştir. Pazarlama sitesi ana kanalın alanıdır.
- **Risk / efor:** Düşük / S
- **Davranış değişir mi:** Hayır.
- **Regresyon testi:** Pages yayını.

### P3 · Model ayarı iki yerde; üstteki kullanılmıyor

- **Yer:** `.github/workflows/deepseek-agent.yml:374` (aday 5)
- **Kanıt:** `deepseek-agent.yml:53-54` değerleri `deepseek` işi `:374-375`'te eziliyor; değişkenleri yalnız o iş okuyor.
- **Öneri:** Üst düzey `DEEPSEEK_MODEL` ve `DEEPSEEK_BASE_URL` satırlarını kaldır.
- **Risk / efor:** Düşük / S
- **Davranış değişir mi:** Hayır.
- **Regresyon testi:** actionlint.

### P3 · `ci_fix_run.py` diğer betiğin özel işlevlerini çağırıyor

- **Yer:** `.github/scripts/ci_fix_run.py:137` (aday 13)
- **Kanıt:** `dispatcher._stop()` ve `dispatcher._decision()` alt çizgili adlardır.
- **Öneri:** Bu iki işlevi açık arayüz yap (adlarını değiştir).
- **Risk / efor:** Düşük / S
- **Davranış değişir mi:** Hayır.
- **Regresyon testi:** `test_ci_fix_run.py`.

### P3 · Diff başlığı ayrıştırma iki kez

- **Yer:** `tools/kaptan/peer_review_run.py:44` (aday 21)
- **Kanıt:** `peer_review_run.py` içinde `parse_diff` ve `number_lines` aynı sayaç mantığını tekrarlıyor.
- **Öneri:** Tek üreteç işlevi; ikisi onu kullansın.
- **Risk / efor:** Düşük / S
- **Davranış değişir mi:** Hayır.
- **Regresyon testi:** `test_peer_review_run.py`.

### P3 · GitHub sayfalama üç ayrı biçimde

- **Yer:** `tools/kaptan/peer_review_pick.py:56` (aday 23)
- **Kanıt:** `peer_review_pick.py`, `live_guard.py` ve `reconcile.py` kendi `pages()` işlevini yazıyor.
- **Öneri:** Ortak yardımcı. `live_guard` önbelleğini koru.
- **Risk / efor:** Orta / S
- **Davranış değişir mi:** Hayır.
- **Regresyon testi:** `tools/kaptan/tests`.

### P3 · Yerel S3 ayarı CircleCI'da tekrar yazılı

- **Yer:** `.circleci/config.yml:69` (aday 26)
- **Kanıt:** `.circleci/config.yml:69` JSON'u `printf` ile yazıyor; asıl dosya `altyapi/compose/s3/s3.json`. İkinci konteyner depo dosyası bağlayamadığı için böyle.
- **Öneri:** İki metnin eşit olduğunu denetleyen küçük bir kontrol.
- **Risk / efor:** Düşük / S
- **Davranış değişir mi:** Hayır.
- **Regresyon testi:** Kontrol CI'da.

### P3 · Tutarlılık betiğinde ölü döngü ve eksik denetim

- **Yer:** `araclar/tutarlilik.py:384`, `araclar/tutarlilik.py:75` (aday 45, 47)
- **Kanıt:** `araclar/tutarlilik.py:384` gövdesi `pass` olan bir döngü. `:75` `bolum_bul` `None` dönerse `ek.end()` hata verir.
- **Öneri:** Döngüyü sil; başlık yoksa `hata()` yaz.
- **Risk / efor:** Düşük / S
- **Davranış değişir mi:** Hayır.
- **Regresyon testi:** `python3 -I araclar/tutarlilik.py`.

Bir doğrulanan güvenlik bulgusu (aday 30) depo herkese açık olduğu için özel güvenlik raporunda.

## Düşük değer

- `.github/workflows/belgeler.yml:52` · `belgeler.yml` tek işte çok test koşuyor. GitHub hangi adımın düştüğünü gösteriyor.
- `.github/scripts/branch_sync.py:30` · `MIGRATION_DIR` iki betikte. Tek sabit satır.
- `.github/scripts/dependency-guard.py:218` · Bağımlılık denetimi manifest adlarını sabit yazıyor. Bugünkü depo için yeterli.
- `tools/kaptan/live_guard.py:49` · `344` numarası birkaç dosyada. Kontrol issue'su değişmedikçe sorun değil.
- `.circleci/config.yml:149` · CircleCI iOS işi GitHub işinin kopyası. Bilinçli yedek (yorumda yazıyor).
- `altyapi/compose/check_compose.py:57` · İki compose betiğinde ayrı bölme işlevi; ayraçları farklı.
- `altyapi/compose/check_readme_ports.py:87` · `compose.yaml` için iki küçük ayrıştırıcı. Çalışıyor, birleştirmek isteğe bağlı.
- `altyapi/k8s/kind-test.sh:28` · `kind-test.sh` port-forward için `trap` kurmuyor. Yalnız yerel deneme.
- `altyapi/k8s/kind-up.sh:37` · Derleme başarısız olursa eski imajla sürüyor. Bilinçli, uyarı yazıyor.
- `altyapi/k8s/overlays/canli/kustomization.yaml:16` · `images:` bloğu üç overlay'de. Kustomize'da olağan.
- `altyapi/k8s/overlays/canli/kopyalar.yaml:1` · `kopyalar.yaml` test ve canlıda aynı yapıda. Olağan overlay kullanımı.
- `altyapi/k8s/overlays/yerel/servisler.yaml:194` · İki wiremock dağıtımı kopya. Yalnız yerel.
- `altyapi/terraform/envs/dev/variables.tf:1` · `variables.tf` tekrarı; 40-43 numaralı bulgunun parçası.
- `altyapi/terraform/envs/dev/main.tf:133` · `${local.name}-redis` metni iki yerde. Küçük.
- `araclar/tutarlilik.py:21` · Tutarlılık betiği global sayaç kullanıyor. Tek dosyalık araç.

## Yanlış veya kanıtsız

- `.github/workflows/deepseek-agent.yml:24` · Her 15 dakikalık cron Actions dakikası yakıyor. Depo herkese açık; dakika ücretsiz. Sıklık doğru, maliyet iddiası yanlış.
- `.github/scripts/ci_fix_run.py:23` · `importlib` ile yükleme kırılgan. Betikler `python -I` ile koşuyor; bu yükleme bilinçli.
- `.github/scripts/dependency-guard.py:203` · `merge-base` hata yakalaması ölü kod. Yakalama çalışıyor ve sonuç denetleniyor.
- `.github/scripts/task_router.py:389` · `gh api -i` başlık ayrıştırması kırılır. Varsayım; koddan gösterilemiyor.
- `tools/kaptan/edit.py:219` · `edit.py` eşleşmesi yavaş. Girdi 128 KB ile sınırlı; sorun değil.
- `.github/scripts/task_router.py:200` · `is_protected` yavaş. Veri küçük; sorun değil.
- `tools/kaptan/live_guard.py:328` · Anlık görüntü hatayı yutuyor, eksik önbellek üretiyor. Eksik yol canlı okunuyor; belge dizesi bunu söylüyor.
- `tools/kaptan/live_guard.py:14` · `importlib` kardeş yükleme kırılgan. 15 ile aynı.
- `altyapi/scripts/gcp-dagit.sh:83` · `sed` yer tutucusu bozuk YAML üretebilir. Etiket `gcp-dagit.sh:54`'te denetleniyor.
- `altyapi/k8s/overlays/test/kustomization.yaml:1` · Test ve canlı overlay neredeyse aynı. Fark bilinçli; kustomize'ın kullanım biçimi.
- `araclar/tutarlilik.py:368` · `r` değişkeni `re` modülünü gölgeliyor. Ad `r`, `re` değil; gölgeleme yok.

## Doğrulama planı

1. Önce tek PR: CI listesi, Python test deseni, kanarya `op: test`.
2. Terraform birleştirmeyi ilk bulut kurulumundan önce ayrı iş olarak yap.
