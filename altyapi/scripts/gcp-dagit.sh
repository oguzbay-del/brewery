#!/usr/bin/env bash
# Uygulamayı GKE kümesine elle dağıtır: overlay'deki yer tutucuları (imaj yolu, etiket, dev'de
# Terraform çıktıları) geçici bir kopyada doldurur, imajları ve dış Secret'ları denetler, eski göç
# Job'ını siler, overlay'i uygular, göçün bitmesini ve Deployment'ların hazır olmasını bekler.
# Depodaki overlay değişmez (yer tutucular depoda kalır; altyapi/k8s/README.md › İmajlar).
#
# Kullanım:
#   altyapi/scripts/gcp-dagit.sh --tag <commit-sha> --project <proje> [--env dev] [--tf-cikti cikti.json] [--yes]
#   altyapi/scripts/gcp-dagit.sh --tag <sha> --env canli --bundle-id <kimlik> --project <proje> --yes --canli
#
# Seçenekler:
#   --tag ETİKET      gcp-images iş akışının gönderdiği etiket (commit SHA). Zorunlu.
#   --overlay AD      altyapi/k8s/overlays/AD (varsayılan: ortam adı; dev, test, canli).
#   --tf-cikti DOSYA  `terraform output -json` çıktısı (gcp-apply işinin sonu). Kova
#                     adları, bölge ve imaj yolu buradan okunur. Yoksa Terraform'un ad kuralıyla
#                     türetilir: <proje>-<us|uk>-objects, -digest; <bölge>-docker.pkg.dev/<proje>/demleme-<env>-<us|uk>.
#   --s3-endpoint URL Dosya uçlarını açar (ör. https://storage.googleapis.com; HMAC
#                     anahtarı s3-access-key, s3-secret-key Secret'ta olmalı). Yoksa boş kalır.
#   --bundle-id KİM   canli overlay'indeki BUNDLE-KIMLIGI yer tutucusu (App Store bundle kimliği).
#   --yes             Gerçekten uygula; yoksa yalnız denetler ve komutları yazdırır.
#
# Ön koşullar (bkz. altyapi/GCP-HAZIRLIK.md): Terraform apply bitti; imajlar kayıt defterinde;
# `demleme` ad alanında demleme-dis-servisler ve demleme-migrate Secret'ları var (gcp-sirlar.sh).
# dev: GKE Gateway API açık (Terraform); Istio gerekmez. test, canli: Gateway API CRD'leri ve Istio
# (ambient) kurulu. demleme-oauth2-proxy Secret'ı yoksa yalnız uyarı (destek paneli açılmaz).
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
TF_CIKTI=""
S3_UC=""
while [ $# -gt 0 ]; do
  case "$1" in
    --tag) ETIKET="${2:?--tag değer ister}"; shift 2 ;;
    --tag=*) ETIKET="${1#*=}"; shift ;;
    --overlay) OVERLAY="${2:?--overlay değer ister}"; shift 2 ;;
    --overlay=*) OVERLAY="${1#*=}"; shift ;;
    --bundle-id) BUNDLE="${2:?--bundle-id değer ister}"; shift 2 ;;
    --bundle-id=*) BUNDLE="${1#*=}"; shift ;;
    --tf-cikti) TF_CIKTI="${2:?--tf-cikti değer ister}"; shift 2 ;;
    --tf-cikti=*) TF_CIKTI="${1#*=}"; shift ;;
    --s3-endpoint) S3_UC="${2:?--s3-endpoint değer ister}"; shift 2 ;;
    --s3-endpoint=*) S3_UC="${1#*=}"; shift ;;
    *) echo "HATA: bilinmeyen argüman: $1" >&2; exit 2 ;;
  esac
done
[ -n "$ETIKET" ] || { echo "HATA: --tag gerekli" >&2; exit 2; }
case "$ETIKET" in *[!A-Za-z0-9._-]*) echo "HATA: etikette geçersiz karakter: $ETIKET" >&2; exit 2 ;; esac
case "$S3_UC" in ''|https://*) ;; *) echo "HATA: --s3-endpoint https:// ile başlamalı" >&2; exit 2 ;; esac
case "$S3_UC" in *[!A-Za-z0-9.:/_-]*) echo "HATA: --s3-endpoint içinde geçersiz karakter" >&2; exit 2 ;; esac
ortak_hazirla
canli_denetle
[ -n "$OVERLAY" ] || OVERLAY="$ENV_ADI"

# Terraform çıktıları: önce --tf-cikti, yoksa Terraform'un ad kuralı.
S3_KOVA="${PROJECT_ID}-${KOD}-objects"
S3_OZET_KOVA="${PROJECT_ID}-${KOD}-digest"
if [ -n "$TF_CIKTI" ]; then
  [ -r "$TF_CIKTI" ] || { echo "HATA: --tf-cikti okunamıyor: $TF_CIKTI" >&2; exit 2; }
  tf_oku() {
    python3 -I -c 'import json,sys; d=json.load(open(sys.argv[1])); v=d.get(sys.argv[2],{}).get("value",""); print(v if isinstance(v,str) else "")' "$TF_CIKTI" "$1"
  }
  v="$(tf_oku objects_bucket)"; [ -z "$v" ] || S3_KOVA="$v"
  v="$(tf_oku S3_DIGEST_BUCKET)"; [ -z "$v" ] || S3_OZET_KOVA="$v"
  v="$(tf_oku image_prefix)"; if [ -n "$v" ] && [ -z "${GCP_REGISTRY:-}" ]; then KAYIT="$v"; fi
