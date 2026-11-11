#!/usr/bin/env bash
# Starts a local Vaultwarden that serves the built vault from apps/web/build, for the
# logged-in smoke suite. See README.md ("Logged-in run against Vaultwarden").
#
#   npm run build:bit:selfhost:dev --workspace @bitwarden/web-vault
#   apps/web/smoke/vaultwarden.sh
#
# Data (SQLite, TLS certificate) lives in .debug/vw-data, which is gitignored.
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/../../.." && pwd)"
DATA="$ROOT/.debug/vw-data"
PORT="${SMOKE_VW_PORT:-8443}"
IMAGE="vaultwarden/server:1.37.4" # 1.34.x rejects this client's register/finish payload

mkdir -p "$DATA/ssl"
if [ ! -f "$DATA/ssl/cert.pem" ]; then
  # The client refuses http:// servers, so Vaultwarden serves TLS with a self-signed certificate.
  openssl req -x509 -newkey rsa:2048 -nodes -days 365 -subj /CN=localhost \
    -addext subjectAltName=DNS:localhost \
    -keyout "$DATA/ssl/key.pem" -out "$DATA/ssl/cert.pem" 2>/dev/null
fi

docker rm -f bw-smoke >/dev/null 2>&1 || true
# Every smoke test logs in on its own, so the login and unauthenticated (prelogin) rate limits
# are raised; the defaults reject most of a parallel run with 429.
docker run -d --name bw-smoke -p "$PORT:80" \
  -v "$ROOT/apps/web/build:/web-vault:ro" \
  -v "$DATA:/data" \
  -e WEB_VAULT_FOLDER=/web-vault \
  -e DOMAIN="https://localhost:$PORT" \
  -e SIGNUPS_ALLOWED="${SMOKE_VW_SIGNUPS:-false}" \
  -e SIGNUPS_VERIFY=false \
  -e ORG_CREATION_USERS=all \
  -e LOGIN_RATELIMIT_SECONDS=1 -e LOGIN_RATELIMIT_MAX_BURST=1000 \
  -e UNAUTHENTICATED_RATELIMIT_SECONDS=1 -e UNAUTHENTICATED_RATELIMIT_MAX_BURST=1000 \
  -e ROCKET_TLS='{certs="/data/ssl/cert.pem",key="/data/ssl/key.pem"}' \
  "$IMAGE" >/dev/null

echo "Vaultwarden on https://localhost:$PORT"
