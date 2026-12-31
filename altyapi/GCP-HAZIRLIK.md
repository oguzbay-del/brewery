# Google Cloud ilk dağıtım hazırlığı

Durum: taslak, ürün sahibinin onayını bekler (22.12.2026; dev engelleri giderildi, › 6 ve › 7). Bu belge para harcayan hiçbir adımı başlatmaz; ücretli her adım sahibin onayıyla yapılır. Gerçek proje kimliği, hizmet hesabı e-postası ve sır değeri bu depoya yazılmaz (`terraform/README.md`); aşağıda `<PROJE>`, `<PROJE_NO>`, `<AJAN_SA>`, `<DAGITIM_SA>` yer tutucudur.

Tasarım: GKE (dev Autopilot; test ve canlı Standard + Istio ambient), Cloud SQL (PostgreSQL 17, özel IP; göç 0277 sürüm 17 ister), Memorystore Redis, Artifact Registry, Cloud Storage, Secret Manager ve KMS Terraform ile (`terraform/envs/<env>`); NATS ve uygulama Kubernetes içinde (`k8s/`); önde Cloudflare. Istio ambient test ve canlı overlay'lerinde kalır; **dev overlay'i Istio'suz** çalışır (› 6.2). Bölge `us-east4` ya da `europe-west2`. İlk hedef en ucuz ortam: Terraform `dev` (ZONAL SQL, BASIC Redis 1 GB).

## 1. Dağıtım sırası

