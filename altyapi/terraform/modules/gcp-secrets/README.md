# gcp-secrets

Cloud KMS anahtar halkası ve şifreleme anahtarları (90 günde bir döner, silinmeye karşı korumalı) ile Secret Manager sır kapları.

- Sır değerleri Terraform'a girmez: yalnız kap açılır, değer Secret Manager'a elle veya iş akışıyla eklenir.
- Sır listesi tek dosyadır: `altyapi/terraform/sirlar.json`; ad `<secret_id_prefix><id>` (kökler `demleme-<env>-<us|uk>-` verir).
- Sırlar seçilen tek bölgede çoğaltılır (veri yeri).
- Okuma yetkisi sır başına (`secret_accessors`), anahtar yetkisi anahtar başına (`key_users`) verilir; proje geneli rol yok.
- Anahtarlar şimdilik üretilir; hangi hizmetin CMEK kullanacağı (SQL, Storage, Redis, Registry) ayrı karardır.
- Kubernetes'e sır aktarımı şimdilik `altyapi/scripts/gcp-sirlar.sh` ile (elle, kuru çalıştırma varsayılan). External Secrets Operator ya da GKE Secret Manager eklentisi ayrı karardır.
- Anahtar halkası silinemez; aynı adla eski bir halka varsa kök `kms_key_ring_suffix` ile yeni ad verir.
- Gerekli API'ler: `cloudkms`, `secretmanager`.
