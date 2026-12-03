terraform {
  required_version = "~> 1.17"

  required_providers {
    google = {
      source  = "hashicorp/google"
      version = "~> 8.11.0"
    }
  }

  # Durum kovası açılınca yapılandır. Bölgesel köklerden ayrı tut.
  # backend "gcs" {
  #   bucket = "<DURUM_KOVASI_ADI>"
  #   prefix = "terraform/dns/gristora-com"
  # }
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
