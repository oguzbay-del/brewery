# Google Cloud ilk dağıtım hazırlığı

Durum: taslak, ürün sahibinin onayını bekler (22.12.2026). Bu belge para harcayan hiçbir adımı başlatmaz; ücretli her adım sahibin onayıyla yapılır. Gerçek proje kimliği, hizmet hesabı e-postası ve sır değeri bu depoya yazılmaz (`terraform/README.md`); aşağıda `<PROJE>`, `<PROJE_NO>`, `<AJAN_SA>`, `<DAGITIM_SA>` yer tutucudur.

Tasarım (değişmedi): GKE Autopilot, Cloud SQL (PostgreSQL 16, özel IP), Memorystore Redis, Artifact Registry, Cloud Storage, Secret Manager ve KMS Terraform ile (`terraform/envs/<env>`); NATS, Istio ambient ve uygulama Kubernetes içinde (`k8s/`); önde Cloudflare. Bölge `us-east4` ya da `europe-west2`. İlk hedef en ucuz ortam: Terraform `dev` (ZONAL SQL, BASIC Redis 1 GB).

## 1. Dağıtım sırası

| # | Adım | Nasıl | Ücretli kaynak açar mı |
|---|---|---|---|
| 0 | WIF havuzu ve sağlayıcı (sahip) | Sahibin komutu; bkz. › 3 | Hayır |
| 1 | Durum kovası | `gcloud storage buckets create gs://<KOVA> --location=<bölge> --uniform-bucket-level-access --public-access-prevention` ve `gcloud storage buckets update gs://<KOVA> --versioning` (sahip) | Evet, çok küçük (depolama) |
| 2 | Depo ayarları | GitHub › Settings › Variables ve Secrets (› 4) | Hayır |
| 3 | Plan | `gcp-plan` iş akışı, `env=dev` (yalnız okur, plan artefaktı) | Hayır |
| 4 | Apply: ağ, kayıt defteri, GKE, SQL, Redis, KMS, sır kapları, kovalar, uyarılar | `gcp-apply` iş akışı, `confirm=apply-dev`, `gcp-dev` ortamında onaylayıcı onayı | Evet (› 2) |
| 5 | İmajlar | `gcp-images` iş akışı, `env=dev`; etiket = commit SHA | Evet, küçük (kayıt defteri depolaması) |
| 6 | Küme ön kurulumu (bir kez, sahip, Cloud Shell) | Gateway API CRD'leri v1.4.0, Istio 1.28.0 ambient (`k8s/README.md` › mTLS), Flux (`kubectl apply -k altyapi/k8s/flux/install`) | Evet (Gateway için yük dengeleyici ve dış IP) |
| 7 | Veritabanı kullanıcıları ve Secret'lar | Göç rolü (parolalı) `gcloud sql users create`; `demleme-dis-servisler`, `demleme-migrate`, `demleme-oauth2-proxy` Secret'ları `kubectl create secret` (› 5) | Hayır |
| 8 | Uygulama ve göç | `altyapi/scripts/gcp-dagit.sh --tag <sha> --project <PROJE> --yes` (overlay'i geçici kopyada doldurur, eski `migrate` Job'ını siler, uygular, göçü ve hazır olmayı bekler) | Evet (Autopilot pod ücreti) |
| 9 | Duman testi | `altyapi/scripts/gcp-durum.sh --project <PROJE>`; Gateway IP'sine `curl -H 'Host: api.<alan>' http://<IP>/healthz` | Hayır |
| 10 | DNS (Cloudflare) | `api.`, `app.` kayıtlarını Gateway IP'sine yönlendir; TLS Cloudflare'de. `terraform/envs/dns` (Cloud DNS) devre dışı kalır | Hayır (Cloudflare tarafı) |

Geri alma: `gcp-geri-al.sh --to <eski-sha>` ya da `--undo`. Riskli işten önce elle yedek: `gcp-yedek.sh create --yes`. Kullanıcı yokken maliyet: `gcp-stop-start.sh stop --yes`.

## 2. Ne ücret doğurur (tür olarak; fiyat yok)

Fiyatlar faturalama konsolundan doğrulanır; burada yalnız tür var.

- **Sürekli ücretli (durdurulamaz):** Memorystore (GB-saat), Cloud NAT (saat ve veri), Gateway yük dengeleyicisi ve dış IP, KMS anahtar sürümleri (5 anahtar), Secret Manager etkin sürümleri, Cloud SQL disk ve yedekleri, kovalar ve kayıt defteri depolaması, alt ağ akış günlükleri ve uygulama günlükleri (Logging alımı).
- **Çalışırken ücretli (durdurulabilir):** Cloud SQL işlemci ve bellek (`gcp-stop-start.sh stop`), Autopilot pod'larının istenen işlemci ve belleği (Deployment'lar 0'a çekilir; NATS kalır).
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
- `<DAGITIM_SA>` (yeni, ör. `gristora-dagitim`): yalnız `gcp-apply` işinde, `gcp-<env>` ortamının onaylayıcısı onaylayınca. Değişken: `GCP_DEPLOY_SERVICE_ACCOUNT`. Boşsa `gcp-apply` uyarı yazar ve `<AJAN_SA>`'yı kullanır (önerilmez).

