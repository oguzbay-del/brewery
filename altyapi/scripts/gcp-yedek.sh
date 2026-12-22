#!/usr/bin/env bash
# Cloud SQL için elle yedek alır ya da yedekleri listeler.
# Otomatik günlük yedek ve PITR zaten açıktır (terraform/modules/gcp-sql, backup_configuration);
# bu betik riskli bir işten (göç, geri alma) hemen önce ek yedek içindir.
#
# Kullanım:
#   altyapi/scripts/gcp-yedek.sh list   --project <proje> [--env dev]
#   altyapi/scripts/gcp-yedek.sh create --project <proje> [--env dev] [--yes] [--canli]
#
# Eylemler:
#   list    Son yedekleri gösterir (yalnız okur).
#   create  Ana örnek için isteğe bağlı yedek başlatır. --yes yoksa komutu yalnız yazdırır.
#           Elle alınan yedek, otomatik yedek saklama sayısına girmez; silinene kadar ücreti sürer.
#
# Gereken: gcloud. Yetki: create için cloudsql.backupRuns.create (ör. roles/cloudsql.editor).
set -euo pipefail
# shellcheck source=gcp-ortak.sh
source "$(dirname "$0")/gcp-ortak.sh"
ortak_arg "$0" "$@"
set -- "${ARGS_KALAN[@]+"${ARGS_KALAN[@]}"}"
EYLEM="${1:-}"
ortak_hazirla

case "$EYLEM" in
  list)
    gcloud sql backups list --instance "$SQL_INSTANCE" --project "$PROJECT_ID" --limit 20 \
      --format='table(id,windowStartTime,type,status,description)'
    ;;
  create)
    canli_denetle
    aciklama="elle-$(date -u +%Y%m%dT%H%M%SZ)"
    echo "== Yedek: örnek=$SQL_INSTANCE açıklama=$aciklama"
    calistir gcloud sql backups create --instance "$SQL_INSTANCE" --project "$PROJECT_ID" \
      --description "$aciklama"
    kuru_uyari
    ;;
  *)
    yardim "$0"; exit 2
    ;;
esac
