# gcp-gke

GKE kümesi (`autopilot`: dev `true`; test ve canlı `false`, yani Standard + Istio ambient): özel düğümler, yetkili ağlarla kısıtlı kontrol düzlemi, Workload Identity, sürüm kanalı.

- Düğümler varsayılan Compute hesabı yerine en az yetkili ayrı hizmet hesabıyla çalışır (günlük ve ölçüm yazma rolleri; her biri `main.tf` içinde gerekçeli).
- Standard: tek düğüm havuzu (`node_*`; sayılar bölge (zone) başına), Calico ağ politikası, Workload Identity (`GKE_METADATA`) ve kontrol düzleminden istiod webhook'una (15017) güvenlik duvarı kuralı. `autopilot` sonradan değişmez.
- `master_authorized_networks` zorunlu girdidir; boş liste dış erişimi kapatır.
- Pod'lar için Google API erişimi Workload Identity ile verilir; hizmet hesabı bağlamaları uygulama katmanında (k8s) yapılır.
- NATS, Redis istemcileri, hesap motoru gibi iş yükleri bu modülde değil `altyapi/k8s/` altındadır.
- Gerekli API: `container`.
