#!/usr/bin/env bash
# Start PostgreSQL, Redis, NATS (Docker) and fake-oidc, engine-service, api (native) for E36.
# Run from the repository root after the cargo build. Local development values only.
# Usage: stack.sh <log-dir>
set -eu
LOG=$1; BIN=$PWD/sunucu/target-yerel/debug
docker run -d --name e36-pg -e POSTGRES_USER=demleme -e POSTGRES_PASSWORD=demleme-yerel \
  -e POSTGRES_DB=demleme -p 127.0.0.1:55432:5432 postgres:17-alpine >/dev/null 2>&1 || docker start e36-pg >/dev/null
docker run -d --name e36-redis -p 127.0.0.1:56379:6379 redis:7-alpine >/dev/null 2>&1 || docker start e36-redis >/dev/null
docker run -d --name e36-nats -p 127.0.0.1:54222:4222 nats:2-alpine -js >/dev/null 2>&1 || docker start e36-nats >/dev/null
until docker exec e36-pg pg_isready -h 127.0.0.1 -U demleme >/dev/null 2>&1; do sleep 1; done
export RUST_LOG=info
MIGRATE_DATABASE_URL=postgres://demleme:demleme-yerel@127.0.0.1:55432/demleme \
  APP_API_PASSWORD=demleme-api-yerel APP_WORKER_PASSWORD=demleme-worker-yerel "$BIN/migrate" >"$LOG/migrate.log" 2>&1
PORT=59000 PUBLIC_URL=http://127.0.0.1:59000 nohup "$BIN/fake-oidc" >"$LOG/oidc.log" 2>&1 &
echo $! >"$LOG/oidc.pid"
export DATABASE_URL=postgres://app_api:demleme-api-yerel@127.0.0.1:55432/demleme
export REDIS_URL=redis://127.0.0.1:56379 NATS_URL=nats://127.0.0.1:54222
PORT=55051 SERVICE_NAME=engine-service nohup "$BIN/engine-service" >"$LOG/engine.log" 2>&1 &
echo $! >"$LOG/engine.pid"
sleep 2
O=http://127.0.0.1:59000
PORT=58080 SERVICE_NAME=api ENGINE_URL=http://127.0.0.1:55051 \
  APPLE_CLIENT_IDS=com.demleme.app.dev APPLE_ISSUER=$O/apple APPLE_JWKS_URL=$O/apple/jwks \
  GOOGLE_CLIENT_IDS=demleme-dev.apps.googleusercontent.example GOOGLE_ISSUER=$O/google GOOGLE_JWKS_URL=$O/google/jwks \
  GOOGLE_WEB_CLIENT_ID=demleme-dev.apps.googleusercontent.example GOOGLE_AUTHORIZE_URL=$O/google/authorize \
  GOOGLE_WEB_TOKEN_URL=$O/google/token GOOGLE_CLIENT_SECRET=demleme-yerel-google-gizli \
  WEB_BASE_URL=http://localhost:4317 CSRF_HMAC_KEY=demleme-yerel-csrf-anahtari \
  PROVIDER_TOKEN_KEY=ZGVtbGVtZS1sb2NhbC1wcm92aWRlci1rZXktMDAwMDE= RATE_LIMIT_IP_PER_MINUTE=10000 \
  RATE_LIMIT_USER_PER_MINUTE=10000 RATE_LIMIT_WORKSPACE_PER_MINUTE=10000 \
  nohup "$BIN/api" >"$LOG/api.log" 2>&1 &
echo $! >"$LOG/api.pid"
for _ in $(seq 60); do curl -fsS --noproxy '*' http://127.0.0.1:58080/healthz >/dev/null 2>&1 && exit 0; sleep 1; done
echo "api did not become healthy" >&2; tail -n 30 "$LOG/api.log" >&2; exit 1
