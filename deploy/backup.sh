#!/usr/bin/env bash
# Backup of the database and the data volume (uploads and secrets).
#   deploy/backup.sh [target-directory]      default: ./backups/<timestamp>
# Run it on the server, in the directory with docker-compose.yml. The stack keeps
# running; the database dump is consistent, uploads are copied right after it.
set -euo pipefail
cd "$(dirname "$0")/.."
target="${1:-backups/$(date +%Y%m%d-%H%M%S)}"
docker_cmd=(docker)
docker info >/dev/null 2>&1 || docker_cmd=(sudo -n --preserve-env=COMPOSE_FILE,COMPOSE_PROFILES,COMPOSE_PROJECT_NAME,NENNBOX_ENV_FILE docker)
config_file="${NENNBOX_ENV_FILE:-.env}"
compose=("${docker_cmd[@]}" compose --env-file "$config_file")
mkdir -p "$target"
chmod 700 "$target"
umask 077
"${compose[@]}" exec -T postgres pg_dump -U nennbox -d nennbox --format=custom > "$target/database.dump"
# The data volume holds uploads and the generated secrets. Read it with the app image.
"${compose[@]}" run --rm --no-deps -T --entrypoint tar init -czf - -C /data . > "$target/data.tar.gz"
# .env holds the SMTP password and your own settings.
if [[ -f "$config_file" ]]; then cp "$config_file" "$target/env"; fi
chmod 600 "$target"/*
echo "Backup written to $target:"
ls -l "$target"
echo "It contains personal data and secrets. Store it encrypted and away from this server."
