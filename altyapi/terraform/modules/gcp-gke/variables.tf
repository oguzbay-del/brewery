variable "project_id" {
  description = "Google Cloud proje kimliği."
  type        = string
}

variable "name" {
  description = "Küme adı."
  type        = string
}

variable "region" {
  description = "Kümenin bölgesi (iki tür de bölgesel kümedir)."
  type        = string
}

variable "network_id" {
  description = "VPC kaynak kimliği."
  type        = string
}

variable "subnet_id" {
  description = "Alt ağ kaynak kimliği."
  type        = string
}

variable "pods_range_name" {
  description = "Alt ağdaki Pod ikincil aralığının adı."
  type        = string
}

variable "services_range_name" {
  description = "Alt ağdaki Service ikincil aralığının adı."
  type        = string
}

variable "master_ipv4_cidr_block" {
  description = "Kontrol düzlemi için /28 aralık; VPC'deki diğer aralıklarla çakışmamalı."
  type        = string
  default     = "172.16.0.0/28"
}

variable "master_authorized_networks" {
  description = "Kontrol düzlemine erişebilecek CIDR'ler (CI, yönetici ağı). Boş liste: dış erişim kapalı."
  type = list(object({
    cidr_block   = string
    display_name = string
  }))
}

variable "release_channel" {
  description = "GKE sürüm kanalı: RAPID, REGULAR veya STABLE."
  type        = string
  default     = "REGULAR"

  validation {
    condition     = contains(["RAPID", "REGULAR", "STABLE"], var.release_channel)
    error_message = "release_channel RAPID, REGULAR veya STABLE olmalı."
  }
}

variable "gateway_api_channel" {
  description = "GKE Gateway API kanalı: CHANNEL_STANDARD (önerilen) veya CHANNEL_DISABLED."
  type        = string
  default     = "CHANNEL_STANDARD"

  validation {
    condition     = contains(["CHANNEL_STANDARD", "CHANNEL_DISABLED"], var.gateway_api_channel)
    error_message = "gateway_api_channel CHANNEL_STANDARD veya CHANNEL_DISABLED olmalı."
  }
}

variable "deletion_protection" {
  description = "Küme silmeye karşı korumalı mı (canlıda true)."
  type        = bool
  default     = true
}

variable "autopilot" {
  description = "true: Autopilot (mesh yok). false: Standard küme, Calico ağ politikası ve tek düğüm havuzu (Istio ambient için). Sonradan değişmez: değer değişirse küme yeniden açılır."
  type        = bool
  default     = true
}

variable "node_locations" {
  description = "Standard: düğümlerin çalışacağı bölgeler (zone), ör. [\"us-east4-a\"]. Az bölge az maliyettir; canlıda en az iki."
  type        = list(string)
  default     = []

  validation {
    condition     = var.autopilot || length(var.node_locations) > 0
    error_message = "Standard kümede (autopilot = false) node_locations en az bir bölge (zone) içermeli."
  }
}

variable "node_machine_type" {
  description = "Standard: düğüm makine türü. Calico, 1'den çok ayrılabilir işlemcili düğüm ister (e2-medium tek başına yetmez)."
  type        = string
  default     = "e2-standard-2"
}

variable "node_min_count" {
  description = "Standard: bölge (zone) başına en az düğüm."
  type        = number
  default     = 1
}

variable "node_max_count" {
  description = "Standard: bölge (zone) başına en çok düğüm (otomatik ölçekleme tavanı; maliyet tavanıdır)."
  type        = number
  default     = 3

  validation {
    condition     = var.node_max_count >= var.node_min_count
    error_message = "node_max_count, node_min_count değerinden küçük olamaz."
  }
}

variable "node_disk_size_gb" {
  description = "Standard: düğüm önyükleme diski (GB)."
  type        = number
  default     = 50
}

variable "node_disk_type" {
  description = "Standard: düğüm disk türü."
  type        = string
  default     = "pd-balanced"
}

variable "node_spot" {
  description = "Standard: Spot düğümler (ucuz, her an kapanabilir). Canlıda false."
  type        = bool
  default     = false
}

variable "labels" {
  description = "Kümeye eklenecek etiketler."
  type        = map(string)
  default     = {}
}
