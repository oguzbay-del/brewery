#!/usr/bin/env bash
# Secret Manager değerlerini Kubernetes Secret'larına yazar ve göç rolünü (app_migrate) açar.
# Tek liste: altyapi/terraform/sirlar.json (Terraform aynı listeden boş kap açar). Değer depoya,
# ekrana ya da komut satırına yazılmaz; yalnız ad ve anahtar adı yazdırılır.
#
# Kullanım:
#   altyapi/scripts/gcp-sirlar.sh --project <proje> [--env dev] [--yes]
#
# Ne yapar:
#   1. Her sır için Secret Manager'da <önek><id> adında etkin sürüm var mı denetler
#      (önek: demleme-<env>-<us|uk>-; SECRET_PREFIX ile ezilir). Zorunlu sır eksikse --yes durur.
#   2. Türetilen anahtarları kurar: DATABASE_URL (app_api), WORKER_DATABASE_URL (app_worker),
#      MIGRATE_DATABASE_URL (app_migrate) Cloud SQL özel IP'siyle ve sslmode=require; REDIS_URL
#      Memorystore adresi ve AUTH dizesiyle. Redis TLS açıksa (test, canli) adres rediss:// olur ve
#      örneğin CA sertifikaları REDIS_CA_CERT anahtarına yazılır (CA döndürülünce betik yeniden çalışır).
#   3. Cloud SQL'de app_migrate kullanıcısı yoksa açar (parola: migrate-db-password). Cloud SQL'in
#      yerleşik kullanıcıları cloudsqlsuperuser üyesidir: CREATEROLE ve veritabanı sahipliği göçün
#      istediği yetkidir (sunucu/migrations/0002_roller.sql).
#   4. demleme ad alanında Secret'ları sunucu tarafı apply ile yazar (last-applied ek açıklaması yok).
#
# Seçenekler: ortak seçenekler (--env, --region, --project, --yes, --canli). Ortam değişkeniyle
# ezilebilir: SQL_IP, REDIS_HOST, REDIS_PORT, SECRET_PREFIX, DB_NAME.
#
# Gereken: gcloud, kubectl, python3. Yetki: secretmanager.secretAccessor (sırlarda),
# cloudsql.admin (kullanıcı açma), redis.viewer + redis.instances.getAuthString, küme içinde Secret yazma.
set -euo pipefail
# shellcheck source=gcp-ortak.sh
source "$(dirname "$0")/gcp-ortak.sh"
ortak_arg "$0" "$@"
set -- "${ARGS_KALAN[@]+"${ARGS_KALAN[@]}"}"
[ $# -eq 0 ] || { echo "HATA: bilinmeyen argüman: $1" >&2; exit 2; }
ortak_hazirla
canli_denetle

KOK="$(cd "$(dirname "$0")/../.." && pwd)"
LISTE="$KOK/altyapi/terraform/sirlar.json"
ONEK="${SECRET_PREFIX:-${AD}-}"
DB_NAME="${DB_NAME:-demleme}"
MIGRATE_ROLU="app_migrate"
GECICI="$(mktemp -d)"
chmod 700 "$GECICI"
trap 'rm -rf "$GECICI"' EXIT

echo "== Sırlar: proje=$PROJECT_ID ortam=$ENV_ADI önek=$ONEK"

# Satır biçimi: id|secret|anahtar|zorunlu (secret ve anahtar boş olabilir).
mapfile -t SATIRLAR < <(python3 -I -c '
import json, sys
for s in json.load(open(sys.argv[1]))["sirlar"]:
    print("|".join([s["id"], s["secret"] or "", s["anahtar"] or "", "1" if s["zorunlu"] else "0"]))
' "$LISTE")

# Her Kubernetes Secret'ı için dosya listesi: KEY=yol (değerler yalnız geçici dizinde).
declare -A DOSYALAR=()
ekle() { DOSYALAR[$1]+=" $2=$3"; }

echo "-- Secret Manager"
eksik_zorunlu=0
for satir in "${SATIRLAR[@]}"; do
  IFS='|' read -r id secret anahtar zorunlu <<<"$satir"
  ad="${ONEK}${id}"
  if [ "$YES" = 1 ]; then
    if gcloud secrets versions access latest --secret "$ad" --project "$PROJECT_ID" \
      --out-file "$GECICI/$id" >/dev/null 2>&1; then
      durum=var
    else
      durum=yok
    fi
  elif gcloud secrets versions describe latest --secret "$ad" --project "$PROJECT_ID" \
    --format='value(state)' >/dev/null 2>&1; then
    durum=var
  else
    durum=yok
  fi
  if [ "$durum" = yok ]; then
    if [ "$zorunlu" = 1 ]; then echo "  EKSİK (zorunlu): $ad"; eksik_zorunlu=1; else echo "  yok (isteğe bağlı): $ad"; fi
    continue
  fi
  echo "  var: $ad"
  if [ -n "$secret" ]; then ekle "$secret" "$anahtar" "$GECICI/$id"; fi
done
if [ "$eksik_zorunlu" = 1 ] && [ "$YES" = 1 ]; then
  echo "HATA: zorunlu sır eksik; hiçbir şey değiştirilmedi. Değer girme: gcloud secrets versions add <ad> --data-file=-" >&2
  exit 1
fi

echo "-- Cloud SQL ve Redis adresleri"
SQL_IP="${SQL_IP:-$(gcloud sql instances describe "$SQL_INSTANCE" --project "$PROJECT_ID" --format='value(ipAddresses[0].ipAddress)' 2>/dev/null || true)}"
REDIS_HOST="${REDIS_HOST:-$(gcloud redis instances describe "$REDIS_INSTANCE" --region "$REGION" --project "$PROJECT_ID" --format='value(host)' 2>/dev/null || true)}"
REDIS_PORT="${REDIS_PORT:-$(gcloud redis instances describe "$REDIS_INSTANCE" --region "$REGION" --project "$PROJECT_ID" --format='value(port)' 2>/dev/null || true)}"
REDIS_PORT="${REDIS_PORT:-6379}"
REDIS_TLS="$(gcloud redis instances describe "$REDIS_INSTANCE" --region "$REGION" --project "$PROJECT_ID" --format='value(transitEncryptionMode)' 2>/dev/null || true)"
echo "  sql=$SQL_INSTANCE ip=${SQL_IP:-?}  redis=$REDIS_INSTANCE adres=${REDIS_HOST:-?}:$REDIS_PORT tls=${REDIS_TLS:-?}"
for d in "$SQL_IP" "$REDIS_HOST" "$REDIS_PORT"; do
  case "$d" in *[!0-9A-Za-z.:-]*) echo "HATA: geçersiz adres: '$d'" >&2; exit 2 ;; esac
done
case "$REDIS_TLS" in
  SERVER_AUTHENTICATION) REDIS_SEMA=rediss ;;
  DISABLED) REDIS_SEMA=redis ;;
  *)
    # Bilinmeyen kipte düz metin adres yazma.
    if [ "$YES" = 1 ]; then echo "HATA: Redis aktarım şifrelemesi okunamadı: '$REDIS_TLS'" >&2; exit 1; fi
    REDIS_SEMA=redis ;;
