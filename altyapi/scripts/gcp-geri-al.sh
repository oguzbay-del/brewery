#!/usr/bin/env bash
# Uygulama Deployment'larını (api, web, engine-service, worker, ingest) önceki bir imaja döndürür.
#
# Kullanım:
#   altyapi/scripts/gcp-geri-al.sh --to <etiket> --project <proje> [--env dev] [--yes] [--canli]
#   altyapi/scripts/gcp-geri-al.sh --undo        --project <proje> [--env dev] [--yes] [--canli]
#
# Seçenekler:
#   --to ETİKET  Her Deployment'ı <kayıt>/demleme/<ad>:ETİKET imajına çeker. Önce her imajın
#                kayıt defterinde var olduğu denetlenir; biri yoksa hiçbir şey değiştirilmez.
#   --undo       Her Deployment'ta `kubectl rollout undo` (bir önceki ReplicaSet).
#   --yes        Gerçekten uygula; yoksa yalnız yazdırır.
#
# Bilinen sınırlar:
#   - Veritabanı göçleri geri alınmaz. Eski imaj yeni şemayla uyumlu olmalı (göçler yalnız ekleyici).
#     Gerekirse önce gcp-yedek.sh create, sonra PITR (altyapi/RUNBOOK.md › 2).
#   - Flux bu ad alanını yönetiyorsa elle değişikliği geri yazar: önce Flux Kustomization'ı askıya al
#     ya da etiketi Git'te değiştir.
#
# Gereken: gcloud, kubectl. Yetki: artifactregistry.reader, küme içinde deployments update.
set -euo pipefail
# shellcheck source=gcp-ortak.sh
source "$(dirname "$0")/gcp-ortak.sh"
ortak_arg "$0" "$@"
set -- "${ARGS_KALAN[@]+"${ARGS_KALAN[@]}"}"
HEDEF=""
UNDO=0
while [ $# -gt 0 ]; do
  case "$1" in
    --to) HEDEF="${2:?--to etiket ister}"; shift 2 ;;
    --to=*) HEDEF="${1#*=}"; shift ;;
    --undo) UNDO=1; shift ;;
    *) echo "HATA: bilinmeyen argüman: $1" >&2; exit 2 ;;
  esac
done
if { [ -z "$HEDEF" ] && [ "$UNDO" = 0 ]; } || { [ -n "$HEDEF" ] && [ "$UNDO" = 1 ]; }; then
  echo "HATA: --to <etiket> ya da --undo (yalnız biri) gerekli." >&2; exit 2
fi
ortak_hazirla
canli_denetle

echo "== Geri alma: proje=$PROJECT_ID ortam=$ENV_ADI küme=$CLUSTER ad alanı=$NAMESPACE"
kume_baglan

flux_ks="$(kubectl --context "$KCTX" get kustomizations.kustomize.toolkit.fluxcd.io -A -o name 2>/dev/null || true)"
if [ -n "$flux_ks" ]; then
  echo "UYARI: kümede Flux Kustomization var; askıya alınmazsa Flux elle değişikliği geri yazar."
fi

if [ -n "$HEDEF" ]; then
  for d in "${UYGULAMA_DEPLOYLARI[@]}"; do
    imaj="${KAYIT}/demleme/${d}:${HEDEF}"
    if ! gcloud artifacts docker images describe "$imaj" --project "$PROJECT_ID" >/dev/null 2>&1; then
      echo "HATA: imaj yok: $imaj. Hiçbir şey değiştirilmedi." >&2; exit 1
    fi
  done
  for d in "${UYGULAMA_DEPLOYLARI[@]}"; do
    echo "deployment/$d -> $HEDEF"
    calistir k set image "deployment/$d" "$d=${KAYIT}/demleme/${d}:${HEDEF}"
  done
else
  for d in "${UYGULAMA_DEPLOYLARI[@]}"; do
    echo "deployment/$d -> önceki sürüm"
    calistir k rollout undo "deployment/$d"
  done
fi

if [ "$YES" = 1 ]; then
  for d in "${UYGULAMA_DEPLOYLARI[@]}"; do
    k rollout status "deployment/$d" --timeout=5m
  done
fi
kuru_uyari
