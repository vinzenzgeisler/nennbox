#!/bin/sh
# Runs as root inside the official postgres image: reads the generated database
# password (file mode 0600, owned by the app user) and hands it to the stock entrypoint.
set -eu
file="/run/nennbox/secrets/POSTGRES_PASSWORD"
if [ -z "${POSTGRES_PASSWORD:-}" ] && [ -r "$file" ]; then
  POSTGRES_PASSWORD="$(cat "$file")"
  export POSTGRES_PASSWORD
fi
exec docker-entrypoint.sh "$@"
