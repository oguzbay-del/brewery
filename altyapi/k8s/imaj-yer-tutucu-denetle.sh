#!/usr/bin/env bash
# Overlay çıktısında imaj yer tutucusu kalmış mı denetler (ADR-0019, #1061).
# Kullanım: altyapi/k8s/imaj-yer-tutucu-denetle.sh <overlay-dizini>
# Çıkış 1: `KAYIT-DEFTERI`, `:SURUM`, `BUNDLE-KIMLIGI` ya da `TF-CIKTISI` (dev overlay'inin Terraform
# çıktısı yer tutucusu) ya da `.invalid` konak adı (base/gateway.yaml) çıktıda duruyor. Çıkış 0: yok.
# Depodaki dev, test ve canlı overlay'leri yer tutucu taşır; CI imaj etiketini yazdıktan sonra bu denetimi dağıtım işinde çalıştırır.
set -euo pipefail
dir="${1:?overlay dizini gerekli}"
if command -v kustomize >/dev/null 2>&1; then out=$(kustomize build "$dir"); else out=$(kubectl kustomize "$dir"); fi
if hits=$(printf '%s\n' "$out" | grep -nE 'KAYIT-DEFTERI|:SURUM|BUNDLE-KIMLIGI|TF-CIKTISI|\.invalid\b'); then
  echo "HATA: $dir içinde yer tutucu kaldı:" >&2
  printf '%s\n' "$hits" >&2
  exit 1
fi
echo "tamam: $dir yer tutucu içermiyor"
