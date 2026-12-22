terraform {
  required_version = "~> 1.17"

  required_providers {
    google = {
      source  = "hashicorp/google"
      version = "~> 8.11.0"
    }
  }

  # Durum kovası (GCS): kısmi yapılandırma; bölgesel köklerden ayrı önek.
  #   terraform init -backend-config="bucket=<DURUM_KOVASI>" -backend-config="prefix=terraform/dns/gristora-com"
  backend "gcs" {}
}

provider "google" {
  project = var.project_id
}

# Cloudflare remains authoritative. Do not apply or delegate without owner approval.
module "dns" {
  source = "../../modules/gcp-dns"

  project_id          = var.project_id
  host_ipv4_addresses = var.host_ipv4_addresses
  mail_authentication = var.mail_authentication
}
