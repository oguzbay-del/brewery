# shellcheck shell=bash disable=SC2034  # değişkenleri source eden betikler kullanır
# GCP yönetim betiklerinin ortak yardımcıları. Doğrudan çalıştırılmaz; betikler `source` eder.
#
# Ortak seçenekler (her betikte):
#   --env dev|test|canli   Terraform ortamı (varsayılan dev)
#   --region BÖLGE         us-east4 (varsayılan) veya europe-west2
#   --project KİMLİK       GCP proje kimliği (ya da PROJECT_ID / GCP_PROJECT_ID ortam değişkeni)
#   --yes                  Değiştiren komutları gerçekten çalıştır. Yoksa yalnız yazdırır (kuru çalıştırma).
#   --canli                canli ortamında değiştiren komut için ikinci onay (--yes ile birlikte)
#   -h, --help             Yardım
#
# Adlar Terraform ile aynı kuralla türetilir: demleme-<env>-<us|uk> (envs/*/main.tf, local.name).
# Ortam değişkeniyle ezilebilir: CLUSTER, SQL_INSTANCE, SQL_PREFIX, REDIS_INSTANCE, NAMESPACE, GCP_REGISTRY.
# DRY_RUN=1 her durumda kuru çalıştırmayı zorlar.

ENV_ADI="${ENV_ADI:-dev}"
REGION="${REGION:-${GCP_REGION:-us-east4}}"
PROJECT_ID="${PROJECT_ID:-${GCP_PROJECT_ID:-}}"
YES=0
CANLI_ONAY=0
ARGS_KALAN=()

# Betiğin başındaki yorum bloğunu yardım olarak yazar (ilk satır shebang).
yardim() {
  sed -n '2,/^set -euo pipefail/p' "$1" | sed '$d' | sed 's/^# \{0,1\}//'
}

# Ortak seçenekleri ayıklar; kalan argümanlar ARGS_KALAN dizisine gider.
ortak_arg() {
  local betik="$1"; shift
  while [ $# -gt 0 ]; do
    case "$1" in
      --env) ENV_ADI="${2:?--env değer ister}"; shift 2 ;;
      --env=*) ENV_ADI="${1#*=}"; shift ;;
      --region) REGION="${2:?--region değer ister}"; shift 2 ;;
      --region=*) REGION="${1#*=}"; shift ;;
      --project) PROJECT_ID="${2:?--project değer ister}"; shift 2 ;;
      --project=*) PROJECT_ID="${1#*=}"; shift ;;
      --yes) YES=1; shift ;;
      --canli) CANLI_ONAY=1; shift ;;
      -h|--help) yardim "$betik"; exit 0 ;;
      *) ARGS_KALAN+=("$1"); shift ;;
    esac
  done
  if [ "${DRY_RUN:-0}" = 1 ]; then YES=0; fi
}

# Adları türetir ve girdileri denetler.
ortak_hazirla() {
  case "$ENV_ADI" in dev|test|canli) ;; *) echo "HATA: --env dev, test veya canli olmalı (verilen: $ENV_ADI)" >&2; exit 2 ;; esac
  case "$REGION" in
    us-east4) KOD=us ;;
    europe-west2) KOD=uk ;;
    *) echo "HATA: --region us-east4 veya europe-west2 olmalı (verilen: $REGION)" >&2; exit 2 ;;
  esac
  if [ -z "$PROJECT_ID" ]; then
    echo "HATA: proje kimliği gerekli (--project ya da PROJECT_ID)" >&2; exit 2
  fi
  AD="demleme-${ENV_ADI}-${KOD}"
  CLUSTER="${CLUSTER:-$AD}"
  SQL_INSTANCE="${SQL_INSTANCE:-${AD}-pg}"
  SQL_PREFIX="${SQL_PREFIX:-$AD}"
  REDIS_INSTANCE="${REDIS_INSTANCE:-${AD}-redis}"
  NAMESPACE="${NAMESPACE:-demleme}"
  KAYIT="${GCP_REGISTRY:-${REGION}-docker.pkg.dev/${PROJECT_ID}/${AD}}"
  KCTX="gke_${PROJECT_ID}_${REGION}_${CLUSTER}"
}

# Değiştiren her komut buradan geçer: --yes yoksa yalnız yazdırılır.
calistir() {
  if [ "$YES" = 1 ]; then
    "$@"
  else
    printf '  [kuru] %s\n' "$*"
  fi
}

# canli ortamında değiştiren eylem için ikinci onayı ister.
canli_denetle() {
  if [ "$ENV_ADI" = canli ] && [ "$YES" = 1 ] && [ "$CANLI_ONAY" != 1 ]; then
    echo "HATA: canli ortamında değiştiren eylem --yes ile birlikte --canli ister (ürün sahibi onayı)." >&2
    exit 2
  fi
}

kuru_uyari() {
  if [ "$YES" != 1 ]; then
    echo "NOT: kuru çalıştırma. Değiştiren komutlar yalnız yazdırıldı; çalıştırmak için --yes ver."
  fi
}

# Küme kimlik bilgisini yerel kubeconfig'e yazar (bulutta bir şey değiştirmez) ve
# sonraki kubectl çağrıları için bağlamı sabitler (yanlış kümeye yazmayı önler).
kume_baglan() {
  gcloud container clusters get-credentials "$CLUSTER" --region "$REGION" --project "$PROJECT_ID" >/dev/null
}

# Sabit bağlam ve ad alanıyla kubectl.
k() {
  kubectl --context "$KCTX" -n "$NAMESPACE" "$@"
}

# Uygulama Deployment'ları ve container adları (altyapi/k8s/base; container adı = Deployment adı).
UYGULAMA_DEPLOYLARI=(api web engine-service worker ingest)
