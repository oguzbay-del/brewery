# gcp-redis

Memorystore for Redis: özel hizmet erişimiyle özel IP, AUTH ve aktarım şifrelemesi (`transit_encryption_mode`, varsayılan TLS açık).

- Canlı ve testte `STANDARD_HA`, geliştirmede `BASIC`.
- Dev kökü TLS'yi kapatır (`DISABLED`), test ve canlı açık tutar. TLS'de port 6378'dir ve örneğin kendi CA'sı vardır: `server_ca_certs` çıktısı (PEM demeti). Sunucuya `gcp-sirlar.sh` `REDIS_CA_CERT` olarak verir. Aktarım şifrelemesi sonradan değişmez: değer değişirse örnek yeniden açılır.
- `auth_string` duyarlı çıktıdır ve Terraform durumunda durur; durum dosyası şifreli GCS kovasında tutulmalı. Uygulamaya `altyapi/scripts/gcp-sirlar.sh` `REDIS_URL` olarak verir (`gcloud redis instances get-auth-string`).
- Kökte `depends_on = [module.network]` ile özel hizmet erişiminin hazır olması beklenir.
- Gerekli API: `redis`.
