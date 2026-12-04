#!/usr/bin/env bash
# One isolated stack at a time across lanes. Never touches the operator's .env.
set -euo pipefail
cd "$(dirname "$0")/.."
exec 9>/tmp/nennbox-isolated-smoke.lock
flock -w "${SMOKE_LOCK_TIMEOUT:-300}" 9 || exit 75
free -m
runtime=$(mktemp -d)
chmod 700 "$runtime"
umask 077
export NENNBOX_ENV_FILE="$runtime/compose.env"
export COMPOSE_PROJECT_NAME="nb-dist-$$"
cat > "$NENNBOX_ENV_FILE" <<EOF
NENNBOX_DOMAIN=localhost
CANONICAL_BASE_URL=https://localhost:18443
SMTP_HOST=mailpit
SMTP_PORT=1025
SMTP_SECURE=false
SMTP_ALLOW_INSECURE=true
SMTP_FROM=nennbox@example.org
NENNBOX_IMAGE=nennbox-smoke-app
NENNBOX_WEB_IMAGE=nennbox-smoke-web
NENNBOX_VERSION=$COMPOSE_PROJECT_NAME
EOF
docker_cmd=(docker)
docker info >/dev/null 2>&1 || docker_cmd=(sudo -n --preserve-env=COMPOSE_FILE,COMPOSE_PROFILES,COMPOSE_PROJECT_NAME,NENNBOX_ENV_FILE docker)
compose=("${docker_cmd[@]}" compose --project-name "$COMPOSE_PROJECT_NAME" --env-file "$NENNBOX_ENV_FILE" -f docker-compose.yml -f deploy/compose.smoke.yml --profile dev)
cleanup() {
  result=$?
  if [[ $result != 0 ]]; then "${compose[@]}" logs --tail=80; fi
  "${compose[@]}" down --volumes --remove-orphans || true
  "${docker_cmd[@]}" image rm "nennbox-smoke-app:$COMPOSE_PROJECT_NAME" "nennbox-smoke-web:$COMPOSE_PROJECT_NAME" >/dev/null 2>&1 || true
  rm -rf "$runtime"
  exit "$result"
}
trap cleanup EXIT
trap 'exit 130' INT
trap 'exit 143' TERM
"${compose[@]}" build --pull
"${compose[@]}" up -d --wait --wait-timeout 180
curl --fail --silent --insecure https://localhost:18443/health
export NENNBOX_SMOKE_COMPOSE
# The encrypted-backup round trip needs the age tool (CI installs it).
if command -v age >/dev/null && command -v age-keygen >/dev/null; then export NENNBOX_SMOKE_AGE=1; fi
NENNBOX_SMOKE_COMPOSE=$(node -e 'console.log(JSON.stringify(process.argv.slice(1)))' "${compose[@]}")
node scripts/docker-first-start.mjs
# A repeated deployment preserves generated secrets and existing administrator.
"${compose[@]}" up -d --wait --wait-timeout 180
curl --fail --silent --insecure https://localhost:18443/health