| # | Adım | Nasıl | Ücretli kaynak açar mı |
|---|---|---|---|
| 0 | WIF havuzu ve sağlayıcı (sahip) | Sahibin komutu; bkz. › 3 | Hayır |
| 1 | Durum kovası | `gcloud storage buckets create gs://<KOVA> --location=<bölge> --uniform-bucket-level-access --public-access-prevention` ve `gcloud storage buckets update gs://<KOVA> --versioning` (sahip) | Evet, çok küçük (depolama) |
| 2 | Depo ayarları | GitHub › Settings › Variables ve Secrets (› 4) | Hayır |
| 3 | Plan | `gcp-plan` iş akışı, `env=dev` (yalnız okur, plan artefaktı) | Hayır |
| 4 | Apply: ağ, kayıt defteri, GKE, SQL, Redis, KMS, sır kapları, kovalar, uyarılar | `gcp-apply` iş akışı, `confirm=apply-dev`, `gcp-dev` ortamında onaylayıcı onayı | Evet (› 2) |
| 5 | İmajlar | `gcp-images` iş akışı, `env=dev`; etiket = commit SHA | Evet, küçük (kayıt defteri depolaması) |
| 6 | Küme ön kurulumu | dev: yok (GKE Gateway API Terraform ile açık, Istio ve Flux kurulmaz). test, canlı: Gateway API CRD'leri v1.4.0, Istio ambient (`istioctl install --set profile=ambient --set values.global.platform=gke`; sürüm › 6.2; `k8s/README.md` › mTLS), Flux (`kubectl apply -k altyapi/k8s/flux/install`) | Evet (Gateway için yük dengeleyici ve dış IP, uygulama dağıtımında) |
| 7 | Sır değerleri, göç rolü, Secret'lar | Değerler Secret Manager'a (sahip, › 5); sonra `altyapi/scripts/gcp-sirlar.sh --project <PROJE> --yes` (göç rolü `app_migrate` ve Kubernetes Secret'ları) | Hayır |
| 8 | Uygulama ve göç | `altyapi/scripts/gcp-dagit.sh --tag <sha> --project <PROJE> --yes` (dev'de `overlays/dev`; yer tutucuları geçici kopyada doldurur, eski `migrate` Job'ını siler, uygular, göçü ve hazır olmayı bekler) | Evet (Autopilot pod ücreti, Gateway yük dengeleyicisi) |
| 9 | Duman testi | `altyapi/scripts/gcp-durum.sh --project <PROJE>`; Gateway IP'si: `kubectl -n demleme get gateway kenar -o jsonpath='{.status.addresses[0].value}'`; `curl http://<IP>/v1/version` | Hayır |
| 10 | DNS (Cloudflare) | `api`, `app`, `auth` ve `internal` konak kayıtlarını Gateway IP'sine yönlendir (canlı `app.gristora.com`, test `app-test.gristora.com`, dev `app-dev.gristora.com` biçiminde; değerler `k8s/overlays/<env>/kustomization.yaml`). **test, canlı:** vekil açık (turuncu bulut), SSL kipi "Full (strict)", kenar sertifikası Cloudflare Origin CA (› 6.10). **dev:** kaynakta HTTPS yok; vekil kapalı dene (düz HTTP, yalnız duman testi). Vekil dev'de de açılacaksa önce `TRUSTED_PROXY_HOPS=3` ve yalnız Cloudflare aralıklarını kabul eden bir Cloud Armor kuralı gerekir (ikisi birlikte; ücretli olabilir, kodda yok). `terraform/envs/dns` (Cloud DNS) devre dışı kalır | Hayır (Cloudflare tarafı) |

Geri alma: `gcp-geri-al.sh --to <eski-sha>` ya da `--undo`. Riskli işten önce elle yedek: `gcp-yedek.sh create --yes`. Kullanıcı yokken maliyet: `gcp-stop-start.sh stop --yes`.

## 2. Ne ücret doğurur (tür olarak; fiyat yok)

Fiyatlar faturalama konsolundan doğrulanır; burada yalnız tür var.

- **Sürekli ücretli (durdurulamaz):** Memorystore (GB-saat), Cloud NAT (saat ve veri), Gateway yük dengeleyicisi ve dış IP, KMS anahtar sürümleri (5 anahtar), Secret Manager etkin sürümleri, Cloud SQL disk ve yedekleri, kovalar ve kayıt defteri depolaması, alt ağ akış günlükleri ve uygulama günlükleri (Logging alımı).
- **Çalışırken ücretli (durdurulabilir):** Cloud SQL işlemci ve bellek (`gcp-stop-start.sh stop`), Autopilot pod'larının istenen işlemci ve belleği (Deployment'lar 0'a çekilir; NATS kalır).
- **Standard düğümler (test, canlı):** en az düğüm sayısı kadar sanal makine ve diski sürekli ücretlidir; Deployment'lar 0'a çekilse de kalır. Varsayılan: test 1 bölgede 1 × `e2-standard-2` (tavan 3), canlı 2 bölgede 1'er `e2-standard-4` (bölge başına tavan 3). Ayar: `gke_node_*` değişkenleri.
- **Küme yönetim ücreti:** GKE'nin ücretsiz katmanı bir faturalama hesabında bir Autopilot ya da zonal kümenin yönetim ücretini karşılar (doğrulanacak: güncel GKE fiyat sayfası).
- **Geri alınamaz adlar:** KMS anahtar halkası ve anahtarları silinemez (`prevent_destroy`, anahtar halkası Google'da kalıcıdır); silinen Cloud SQL örnek adı bir süre yeniden kullanılamaz. Ad öneki (`name_prefix`) ilk apply'dan önce kesinleşmeli.
- **Ücretsiz:** API açma, VPC ve alt ağ, yönlendirici, PSA aralığı, IAM, WIF, plan.

## 3. Kimlik: WIF ve hizmet hesapları

İş akışları anahtarsızdır: `google-github-actions/auth@v3`, `workload_identity_provider` ve `service_account` depo değişkenlerinden okunur. Değişkenler boşsa iş akışı açıklama yazıp atlanır.

Sahibin WIF komutu için iki not:

1. **Koşulu `assertion.ref` ile yaz, `assertion.sub` ile yazma.** Örnek: `assertion.repository=='oguzbay-del/brewery' && assertion.ref=='refs/heads/main'`. `gcp-apply` işi GitHub ortamı (`gcp-dev`) kullanır; ortamlı işte `sub` değeri `repo:oguzbay-del/brewery:environment:gcp-dev` olur ve `sub` koşulu bu işi reddeder. `ref` değeri değişmez.
2. **Eşlemeye ortamı ekle:** `attribute.environment=assertion.environment`. Böylece dağıtım hesabına yalnız korumalı ortamdaki iş bürünebilir: `principalSet://iam.googleapis.com/projects/<PROJE_NO>/locations/global/workloadIdentityPools/github/attribute.environment/gcp-dev` üyesine `<DAGITIM_SA>` üzerinde `roles/iam.workloadIdentityUser`.

Öneri: **iki hizmet hesabı.** Gerekçe: apply, proje IAM'ını ve hizmet hesaplarını değiştirir (`resourcemanager.projectIamAdmin` + `iam.serviceAccountAdmin`); bu ikisi birlikte proje sahibine yükselmeye yeter. Bu güç, onaylayıcısız ve her main çalışmasında kullanılan hesapta durmamalı.

- `<AJAN_SA>` (var olan hesap): plan, imaj gönderme, durum okuma. Onaysız çalışır.
- `<DAGITIM_SA>` (yeni, ör. `gristora-dagitim`): yalnız `gcp-apply` işinde, `gcp-<env>` ortamının onaylayıcısı onaylayınca. Değişken: `GCP_DEPLOY_SERVICE_ACCOUNT`. Boşsa `gcp-apply` uyarı yazar ve `<AJAN_SA>`'yı kullanır (önerilmez). Rol listesi ve Cloud Shell komutları: › 7.

### Aşama başına en az roller

| Aşama | Hesap | Gereken rol (kapsam) |
|---|---|---|
| Durum dosyası | ikisi | `roles/storage.objectAdmin` yalnız durum kovasında (kova düzeyi) |
| Plan | `<AJAN_SA>` | `roles/viewer` (proje). İlk plan (boş durum) bu rol olmadan da çalışır; apply'dan sonraki planlar kaynakları okur. Redis örneği AUTH dizesini de okur: `redis.instances.getAuthString` izni gerekebilir (doğrulanacak: apply'dan sonraki ilk plan) |
| Apply | `<DAGITIM_SA>` | › 7.1'deki 15 rol (`projectIamAdmin` koşullu: yalnız düğüm hesabının rolleri) |
| İmaj | `<AJAN_SA>` | `roles/artifactregistry.writer` yalnız depo düzeyinde. Plan bu üyeliği Terraform'a verir (`registry_writer_members`); ilk apply'dan sonra proje düzeyi rol kaldırılabilir |
| Küme ön kurulumu (test, canlı: CRD, Istio, Flux) | sahip | Proje sahibi ya da `roles/container.admin` |
| Sırlar (`gcp-sirlar.sh`) | sahip | `roles/secretmanager.secretAccessor`, `roles/cloudsql.admin` (göç rolü), `roles/redis.viewer` + `redis.instances.getAuthString`, `roles/container.developer` (sahip rolü hepsini kapsar) |
| Uygulama dağıtımı, geri alma | sahip ya da `<DAGITIM_SA>` | `roles/container.developer`, `roles/artifactregistry.reader` |
| Durum betiği | herhangi | `roles/viewer` (ya da `container.viewer`, `cloudsql.viewer`, `redis.viewer`) |
| Durdur/başlat, yedek | sahip ya da `<DAGITIM_SA>` | `roles/cloudsql.editor`, `roles/container.developer` |

### Verilen roller ile karşılaştırma (`<AJAN_SA>`)

| Verilen rol | Karar |
|---|---|
| `roles/storage.objectAdmin` (proje) | Gerekli, ama yalnız durum kovasında olmalı; proje düzeyi tüm kovaların nesnelerini açar |
| `roles/storage.objectViewer` | Gereksiz (objectAdmin kapsar) |
| `roles/artifactregistry.writer` (proje) | Gerekli; ilk apply'dan sonra depo düzeyine iner (yukarıda) |
| `roles/iam.serviceAccountUser` (proje) | Plan ve imaj için gereksiz; yalnız apply'da (düğüm hesabını kümeye bağlamak için) `<DAGITIM_SA>`'da gerekli |
| `roles/cloudsql.admin` | Plan ve imaj için gereksiz; apply için `<DAGITIM_SA>`'da gerekli |
| `roles/run.developer` | Gereksiz: tasarım Cloud Run değil, GKE |
| `roles/cloudbuild.builds.editor` | Gereksiz: imajlar GitHub makinesinde derlenir |
| `roles/bigquery.jobUser` | Gereksiz |
| `roles/logging.viewer` | İsteğe bağlı (hata ayıklama); `roles/viewer` zaten kapsar |
| `roles/mcp.toolUser` | Dağıtım için gereksiz; yalnız bir ajan Google'ın MCP sunucularını kullanacaksa kalsın |
| eksik: `roles/viewer` | Apply'dan sonraki planlar için |
| eksik (apply, `<DAGITIM_SA>`'da) | › 7.1 |

## 4. Depo ayarları (GitHub)

| Ad | Tür | Değer |
|---|---|---|
| `GCP_WIF_PROVIDER` | Variable | `projects/<PROJE_NO>/locations/global/workloadIdentityPools/github/providers/brewery` |
| `GCP_SERVICE_ACCOUNT` | Variable | `<AJAN_SA>` |
| `GCP_DEPLOY_SERVICE_ACCOUNT` | Variable | `<DAGITIM_SA>` (önerilen) |
| `GCP_PROJECT_ID` | Variable | `<PROJE>` |
| `GCP_REGION` | Variable | `us-east4` ya da `europe-west2` |
| `GCP_TF_STATE_BUCKET` | Variable | durum kovasının adı (`gs://` olmadan) |
| `GCP_MASTER_AUTHORIZED_NETWORKS` | Variable (isteğe bağlı) | Kontrol düzlemine erişecek ağlar, JSON: `[{"cidr_block":"<IP>/32","display_name":"yonetici"}]`. Boşsa `[]`: dışarıdan erişim kapalı (Cloud Shell'den de `kubectl` çalışmaz; bkz. › 6.7) |
| `GCP_KMS_KEY_RING_SUFFIX` | Variable (isteğe bağlı) | KMS anahtar halkası adına sonek (ör. `-2`); yalnız eski halka aynı adla duruyorsa (› 6.6). Boşsa ad `demleme-<env>-<us\|uk>` |
| `GCP_STORAGE_CORS_ORIGINS_DEV`, `_TEST`, `_CANLI` | Variable (isteğe bağlı) | O ortamın web kökenleri, JSON: `["https://app.<alan>"]` (sonda `/` yok, `*` yok). Tarayıcının nesne kovasına doğrudan yüklemesi için; boşsa kovada CORS açılmaz. `gcp-plan` Terraform `storage_cors_origins`'e verir |
| `GCP_REGISTRY` | Variable (isteğe bağlı) | Kayıt defteri yolunu ezer; boşsa `<bölge>-docker.pkg.dev/<PROJE>/demleme-<env>-<us\|uk>` |
| `GCP_NOTIFICATION_EMAIL` | Secret | Uyarı e-postası (Terraform `notification_email`) |
| Ortam `gcp-dev` (ve `gcp-test`, `gcp-canli`) | Environment | **Sahip açar**, "Required reviewers" ekler, dal kuralı: yalnız `main`. Kural yoksa `gcp-apply` durur |

## 5. Sırlar: nerede durur (değer yok)

**Tek liste:** `altyapi/terraform/sirlar.json`. Terraform her sır için Secret Manager'da boş kap açar (`<önek><id>`, önek `demleme-<env>-<us|uk>-`); `altyapi/scripts/gcp-sirlar.sh` aynı listeden değerleri okur ve Kubernetes Secret'larına yazar. Liste podların okuduğu her Secret anahtarını kapsar; `test_betikler.py` (`SirListesiTest`) bunu, Terraform köklerinin listeyi okuduğunu ve betiğin türetilen anahtarları kurduğunu denetler. Değer depoya, Terraform durumuna ya da komut satırına girmez (tek istisna: `app_migrate` kullanıcısı açılırken `gcloud sql users create --password`; Cloud Shell tek kullanıcılıdır).

- **Zorunlu (dev için):** `app-api-password`, `app-worker-password`, `migrate-db-password`, `internal-proxy-token`, `csrf-hmac-key` (en az 16 karakter; bütün pod'lar aynı anahtarı kullanır).
- **İsteğe bağlı:** `provider-token-key`, `brew-package-key`, `google-client-secret`, `apple-private-key`, `s3-access-key`, `s3-secret-key`, `github-*`, `apns-*`, `paddle-*`, `sentry-dsn`, `oauth2-proxy-*` (yoksa destek paneli başlamaz), `github-app-key`, `apns-key`, `tls-crt` ve `tls-key` (kenar sertifikası; test ve canlıda gerekli, › 6.10).
- **Türetilen (Secret Manager'da yok):** `DATABASE_URL` (`app_api`), `WORKER_DATABASE_URL` (`app_worker`), `MIGRATE_DATABASE_URL` (`app_migrate`): Cloud SQL özel IP'si, `sslmode=require` (Cloud SQL `ENCRYPTED_ONLY`; sunucunun `sqlx` paketi `tls-rustls` ile derlenir). `REDIS_URL`: `redis://:<AUTH>@<host>:6379/0` (AUTH `gcloud redis instances get-auth-string` ile okunur; ayrı Secret Manager kabı yok). Redis TLS açıksa `rediss://` olur ve `REDIS_CA_CERT` (örneğin CA'ları, PEM) eklenir.
- **Kubernetes Secret'ları:** `demleme-dis-servisler`, `demleme-migrate`, `demleme-oauth2-proxy`, `demleme-github`, `demleme-apns`, `demleme-kenar-tls` (anahtarları olmayan Secret açılmaz). Betik sunucu tarafı apply kullanır: değer `last-applied-configuration` ek açıklamasına girmez.
- **Değer girme (sahip, Cloud Shell):** `printf '%s' '<değer>' | gcloud secrets versions add demleme-dev-us-<id> --data-file=- --project <PROJE>`. Rastgele parola: `openssl rand -base64 32 | tr -d '\n' | gcloud secrets versions add demleme-dev-us-app-api-password --data-file=- --project <PROJE>`.
- **Göç rolü:** Terraform açmaz (parola Terraform durumuna girerdi). `gcp-sirlar.sh --yes` Cloud SQL'de `app_migrate` yerleşik kullanıcısını `migrate-db-password` ile açar. Cloud SQL yerleşik kullanıcıları `cloudsqlsuperuser` üyesidir: `CREATEROLE` ve veritabanı sahipliği (`google_sql_database` sahibi `cloudsqlsuperuser`) göçün istediği yetkidir (`sunucu/migrations/0002_roller.sql`); `pg_trgm` uzantısını da açabilir. Elle eşdeğeri: `gcloud sql users create app_migrate --instance demleme-dev-us-pg --password <değer>`. Parola değişirse: `gcloud sql users set-password app_migrate --instance demleme-dev-us-pg --password <değer>`, sonra `gcp-sirlar.sh --yes`.
- **GitHub:** yalnız `GCP_NOTIFICATION_EMAIL` (Secret). Bulut anahtarı yok (WIF).
- **Sonra (karar):** canlıdan önce External Secrets Operator ya da GKE Secret Manager eklentisi (yeni bileşen); o zaman `gcp-sirlar.sh` emekli olur, liste aynı kalır.

## 6. Açık konular ve durumları (24.12.2026)

1. **Redis TLS: kodda çözüldü (24.12.2026).** `envs/test` ve `envs/canli` `SERVER_AUTHENTICATION`, `envs/dev` `DISABLED` kalır. Sunucunun `redis` paketi rustls ile derlenir (`tokio-rustls-comp`); `REDIS_CA_CERT` ya da `REDIS_CA_CERT_FILE` verilirse yalnız o CA'lara güvenir (`sunucu/crates/common/src/redis_client.rs`). Zincir ve sunucu adresi (IP) her zaman denetlenir; CA `redis://` adresle birlikte verilirse servis açılmaz (sessizce düz metne düşmez). `gcp-sirlar.sh` TLS kipini okur, `rediss://` adresini ve bütün sunucu CA'larını yazar; kipi ya da CA'yı okuyamazsa durur. Terraform çıktısı: `redis_server_ca_certs`. Yerelde TLS'li gerçek bir redis-server 7.0 ile sınandı. **Döndürme:** Memorystore beş yılda bir yeni CA yayımlar, eskisi beş yıl daha geçerlidir; `gcp-sirlar.sh --yes` ve pod yeniden başlatma yeter. Sunucu sertifikası 180 günde bir değişir (kısa kopma, istemci kendisi bağlanır). **Doğrulanacak (ilk test kümesi):** sertifikada IP SAN olması. Google'ın Go örneği yalnız CA verip IP ile bağlanır, yani IP SAN beklenir; belge bunu açıkça yazmaz. SAN yoksa Redis "kullanılamıyor" uyarısı günlükte görünür ve hız sınırı kapalı kalır. Not: aktarım şifrelemesi sonradan değişmez; değişirse örnek yeniden açılır (yalnız önbellek).
2. **Küme ve mesh: karar uygulandı (24.12.2026).** test ve canlı **GKE Standard + Istio ambient**; dev Autopilot ve mesh'siz kalır. Gerekçe: depo Istio ambient'e bağlı (`base/mesh.yaml`, `base/namespace.yaml`, `gatewayClassName: istio`; ADR-0009) ve Autopilot ayrıcalıklı istio-cni ile ztunnel'i çalıştırmaz. Uygulama kodu mTLS varsaymaz.
   - **Terraform:** `modules/gcp-gke` `autopilot = false` ile Standard küme, tek düğüm havuzu (`gke_node_zones`, `gke_node_machine_type`, `gke_node_min_count`, `gke_node_max_count`, `gke_node_disk_size_gb`, `gke_node_spot`), Calico ağ politikası ve kontrol düzleminden istiod webhook'una (15017) güvenlik duvarı kuralı kurar. GKE'nin kendi Gateway API kanalı kapalıdır; CRD'ler elle, sabit sürümle kurulur. Dataplane V2 seçilmedi: Istio, Cilium'da varsayılan red politikası ile ek ayar ister, Calico ise kind'da sınanan düzendir.
   - **Kubernetes:** `k8s/istio-gke` bileşeni (› 6.10) `overlays/test` ve `overlays/canli`'ya eklenir. Kubelet yoklamalarına (169.254.7.127) izin veren NetworkPolicy de oradadır.
   - **dev:** Istio kimlik politikaları ve ambient etiketi çıkar, NetworkPolicy'ler kalır; Gateway `gke-l7-global-external-managed`; `HealthCheckPolicy` ve yük dengeleyici aralıkları (35.191.0.0/16, 130.211.0.0/22). Servisler arası mTLS yoktur; `/internal` ayrımı HTTPRoute ve `INTERNAL_PROXY_TOKEN` ile sürer.
   - **Kurulumdan önce:** depo Istio 1.28.0'a sabittir (`kind-up.sh`); Istio bu sürümün desteğini 28.06.2026'da bitirdi. Desteklenen bir sürüme geçiş ayrı iştir (önce kind'da sınanır) ve test kümesinden önce yapılmalı. Gerçek GKE'de Istio ambient kurulumu denenmedi.
3. **Sırlar: çözüldü (elle köprü).** Tek liste ve `gcp-sirlar.sh` (› 5). External Secrets ya da GKE Secret Manager eklentisi canlıdan önce karar.
4. **Dev overlay'i: çözüldü.** `k8s/overlays/dev` eklendi; `gcp-dagit.sh` dev ortamında onu kullanır (test → `overlays/test`, canli → `overlays/canli`). İmaj yolu Terraform `image_prefix` (`<bölge>-docker.pkg.dev/<PROJE>/demleme-dev-<us|uk>`) ve `gcp-images` imaj adları (`.../demleme/<ad>:<sha>`); kova adları Terraform `objects_bucket` ve `S3_DIGEST_BUCKET` (`<PROJE>-<us|uk>-objects`, `-digest`). Kaynak: `--tf-cikti` ile `terraform output -json` dosyası, yoksa Terraform'un ad kuralı. Cloud SQL IP'si ve Redis adresi ConfigMap'te değil, Secret'taki adreslerde (`gcp-sirlar.sh`). Flux dev'de kurulmaz (itme modeli); Flux `overlays/test` içindir.
5. **Nesne deposu:** kova adları her ortamda `gcp-dagit.sh` ile dolar (test ve canlıda geçici sarmalayıcı overlay). `S3_ENDPOINT` boş kalır (dosya uçları kapalı) ta ki HMAC anahtarı hazır olana dek. **Sahip kararı:** HMAC anahtarının bağlanacağı hizmet hesabı (yeni bir uygulama hesabı, kovalarda `storage.objectAdmin`); sonra `s3-access-key`, `s3-secret-key` değerleri ve `gcp-dagit.sh --s3-endpoint https://storage.googleapis.com`. `S3_REGION` kova bölgesidir (GCS'nin SigV4 bölge değeri doğrulanacak).
   - **CORS:** kökenler ortam başına GitHub değişkenidir (› 4); Terraform yalnız `https://konak` biçimini kabul eder.
   - **`x-amz-checksum-sha256`:** GCS belgeleri bu başlığı desteklemez: XML API başlık listesinde yoktur, `x-goog-hash` yalnız MD5 ve CRC32C alır, `x-amz-*` başlıklarından yalnız `x-goog-*` karşılığı olanlar işlenir. Bu yüzden bulutta imzaya konmaz (`S3_CHECKSUM_HEADER=false`); boyut ve tür imzada kalır. Bütünlük kaybolmaz: depo özet vermezse API tamamlama adımında nesneyi okuyup SHA-256'yı karşılaştırır. Başlık CORS listesinde izinlidir (ayar açılırsa kova değişmez). **Doğrulanacak (gerçek kova):** imzalı `Content-Length` ile tarayıcıdan yükleme.
6. **KMS anahtar halkası adı:** halka adı `demleme-<env>-<us|uk>`; KMS halkası ve anahtarları silinemez. Eski kurulum aynı projede halka bırakmışsa apply "already exists" verir. Önce oku (değiştirmez): `gcloud kms keyrings list --location us-east4 --project <PROJE> --format='value(name)'`. `.../keyRings/demleme-dev-us` görünürse `GCP_KMS_KEY_RING_SUFFIX=-2` değişkenini ver (Terraform `kms_key_ring_suffix`; içe aktarma gerekmez). Not: anahtarlar açılır ama henüz hiçbir kaynak CMEK kullanmıyor (`kms_key_name` modüllere verilmiyor); 5 anahtar sürümü sürekli küçük ücret doğurur. **Sahip kararı:** CMEK'i bağlamak ya da anahtarları sonraya bırakmak.
7. **Kontrol düzlemine erişim:** `master_authorized_networks` boşsa kontrol düzlemi dışarıya kapalıdır: Cloud Shell'den `kubectl`, `gcp-sirlar.sh` ve `gcp-dagit.sh` çalışmaz. Sahip kendi IP'sini GitHub değişkeni `GCP_MASTER_AUTHORIZED_NETWORKS` ile verir: `[{"cidr_block":"<IP>/32","display_name":"yonetici"}]` (depoya IP yazılmaz). Cloud Shell IP'si oturuma göre değişir; her değişiklik yeni plan ve apply ister (küme yerinde güncellenir, yeniden açılmaz). GitHub makinelerinin IP'si sabit değil; küme dağıtımı bu yüzden iş akışında değil. İleride: GKE DNS tabanlı kontrol düzlemi ucu (IAM ile, IP listesi gerekmez; Terraform değişikliği, karar).
8. **Tek proje:** Terraform her ortamı ayrı projede varsayar; tek projede de çalışır (kaynak ve Secret Manager adları ortam önekli), ama ortamlar arası IAM ayrımı zayıflar. Kova adları ortam öneki taşımaz (`<PROJE>-<us|uk>-*`): aynı projede ikinci ortam aynı kovaları açmaya çalışır (test ve canlı ayrı projede olmalı ya da kova öneki eklenmeli).
9. **Plan sayısı:** 22.12.2026'daki ilk plan 51 kaynak gösterdi (6 Secret Manager kabı). Tek listeyle kap sayısı arttı; ağsız deneme planı (boş durum, sahte kimlik, 24.12.2026): dev 76, test 78, canlı 79 kaynak (32 Secret Manager kabı). Gerçek sayıyı `gcp-plan` verir.
10. **Kenar, TLS ve Cloudflare: hazır, sertifika bekliyor (24.12.2026).** `k8s/istio-gke` (test, canlı): Gateway yalnız HTTPS 443 dinler, port 80 kapalıdır; `kenar-istio` Servisi `externalTrafficPolicy: Local` ve yalnız Cloudflare IPv4 aralıkları (`loadBalancerSourceRanges`).
    - **Sahip:** Cloudflare › SSL/TLS › Origin Server'da sertifika üret (`*.<alan>` ve `<alan>`), değerleri Secret Manager'a koy: `gcloud secrets versions add demleme-<env>-<us|uk>-tls-crt --data-file=<sertifika.pem> --project <PROJE>` ve aynı biçimde `...-tls-key`; sonra `gcp-sirlar.sh --yes`. Dosyayı sonra sil; depoya koyma. SSL kipi "Full (strict)", "Always Use HTTPS" açık.
    - **Atlama sayısı (`TRUSTED_PROXY_HOPS`), resmî belgelerden:** Cloudflare `X-Forwarded-For`'a kendisine bağlanan adresi ekler; GKE dış uygulama yük dengeleyicisi iki girdi ekler (`<istemci>,<yük dengeleyici>`); Istio Gateway (Envoy) bağlanan adresi ekler; geçişli ağ yük dengeleyicisi HTTP'ye dokunmaz.

      | Ortam | Yol | Değer |
      |---|---|---|
      | yerel | Istio Gateway | 1 (kind'da sınandı) |
      | dev | GKE yük dengeleyicisi | 2 |
      | dev, vekil açılırsa | Cloudflare, GKE yük dengeleyicisi | 3 (kodda yok; Cloud Armor ile birlikte) |
      | test, canlı | Cloudflare, Istio Gateway | 2 |

      **Doğrulanacak (gerçek küme):** test ve canlı değeri; Istio'nun ürettiği Servis'in `Local` ve aralıkları aldığı (`kubectl -n demleme get svc kenar-istio -o yaml`); Cloudflare dışından 443'ün kapalı olduğu. Cloudflare Worker ya da ikinci bir vekil eklenirse sayı değişir.
    - **Kalan risk:** Cloudflare aralıkları bütün Cloudflare müşterilerinindir; başkası kendi hesabından bu IP'ye istek gönderip istemci IP'sini taklit edebilir. Kapatmak için Authenticated Origin Pulls (mTLS) gerekir; canlıdan önce değerlendir.
    - **Aralık listesi** `k8s/istio-gke/kenar-servis.yaml` içindedir; Cloudflare listeyi değiştirirse elle güncellenir.

## 7. Dağıtım hesabı ve dev için kesin sıra

### 7.1 En az roller (plan kaynaklarına göre)

**Seçenek 1 (önerilen): ayrı dağıtım hesabı `<DAGITIM_SA>` (ör. `gristora-dagitim@<PROJE>.iam.gserviceaccount.com`)**, yalnız `gcp-apply` işinde, yalnız `gcp-dev` ortamından bürünülür.

| Rol (proje düzeyi) | Hangi kaynaklar için |
|---|---|
| `roles/serviceusage.serviceUsageAdmin` | 13 `google_project_service` |
| `roles/compute.networkAdmin` | VPC, alt ağ, yönlendirici, NAT, PSA adres aralığı (dev'de güvenlik duvarı kuralı yok) |
| `roles/servicenetworking.networksAdmin` | `google_service_networking_connection` (Cloud SQL ve Redis özel erişimi) |
| `roles/compute.securityAdmin` (yalnız test, canlı) | Güvenlik duvarı kuralı (istiod webhook, 15017); `compute.networkAdmin` kural açamaz |
| `roles/container.clusterAdmin` | GKE kümesi ve düğüm havuzu (Kubernetes nesnelerine erişim vermez; `container.admin`'den dar) |
| `roles/iam.serviceAccountAdmin` | Düğüm hizmet hesabı (açma, okuma, silme) |
| `roles/iam.serviceAccountUser` | Kümeye düğüm hesabını bağlamak (`actAs`); hesap apply'da açıldığı için proje düzeyinde |
| `roles/resourcemanager.projectIamAdmin` **koşullu** | Düğüm hesabının 4 proje rolü (`google_project_iam_member`). Koşul yalnız şu rolleri verdirir: `logging.logWriter`, `monitoring.metricWriter`, `monitoring.viewer`, `stackdriver.resourceMetadata.writer`, `cloudsql.instanceUser` |
| `roles/cloudsql.admin` | Cloud SQL örneği ve veritabanı |
| `roles/redis.admin` | Memorystore örneği |
| `roles/artifactregistry.admin` | Depo ve depo düzeyi okuyucu/yazıcı üyelikleri |
| `roles/cloudkms.admin` | Anahtar halkası ve 5 anahtar (şifreleme/çözme yetkisi vermez) |
| `roles/secretmanager.admin` | Secret Manager kapları (daha dar hazır rol yok; değer okuma da içerir) |
| `roles/storage.admin` | 3 kova (sürümleme, saklama politikası); durum kovasının nesnelerini de kapsar |
| `roles/monitoring.alertPolicyEditor` | 4 uyarı politikası |
| `roles/monitoring.notificationChannelEditor` | E-posta bildirim kanalı |

Not: `serviceAccountAdmin` + koşulsuz `projectIamAdmin` birlikte proje sahibine yükselmeye yeter; koşul bu yolu kapatır ama `serviceAccountAdmin` hesaplar üzerinde IAM yazabilir. Bu yüzden hesap yalnız onaylı ortamdan bürünülür. İlk apply'da eksik izin hatası çıkarsa liste o izinle kesinleşir (doğrulanacak).

**Seçenek 2: tek hesap (`<AJAN_SA>`).** Aynı 15 rol (koşullu `projectIamAdmin` dahil) var olan hesaba verilir, `GCP_DEPLOY_SERVICE_ACCOUNT` boş kalır; `gcp-apply` uyarı yazar ve bu hesabı kullanır. Hesap ayrıca plan ve imaj için şunları tutar: `roles/viewer`, durum kovasında `roles/storage.objectAdmin`, `roles/artifactregistry.writer` (apply'dan sonra depo düzeyine iner). Risk: hesap depodaki her iş akışından (onaysız) bürünülebilir (`attribute.repository/oguzbay-del/brewery` bağı), yani altyapıyı değiştirme gücü onay kapısının dışında kalır. Gereksiz roller (› 3 tablosu) her iki seçenekte kaldırılmalı.

### 7.2 Cloud Shell komutları (Seçenek 1; sahip çalıştırır, otomatik betik değildir)

```bash
PROJECT_ID="<PROJE>"        # depoya gerçek değer yazılmaz (terraform/README.md)
PROJECT_NUMBER="<PROJE_NO>"
SA_ADI=gristora-dagitim
SA="${SA_ADI}@${PROJECT_ID}.iam.gserviceaccount.com"
DURUM_KOVASI="<GCP_TF_STATE_BUCKET değeri>"

# 0) Sağlayıcı koşulunu ve eşlemesini oku (değiştirmez). Koşul assertion.repository=='oguzbay-del/brewery'
#    içermeli; eşlemede attribute.environment=assertion.environment olmalı.
gcloud iam workload-identity-pools providers describe brewery --project="$PROJECT_ID" \
  --location=global --workload-identity-pool=github --format='yaml(attributeCondition,attributeMapping)'

# 1) Dağıtım hesabı
gcloud iam service-accounts create "$SA_ADI" --project="$PROJECT_ID" \
  --display-name="GRISTORA Terraform apply (gcp-apply)"

# 2) Koşulsuz proje rolleri
for ROL in roles/serviceusage.serviceUsageAdmin roles/compute.networkAdmin \
  roles/servicenetworking.networksAdmin roles/container.clusterAdmin roles/iam.serviceAccountAdmin \
  roles/iam.serviceAccountUser roles/cloudsql.admin roles/redis.admin roles/artifactregistry.admin \
  roles/cloudkms.admin roles/secretmanager.admin roles/storage.admin \
  roles/monitoring.alertPolicyEditor roles/monitoring.notificationChannelEditor; do
  gcloud projects add-iam-policy-binding "$PROJECT_ID" --member="serviceAccount:$SA" \
    --role="$ROL" --condition=None --quiet >/dev/null && echo "verildi: $ROL"
done

# 3) Proje IAM yönetimi, yalnız düğüm hesabının rolleri için (koşullu)
cat > /tmp/dugum-rolleri.yaml <<'KOSUL'
title: yalniz-dugum-rolleri
description: gcp-apply yalniz GKE dugum hesabi ve Cloud SQL IAM rollerini verebilir
expression: api.getAttribute('iam.googleapis.com/modifiedGrantsByRole', []).hasOnly(['roles/logging.logWriter', 'roles/monitoring.metricWriter', 'roles/monitoring.viewer', 'roles/stackdriver.resourceMetadata.writer', 'roles/cloudsql.instanceUser'])
KOSUL
gcloud projects add-iam-policy-binding "$PROJECT_ID" --member="serviceAccount:$SA" \
  --role=roles/resourcemanager.projectIamAdmin --condition-from-file=/tmp/dugum-rolleri.yaml --quiet >/dev/null

# 4) Durum kovası (storage.admin zaten kapsar; storage.admin sonradan kalkarsa bu kalır)
gcloud storage buckets add-iam-policy-binding "gs://$DURUM_KOVASI" \
  --member="serviceAccount:$SA" --role=roles/storage.objectAdmin >/dev/null

# 5) Yalnız GitHub ortamı gcp-dev'deki iş bu hesaba bürünebilir
gcloud iam service-accounts add-iam-policy-binding "$SA" --project="$PROJECT_ID" \
  --role=roles/iam.workloadIdentityUser \
  --member="principalSet://iam.googleapis.com/projects/${PROJECT_NUMBER}/locations/global/workloadIdentityPools/github/attribute.environment/gcp-dev"

echo "GitHub › Settings › Variables: GCP_DEPLOY_SERVICE_ACCOUNT=$SA"
```

Seçenek 2 için aynı 2. ve 3. adımlar `SA=<AJAN_SA>` ile çalışır; 1., 4. ve 5. adım atlanır.

### 7.3 Dev için kesin sıra

1. (Bitti) WIF havuzu `github`, sağlayıcı `brewery`; depo değişkenleri; ilk `gcp-plan` (main `24f1a48`).
2. Sahip: 7.2 komutları; GitHub ortamı `gcp-dev` (Required reviewers, yalnız `main`); `GCP_DEPLOY_SERVICE_ACCOUNT`.
3. Sahip (okur): `gcloud kms keyrings list --location us-east4 --project <PROJE> --format='value(name)'`. `demleme-dev-us` varsa `GCP_KMS_KEY_RING_SUFFIX=-2`.
4. Sahip: `GCP_MASTER_AUTHORIZED_NETWORKS` = Cloud Shell (ya da kendi) IP'si `/32` (› 6.7).
5. Bu değişiklik main'e girince `gcp-plan` (`env=dev`): beklenen yaklaşık 75 ekleme, 0 değişiklik, 0 silme; Redis `transit_encryption_mode = DISABLED`, kümede `gateway_api_config`.
6. `gcp-apply` (`env=dev`, `confirm=apply-dev`), `gcp-dev` onayı. İş sonunda `terraform output` yazar; çıktıyı `cikti.json` olarak kaydetmek için Cloud Shell'de `terraform output -json` ya da değerleri elle kullan.
7. `gcp-images` (`env=dev`): main SHA'sı için 6 imaj.
8. Secret Manager değerleri (› 5): en az `app-api-password`, `app-worker-password`, `migrate-db-password`, `internal-proxy-token`, `csrf-hmac-key`.
9. `altyapi/scripts/gcp-sirlar.sh --project <PROJE>` (kuru), sonra `--yes`: `app_migrate` kullanıcısı ve Secret'lar.
10. `altyapi/scripts/gcp-dagit.sh --tag <sha> --project <PROJE>` (kuru), sonra `--yes`: göç Job'ı ve 5 Deployment.
11. Duman testi (› 1, adım 9). Gateway IP'sinin hazır olması birkaç dakika sürer.
12. DNS ve TLS (Cloudflare) ayrı onayla.
