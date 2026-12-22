#!/usr/bin/env bash
# Uygulamayı GKE kümesine elle dağıtır: overlay'deki imaj yer tutucularını verilen etiketle
# geçici bir kopyada doldurur, imajları ve dış Secret'ları denetler, eski göç Job'ını siler,
# overlay'i uygular, göçün bitmesini ve Deployment'ların hazır olmasını bekler.
# Depodaki overlay değişmez (yer tutucular depoda kalır; altyapi/k8s/README.md › İmajlar).
#
# Kullanım:
#   altyapi/scripts/gcp-dagit.sh --tag <commit-sha> --project <proje> [--env dev] [--yes]
#   altyapi/scripts/gcp-dagit.sh --tag <sha> --env canli --bundle-id <kimlik> --project <proje> --yes --canli
#
# Seçenekler:
#   --tag ETİKET      gcp-images iş akışının gönderdiği etiket (commit SHA). Zorunlu.
#   --overlay AD      altyapi/k8s/overlays/AD (varsayılan: dev ve test için test, canli için canli).
#   --bundle-id KİM   canli overlay'indeki BUNDLE-KIMLIGI yer tutucusu (App Store bundle kimliği).
#   --yes             Gerçekten uygula; yoksa yalnız denetler ve komutları yazdırır.
#
# Ön koşullar (bkz. altyapi/GCP-HAZIRLIK.md): Terraform apply bitti; imajlar kayıt defterinde;
# kümede Gateway API CRD'leri ve Istio (ambient) kurulu; `demleme` ad alanında demleme-dis-servisler,
# demleme-migrate ve demleme-oauth2-proxy Secret'ları var.
#
# Gereken: gcloud, kubectl (kustomize dahil). Yetki: artifactregistry.reader, küme içinde yazma.
set -euo pipefail
# shellcheck source=gcp-ortak.sh
source "$(dirname "$0")/gcp-ortak.sh"
ortak_arg "$0" "$@"
set -- "${ARGS_KALAN[@]+"${ARGS_KALAN[@]}"}"
ETIKET=""
OVERLAY=""
BUNDLE=""
while [ $# -gt 0 ]; do
  case "$1" in
    --tag) ETIKET="${2:?--tag değer ister}"; shift 2 ;;
    --tag=*) ETIKET="${1#*=}"; shift ;;
    --overlay) OVERLAY="${2:?--overlay değer ister}"; shift 2 ;;
    --overlay=*) OVERLAY="${1#*=}"; shift ;;
    --bundle-id) BUNDLE="${2:?--bundle-id değer ister}"; shift 2 ;;
    --bundle-id=*) BUNDLE="${1#*=}"; shift ;;
    *) echo "HATA: bilinmeyen argüman: $1" >&2; exit 2 ;;
  esac
done
[ -n "$ETIKET" ] || { echo "HATA: --tag gerekli" >&2; exit 2; }
case "$ETIKET" in *[!A-Za-z0-9._-]*) echo "HATA: etikette geçersiz karakter: $ETIKET" >&2; exit 2 ;; esac
ortak_hazirla
canli_denetle
if [ -z "$OVERLAY" ]; then
  if [ "$ENV_ADI" = canli ]; then OVERLAY="canli"; else OVERLAY="test"; fi
fi

KOK="$(cd "$(dirname "$0")/../.." && pwd)"
[ -d "$KOK/altyapi/k8s/overlays/$OVERLAY" ] || { echo "HATA: overlay yok: $OVERLAY" >&2; exit 2; }
GECICI="$(mktemp -d)"
trap 'rm -rf "$GECICI"' EXIT
cp -R "$KOK/altyapi/k8s" "$GECICI/k8s"
KUS="$GECICI/k8s/overlays/$OVERLAY/kustomization.yaml"
sed -i "s#KAYIT-DEFTERI#${KAYIT}#g; s#newTag: SURUM#newTag: ${ETIKET}#g" "$KUS"
if [ -n "$BUNDLE" ]; then sed -i "s#BUNDLE-KIMLIGI#${BUNDLE}#g" "$KUS"; fi

echo "== Dağıtım: proje=$PROJECT_ID ortam=$ENV_ADI overlay=$OVERLAY etiket=$ETIKET"
echo "   kayıt=$KAYIT küme=$CLUSTER"

echo "-- Yer tutucu denetimi"
"$GECICI/k8s/imaj-yer-tutucu-denetle.sh" "$GECICI/k8s/overlays/$OVERLAY"

echo "-- İmajlar kayıt defterinde mi"
for ad in "${UYGULAMA_DEPLOYLARI[@]}" migrate; do
  imaj="${KAYIT}/demleme/${ad}:${ETIKET}"
  if ! gcloud artifacts docker images describe "$imaj" --project "$PROJECT_ID" >/dev/null 2>&1; then
    echo "HATA: imaj yok: $imaj (önce gcp-images iş akışı). Hiçbir şey değiştirilmedi." >&2; exit 1
  fi
done

kume_baglan

echo "-- Küme ön koşulları"
eksik=0
for crd in gateways.gateway.networking.k8s.io httproutes.gateway.networking.k8s.io \
  authorizationpolicies.security.istio.io peerauthentications.security.istio.io; do
  if ! kubectl --context "$KCTX" get crd "$crd" -o name >/dev/null 2>&1; then
    echo "  EKSİK CRD: $crd"; eksik=1
  fi
done
for s in demleme-dis-servisler demleme-migrate demleme-oauth2-proxy; do
  if ! k get secret "$s" -o name >/dev/null 2>&1; then
    echo "  EKSİK Secret: $NAMESPACE/$s"; eksik=1
  fi
done
if [ "$eksik" = 1 ]; then
  if [ "$YES" = 1 ]; then echo "HATA: ön koşul eksik; dağıtım yapılmadı." >&2; exit 1; fi
  echo "  (kuru çalıştırma: eksikler yalnız raporlandı)"
fi

echo "-- Uygulama"
# Job şablonu değişmez: yeni etiketle göç için eski Job silinir (altyapi/k8s/README.md › Göç).
calistir k delete job migrate --ignore-not-found
calistir kubectl --context "$KCTX" apply -k "$GECICI/k8s/overlays/$OVERLAY"

if [ "$YES" = 1 ]; then
  echo "-- Göç bekleniyor"
  k wait --for=condition=complete job/migrate --timeout=15m
  for d in "${UYGULAMA_DEPLOYLARI[@]}"; do
    k rollout status "deployment/$d" --timeout=10m
  done
  echo "Tamam. Duman testi: altyapi/GCP-HAZIRLIK.md › 7."
fi
kuru_uyari
