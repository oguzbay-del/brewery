# altyapi/compose

Bütün sistemi yerelde tek komutla ayağa kaldırır: PostgreSQL, Redis, NATS, S3 uyumlu nesne deposu (SeaweedFS), dört Rust servisi ve sahte dış servisler. Gereken: Docker (Compose v2) ve `curl`.

## Komutlar (depo kökünden)

| Komut | Ne yapar |
|---|---|
| `make up` | İmajları derler, her şeyi başlatır, sağlık denetimleri geçene kadar bekler |
| `make smoke` | Her servisin sağlığını ve sahte servislerin yanıtını denetler; hata varsa 1 döner |
| `make ps` / `make logs` | Durum / günlük (`make logs S=api` tek servis) |
| `make down` | Durdurur ve kaldırır; veri hacimleri kalır (`make down ARGS=-v` hacimleri de siler) |
| `make test` / `make lint` | `cargo test --workspace` / `cargo fmt --check` ve `clippy -D warnings` |

Ortam değişkenlerinin hepsinin varsayılanı var; değiştirmek için `.env.example` dosyasını `.env` olarak kopyalayın (`.env` git'e girmez).

## Portlar (yalnız 127.0.0.1)

| Servis | Port | Not |
|---|---|---|
| api | 8080 | `GET /healthz` |
| worker | 8081 | `GET /healthz` |
| ingest | 8082 | `GET /healthz` |
| fake-oidc | 9000 | `GET /healthz`; sahte Apple ve Google sağlayıcısı: `/{apple\|google}/jwks`, `POST /{apple\|google}/mint` (belirteç üretir), `POST /{apple\|google}/rotate` (anahtarı değiştirir) |
| engine-service | 50051 | gRPC; sağlık için `grpc_health_probe` imajın içinde |
| PostgreSQL | 5432 | kullanıcı/veritabanı `demleme` (yalnız yerel örnek değer) |
| Redis | 6379 | |
| NATS | 4222, 8222 | JetStream açık; 8222 izleme (`/healthz`, `/jsz`) |
| objectstore (SeaweedFS) | 8333 | S3 API; kova `demleme-files` API açılışında oluşur; anahtar `demleme-yerel` (yalnız yerel örnek değer), kimlik `altyapi/compose/s3/s3.json`. Dosyalar API'den geçmez: imzalı adresler `S3_PUBLIC_ENDPOINT` (`127.0.0.1:8333`) ile verilir |
| Mailpit | 1025 (SMTP), 8025 (arayüz) | |
| github-mock | 8090 | WireMock |
| apns-mock | 8091 | WireMock |
| apple-mock | 8092 | WireMock; sahte Apple belirteç ve iptal uçları |

`migrate` tek seferlik bir servistir: PostgreSQL sağlıklı olunca `sunucu/migrations` göçlerini uygular ve çıkar (`make ps` içinde çıkmış görünür); api, worker ve ingest başarıyla bitmesini bekler. Göçü elle çalıştırmak: `make migrate`. Göç PostgreSQL'in kurucu kullanıcısıyla (`MIGRATE_DATABASE_URL`) çalışır; ardından `app_api` ve `app_worker` rollerine oturum açma ve parola verir (`APP_API_PASSWORD`, `APP_WORKER_PASSWORD`, yerel örnek değerler). api ve ingest `app_api` ile, worker `app_worker` ile bağlanır; ikisi de tablo sahibi değildir ve RLS altındadır (ADR-0007). Kurucu kullanıcı ile bağlanan testler (`make test`) rolü `SET ROLE` ile alır.

Servislere şu ortam değişkenleri verilir (şimdilik kullanılmayabilir): `DATABASE_URL` (uygulama rolü), `REDIS_URL`, `NATS_URL`, `ENGINE_URL`, `SMTP_HOST`/`SMTP_PORT`, `GITHUB_API_URL`, `APNS_URL`.

Paddle sandbox değerleri `api`, `worker` ve `ingest` servislerine `.env` dosyasından geçer: `PADDLE_API_KEY`, `PADDLE_API_BASE`, `PADDLE_PRICE_HOME`, `PADDLE_PRICE_BUSINESS`, `PADDLE_PRICE_MAP`, `PADDLE_WEBHOOK_SECRET`, `PADDLE_CLIENT_TOKEN`. Hepsi boşsa web checkout ve Paddle webhook `503` döner. Webhook sırrı ve en az bir fiyat birlikte verilmezse `ingest` açılmaz. `PADDLE_CLIENT_TOKEN` yoksa tarayıcı ödeme katmanını açamaz. `PADDLE_GRACE_DAYS` boş dize olamaz; verilmezse sunucu 16 gün kullanır. Paddle varsayılan ödeme bağlantısı uygulamanın HTTPS adresidir; Paddle bu adrese `_ptxn` ekler.

Bu tabloyu denetlemek: `python3 -I altyapi/compose/check_readme_ports.py`. Betik `compose.yaml` içindeki yayınlanan bağlantı noktalarını okur ve tabloda eksik olan varsa 1 döner.

## Sahte servisler

- **Mailpit:** giden e-postayı yakalar, gerçek posta göndermez. Arayüz http://127.0.0.1:8025.
- **github-mock (WireMock):** `POST /repos/{owner}/{repo}/issues` ve `POST /repos/{owner}/{repo}/issues/{n}/comments` her zaman 201 döner.
- **apns-mock (WireMock):** `POST /3/device/{token}` 200 döner (`apns-id` başlığıyla). Gerçek APNs HTTPS/HTTP2'dir; burada düz HTTP.
- **apple-mock (WireMock):** `POST /auth/token` ve `POST /auth/revoke` 200 döner. Apple giriş kodu değişimi ve hesap silmede belirteç iptali için kullanılır.
- Eşlemeler `mocks/github/mappings/`, `mocks/apns/mappings/` ve `mocks/apple/mappings/` altındadır; yeni uç için bir JSON dosyası eklemek yeter. İstekleri görmek: `http://127.0.0.1:8090/__admin/requests`; aynı yol her WireMock servisinin kendi portunda çalışır.

## Notlar

- Dockerfile `sunucu/Dockerfile`'dır (cargo-chef, tek dosya, `BIN` ile servis seçilir; çalışma imajı debian-slim, root olmayan kullanıcı). Bağımlılık katmanı dört servis için ortaktır, ilk derleme birkaç dakika sürer, sonrası önbellekten gelir.
- TLS'i araya giren bir proxy arkasındaysanız (kurumsal ağ, korumalı ortam): `make up BUILD_CA_FILE=/yol/ca-bundle.crt`. CA dosyası `altyapi/compose/.build-ca.pem` olarak kopyalanır (git dışı). `docker compose` komutunu `make` olmadan çalıştırırsanız bu dosyanın var olması gerekir (`touch altyapi/compose/.build-ca.pem`).
- Servis kodu değişince `make up` yeniden derler. Port çakışırsa `.env` içinde portu değiştirin.
