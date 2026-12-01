#!/usr/bin/env bash
set -euo pipefail

# Vérifie un déploiement :
#   scripts/ops/smoke-test.sh <url> [--staging] [--user utilisateur:motdepasse] [--cron-secret SECRET]
# --staging      exige l'en-tête X-Robots-Tag: noindex (à utiliser pour l'adresse provisoire).
# --user         identifiants d'une protection par mot de passe (curl -u), jamais affichés.
# --cron-secret  préférez la variable d'environnement CRON_SECRET (les arguments sont visibles via ps).
# Aucun secret n'est affiché. Code de sortie : 0 si tout est OK, 1 sinon.

usage() {
  echo "Usage : $0 <url> [--staging] [--user user:pass] [--cron-secret SECRET]" >&2
  exit 2
}

BASE=""
SECRET="${CRON_SECRET:-}"
EXPECT_NOINDEX="false"
CURL_AUTH=()

while [ $# -gt 0 ]; do
  case "$1" in
    --cron-secret) [ $# -ge 2 ] || usage; SECRET="$2"; shift 2 ;;
    --user) [ $# -ge 2 ] || usage; CURL_AUTH=(-u "$2"); shift 2 ;;
    --staging) EXPECT_NOINDEX="true"; shift ;;
    -h|--help) usage ;;
    -*) usage ;;
    *) [ -z "$BASE" ] || usage; BASE="$1"; shift ;;
  esac
done
[ -n "$BASE" ] || usage
BASE="${BASE%/}"

FAILS=0
ok() { echo "OK     $1"; }
ko() { echo "ÉCHEC  $1"; FAILS=$((FAILS + 1)); }

# Code HTTP sur exactement 3 caractères ; 000 = pas de réponse.
http_code() { # méthode chemin [options curl...]
  local method="$1" path="$2"; shift 2
  local out
  out="$(curl -s -o /dev/null -w '%{http_code}' --max-time 20 -X "$method" ${CURL_AUTH[@]+"${CURL_AUTH[@]}"} "$@" "$BASE$path" 2>/dev/null || true)"
  out="${out: -3}"
  echo "${out:-000}"
}

hint_for() { # code hint
  if [ "$1" = "000" ]; then echo " (aucune réponse : problème de connexion ou de certificat TLS)"; else echo "${2:-}"; fi
}

expect_status() { # libellé méthode chemin attendu [indice] [options curl...]
  local label="$1" method="$2" path="$3" want="$4" hint="${5:-}"
  shift 5 || shift $#
  local got
  got="$(http_code "$method" "$path" "$@")"
  if [ "$got" = "$want" ]; then ok "$label (HTTP $got)"; else ko "$label : attendu $want, reçu $got$(hint_for "$got" "$hint")"; fi
}

expect_status "/api/health" GET /api/health 200 ""
for page in / /boutique /suivi /connexion; do
  expect_status "Page $page" GET "$page" 200 ""
done
expect_status "Webhook Stripe sans signature refusé" POST /api/webhooks/stripe 400 " (vérifier STRIPE_WEBHOOK_SECRET et la base de données)"
expect_status "Cron sans secret refusé" POST /api/internal/cron/expire-reservations 401 ""

HEADERS="$(curl -s -D - -o /dev/null --max-time 20 ${CURL_AUTH[@]+"${CURL_AUTH[@]}"} "$BASE/" 2>/dev/null | tr -d '\r' || true)"
if printf '%s\n' "$HEADERS" | grep -qi '^content-security-policy:'; then ok "En-tête Content-Security-Policy"; else ko "En-tête Content-Security-Policy absent"; fi
if printf '%s\n' "$HEADERS" | grep -qi '^x-content-type-options:'; then ok "En-tête X-Content-Type-Options"; else ko "En-tête X-Content-Type-Options absent"; fi
if [ "$EXPECT_NOINDEX" = "true" ]; then
  if printf '%s\n' "$HEADERS" | grep -i '^x-robots-tag:' | grep -qi 'noindex'; then ok "X-Robots-Tag noindex (staging)"; else ko "X-Robots-Tag noindex absent (staging)"; fi
fi

if [ -n "$SECRET" ]; then
  got="$(http_code POST /api/internal/cron/expire-reservations -H "Authorization: Bearer $SECRET")"
  if [ "$got" = "200" ]; then ok "Cron avec secret (HTTP 200)"; else ko "Cron avec secret : attendu 200, reçu $got$(hint_for "$got" "")"; fi
else
  echo "IGNORÉ Cron avec secret (aucun secret fourni)"
fi

if [ "$FAILS" -eq 0 ]; then echo "Résultat : toutes les vérifications sont OK."; exit 0; fi
echo "Résultat : $FAILS vérification(s) en ÉCHEC."
exit 1