fi
for d in "$S3_KOVA" "$S3_OZET_KOVA" "$KAYIT"; do
  case "$d" in *[!A-Za-z0-9._/-]*|'') echo "HATA: geçersiz Terraform çıktısı: '$d'" >&2; exit 2 ;; esac
done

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
# Uygulanan dizin. dev overlay'i dagitim.env dosyasını kendisi okur; ötekiler için geçici kopyada
# aynı değerleri ConfigMap'e ekleyen ince bir sarmalayıcı overlay kurulur.
UYGULANAN="$GECICI/k8s/overlays/$OVERLAY"
if [ ! -f "$UYGULANAN/dagitim.env" ]; then
  UYGULANAN="$GECICI/k8s/overlays/dagitim-$OVERLAY"
  mkdir "$UYGULANAN"
  cat > "$UYGULANAN/kustomization.yaml" <<SARMAL
apiVersion: kustomize.config.k8s.io/v1beta1
kind: Kustomization
namespace: demleme
resources:
  - ../$OVERLAY
configMapGenerator:
  - name: demleme-config
    behavior: merge
    envs:
      - dagitim.env
generatorOptions:
  disableNameSuffixHash: true
SARMAL
fi
{
  echo "S3_BUCKET=${S3_KOVA}"
  echo "S3_DIGEST_BUCKET=${S3_OZET_KOVA}"
  echo "S3_REGION=${REGION}"
  if [ -n "$S3_UC" ]; then echo "S3_ENDPOINT=${S3_UC}"; fi
} > "$UYGULANAN/dagitim.env"
echo "   kovalar=${S3_KOVA}, ${S3_OZET_KOVA} s3-ucu=${S3_UC:-kapalı}"

# Flux test ortamında depodaki overlay'i yeniden uygular ve buradaki kova değerlerini geri alır.
if [ "$OVERLAY" = test ]; then
  echo "UYARI: Flux 'demleme-test' açıksa önce 'flux suspend kustomization demleme-test' çalıştırın; yoksa S3 değerleri geri alınır." >&2
fi

echo "-- Yer tutucu denetimi"
"$GECICI/k8s/imaj-yer-tutucu-denetle.sh" "$GECICI/k8s/overlays/$OVERLAY"
[ "$UYGULANAN" = "$GECICI/k8s/overlays/$OVERLAY" ] || "$GECICI/k8s/imaj-yer-tutucu-denetle.sh" "$UYGULANAN"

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
CRDLER=(gateways.gateway.networking.k8s.io httproutes.gateway.networking.k8s.io)
if [ "$OVERLAY" = dev ]; then
  # GKE Gateway denetleyicisi (Terraform gateway_api_config) bu CRD'yi kurar.
  CRDLER+=(healthcheckpolicies.networking.gke.io)
else
  CRDLER+=(authorizationpolicies.security.istio.io peerauthentications.security.istio.io)
fi
for crd in "${CRDLER[@]}"; do
  if ! kubectl --context "$KCTX" get crd "$crd" -o name >/dev/null 2>&1; then
    echo "  EKSİK CRD: $crd"; eksik=1
  fi
done
for s in demleme-dis-servisler demleme-migrate; do
  if ! k get secret "$s" -o name >/dev/null 2>&1; then
    echo "  EKSİK Secret: $NAMESPACE/$s (altyapi/scripts/gcp-sirlar.sh)"; eksik=1
  fi
done
if ! k get secret demleme-oauth2-proxy -o name >/dev/null 2>&1; then
  echo "  UYARI: $NAMESPACE/demleme-oauth2-proxy yok; destek paneli (oauth2-proxy) başlamaz."
fi
if [ "$OVERLAY" != dev ] && ! k get secret demleme-kenar-tls -o name >/dev/null 2>&1; then
  echo "  UYARI: $NAMESPACE/demleme-kenar-tls yok; kenar HTTPS açılmaz (Cloudflare Origin CA; GCP-HAZIRLIK.md › 6.10)."
fi
if [ "$eksik" = 1 ]; then
  if [ "$YES" = 1 ]; then echo "HATA: ön koşul eksik; dağıtım yapılmadı." >&2; exit 1; fi
  echo "  (kuru çalıştırma: eksikler yalnız raporlandı)"
fi

echo "-- Uygulama"
# Job şablonu değişmez: yeni etiketle göç için eski Job silinir (altyapi/k8s/README.md › Göç).
calistir k delete job migrate --ignore-not-found
calistir kubectl --context "$KCTX" apply -k "$UYGULANAN"

if [ "$YES" = 1 ]; then
  echo "-- Göç bekleniyor"
  k wait --for=condition=complete job/migrate --timeout=15m
  for d in "${UYGULAMA_DEPLOYLARI[@]}"; do
    k rollout status "deployment/$d" --timeout=10m
  done
  echo "Tamam. Duman testi: altyapi/GCP-HAZIRLIK.md › 7."
fi
kuru_uyari
