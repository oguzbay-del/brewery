# gcp-monitoring

Cloud Monitoring uyarı politikaları ve bir e-posta bildirim kanalı.

## Politikalar

| Politika | Metrik | Eşik | Süre |
| --- | --- | --- | --- |
| Cloud SQL CPU | `cloudsql.googleapis.com/database/cpu/utilization` | > 0,8 | 10 dakika |
| Cloud SQL disk | `cloudsql.googleapis.com/database/disk/utilization` | > 0,85 | 5 dakika |
| Memorystore bellek | `redis.googleapis.com/stats/memory/usage_ratio` | > 0,8 | 10 dakika |
| GKE yeniden başlatma | `kubernetes.io/container/restart_count` (10 dakikadaki artış) | > 3 | 10 dakika penceresi |

## Girdiler

- `project_id`: Google Cloud proje kimliği.
- `name`: uyarı başlıklarındaki ortam adı.
- `notification_email`: uyarı adresi. Varsayılan yoktur; depoda yazılmaz.
- `sql_instance_name`, `redis_instance_name`, `gke_cluster_name`: izlenecek kaynak adları.
- `labels`: isteğe bağlı etiketler.

## Çıktılar

- `notification_channel_id`: bildirim kanalı adı.
- `alert_policy_ids`: dört uyarı politikasının adları.

## Notlar

- Tüm politikalar tek kanala bağlıdır.
- Gerekli API: `monitoring`.
- Adres `terraform.tfvars` içinde verilir; gerçek adresi depoya ekleme.
