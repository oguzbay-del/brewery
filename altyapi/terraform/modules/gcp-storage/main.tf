# Taranan kağıtlar, fotoğraflar, PDF ve dışa aktarmalar. Erişim kısa süreli imzalı bağlantıyla.
resource "google_storage_bucket" "objects" {
  project                     = var.project_id
  name                        = "${var.name_prefix}-objects"
  location                    = var.location
  storage_class               = "STANDARD"
  uniform_bucket_level_access = true
  public_access_prevention    = "enforced"
  force_destroy               = var.force_destroy
  labels                      = var.labels

  versioning {
    enabled = true
  }

  dynamic "encryption" {
    for_each = var.kms_key_name == null ? [] : [var.kms_key_name]
    content {
      default_kms_key_name = encryption.value
    }
  }

  lifecycle_rule {
    condition {
      num_newer_versions         = 1
      days_since_noncurrent_time = var.noncurrent_version_retention_days
    }
    action {
      type = "Delete"
    }
  }

  lifecycle_rule {
    condition {
      age = 1
    }
    action {
      type = "AbortIncompleteMultipartUpload"
    }
  }

  dynamic "cors" {
    for_each = length(var.cors_origins) > 0 ? [1] : []
    content {
      origin = var.cors_origins
      method = ["GET", "PUT", "HEAD"]
      # Ön denetimde izinli istek başlıkları. x-amz-checksum-sha256: GCS belgelerinde yok; sunucu GCS'de
      # imzaya koymaz (S3_CHECKSUM_HEADER=false). Ayar açılırsa kova değişmesin diye izinlidir.
      response_header = ["Content-Type", "Content-MD5", "x-goog-content-length-range", "x-amz-checksum-sha256"]
      max_age_seconds = 3600
    }
  }
}

# İşletme modu denetim arşivi: saklama politikasıyla silinmez; kilit isteğe bağlı (WORM).
resource "google_storage_bucket" "audit" {
  project                     = var.project_id
  name                        = "${var.name_prefix}-audit"
  location                    = var.location
  storage_class               = "STANDARD"
  uniform_bucket_level_access = true
  public_access_prevention    = "enforced"
  force_destroy               = false
  labels                      = var.labels

  versioning {
    enabled = true
  }

  retention_policy {
    retention_period = var.audit_retention_days * 86400
    is_locked        = var.audit_retention_locked
  }

  dynamic "encryption" {
    for_each = var.kms_key_name == null ? [] : [var.kms_key_name]
    content {
      default_kms_key_name = encryption.value
    }
  }
}

# Denetim zincirinin özetleri: 400 günlük saklama, kilit yalnız açıkça seçilirse geri alınamaz.
resource "google_storage_bucket" "digest" {
  project                     = var.project_id
  name                        = "${var.name_prefix}-digest"
  location                    = var.location
  storage_class               = "STANDARD"
  uniform_bucket_level_access = true
  public_access_prevention    = "enforced"
  force_destroy               = false
  labels                      = var.labels

  versioning {
    enabled = true
  }

  retention_policy {
    retention_period = 400 * 86400
    is_locked        = var.digest_retention_locked
  }

  dynamic "encryption" {
    for_each = var.kms_key_name == null ? [] : [var.kms_key_name]
    content {
      default_kms_key_name = encryption.value
    }
  }
}
