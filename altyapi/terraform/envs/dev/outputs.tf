output "gke_cluster_name" {
  description = "GKE Autopilot küme adı."
  value       = module.gke.cluster_name
}

output "gke_workload_pool" {
  description = "Workload Identity havuzu."
  value       = module.gke.workload_pool
}

output "sql_connection_name" {
  description = "Cloud SQL bağlantı adı."
  value       = module.sql.connection_name
}

output "sql_private_ip" {
  description = "Cloud SQL özel IP."
  value       = module.sql.private_ip
}

output "redis_host" {
  description = "Redis özel IP."
  value       = module.redis.host
}

output "redis_port" {
  description = "Redis bağlantı noktası."
  value       = module.redis.port
}

output "redis_server_ca_certs" {
  description = "Redis TLS sunucu CA'ları (PEM demeti; TLS kapalıysa boş). gcp-sirlar.sh aynı değeri gcloud'dan okur ve REDIS_CA_CERT olarak yazar."
  value       = module.redis.server_ca_certs
}

output "objects_bucket" {
  description = "Nesne kovası."
  value       = module.storage.objects_bucket_name
}

output "audit_bucket" {
  description = "Denetim arşivi kovası."
  value       = module.storage.audit_bucket_name
}

output "image_prefix" {
  description = "Konteyner imajı öneki."
  value       = module.registry.image_prefix
}

output "kms_key_ids" {
  description = "KMS anahtarları."
  value       = module.secrets.key_ids
}

output "S3_DIGEST_BUCKET" {
  description = "Denetim zinciri özetleri için GCS kovasının adı."
  value       = module.storage.digest_bucket_name
}

output "secret_id_prefix" {
  description = "Secret Manager adlarının öneki (gcp-sirlar.sh aynı öneki kullanır)."
  value       = "${local.name}-"
}

output "kms_key_ring_id" {
  description = "KMS anahtar halkası."
  value       = module.secrets.key_ring_id
}
