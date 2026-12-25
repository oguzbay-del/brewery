variable "project_id" {
  description = "Bu ortamın Google Cloud proje kimliği (örnek dosyada yer tutucu)."
  type        = string
}

variable "region" {
  description = "Dağıtım bölgesi. ABD çalışma alanları us-east4, İngiltere çalışma alanları europe-west2; her bölge ayrı durum ve ayrı tfvars ile kurulur."
  type        = string

  validation {
    condition     = contains(["us-east4", "europe-west2"], var.region)
    error_message = "region us-east4 veya europe-west2 olmalı."
  }
}

variable "name_prefix" {
  description = "Kaynak adı öneki."
  type        = string
  default     = "demleme"
}

variable "subnet_cidr" {
  description = "Düğüm alt ağı aralığı."
  type        = string
  default     = "10.30.0.0/20"
}

variable "pods_cidr" {
  description = "GKE Pod aralığı."
  type        = string
  default     = "10.31.0.0/16"
}

variable "services_cidr" {
  description = "GKE Service aralığı."
  type        = string
  default     = "10.32.0.0/20"
}

variable "master_authorized_networks" {
  description = "Kubernetes kontrol düzlemine erişebilecek CIDR'ler (CI ve yönetici ağı)."
  type = list(object({
    cidr_block   = string
    display_name = string
  }))
}

variable "gke_release_channel" {
  description = "GKE sürüm kanalı."
  type        = string
  default     = "STABLE"
}

variable "gke_node_zones" {
  description = "Düğüm bölgelerinin (zone) harfleri; düğüm sayıları bölge başınadır."
  type        = list(string)
  default     = ["a", "b"]
}

variable "gke_node_machine_type" {
  description = "Düğüm makine türü."
  type        = string
  default     = "e2-standard-4"
}

variable "gke_node_min_count" {
  description = "Bölge (zone) başına en az düğüm."
  type        = number
  default     = 1
}

variable "gke_node_max_count" {
  description = "Bölge (zone) başına en çok düğüm (maliyet tavanı)."
  type        = number
  default     = 3
}

variable "gke_node_disk_size_gb" {
  description = "Düğüm önyükleme diski (GB)."
  type        = number
  default     = 50
}

variable "gke_node_spot" {
  description = "Spot düğümler (ucuz, her an kapanabilir)."
  type        = bool
  default     = false
}

variable "deletion_protection" {
  description = "Küme ve veritabanı için silme koruması."
  type        = bool
  default     = true
}

variable "sql_tier" {
  description = "Cloud SQL makine sınıfı."
  type        = string
  default     = "db-custom-4-15360"
}

variable "sql_availability_type" {
  description = "Cloud SQL erişilebilirlik türü (REGIONAL yüksek erişilebilir)."
  type        = string
  default     = "REGIONAL"
}

variable "sql_disk_size_gb" {
  description = "Cloud SQL başlangıç disk boyutu (GB)."
  type        = number
  default     = 100
}

variable "sql_read_replica_count" {
  description = "Cloud SQL okuma kopyası sayısı."
  type        = number
  default     = 1
}

variable "sql_iam_service_accounts" {
  description = "Veritabanına IAM ile bağlanacak iş yükü hizmet hesapları (e-posta)."
  type        = list(string)
  default     = []
}

variable "redis_tier" {
  description = "Memorystore katmanı."
  type        = string
  default     = "STANDARD_HA"
}

variable "redis_memory_size_gb" {
  description = "Memorystore bellek boyutu (GB)."
  type        = number
  default     = 5
}

variable "redis_transit_encryption_mode" {
  description = "Memorystore aktarım şifrelemesi (TLS). Sunucu rediss:// ve örneğin CA'sıyla bağlanır (REDIS_CA_CERT; gcp-sirlar.sh yazar)."
  type        = string
  default     = "SERVER_AUTHENTICATION"
}

variable "notification_email" {
  description = "Uyarı e-posta adresi. Yalnız yerel tfvars veya CI değişkeninde verilir; depoda yazılmaz."
  type        = string
}

variable "storage_cors_origins" {
  description = "İmzalı bağlantıyla yükleme yapacak web kökenleri."
  type        = list(string)
  default     = []
}

variable "storage_force_destroy" {
  description = "Dolu nesne kovasının silinmesine izin ver."
  type        = bool
  default     = false
}

variable "audit_retention_days" {
  description = "Denetim arşivi saklama süresi (gün). Canlı değeri hukuki süreye göre [doğrulanacak]."
  type        = number
  default     = 2555
}

variable "audit_retention_locked" {
  description = "Saklama politikasını kalıcı kilitle (WORM, geri alınamaz)."
  type        = bool
  default     = false
}

variable "registry_writer_members" {
  description = "İmaj gönderebilecek üyeler (CI hizmet hesabı), IAM biçiminde."
  type        = list(string)
  default     = []
}

variable "digest_retention_locked" {
  description = "Denetim zinciri özetleri kovasının saklama politikasını kalıcı kilitle (WORM, geri alınamaz). Sahip kararı olmadan true yapma."
  type        = bool
  default     = false
}

variable "kms_key_ring_suffix" {
  description = "KMS anahtar halkası adının soneki (ör. \"-2\"). KMS halkaları silinemez: aynı projede eski bir halka aynı adla duruyorsa apply \"already exists\" verir; sonek yeni bir ad verir (içe aktarma gerekmez). İlk apply'dan sonra değiştirme: yeni halka ve anahtarlar açılır."
  type        = string
  default     = ""
}
