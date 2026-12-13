#!/bin/sh
# Loads generated secrets into the environment, then starts the given command.
# Values already present in the environment (from .env) always win. Nothing here
# prints a secret.
set -eu
secrets_dir="${NENNBOX_DATA_DIR:-/data}/secrets"
for name in STAFF_EMAIL_CODE_KEY TEAM_INVITATION_TOKEN_KEY SETUP_TOKEN POSTGRES_PASSWORD; do
  eval "current=\${$name:-}"
  if [ -z "$current" ] && [ -r "$secrets_dir/$name" ]; then
    value="$(cat "$secrets_dir/$name")"
    export "$name=$value"
  fi
done
if [ -z "${DATABASE_URL:-}" ] && [ -n "${POSTGRES_PASSWORD:-}" ]; then
  encoded_password="$(node -e 'process.stdout.write(encodeURIComponent(process.env.POSTGRES_PASSWORD))')"
  export DATABASE_URL="postgres://nennbox:${encoded_password}@postgres:5432/nennbox"
fi
exec "$@"
