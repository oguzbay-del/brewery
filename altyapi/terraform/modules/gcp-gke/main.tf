# Düğümlerin kullandığı hizmet hesabı: varsayılan Compute hesabı (Editor) yerine en az yetki.
resource "google_service_account" "nodes" {
  project      = var.project_id
  account_id   = "${substr(var.name, 0, 20)}-nodes"
  display_name = "GKE düğümleri (${var.name})"
}

# Gerekçe: düğüm günlüğü ve ölçümü yazabilmek için gereken en küçük roller.
resource "google_project_iam_member" "nodes" {
  for_each = toset([
    "roles/logging.logWriter",
    "roles/monitoring.metricWriter",
    "roles/monitoring.viewer",
    "roles/stackdriver.resourceMetadata.writer",
  ])

  project = var.project_id
  role    = each.value
  member  = "serviceAccount:${google_service_account.nodes.email}"
}

locals {
  standard = !var.autopilot
  node_tag = "${var.name}-nodes"
}

# İki tür: Autopilot (dev; mesh yok) ya da Standard (test, canlı; Istio ambient). istio-cni ve ztunnel
# ayrıcalıklı podlardır, Autopilot bunları çalıştırmaz (GCP-HAZIRLIK.md › 6.2).
resource "google_container_cluster" "this" {
  project  = var.project_id
  name     = var.name
  location = var.region

  enable_autopilot    = var.autopilot ? true : null
  deletion_protection = var.deletion_protection
  network             = var.network_id
  subnetwork          = var.subnet_id
  resource_labels     = var.labels

  # Standard: varsayılan havuz hemen silinir; düğümler google_container_node_pool.main içindedir.
  node_locations           = local.standard ? var.node_locations : null
  remove_default_node_pool = local.standard ? true : null
  initial_node_count       = local.standard ? 1 : null

  # Ağ politikası Calico ile (kind'daki kurulumla aynı). Dataplane V2 (Cilium) seçilmedi: Istio, Cilium'da
  # varsayılan red politikası varken kubelet yoklamaları için ek CiliumClusterwideNetworkPolicy ve
  # `cni.exclusive=false` ister; GKE'nin yönetilen Cilium'unda bu ayar doğrulanmadı.
  datapath_provider = local.standard ? "LEGACY_DATAPATH" : null

  dynamic "network_policy" {
    for_each = local.standard ? [1] : []
    content {
      enabled  = true
      provider = "CALICO"
    }
  }

  dynamic "addons_config" {
    for_each = local.standard ? [1] : []
    content {
      network_policy_config {
        disabled = false
      }
    }
  }

  # Yalnız silinen varsayılan havuz için: Compute varsayılan hesabı hiç kullanılmasın.
  dynamic "node_config" {
    for_each = local.standard ? [1] : []
    content {
      machine_type    = var.node_machine_type
      service_account = google_service_account.nodes.email
      oauth_scopes    = ["https://www.googleapis.com/auth/cloud-platform"]
    }
  }

  ip_allocation_policy {
    cluster_secondary_range_name  = var.pods_range_name
    services_secondary_range_name = var.services_range_name
  }

  private_cluster_config {
    enable_private_nodes    = true
    enable_private_endpoint = false
    master_ipv4_cidr_block  = var.master_ipv4_cidr_block
  }

  master_authorized_networks_config {
    dynamic "cidr_blocks" {
      for_each = var.master_authorized_networks
      content {
        cidr_block   = cidr_blocks.value.cidr_block
        display_name = cidr_blocks.value.display_name
      }
    }
  }

  dynamic "cluster_autoscaling" {
    for_each = var.autopilot ? [1] : []
    content {
      auto_provisioning_defaults {
        service_account = google_service_account.nodes.email
        oauth_scopes    = ["https://www.googleapis.com/auth/cloud-platform"]
      }
    }
  }

  release_channel {
    channel = var.release_channel
  }

  # GKE Gateway API denetleyicisi (gke-l7-* GatewayClass'ları). Dev overlay'i Istio olmadan bunu kullanır.
  # Istio'lu ortamda kapalıdır: Gateway API CRD'leri orada sabit sürümle elle kurulur.
  gateway_api_config {
    channel = var.gateway_api_channel
  }

  # Workload Identity (Standard'da havuz GKE_METADATA ile tamamlar); Pod'lar hizmet hesabına buradan bağlanır.
  workload_identity_config {
    workload_pool = "${var.project_id}.svc.id.goog"
  }

  security_posture_config {
    mode               = "BASIC"
    vulnerability_mode = "VULNERABILITY_DISABLED"
  }

  depends_on = [google_project_iam_member.nodes]

  lifecycle {
    ignore_changes = [node_config]
  }
}

resource "google_container_node_pool" "main" {
  count = local.standard ? 1 : 0

  project  = var.project_id
  name     = "ana"
  location = var.region
  cluster  = google_container_cluster.this.name

  # Sayılar bölge (zone) başınadır.
  initial_node_count = var.node_min_count
  autoscaling {
    min_node_count = var.node_min_count
    max_node_count = var.node_max_count
  }

  management {
    auto_repair  = true
    auto_upgrade = true
  }

  upgrade_settings {
    max_surge       = 1
    max_unavailable = 0
  }

  node_config {
    machine_type    = var.node_machine_type
    disk_size_gb    = var.node_disk_size_gb
    disk_type       = var.node_disk_type
    image_type      = "COS_CONTAINERD"
    spot            = var.node_spot
    service_account = google_service_account.nodes.email
    oauth_scopes    = ["https://www.googleapis.com/auth/cloud-platform"]
    tags            = [local.node_tag]
    resource_labels = var.labels

    workload_metadata_config {
      mode = "GKE_METADATA"
    }

    shielded_instance_config {
      enable_secure_boot          = true
      enable_integrity_monitoring = true
    }
  }

  lifecycle {
    ignore_changes = [initial_node_count]
  }
}

# Özel düğümlü kümede kontrol düzlemi düğümlere yalnız 443 ve 10250'den erişir. istiod'un doğrulama
# webhook'u 15017'dedir; bu kural yoksa Istio kaynaklarının uygulanması zaman aşımına düşer.
resource "google_compute_firewall" "istio_webhook" {
  count = local.standard ? 1 : 0

  project       = var.project_id
  name          = "${var.name}-istio-webhook"
  description   = "Kontrol düzlemi -> istiod webhook (15017)."
  network       = var.network_id
  direction     = "INGRESS"
  source_ranges = [var.master_ipv4_cidr_block]
  target_tags   = [local.node_tag]

  allow {
    protocol = "tcp"
    ports    = ["15017"]
  }
}
