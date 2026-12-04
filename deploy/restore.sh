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
docker_cmd=(docker)
docker info >/dev/null 2>&1 || docker_cmd=(sudo -n --preserve-env=COMPOSE_FILE,COMPOSE_PROFILES,COMPOSE_PROJECT_NAME,NENNBOX_ENV_FILE docker)
config_file="${NENNBOX_ENV_FILE:-.env}"
compose=("${docker_cmd[@]}" compose --env-file "$config_file")
if [[ ! -f "$config_file" && -f "$source_dir/env" ]]; then cp "$source_dir/env" "$config_file"; chmod 600 "$config_file"; fi
# Resolve the actual volume name, including a project name supplied in .env.
"${compose[@]}" create --no-deps postgres >/dev/null
postgres_id=$("${compose[@]}" ps -aq postgres)
postgres_volume=$("${docker_cmd[@]}" inspect --format '{{range .Mounts}}{{if eq .Destination "/var/lib/postgresql/data"}}{{.Name}}{{end}}{{end}}' "$postgres_id")
[[ -n "$postgres_volume" ]] || { echo "No database volume found; aborting." >&2; exit 1; }
"${compose[@]}" down
# Start from an empty database volume: the restored secrets carry the matching password.
"${docker_cmd[@]}" volume rm "$postgres_volume" >/dev/null
"${compose[@]}" run --rm --no-deps -T --entrypoint sh init -c 'find /data -mindepth 1 -delete'
"${compose[@]}" run --rm --no-deps -T --entrypoint tar init -xzf - -C /data < "$source_dir/data.tar.gz"
"${compose[@]}" up -d --wait postgres
"${compose[@]}" exec -T postgres pg_restore -U nennbox -d nennbox --clean --if-exists --no-owner --exit-on-error < "$source_dir/database.dump"
"${compose[@]}" up -d --wait
echo "Restore finished. Open the address from NENNBOX_DOMAIN and sign in."
