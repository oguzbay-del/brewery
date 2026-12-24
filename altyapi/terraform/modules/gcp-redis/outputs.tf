output "host" {
  description = "Redis özel IP adresi."
  value       = google_redis_instance.this.host
}

output "port" {
  description = "Redis bağlantı noktası."
  value       = google_redis_instance.this.port
}

output "auth_string" {
  description = "AUTH parolası; Secret Manager'a aktarılır, çıktı olarak yazdırılmaz."
  value       = google_redis_instance.this.auth_string
  sensitive   = true
}

output "server_ca_certs" {
  description = "TLS için sunucu CA sertifikaları: PEM demeti (döndürmede iki CA olur; sıra önemsiz). TLS kapalıysa boş. Açık anahtardır, sır değildir."
  value       = join("\n", [for ca in google_redis_instance.this.server_ca_certs : trimspace(ca.cert)])
}