### Aşama başına en az roller

| Aşama | Hesap | Gereken rol (kapsam) |
|---|---|---|
| Durum dosyası | ikisi | `roles/storage.objectAdmin` yalnız durum kovasında (kova düzeyi) |
| Plan | `<AJAN_SA>` | `roles/viewer` (proje). İlk plan (boş durum) bu rol olmadan da çalışır; apply'dan sonraki planlar kaynakları okur. Daha dar isteniyorsa servis başına viewer rolleri (doğrulanacak) |
| Apply | `<DAGITIM_SA>` | `roles/serviceusage.serviceUsageAdmin`, `roles/compute.networkAdmin`, `roles/servicenetworking.networksAdmin`, `roles/container.admin`, `roles/iam.serviceAccountAdmin`, `roles/iam.serviceAccountUser`, `roles/resourcemanager.projectIamAdmin`, `roles/cloudsql.admin`, `roles/redis.admin`, `roles/artifactregistry.admin`, `roles/cloudkms.admin`, `roles/secretmanager.admin`, `roles/storage.admin`, `roles/monitoring.editor` (doğrulanacak: ilk apply'da eksik izin hatası listeyi kesinleştirir) |
| İmaj | `<AJAN_SA>` | `roles/artifactregistry.writer` yalnız depo düzeyinde. Plan bu üyeliği Terraform'a verir (`registry_writer_members`); ilk apply'dan sonra proje düzeyi rol kaldırılabilir |
| Küme ön kurulumu (CRD, Istio, Flux) | sahip | Proje sahibi ya da `roles/container.admin` |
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
| eksik (apply, `<DAGITIM_SA>`'da) | `serviceusage.serviceUsageAdmin`, `compute.networkAdmin`, `servicenetworking.networksAdmin`, `container.admin`, `iam.serviceAccountAdmin`, `resourcemanager.projectIamAdmin`, `redis.admin`, `artifactregistry.admin`, `cloudkms.admin`, `secretmanager.admin`, `storage.admin`, `monitoring.editor` |

## 4. Depo ayarları (GitHub)

| Ad | Tür | Değer |
|---|---|---|
| `GCP_WIF_PROVIDER` | Variable | `projects/<PROJE_NO>/locations/global/workloadIdentityPools/github/providers/brewery` |
| `GCP_SERVICE_ACCOUNT` | Variable | `<AJAN_SA>` |
| `GCP_DEPLOY_SERVICE_ACCOUNT` | Variable | `<DAGITIM_SA>` (önerilen) |
| `GCP_PROJECT_ID` | Variable | `<PROJE>` |
| `GCP_REGION` | Variable | `us-east4` ya da `europe-west2` |
| `GCP_TF_STATE_BUCKET` | Variable | durum kovasının adı (`gs://` olmadan) |
| `GCP_MASTER_AUTHORIZED_NETWORKS` | Variable (isteğe bağlı) | Kontrol düzlemine erişecek ağlar, JSON: `[{"cidr_block":"<IP>/32","display_name":"yonetici"}]`. Boşsa `[]`: dışarıdan erişim kapalı (Cloud Shell'den de `kubectl` çalışmaz; bkz. › 6) |
| `GCP_REGISTRY` | Variable (isteğe bağlı) | Kayıt defteri yolunu ezer; boşsa `<bölge>-docker.pkg.dev/<PROJE>/demleme-<env>-<us\|uk>` |
| `GCP_NOTIFICATION_EMAIL` | Secret | Uyarı e-postası (Terraform `notification_email`) |
| Ortam `gcp-dev` (ve `gcp-test`, `gcp-canli`) | Environment | **Sahip açar**, "Required reviewers" ekler, dal kuralı: yalnız `main`. Kural yoksa `gcp-apply` durur |

## 5. Sırlar: nerede durur (değer yok)

Depo tasarımına göre uygulama sırları Kubernetes Secret'ı olarak `demleme` ad alanına dışarıdan verilir (`k8s/README.md` › Gizli bilgi); Terraform Secret Manager'da yalnız boş kap açar (`gcp-secrets`, değer Terraform dışında girilir).

- **Secret Manager kapları (Terraform `secret_ids`):** `api-session-signing-key`, `oidc-apple-client-secret`, `oidc-google-client-secret`, `email-provider-api-key`, `github-app-private-key`, `redis-auth`.
- **Kubernetes Secret'ları:**
  - `demleme-dis-servisler`: `DATABASE_URL` (`app_api`), `WORKER_DATABASE_URL` (`app_worker`), `REDIS_URL`, `S3_ACCESS_KEY`, `S3_SECRET_KEY`, `GITHUB_TOKEN` ya da `GITHUB_APP_ID` + `GITHUB_APP_INSTALLATION_ID`, `GITHUB_WEBHOOK_SECRET`, `INTERNAL_PROXY_TOKEN`, `BREW_PACKAGE_KEY`, `APNS_KEY_ID`, `APNS_TEAM_ID`; sunucunun okuduğu diğer anahtarlar da buradan girer (`envFrom`): `APPLE_PRIVATE_KEY`, `GOOGLE_CLIENT_SECRET`, `PADDLE_API_KEY`, `PADDLE_WEBHOOK_SECRET`, `SENTRY_DSN`, `SMTP_*` (tam liste doğrulanacak: `sunucu/crates/*/src` yapılandırması).
  - `demleme-migrate`: `MIGRATE_DATABASE_URL`, `APP_API_PASSWORD`, `APP_WORKER_PASSWORD`.
  - `demleme-oauth2-proxy`: `OAUTH2_PROXY_CLIENT_ID`, `OAUTH2_PROXY_CLIENT_SECRET`, `OAUTH2_PROXY_COOKIE_SECRET`, `OAUTH2_PROXY_EMAIL_DOMAINS`, `OAUTH2_PROXY_REDIRECT_URL`.
  - İsteğe bağlı: `demleme-github` (`GITHUB_APP_KEY`), `demleme-apns` (`APNS_KEY`).
- **GitHub:** yalnız `GCP_NOTIFICATION_EMAIL` (Secret). Bulut anahtarı yok (WIF).

## 6. Açık konular (dağıtımdan önce karar ya da iş)

1. **Redis TLS (engel):** Terraform Redis'i `transit_encryption_mode = SERVER_AUTHENTICATION` ile açar; sunucunun `redis` paketi TLS özelliği olmadan derlenir (`sunucu/Cargo.toml`: `tokio-comp`, `connection-manager`, `script`). `rediss://` adresi çalışmaz. Seçenek: paket özelliğine TLS eklemek (bağımlılık değişikliği, ayrı iş) ya da dev için şifrelemeyi kapatmak.
2. **Istio ambient ve Autopilot (doğrulanacak, olası engel):** istio-cni ve ztunnel ayrıcalıklı çalışır; GKE Autopilot ayrıcalıklı iş yüklerini yalnız izin listesindekilere açar. Seçenek: GKE Standard küme, Cloud Service Mesh ya da GKE'nin kendi ağ politikası (Dataplane V2) ile mesh'siz başlangıç.
3. **Sırların köprüsü:** Secret Manager kap listesi Kubernetes Secret anahtarlarıyla örtüşmüyor ve ikisi arasında köprü yok. Öneri: ilk dev dağıtımında Secret'lar elle (`kubectl create secret`); canlıdan önce External Secrets Operator ya da GKE Secret Manager eklentisi (yeni bileşen, karar).
4. **Overlay ve ortam eşleşmesi:** Kubernetes'te `dev` overlay'i yok (yalnız `test`, `canli`); `gcp-dagit.sh` dev ve test için `overlays/test` kullanır. Flux `overlays/test`'i Git'ten olduğu gibi uygular, ama depodaki overlay yer tutucu imaj taşır (CI bunu zorunlu tutar); Flux bu hâliyle çalışan imaj dağıtamaz. Seçenek: dağıtımı şimdilik `gcp-dagit.sh` ile itme modelinde yapmak (öneri) ya da etiketin yazıldığı ayrı bir dağıtım dosyası.
5. **Nesne deposu:** uygulama S3 API'si kullanır. GCS'nin S3 uyumlu XML ucu (`S3_ENDPOINT=https://storage.googleapis.com`) HMAC anahtarı ister (hizmet hesabına bağlı, sır). Taban ConfigMap'teki `S3_BUCKET=demleme-files` ve `S3_DIGEST_BUCKET=demleme-digests`, Terraform kova adlarıyla (`<PROJE>-<us|uk>-objects`, `-digest`) eşleşmiyor; overlay'de doldurulmalı.
6. **Veritabanı rolleri:** Terraform yalnız veritabanını ve IAM kullanıcılarını açar; göç Job'ı parolalı göç rolü ister (`MIGRATE_DATABASE_URL`). Göç rolü elle açılır; Cloud SQL `ssl_mode = ENCRYPTED_ONLY` olduğundan adreslerde `sslmode=require`.
7. **Kontrol düzlemine erişim:** küme özel düğümlü, kontrol düzlemi yalnız `master_authorized_networks` ağlarına açık. GitHub makinelerinin IP'si sabit değil; bu yüzden küme dağıtımı iş akışında değil. İleride: GKE DNS tabanlı kontrol düzlemi ucu (IAM ile, IP listesi gerekmez; Terraform değişikliği).
8. **Tek proje:** Terraform her ortamı ayrı projede varsayar; tek projede de çalışır (kaynak adları ortam önekli), ama ortamlar arası IAM ayrımı zayıflar.
9. **Önceki kurulumun izleri:** eski GCP kaynakları 5.12.2026'da silindi (`gelistirme/DURUM.md`). Aynı projede aynı adlar kullanılırsa KMS anahtar halkası (`demleme-dev-us`) ve anahtarları hâlâ durur (KMS silinemez); apply "already exists" hatası verir. Seçenek: mevcut halkayı ve anahtarları Terraform durumuna içe aktarmak ya da yeni `name_prefix`. Planın çıktısı bunu ilk apply'dan önce gösterir (anahtar halkası "create" görünür).
