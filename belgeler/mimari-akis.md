# GRISTORA — Mimari akış

Bu şema, istemcilerden platform altyapısına kadar ana bileşenleri ve aralarındaki bağlantıları gösterir. Oklar çağrı veya veri akışının yönünü belirtir.

Üç durum ayrılır:

| Durum | Gösterim |
| --- | --- |
| Kodda mevcut | düz ok |
| Ortam ayarı, hesap ya da onay bekliyor | kesik ok |
| Canlı ortamda doğrulandı | kalın ok. Henüz yok: GCP'de `gcp-apply` ve `gcp-images` hiç çalışmadı |

```mermaid
flowchart TB
  subgraph clients["1 · İstemciler"]
    IOS["iPhone / iPad\nSwiftUI"]
    WEB["Web\nReact + TypeScript"]
    AGENT["Yapay zekâ istemcisi\nMCP sunucusu henüz yok"]
  end

  subgraph edge["2 · Kenar"]
    EDGE["Gateway\nyol yönlendirme"]
    PROXY["oauth2-proxy\n/internal destek paneli"]
  end

  subgraph app["3 · Uygulama servisleri"]
    API["API\nRust"]
    WORKER["Worker\nRust"]
    INGEST["Ingest\nRust"]
  end

  subgraph calc["4 · Hesap"]
    ENGINE["Calculation engine\nRust · gRPC"]
  end

  subgraph data["5 · Veri"]
    PG[("PostgreSQL\nkayıtlar ve outbox")]
    REDIS[("Redis")]
    NATS[("NATS JetStream")]
    OBJECTS[("S3 uyumlu nesne deposu")]
  end

  subgraph external["Dış servisler ve cihazlar"]
    APPLE["Apple sign-in"]
    GOOGLE["Google sign-in"]
    STORE["App Store"]
    APNS["APNs"]
    EMAIL["Email provider"]
    GITHUB["GitHub"]
    DEVICES["iSpindel · RAPT"]
    PADDLE["Paddle"]
  end

  subgraph platform["6 · Platform ve izleme"]
    OTEL["OpenTelemetry toplayıcı"]
    SENTRY["Sentry"]
    CLOUD["Kubernetes ve bulut altyapısı"]
  end

  IOS -->|HTTPS / API| EDGE
  WEB -->|HTTPS / API| EDGE
  AGENT -.->|OAuth| EDGE
  IOS -->|İmzalı URL ile dosya| OBJECTS
  WEB -->|İmzalı URL ile dosya| OBJECTS
  EDGE -->|Web içeriği| WEB
  EDGE -->|API ve OAuth istekleri| API
  EDGE -->|Webhook ve cihaz verisi| INGEST
  EDGE -->|/internal| PROXY
  PROXY -->|Doğrulanmış personel istekleri| API

  API -->|gRPC hesap| ENGINE
  API -->|SQL ve outbox| PG
  API -->|Önbellek ve hız sınırı| REDIS
  NATS -->|SSE olayları| API
  API -->|İmzalı URL üretir| OBJECTS
  INGEST -->|SQL ve outbox| PG
  INGEST -->|Cihaz hız sınırı| REDIS
  WORKER -->|SQL ve outbox okuma| PG
  WORKER <-->|Outbox aktarımı ve tüketim| NATS
  WORKER -->|Dosya işlemleri| OBJECTS

  API <-.->|Kimlik doğrulama| APPLE
  API <-.->|Kimlik doğrulama| GOOGLE
  WORKER -.->|Jeton iptali| APPLE
  STORE -.->|Abonelik bildirimleri| INGEST
  WORKER -.->|Push| APNS
  WORKER -.->|E-posta| EMAIL
  GITHUB -.->|Webhook| INGEST
  WORKER <-.->|Destek kaydı eşitleme| GITHUB
  DEVICES -->|Ölçüm ve webhook| INGEST
  API -.->|Ödeme ve portal| PADDLE
  PADDLE -.->|Ödeme webhook| INGEST

  API -.->|Yalnız iz| OTEL
  API -.->|E-posta| EMAIL
  API -.->|Hata| SENTRY
  WORKER -.->|Hata| SENTRY
  INGEST -.->|Hata| SENTRY
  platform -->|Üzerinde çalışır| CLOUD

  classDef ic fill:#f6f8fa,stroke:#57606a,color:#24292f;
  classDef dis fill:#fff8e1,stroke:#9a6700,color:#24292f;
  class IOS,WEB,AGENT,EDGE,PROXY,API,WORKER,INGEST,ENGINE,PG,REDIS,NATS,OBJECTS,OTEL,SENTRY,CLOUD ic;
  class APPLE,GOOGLE,STORE,APNS,EMAIL,GITHUB,DEVICES,PADDLE dis;
```

