# altyapi/terraform

Bulut altyapısı (ilk bulut Google Cloud). Terraform sürümü `.terraform-version` dosyasında sabit.

- `modules/gcp-*`: bulut bağımlı tek yer. Başka bulut için yalnız yeni `modules/aws-*` veya `modules/azure-*` yazılır.
- `envs/dev`, `envs/test`, `envs/canli`: modülleri çağıran kök yapılandırmalar. Her kök tek bölge kurar (`region` değişkeni: `us-east4` veya `europe-west2`); iki bölge için aynı kök ayrı tfvars ve ayrı durum öneki ile çalıştırılır.
- `envs/dns`: gristora.com için tek, bölgeden bağımsız DNS kökü. Durum öneki `terraform/dns/gristora-com`. Cloudflare yetkili DNS olarak kalır; bu Cloud DNS bölgesi devre dışıdır. Ürün sahibi onaylamadan `terraform apply` veya DNS delegasyonu yapma. Apex ve `www` bu modülün dışında kalır. E-posta sağlayıcısı seçilene kadar `mail_authentication` null kalır; gerçek sağlayıcı kayıtlarını Cloudflare'a ayrı onayla ekle.
- NATS Terraform'da değil, Kubernetes içindedir (`altyapi/k8s/`).
- Durum kovası: `backend "gcs" {}` kısmi yapılandırma; kova ve önek `terraform init -backend-config=...` ile verilir (`gcp-plan` iş akışı `GCP_TF_STATE_BUCKET` ve `terraform/<env>/<bölge>` öneki kullanır). Kova sahibin elle açtığı tek kaynaktır; sıra ve roller: `altyapi/GCP-HAZIRLIK.md`.
- Gerçek proje kimliği ve sırlar depoya girmez: `terraform.tfvars` gitignore'dadır, örnek `terraform.tfvars.example`'dır.

Kontrol (hesap gerekmez):

```
cd envs/dev && terraform init -backend=false && terraform validate
cd ../dns && terraform init -backend=false && terraform validate
terraform fmt -check -recursive   # altyapi/terraform altında
```

`.terraform.lock.hcl` dosyaları depoda kalır; sağlayıcı yükseltmesi ayrı iştir.
