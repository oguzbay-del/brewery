#!/usr/bin/env bash
# GCP ortamını maliyet için durdurur ya da başlatır (kullanıcı yokken).
#
# Ne yapar:
#   stop   : Cloud SQL örneklerini durdurur (activation-policy=NEVER) ve demleme ad alanındaki
#            bütün deployment'ları 0 kopyaya çeker. Önceki kopya sayıları ConfigMap
#            `gcp-stop-state` içine yazılır.
#   start  : Cloud SQL örneklerini açar (ALWAYS) ve deployment'ları kayıtlı kopya sayısına döndürür.
#   status : Cloud SQL durumunu ve deployment kopya sayılarını gösterir.
#
# Ne yapmaz:
#   - Memorystore (Redis) durdurulamaz; açıkça atlanır ve ücreti sürer.
#   - Load balancer, IP, bucket, Secret Manager ve KMS kalemleri kapatılmaz.
#   - Google Cloud'daki Autopilot küme yönetim ücreti (varsa) sürer (to be verified).
#
# Gereken: gcloud (oturum açılmış), kubectl, python3 değil; yalnız bash.
#
# Kullanım:
#   PROJECT_ID=<proje-kimligi> altyapi/scripts/gcp-stop-start.sh status
#   PROJECT_ID=<proje-kimligi> altyapi/scripts/gcp-stop-start.sh stop
#   PROJECT_ID=<proje-kimligi> altyapi/scripts/gcp-stop-start.sh start
#
# Ortam değişkenleri:
#   PROJECT_ID   (zorunlu)  GCP proje kimliği
#   REGION       (varsayılan us-east4)
#   CLUSTER      (varsayılan demleme-dev-us)     Terraform envs/dev: ${name_prefix}-${env}-${region_code}
#   NAMESPACE    (varsayılan demleme)
#   SQL_PREFIX   (varsayılan demleme-dev-us)     Cloud SQL örnek adı bu öneki taşır
#   DRY_RUN      (varsayılan 0)  1 ise komutları yalnız yazdırır, hiçbir şey değiştirmez
set -euo pipefail

ACTION="${1:-}"
PROJECT_ID="${PROJECT_ID:?PROJECT_ID gerekli}"
REGION="${REGION:-us-east4}"
CLUSTER="${CLUSTER:-demleme-dev-us}"
NAMESPACE="${NAMESPACE:-demleme}"
SQL_PREFIX="${SQL_PREFIX:-demleme-dev-us}"
DRY_RUN="${DRY_RUN:-0}"
STATE_CM="gcp-stop-state"

run() {
  if [ "$DRY_RUN" = 1 ]; then
    printf '  [dry-run] %s\n' "$*"
  else
    "$@"
  fi
}

usage() {
  sed -n '2,30p' "$0" | sed 's/^# \{0,1\}//'
  exit 2
}

connect_cluster() {
  run gcloud container clusters get-credentials "$CLUSTER" --region "$REGION" --project "$PROJECT_ID"
}

# Cloud SQL örneklerinin adlarını listeler (ana örnek ve okuma kopyaları).
sql_instances() {
  gcloud sql instances list --project "$PROJECT_ID" --filter="name~^${SQL_PREFIX}" --format='value(name)'
}

set_sql_policy() { # NEVER | ALWAYS
  local policy="$1" name
  while read -r name; do
    [ -z "$name" ] && continue
    # Okuma kopyaları (-replica-) ALWAYS olmak zorunda; ana örnek durunca kopya ayakta kalır.
    if [[ "$name" == *-replica-* ]]; then
      echo "Cloud SQL $name: okuma kopyası atlandı (activation-policy ALWAYS zorunlu; ücreti sürer)"
      continue
    fi
    echo "Cloud SQL $name -> activation-policy=$policy"
    run gcloud sql instances patch "$name" --project "$PROJECT_ID" --activation-policy="$policy" --quiet
  done < <(sql_instances)
}

save_replicas() {
  # Kopya sayılarını ConfigMap'e yazar: "deploy/ad=kopya" satırları.
  local lines
  lines=$(kubectl -n "$NAMESPACE" get deploy -o jsonpath='{range .items[*]}{.metadata.name}={.spec.replicas}{"\n"}{end}' | sed '/^$/d')
  # Zaten durdurulmuşsa (hepsi 0) önceki kaydı ezme; yoksa start sıfır kopyaya döner.
  if [ -n "$lines" ] && ! grep -qv '=0$' <<< "$lines" \
     && kubectl -n "$NAMESPACE" get configmap "$STATE_CM" >/dev/null 2>&1; then
    echo "  Önceki durdurma kaydı korunuyor ($STATE_CM); deployment'lar zaten 0."
    return
  fi
  if [ "$DRY_RUN" = 1 ]; then
    echo "  [dry-run] ConfigMap $STATE_CM kaydedilecek:"; printf '%s\n' "$lines" | sed 's/^/    /'
    return
  fi
  kubectl -n "$NAMESPACE" create configmap "$STATE_CM" --from-literal=replicas="$lines" \
    --dry-run=client -o yaml | kubectl -n "$NAMESPACE" apply -f - >/dev/null
}

scale_to_zero() {
  local d
  while read -r d; do
    [ -z "$d" ] && continue
    echo "deployment/$d -> 0"
    run kubectl -n "$NAMESPACE" scale "deployment/$d" --replicas=0
  done < <(kubectl -n "$NAMESPACE" get deploy -o jsonpath='{range .items[*]}{.metadata.name}{"\n"}{end}')
}

restore_replicas() {
  local saved line name count
  if ! saved=$(kubectl -n "$NAMESPACE" get configmap "$STATE_CM" -o jsonpath='{.data.replicas}' 2>/dev/null); then
    echo "UYARI: $STATE_CM bulunamadı; deployment'lar 1 kopyaya çekilecek." >&2
    saved=""
  fi
  if [ -z "$saved" ]; then
    while read -r name; do
      [ -z "$name" ] && continue
      run kubectl -n "$NAMESPACE" scale "deployment/$name" --replicas=1
    done < <(kubectl -n "$NAMESPACE" get deploy -o jsonpath='{range .items[*]}{.metadata.name}{"\n"}{end}')
    return
  fi
  while IFS='=' read -r name count; do
    [ -z "$name" ] && continue
    echo "deployment/$name -> $count"
    run kubectl -n "$NAMESPACE" scale "deployment/$name" --replicas="$count"
  done <<< "$saved"
}

case "$ACTION" in
  stop)
    echo "== Durdurma: proje=$PROJECT_ID küme=$CLUSTER ad alanı=$NAMESPACE"
    connect_cluster
    save_replicas
    scale_to_zero
    set_sql_policy NEVER
    echo "UYARI: Memorystore (Redis) durdurulamaz; ücreti sürer."
    ;;
  start)
    echo "== Başlatma: proje=$PROJECT_ID küme=$CLUSTER ad alanı=$NAMESPACE"
    set_sql_policy ALWAYS
    connect_cluster
    restore_replicas
    ;;
  status)
    echo "== Durum: proje=$PROJECT_ID"
    gcloud sql instances list --project "$PROJECT_ID" --filter="name~^${SQL_PREFIX}" \
      --format='table(name,state,settings.activationPolicy)'
    connect_cluster
    kubectl -n "$NAMESPACE" get deploy -o custom-columns=NAME:.metadata.name,REPLICAS:.spec.replicas,READY:.status.readyReplicas
    ;;
  *)
    usage
    ;;
esac
