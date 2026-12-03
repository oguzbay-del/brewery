# Tek e-posta kanalı; adres değişkenden gelir ve depoda yazılı değildir.
resource "google_monitoring_notification_channel" "email" {
  project      = var.project_id
  display_name = "${var.name} uyarı e-postası"
  type         = "email"
  user_labels  = var.labels

  labels = {
    email_address = var.notification_email
  }
}

# Gerekçe: Cloud SQL CPU kullanımı 10 dakika boyunca %80'in üstündeyse bildir.
resource "google_monitoring_alert_policy" "sql_cpu" {
  project      = var.project_id
  display_name = "${var.name} Cloud SQL CPU > %80"
  combiner     = "OR"
  user_labels  = var.labels

  notification_channels = [google_monitoring_notification_channel.email.name]

  conditions {
    display_name = "CPU kullanımı 0,8 üstü, 10 dakika"

    condition_threshold {
      filter          = "metric.type=\"cloudsql.googleapis.com/database/cpu/utilization\" AND resource.type=\"cloudsql_database\" AND resource.labels.database_id=\"${var.project_id}:${var.sql_instance_name}\""
      comparison      = "COMPARISON_GT"
      threshold_value = 0.8
      duration        = "600s"

      aggregations {
        alignment_period   = "60s"
        per_series_aligner = "ALIGN_MEAN"
      }
    }
  }
}

# Gerekçe: disk dolarsa veritabanı yazamaz; %85'te erken uyar.
resource "google_monitoring_alert_policy" "sql_disk" {
  project      = var.project_id
  display_name = "${var.name} Cloud SQL disk > %85"
  combiner     = "OR"
  user_labels  = var.labels

  notification_channels = [google_monitoring_notification_channel.email.name]

  conditions {
    display_name = "Disk kullanımı 0,85 üstü"

    condition_threshold {
      filter          = "metric.type=\"cloudsql.googleapis.com/database/disk/utilization\" AND resource.type=\"cloudsql_database\" AND resource.labels.database_id=\"${var.project_id}:${var.sql_instance_name}\""
      comparison      = "COMPARISON_GT"
      threshold_value = 0.85
      duration        = "300s"

      aggregations {
        alignment_period   = "60s"
        per_series_aligner = "ALIGN_MEAN"
      }
    }
  }
}

resource "google_monitoring_alert_policy" "redis_memory" {
  project      = var.project_id
  display_name = "${var.name} Memorystore bellek > %80"
  combiner     = "OR"
  user_labels  = var.labels

  notification_channels = [google_monitoring_notification_channel.email.name]

  conditions {
    display_name = "Bellek kullanım oranı 0,8 üstü, 10 dakika"

    condition_threshold {
      filter          = "metric.type=\"redis.googleapis.com/stats/memory/usage_ratio\" AND resource.type=\"redis_instance\" AND resource.labels.instance_id = monitoring.regex.full_match(\".*/instances/${var.redis_instance_name}\")"
      comparison      = "COMPARISON_GT"
      threshold_value = 0.8
      duration        = "600s"

      aggregations {
        alignment_period   = "60s"
        per_series_aligner = "ALIGN_MEAN"
      }
    }
  }
}

# Gerekçe: restart_count sayaç gibi davranır; 10 dakikadaki artış ALIGN_DELTA ile ölçülür.
resource "google_monitoring_alert_policy" "gke_restarts" {
  project      = var.project_id
  display_name = "${var.name} GKE kapsayıcı yeniden başlatma"
  combiner     = "OR"
  user_labels  = var.labels

  notification_channels = [google_monitoring_notification_channel.email.name]

  conditions {
    display_name = "10 dakikada yeniden başlatma sayısı 3 üstü"

    condition_threshold {
      filter          = "metric.type=\"kubernetes.io/container/restart_count\" AND resource.type=\"k8s_container\" AND resource.labels.cluster_name=\"${var.gke_cluster_name}\" AND resource.labels.namespace_name != \"kube-system\""
      comparison      = "COMPARISON_GT"
      threshold_value = 3
      duration        = "0s"

      aggregations {
        alignment_period     = "600s"
        per_series_aligner   = "ALIGN_DELTA"
        cross_series_reducer = "REDUCE_SUM"
        group_by_fields      = ["resource.label.namespace_name", "resource.label.container_name"]
      }
    }
  }
}