## Kısa açıklama

- **İstemciler:** iPhone ve iPad yerel SwiftUI uygulamasını, web ise React + TypeScript arayüzünü kullanır. İkisi de aynı API'ye bağlanır. Hesaplama istemcide çalışmaz.
- **Kenar:** Gateway yolları web, API, ingest ve oauth2-proxy'ye yönlendirir. Hız sınırı API ve ingest içindedir. TLS, WAF ve CDN ayarı henüz depoda yoktur.
- **Uygulama servisleri:** API iş kurallarını ve veri erişimini yürütür. Worker arka plan işlerini yapar. Ingest dış olayları ve cihaz verisini alır.
- **Hesap:** Rust hesap motoru ayrı bir iç servistir; yalnız API gRPC ile çağırır; veriye erişmez.
- **Olaylar:** API ve ingest olayı PostgreSQL outbox tablosuna yazar. Worker bunları NATS JetStream'e aktarır ve tüketir. API, SSE için NATS'tan okur. Ingest NATS'a bağlanmaz.
- **Dosyalar:** API kısa ömürlü imzalı bağlantı üretir ve yüklenen nesneyi denetler. İstemci dosyayı doğrudan nesne deposuna yükler ve oradan indirir; dosya API'den geçmez.
- **İzleme:** Bütün servisler JSON günlük yazar. İz (trace) yalnız API'den ve `OTEL_EXPORTER_OTLP_ENDPOINT` verilirse gider; metrik aktarımı yoktur. Sentry bütün sunucu imajlarında derlidir ve `SENTRY_DSN` verilirse çalışır; hesap motoruna DSN verilmez.

## Güvenlik sınırları

- **mTLS:** yerel ortamda servisler arası trafik Istio ambient ile şifrelenir (PeerAuthentication STRICT; T2.32, kind'de doğrulandı). Dev (GKE Autopilot) overlay'inde mesh yoktur; yalnız NetworkPolicy vardır.
- **Yetki politikaları:** hesap motoruna yalnız API bağlanır; API'ye yalnız Gateway ve oauth2-proxy; ingest ve oauth2-proxy'ye yalnız Gateway. Redis'e yalnız API ve ingest; PostgreSQL ve NATS'a yalnız ilgili servisler.
- **İstemci IP'si:** `X-Forwarded-For` sağdan sayılarak okunur (`TRUSTED_PROXY_HOPS`; Istio Gateway 1, GKE Gateway 2). İstemcinin kendi yazdığı girdiler kullanılmaz.
- **OAuth:** dışarıya yalnız tam yollar açıktır. `auth.` konağında `/authorize`, `/token`, `/revoke`, `/register`, `/.well-known/oauth-authorization-server`; `api.` konağında `/.well-known/oauth-protected-resource/{mcp,v1}`.
- **`/internal`:** yalnız oauth2-proxy üzerinden; Gateway'den doğrudan erişim 404 verir.

## Bekleyenler

| Konu | Ne bekliyor |
| --- | --- |
| Kenar TLS, WAF, CDN | Depo planı önde Cloudflare'dir (`altyapi/GCP-HAZIRLIK.md`); henüz ayar yok, Gateway yalnız HTTP (port 80) dinler. Cloudflare vekili açılınca istemci IP'si atlama sayısı değişir (adım 10) |
| `auth.` konak adı | Yalnız yerelde adlandırılır. dev, test ve canlıda yer tutucudur (`app.` gibi) |
| Test ve canlı mesh | Sahip kararı. Overlay'ler Istio ambient ister, Terraform kümesi Autopilot'tur (`altyapi/GCP-HAZIRLIK.md` › 6). Istio Gateway Servisi `externalTrafficPolicy: Local` ister; yoksa istemciler düğüm IP'sini paylaşabilir |
| Test ve canlı Redis TLS | Sunucunun redis paketi TLS'siz derlenir; bağımlılık özelliği ve Memorystore CA sertifikası gerekir |
| Bulutta web dosya yükleme | Kova CORS kökenleri boş. İzinli başlıklarda `x-amz-checksum-sha256` yok; GCS'nin bu başlığı kabulü doğrulanmadı |
| Paddle | Kod hazır. Anahtar, API adresi ve fiyat kimlikleri verilmezse ödeme uçları 503 döner |
| OAuth ve MCP | Yetkilendirme sunucusu hazır. Web onay ekranı (`/oauth/consent`) ve MCP sunucusu (M3, M4) yazılmadı |
| İzleme | İz toplayıcı kurulu değil; metrik aktarımı yok |

Son mimari kontrol: Claude, 2026-12-22. Görsel sayfa (2026-11-27 sürümü): https://claude.ai/artifact/HSF9nve4dGAKoGxYQ9Kaq3