esac
if [ -z "$SQL_IP" ] || [ -z "$REDIS_HOST" ]; then
  if [ "$YES" = 1 ]; then echo "HATA: Cloud SQL IP'si ya da Redis adresi okunamadı (önce Terraform apply)." >&2; exit 1; fi
  echo "  (kuru çalıştırma: adres eksik, yalnız raporlandı)"
fi

# Türetilen anahtarlar: parola URL'de kodlanır; değer yalnız dosyada durur.
postgres_url() { # rol parola-dosyası çıktı-dosyası
  python3 -I -c '
import sys, urllib.parse
rol, kaynak, hedef, ip, db = sys.argv[1:6]
parola = open(kaynak, encoding="utf-8").read()
with open(hedef, "w", encoding="utf-8") as f:
    f.write(f"postgres://{rol}:{urllib.parse.quote(parola, safe=str())}@{ip}:5432/{db}?sslmode=require")
' "$1" "$2" "$3" "$SQL_IP" "$DB_NAME"
}
echo "-- Türetilen anahtarlar"
if [ "$YES" = 1 ]; then
  postgres_url app_api "$GECICI/app-api-password" "$GECICI/DATABASE_URL"
  postgres_url app_worker "$GECICI/app-worker-password" "$GECICI/WORKER_DATABASE_URL"
  postgres_url "$MIGRATE_ROLU" "$GECICI/migrate-db-password" "$GECICI/MIGRATE_DATABASE_URL"
  gcloud redis instances get-auth-string "$REDIS_INSTANCE" --region "$REGION" --project "$PROJECT_ID" \
    --format='value(authString)' > "$GECICI/redis-auth"
  python3 -I -c '
