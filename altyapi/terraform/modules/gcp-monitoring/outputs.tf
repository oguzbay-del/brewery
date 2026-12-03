output "notification_channel_id" {
  description = "E-posta bildirim kanalı kaynak adı."
  value       = google_monitoring_notification_channel.email.name
}

output "alert_policy_ids" {
  description = "Uyarı politikası kaynak adları."
  value = [
    google_monitoring_alert_policy.sql_cpu.name,
    google_monitoring_alert_policy.sql_disk.name,
    google_monitoring_alert_policy.redis_memory.name,
    google_monitoring_alert_policy.gke_restarts.name,
  ]
}
