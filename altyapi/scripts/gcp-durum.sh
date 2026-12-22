#!/usr/bin/env bash
# GCP ortamının durumunu gösterir: GKE kümesi, Cloud SQL, Memorystore (Redis), demleme ad
# alanındaki Deployment, StatefulSet, Job ve Pod'lar, çalışan imaj etiketleri.
# Yalnız okur; hiçbir şeyi değiştirmez (--yes gerekmez). Okunamayan bölüm atlanır.
#
# Kullanım:
#   altyapi/scripts/gcp-durum.sh --project <proje> [--env dev] [--region us-east4]
#
# Gereken: gcloud (oturum açık), kubectl. Yetki: container.viewer, cloudsql.viewer,
# redis.viewer (ya da roles/viewer) ve küme içinde okuma.
set -euo pipefail
# shellcheck source=gcp-ortak.sh
source "$(dirname "$0")/gcp-ortak.sh"
ortak_arg "$0" "$@"
ortak_hazirla

bolum() { printf '\n== %s\n' "$1"; }
okunamadi() { echo "  (okunamadı: $1)"; }

echo "Proje=$PROJECT_ID ortam=$ENV_ADI bölge=$REGION küme=$CLUSTER"

bolum "GKE kümesi"
gcloud container clusters describe "$CLUSTER" --region "$REGION" --project "$PROJECT_ID" \
  --format='table(name,status,currentMasterVersion,autopilot.enabled,location)' || okunamadi "küme"

bolum "Cloud SQL"
gcloud sql instances list --project "$PROJECT_ID" --filter="name~^${SQL_PREFIX}" \
  --format='table(name,state,settings.activationPolicy,settings.tier,settings.availabilityType)' || okunamadi "Cloud SQL"

bolum "Memorystore (Redis)"
gcloud redis instances describe "$REDIS_INSTANCE" --region "$REGION" --project "$PROJECT_ID" \
  --format='table(name,state,tier,memorySizeGb,redisVersion)' || okunamadi "Redis"

bolum "Kubernetes ($NAMESPACE)"
if kume_baglan; then
  k get deploy,statefulset,job -o wide || okunamadi "iş yükleri"
  k get pods -o wide || okunamadi "pod'lar"
  bolum "Çalışan imajlar"
  k get deploy -o custom-columns='AD:.metadata.name,IMAJ:.spec.template.spec.containers[*].image,HAZIR:.status.readyReplicas,ISTENEN:.spec.replicas' \
    || okunamadi "imajlar"
  bolum "Dış Secret'lar (yalnız varlık; değer okunmaz)"
  for s in demleme-dis-servisler demleme-migrate demleme-oauth2-proxy; do
    if k get secret "$s" -o name >/dev/null 2>&1; then echo "  $s: var"; else echo "  $s: YOK"; fi
  done
else
  okunamadi "küme kimlik bilgisi"
fi