import sys, urllib.parse
kaynak, hedef, host, port, sema = sys.argv[1:6]
auth = open(kaynak, encoding="utf-8").read().strip()
with open(hedef, "w", encoding="utf-8") as f:
    f.write(f"{sema}://:{urllib.parse.quote(auth, safe=str())}@{host}:{port}/0" if auth else f"{sema}://{host}:{port}/0")
' "$GECICI/redis-auth" "$GECICI/REDIS_URL" "$REDIS_HOST" "$REDIS_PORT" "$REDIS_SEMA"
  if [ "$REDIS_SEMA" = rediss ]; then
    # Döndürme sırasında iki CA vardır; hepsi yazılır (sıra önemsiz).
    gcloud redis instances describe "$REDIS_INSTANCE" --region "$REGION" --project "$PROJECT_ID" \
      --format='json(serverCaCerts)' > "$GECICI/redis-ca.json"
    python3 -I -c '
import json, sys
kaynak, hedef = sys.argv[1:3]
certs = [c["cert"].strip() for c in (json.load(open(kaynak, encoding="utf-8")) or {}).get("serverCaCerts", [])]
if not certs or any(not c.startswith("-----BEGIN CERTIFICATE-----") for c in certs):
    sys.exit("HATA: Redis TLS açık ama sunucu CA sertifikası okunamadı; hiçbir Secret yazılmadı.")
with open(hedef, "w", encoding="utf-8") as f:
    f.write("\n".join(certs) + "\n")
' "$GECICI/redis-ca.json" "$GECICI/REDIS_CA_CERT"
  fi
fi
ekle demleme-dis-servisler DATABASE_URL "$GECICI/DATABASE_URL"
ekle demleme-dis-servisler WORKER_DATABASE_URL "$GECICI/WORKER_DATABASE_URL"
ekle demleme-dis-servisler REDIS_URL "$GECICI/REDIS_URL"
if [ "$REDIS_SEMA" = rediss ]; then ekle demleme-dis-servisler REDIS_CA_CERT "$GECICI/REDIS_CA_CERT"; fi
ekle demleme-migrate MIGRATE_DATABASE_URL "$GECICI/MIGRATE_DATABASE_URL"
echo "  DATABASE_URL, WORKER_DATABASE_URL, REDIS_URL ($REDIS_SEMA://), MIGRATE_DATABASE_URL"

echo "-- Göç rolü ($MIGRATE_ROLU)"
if gcloud sql users list --instance "$SQL_INSTANCE" --project "$PROJECT_ID" --format='value(name)' 2>/dev/null \
  | grep -qx "$MIGRATE_ROLU"; then
  echo "  var (parola değişirse: gcloud sql users set-password $MIGRATE_ROLU --instance $SQL_INSTANCE)"
elif [ "$YES" = 1 ]; then
  gcloud sql users create "$MIGRATE_ROLU" --instance "$SQL_INSTANCE" --project "$PROJECT_ID" \
    --password "$(cat "$GECICI/migrate-db-password")" >/dev/null
  echo "  açıldı"
else
  echo "  [kuru] gcloud sql users create $MIGRATE_ROLU --instance $SQL_INSTANCE --project $PROJECT_ID --password <${ONEK}migrate-db-password>"
fi

kume_baglan
echo "-- Kubernetes Secret'ları ($NAMESPACE)"
for secret in $(printf '%s\n' "${!DOSYALAR[@]}" | sort); do
  read -r -a ciftler <<<"${DOSYALAR[$secret]}"
  anahtarlar=()
  argumanlar=()
  for c in "${ciftler[@]}"; do
    anahtarlar+=("${c%%=*}")
    argumanlar+=("--from-file=$c")
  done
  if [ "$secret" = demleme-kenar-tls ]; then
    # Kenar sertifikası (test, canli): Gateway, kubernetes.io/tls türü ve iki anahtarı birlikte ister.
    if [ "${#ciftler[@]}" -ne 2 ]; then
      echo "  UYARI: $secret atlandı: tls-crt ve tls-key birlikte olmalı"; continue
    fi
    argumanlar+=("--type=kubernetes.io/tls")
  fi
  if [ "$YES" = 1 ]; then
    k create secret generic "$secret" "${argumanlar[@]}" --dry-run=client -o yaml \
      | k apply --server-side --force-conflicts --field-manager=gcp-sirlar -f - >/dev/null
    echo "  yazıldı: $secret (${anahtarlar[*]})"
  else
    echo "  [kuru] kubectl -n $NAMESPACE apply secret $secret (${anahtarlar[*]})"
  fi
done
kuru_uyari
