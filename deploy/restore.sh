#!/usr/bin/env bash
# Restores a backup made by deploy/backup.sh. DESTRUCTIVE: replaces the database
# and the data volume of this installation.
#   deploy/restore.sh <backup-directory>
set -euo pipefail
cd "$(dirname "$0")/.."
source_dir="${1:-}"
[[ -f "$source_dir/database.dump" && -f "$source_dir/data.tar.gz" ]] || {
  echo "Usage: deploy/restore.sh <backup-directory> (needs database.dump and data.tar.gz)" >&2
  exit 1
}
if [[ "${NENNBOX_RESTORE_CONFIRM:-}" != "yes" ]]; then
  read -r -p "This replaces the current database and uploads. Type 'restore' to continue: " answer
  [[ "$answer" == "restore" ]] || { echo "Aborted."; exit 1; }
fi
compose=(docker compose)
if [[ ! -f .env && -f "$source_dir/env" ]]; then cp "$source_dir/env" .env; chmod 600 .env; fi
"${compose[@]}" down
# Start from an empty database volume: the restored secrets carry the matching password.
docker volume rm "${COMPOSE_PROJECT_NAME:-nennbox}_nennbox-postgres" >/dev/null 2>&1 || true
"${compose[@]}" run --rm --no-deps -T --entrypoint sh init -c 'find /data -mindepth 1 -delete'
"${compose[@]}" run --rm --no-deps -T --entrypoint tar init -xzf - -C /data < "$source_dir/data.tar.gz"
"${compose[@]}" up -d --wait postgres
"${compose[@]}" exec -T postgres pg_restore -U nennbox -d nennbox --clean --if-exists --no-owner < "$source_dir/database.dump"
"${compose[@]}" up -d --wait
echo "Restore finished. Open the address from NENNBOX_DOMAIN and sign in."
