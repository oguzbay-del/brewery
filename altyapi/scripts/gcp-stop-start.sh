#!/usr/bin/env bash
# GCP ortamını maliyet için durdurur ya da başlatır (kullanıcı yokken).
#
# Ne yapar:
#   stop   : demleme ad alanındaki bütün deployment'ları 0 kopyaya çeker ve Cloud SQL örneklerini
#            durdurur (activation-policy=NEVER). Önceki kopya sayıları ConfigMap `gcp-stop-state`
#            içine yazılır.
#   start  : Cloud SQL örneklerini açar (ALWAYS) ve deployment'ları kayıtlı kopya sayısına döndürür.
#   status : Cloud SQL durumunu ve deployment kopya sayılarını gösterir (yalnız okur; ayrıntı: gcp-durum.sh).
#
# Ne yapmaz:
#   - Memorystore (Redis) durdurulamaz; açıkça atlanır ve ücreti sürer.
#   - Load balancer, IP, bucket, Secret Manager ve KMS kalemleri kapatılmaz.
#   - Cloud SQL durunca da disk ve yedek ücreti sürer.
#   - Google Cloud'daki Autopilot küme yönetim ücreti (varsa) sürer (to be verified).
#   - NATS StatefulSet'i 0'a çekilmez (diski korunur; Autopilot'ta pod ücreti sürer).
#
# Varsayılan kuru çalıştırmadır: değiştiren komutlar yalnız yazdırılır. Çalıştırmak için --yes.
#
# Kullanım:
#   altyapi/scripts/gcp-stop-start.sh status --project <proje> [--env dev] [--region us-east4]
#   altyapi/scripts/gcp-stop-start.sh stop   --project <proje> [--env dev] [--yes] [--canli]
#   altyapi/scripts/gcp-stop-start.sh start  --project <proje> [--env dev] [--yes] [--canli]
#
# Ortam değişkenleri (seçeneklerin yerine de geçer):
#   PROJECT_ID   GCP proje kimliği (--project)
#   REGION       (varsayılan us-east4)
#   CLUSTER      (varsayılan demleme-<env>-<us|uk>)   Terraform envs/*: ${name_prefix}-${env}-${region_code}
#   NAMESPACE    (varsayılan demleme)
#   SQL_PREFIX   (varsayılan demleme-<env>-<us|uk>)   Cloud SQL örnek adı bu öneki taşır
#   DRY_RUN      1 ise --yes verilse de yalnız yazdırır
set -euo pipefail

# shellcheck source=gcp-ortak.sh
source "$(dirname "$0")/gcp-ortak.sh"
ortak_arg "$0" "$@"
ACTION="${ARGS_KALAN[0]:-}"
STATE_CM="gcp-stop-state"

usage() {
  yardim "$0"
  exit 2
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
    calistir gcloud sql instances patch "$name" --project "$PROJECT_ID" --activation-policy="$policy" --quiet
  done < <(sql_instances)
}

save_replicas() {
  # Kopya sayılarını ConfigMap'e yazar: "deploy/ad=kopya" satırları.
  local lines
  lines=$(k get deploy -o jsonpath='{range .items[*]}{.metadata.name}={.spec.replicas}{"\n"}{end}' | sed '/^$/d')
  # Zaten durdurulmuşsa (hepsi 0) önceki kaydı ezme; yoksa start sıfır kopyaya döner.
  if [ -n "$lines" ] && ! grep -qv '=0$' <<< "$lines" \
     && k get configmap "$STATE_CM" >/dev/null 2>&1; then
    echo "  Önceki durdurma kaydı korunuyor ($STATE_CM); deployment'lar zaten 0."
    return
  fi
  if [ "$YES" != 1 ]; then
    echo "  [kuru] ConfigMap $STATE_CM kaydedilecek:"; printf '%s\n' "$lines" | sed 's/^/    /'
    return
  fi
  k create configmap "$STATE_CM" --from-literal=replicas="$lines" \
    --dry-run=client -o yaml | k apply -f - >/dev/null
}

scale_to_zero() {
  local d
  while read -r d; do
    [ -z "$d" ] && continue
    echo "deployment/$d -> 0"
    calistir k scale "deployment/$d" --replicas=0
  done < <(k get deploy -o jsonpath='{range .items[*]}{.metadata.name}{"\n"}{end}')
}

restore_replicas() {
  local saved name count
  if ! saved=$(k get configmap "$STATE_CM" -o jsonpath='{.data.replicas}' 2>/dev/null); then
    echo "UYARI: $STATE_CM bulunamadı; deployment'lar 1 kopyaya çekilecek." >&2
    saved=""
  fi
  if [ -z "$saved" ]; then
    while read -r name; do
      [ -z "$name" ] && continue
      calistir k scale "deployment/$name" --replicas=1
    done < <(k get deploy -o jsonpath='{range .items[*]}{.metadata.name}{"\n"}{end}')
    return
  fi
  while IFS='=' read -r name count; do
    [ -z "$name" ] && continue
    echo "deployment/$name -> $count"
    calistir k scale "deployment/$name" --replicas="$count"
  done <<< "$saved"
}

case "$ACTION" in
  stop|start|status) ortak_hazirla ;;
  *) usage ;;
esac
case "$ACTION" in
  stop|start) canli_denetle ;;
esac

case "$ACTION" in
  stop)
    echo "== Durdurma: proje=$PROJECT_ID küme=$CLUSTER ad alanı=$NAMESPACE"
    kume_baglan
    save_replicas
    scale_to_zero
    set_sql_policy NEVER
    echo "UYARI: Memorystore (Redis) durdurulamaz; ücreti sürer."
    kuru_uyari
    ;;
  start)
    echo "== Başlatma: proje=$PROJECT_ID küme=$CLUSTER ad alanı=$NAMESPACE"
    set_sql_policy ALWAYS
    kume_baglan
    restore_replicas
    kuru_uyari
    ;;
  status)
    echo "== Durum: proje=$PROJECT_ID"
    gcloud sql instances list --project "$PROJECT_ID" --filter="name~^${SQL_PREFIX}" \
      --format='table(name,state,settings.activationPolicy)'
    kume_baglan
    k get deploy -o custom-columns=NAME:.metadata.name,REPLICAS:.spec.replicas,READY:.status.readyReplicas
    ;;
  *)
    usage
    ;;
esac
