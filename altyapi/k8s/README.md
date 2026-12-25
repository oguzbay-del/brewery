# altyapi/k8s

Kubernetes tanımları (Kustomize; Helm yok). İş: T0.7.

| Yol | İçerik |
|---|---|
| `base/` | api, engine-service, worker, ingest (Deployment + Service), `migrate` (veritabanı göç Job'ı), NATS JetStream (StatefulSet), ConfigMap, NetworkPolicy, `mesh.yaml` (ServiceAccount, PeerAuthentication, AuthorizationPolicy), `oauth2-proxy` (destek paneli), Gateway API `Gateway` ve `HTTPRoute` (`gateway.yaml`) |
| `overlays/yerel/` | base + PostgreSQL ve Redis (küme içinde, tek kopya), yerel imaj etiketi `dev`, yalnız yerel örnek Secret |
| `overlays/test/`, `overlays/canli/` | base + `istio-gke/` + kopya sayısı ve kaynaklar; PostgreSQL ve Redis YOK (Cloud SQL, Memorystore) |
| `istio-gke/` | Kustomize bileşeni (test, canlı): GKE Standard + Istio ambient, HTTPS 443 kenar (`demleme-kenar-tls` Secret'ı), yalnız Cloudflare aralıkları, `externalTrafficPolicy: Local`, `TRUSTED_PROXY_HOPS=2`, kubelet yoklama izni (`altyapi/GCP-HAZIRLIK.md` › 6.10) |
| `overlays/dev/` | GKE Autopilot dev (Terraform `envs/dev`): Istio ambient YOK (Autopilot istio-cni ve ztunnel'i çalıştırmaz); Istio kimlik politikaları çıkarılır, NetworkPolicy kalır; Gateway `gke-l7-global-external-managed` ve `HealthCheckPolicy`. İmaj yolu, etiket ve kova adları `altyapi/scripts/gcp-dagit.sh` ile geçici kopyada dolar; Secret'lar `gcp-sirlar.sh` ile (`altyapi/GCP-HAZIRLIK.md`) |
| `kind/` | yerel küme yapılandırması |

## Komutlar (depo kökünden)

| Komut | Ne yapar |
|---|---|
| `make kind-up` | Küme kurar, Calico, Istio ambient ve imajları yükler, `overlays/yerel` uygular, hazır olmayı bekler |
| `make kind-test` | Podlar Ready, `/healthz` 200, engine-service gRPC SERVING, ağ politikası ve mTLS denetimi |
| `make kind-down` | Kümeyi siler |

Gereken: Docker, `kind`, `kubectl` (PATH'te). TLS proxy arkasında: `make kind-up BUILD_CA_FILE=/yol/ca.crt`. Derlemeyi atlamak: `SKIP_BUILD=1`.
Doğrulama: `kubectl kustomize altyapi/k8s/overlays/<ad>` ve `kubectl apply --dry-run=client -k ...` (ikincisi çalışan bir küme ister).

## Kararlar

- **Ağ:** ad alanında girişler varsayılan kapalı. engine-service'e yalnız api erişir; api ve ingest dışarıdan gelen trafiği alır; NATS yalnız api, worker ve ingest'e açık; yerel PostgreSQL bu üç servise ve migrate Job'ına açık; yerel Redis yalnız api'ye açık; nesne deposunun S3 portu yalnız api ve worker'a açık. Çıkış kısıtlanmaz.
- **CNI:** kind'ın varsayılan CNI'si (kindnet) NetworkPolicy için nftables ister; bazı çekirdeklerde çalışmaz. Bu yüzden kind-up Calico (iptables) kurar; manifest sürüme ve sağlama toplamına sabit, imajlar quay.io'dan.
- **Güvenlik:** root olmayan kullanıcı, salt okunur kök dosya sistemi, bütün yetenekler kapalı, `seccomp: RuntimeDefault`, ad alanında Pod Security `restricted`.
- **Göç:** `base/migrate.yaml` tek seferlik Job; `migrate` imajı `sunucu/migrations`'ı uygular, göç rolünün adresini (`MIGRATE_DATABASE_URL`) ve `app_api`/`app_worker` parolalarını `demleme-migrate` Secret'ından alır, göçten sonra bu iki role oturum açma hakkı ve parolayı verir. `make kind-up` Job'ın bitmesini bekler; servislerin göçten sonra başlaması henüz zorlanmıyor (servisler veritabanı kullanmıyor; T2.10'da eklenir). Job şablonu değişmez olduğundan imaj etiketi değişen canlı dağıtımda önce eski Job silinir (`ttlSecondsAfterFinished` 1 saat sonra kendisi siler).
- **Gizli bilgi:** test ve canlıda `demleme` ad alanında `demleme-dis-servisler` Secret'ı (`DATABASE_URL` = `app_api`, `WORKER_DATABASE_URL` = `app_worker`, `REDIS_URL`) ve `demleme-migrate` Secret'ı (`MIGRATE_DATABASE_URL`, `APP_API_PASSWORD`, `APP_WORKER_PASSWORD`) dışarıdan sağlanır; depoda değer yoktur. Yerelde aynı ad compose'daki örnek değerlerle üretilir.
- **Servis ayarları (T2.32b):** düz değerler `demleme-config` ConfigMap'inden gelir. Test/canlı ortamlarında `S3_ENDPOINT`, `S3_PUBLIC_ENDPOINT`, `GITHUB_REPO`, `GITHUB_API_URL`, `GITHUB_BOT_LOGIN`, `APNS_URL`, `APNS_TOPIC`, `INGEST_PUBLIC_URL` ortam değerleriyle doldurulur. `demleme-dis-servisler` Secret'ı ayrıca `S3_ACCESS_KEY`, `S3_SECRET_KEY`, `GITHUB_TOKEN` (veya `GITHUB_APP_ID` ve `GITHUB_APP_INSTALLATION_ID`), `GITHUB_WEBHOOK_SECRET`, `INTERNAL_PROXY_TOKEN`, `BREW_PACKAGE_KEY`, `APNS_KEY_ID` ve `APNS_TEAM_ID` anahtarlarını sağlar. GitHub App özel anahtarı `demleme-github` Secret'ında `GITHUB_APP_KEY`, APNs özel anahtarı `demleme-apns` Secret'ında `APNS_KEY` adıyla tutulur; ikisi de worker'a isteğe bağlı salt okunur volume olarak bağlanır. İsteğe bağlı anahtar Secret'ları yoksa worker başlar; ilgili entegrasyon devre dışı kalır. Gerçek değerler depoya yazılmaz. Yerel overlay yalnız sahte/örnek değerler kullanır.

- **Kenar ve /internal (T2.32d):** giriş Gateway API ile tanımlanır (açık standart; ingress-nginx Mart 2026'da emekli oldu, kullanılmaz). `base/gateway.yaml`: `Gateway/kenar` (`gatewayClassName: istio`, ADR-0009) iki dinleyici açar. `genel` HTTPRoute'u `/v1` yollarını (`/v1/webhooks`, `/v1/ingest` ingest'e, gerisi api'ye) `/mcp` (MCP sunucusu, ADR-0015) ve `/.well-known/oauth-protected-resource/{mcp,v1}` tam yollarını sunar; `yetki` HTTPRoute'u `auth.` konağında yalnız OAuth uçlarını api'ye verir (ADR-0015); `/internal` için kural yoktur, bu yüzden 404 döner. `uygulama` HTTPRoute'u (T3.1) web uygulaması konak adından (`app.`) yalnız `/v1` yollarını api'ye verir; web ile giriş geri çağrıları ve `__Host-` çerezleri bu konakta çalışır, `/internal`, `/v1/ingest` ve `/v1/webhooks` burada sunulmaz; `api.` konağı `genel` rotasında kalır. `dahili` HTTPRoute'u ayrı konak adından yalnız `/internal/v1` ve `/oauth2` yollarını `oauth2-proxy`'ye verir (pinli imaj `v7.12.0`). Vekil api'ye `X-Auth-Request-Email` (oturum e-postası) ve `X-Internal-Proxy-Token` (`INTERNAL_PROXY_TOKEN`) ekler, istemcinin aynı adlı başlıklarını siler; adlar `sunucu/crates/api/src/internal.rs` ile aynıdır. `demleme-oauth2-proxy` Secret'ı (test/canlıda dışarıdan, depoda değer yok) şu anahtarları sağlar: `OAUTH2_PROXY_CLIENT_ID`, `OAUTH2_PROXY_CLIENT_SECRET`, `OAUTH2_PROXY_COOKIE_SECRET`, `OAUTH2_PROXY_EMAIL_DOMAINS`, `OAUTH2_PROXY_REDIRECT_URL`. Sağlayıcı varsayılanı Google OIDC. Ağ politikaları: `oauth2-proxy-giris` yalnız Gateway podlarından (`gateway.networking.k8s.io/gateway-name: kenar`) :4180 kabul eder; `kenar-giris` Gateway podlarına :80 açar. Test/canlı overlay'lerinde `dahili` dinleyici ve HTTPRoute konak adı gerçek değerle değiştirilir (to be verified). Yerelde `kind-up` Gateway API standart CRD'lerini (v1.4.0) ve Istio'yu (1.28.0, profil `ambient`, `istioctl` ve manifest sağlama toplamıyla sabit) kurar; ambient profilini kurar (aşağıda mTLS). Istio her Gateway için `kenar-istio` Deployment ve Servisini üretir; yerelde Servis ClusterIP'dir. `oauth2-proxy` gerçek OIDC yerine `--skip-auth-route=^/internal/` ve sabit sahte e-posta kullanır (`overlays/yerel/oauth2-proxy-yerel.yaml`). `kind-test` herkese açık dinleyicide `/internal/v1/...` için 404, dahili konakta 403 denetler (`kenar-istio` Servisine port-forward).
- **Servisler arası mTLS (T2.32e, ADR-0009 madde 10):** Istio ambient (istiod, istio-cni, ztunnel; 1.28.0, `kind-up.sh` kurar). `base/namespace.yaml` ad alanına `istio.io/dataplane-mode: ambient` koyar; ztunnel podların trafiğini HBONE (mTLS, TCP 15008) ile sarar, uygulama kodu ve imajlar değişmez. Kimlik SPIFFE biçimindedir (`spiffe://cluster.local/ns/demleme/sa/<ad>`); her iş yükünün kendi ServiceAccount'u vardır (`base/mesh.yaml`; yerelde `postgres`, `redis`, `objectstore`, `mailpit`, `github-mock`, `apns-mock` overlay'dedir). `PeerAuthentication/varsayilan` STRICT: mesh dışı düz metin istek ztunnel'de reddedilir. `AuthorizationPolicy`: `engine-service` yalnız `api` kimliğini kabul eder; `api:8080` yalnız Gateway (`kenar-istio`) ve `oauth2-proxy` kimliklerini; `ingest` ve `oauth2-proxy` yalnız Gateway kimliğini. NetworkPolicy ikinci katmandır ve aynen kalır; her kabul kuralına HBONE portu 15008 eklendi (ambient'te hedef pod'a gelen trafik 15008'e gider; kaynak seçici aynı kalır). Gateway podu mesh dışıdır (Istio ona ambient yönlendirmesini kapatır), Servis'e düz metin kabul eder ve arka uçlara kendi kimliğiyle HBONE açar.
  - **Sınır:** ztunnel yalnız L4 kural uygular. api'nin `/internal/v1` yolu ile herkese açık `/v1` yolu aynı porttadır; "`/internal` yalnız oauth2-proxy" kuralı yol düzeyinde (L7) olur ve waypoint gerektirir. Waypoint eklenmedi: yol ayrımı, Gateway `genel` HTTPRoute'unda `/internal` kuralı olmaması ve `INTERNAL_PROXY_TOKEN` ile sürer (api:8080 yalnız iki kimliğe açıktır). Waypoint ve L7 yol kuralı ayrı iş (to be verified).
  - **kind-test:** mesh dışı bir pod (ayrı ad alanı) düz metinle `api:8080` ve `engine-service:50051` adreslerine gider ve reddedilir (kontrol: aynı pod Gateway'in :80 portuna ulaşır). `worker`, `ingest` ve `oauth2-proxy` kimlikleri `engine-service`'e, `worker` ve `ingest` kimlikleri `api:8080`'e erişemez; `api` -> `engine-service` ve kenar üzerinden `api` ile `/internal` akışı çalışır. Ambient'te istemci `connect()` her zaman başarılı olur; bu yüzden deneme sunucuya veri gönderip yanıtın ilk baytını bekler.
  - **kindnet:** Istio ambient (istio-cni + ztunnel) kind'ın varsayılan CNI'si kindnet ile çalışır; ayrı denemede (kindnet, `PeerAuthentication` STRICT) mesh içi istemci yanıt aldı, mesh dışı istemcinin düz metin isteği sıfırlandı (to be verified: tek ana makine ve çekirdek). Yine de kind-up Calico kurar: NetworkPolicy (ikinci katman) kindnet'te nftables ister ve bazı çekirdeklerde çalışmaz (CNI kararı). IPv6 çekirdek desteği olmayan ana makinelerde ztunnel IPv6 dinleyicisi açamaz ve istio-cni `::/0` rotası ekleyemez; kind-up bu yüzden `values.ztunnel.env.IPV6_ENABLED=false` ve `values.cni.ambient.ipv6=false` verir (kind yalnız IPv4). Ambient profili imajların `-distroless` türünü kullanır.
  - **Canlı (GKE, EKS, AKS; to be verified):** aynı `base/mesh.yaml` kullanılır. Istio'yu ortamdaki araçla kur (`istioctl install --set profile=ambient` ya da Helm: `base`, `istiod`, `cni`, `ztunnel`), sürümü 1.28.0'a sabitle ve `istio-system` ad alanında Pod Security `privileged` ver (istio-cni ve ztunnel ayrıcalıklıdır). GKE'de `istio-cni` için `global.platform=gke` ve `resourcequota` gerekir (kube-system kotası). Sertifika kökü `istiod`'dur; üretimde kendi CA'nı bağla (`cacerts` Secret'ı ya da cert-manager istio-csr) ve kök anahtarı depoya yazma. `overlays/canli/` bulut hesabı isteyen Istio değeri taşımaz. Gateway Servisi'ne düz metin istek gelir; TLS sonlandırması test ve canlıda Gateway'dedir (`istio-gke/`), dev'de yoktur.
- **İmajlar:** test ve canlıda `KAYIT-DEFTERI` ve `SURUM` yer tutucudur; CI `kustomize edit set image` ile doldurur (kayıt defteri doğrulanacak).

## GitOps ve kanarya (ADR-0019, #1061; yalnız test)

- `flux/install/`: Flux v2.10.1, yalnız source-controller ve kustomize-controller (uzak taban GitHub'dan; ilk kurulum `kubectl apply -k altyapi/k8s/flux/install`).
- `flux/test/sync.yaml`: `GitRepository` ve Flux `Kustomization`; `overlays/test`'i Git'ten uygular (`prune: true`). `overlays/canli`'ya bakan kaynak yoktur.
- `kanarya/` (Component) ve `overlays/test-kanarya/`: `api-kanarya` Deployment ve Service, `genel` ile `uygulama` HTTPRoute'unda ağırlıklı `backendRefs` (varsayılan 100/0). Ağırlık `kanarya/agirlik-*.yaml` içinde bir commit ile değişir; otomatik terfi yoktur. Flux'u bu overlay'e geçirmek `sync.yaml` içindeki `path` commit'idir.
- `imaj-yer-tutucu-denetle.sh <overlay>`: çıktıda `KAYIT-DEFTERI`, `:SURUM` veya `BUNDLE-KIMLIGI` varsa 1 döner. CI (`altyapi.yml`) depodaki overlay'lerde başarısızlığı, doldurulmuş kopyada başarıyı sınar.

## Veri servislerine mesh erişimi (T2.32g)

| AuthorizationPolicy | Hedef port | İzin verilen ServiceAccount |
|---|---|---|
| `postgres-yalniz-uygulama` | PostgreSQL TCP 5432 | `api`, `worker`, `ingest`, `migrate` |
| `redis-yalniz-api-ingest` | Redis TCP 6379 | `api`, `ingest` |
| `nats-yalniz-uygulama` | NATS TCP 4222 | `api`, `worker`, `ingest` |

`make kind-test`, `api` kimliğinin üç veri servisine ulaşabildiğini ve `engine-service` kimliğinin üçünde de reddedildiğini denetler.

## Bilinen sınırlar

- NATS her ortamda tek kopya; üç düğümlü kümeleme ayrı iş (doğrulanacak). Test ve canlı overlay'leri kümede denenmedi, yalnız `kustomize` ve `dry-run` ile doğrulandı.
- kind yapılandırmasında iki ortam yaması var: cgroup v1 ana makine için `failCgroupV1: false`, CAP_SYS_RESOURCE'suz Docker için containerd `restrict_oom_score_adj` (açıklamaları `kind/kind.yaml` içinde).
- `kind load docker-image` Docker'ın containerd imaj deposunda başarısız olabildiğinden imajlar `docker save --platform` ile yüklenir.
