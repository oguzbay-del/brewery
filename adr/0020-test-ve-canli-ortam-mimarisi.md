# ADR-0020: Test ve canlı ortam mimarisi

**Durum:** Kabul edildi (otomatik kabul, sahibin 24.12.2026 "önerileni kullan" kuralı; geri alınabilir) · **Tarih:** 25 Aralık 2026 · **Uygulayan:** Claude · **İş:** mimari akış çapraz kontrolü (B03, B06)

## Bağlam

Depo Istio ambient'e bağlıdır (ADR-0009), Terraform ise GKE Autopilot kuruyordu; Autopilot'ta ztunnel çalışmaz. Test ve canlıda Redis TLS ister, sunucu TLS'siz derleniyordu. Kenarda TLS ve kova CORS ayarı yoktu.

## Karar

1. **Küme ve mesh:** test ve canlı GKE Standard + Istio ambient (Calico ağ politikası). Dev, Autopilot ve mesh'siz kalır. Elenen: Cloud Service Mesh (sağlayıcıya bağlar), yalnız NetworkPolicy (servisler arası mTLS kalmaz).
2. **Redis:** test ve canlıda TLS; sunucu Memorystore CA'sını `REDIS_CA_CERT` ya da `REDIS_CA_CERT_FILE` ile alır.
3. **Kenar:** önde Cloudflare vekili; kaynakta HTTPS (Cloudflare Origin CA sertifikası); yük dengeleyici yalnız Cloudflare aralıklarını kabul eder; `TRUSTED_PROXY_HOPS=2`.
4. **Kova:** CORS kökenleri ortam başına; GCS'de `x-amz-checksum-sha256` imzalanmaz (`S3_CHECKSUM_HEADER=false`), API nesnenin özetini `complete` adımında kendisi doğrular.
5. **Veritabanı:** Cloud SQL PostgreSQL 17 (göç 0277 sürüm 17 ister).

## Sonuçlar

- Bu kayıt yalnız koddur. `terraform apply`, DNS ve sertifika sahibin onayını bekler. Standard düğümler sürekli ücret doğurur.
- İlk test kümesinde doğrulanacaklar ve canlıdan önceki açık işler (Istio sürüm yükseltmesi, Authenticated Origin Pulls, gerçek konak adları): `altyapi/GCP-HAZIRLIK.md` › 6.
