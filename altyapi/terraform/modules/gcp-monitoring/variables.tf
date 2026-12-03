variable "project_id" {
  description = "Google Cloud proje kimliği."
  type        = string
}

variable "name" {
  description = "Uyarı başlıklarında görünen ortam adı."
  type        = string
}

variable "notification_email" {
  description = "Uyarıların gönderileceği e-posta adresi. Depoda yazılı olmaz; yalnız yerel tfvars veya CI değişkeninde verilir."
  type        = string
}

variable "sql_instance_name" {
  description = "İzlenecek Cloud SQL birincil örneğinin adı."
  type        = string
}

variable "redis_instance_name" {
  description = "İzlenecek Memorystore örneğinin adı."
  type        = string
}

variable "gke_cluster_name" {
  description = "İzlenecek GKE küme adı."
  type        = string
}

variable "labels" {
  description = "Bildirim kanalı ve uyarı politikası etiketleri."
  type        = map(string)
  default     = {}
}
