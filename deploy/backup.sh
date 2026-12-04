#!/usr/bin/env bash
# Backup of the database and the data volume (uploads and secrets).
#   deploy/backup.sh [target-directory]      default: ./backups/<timestamp>
# Run it on the server, in the directory with docker-compose.yml. PostgreSQL must
# be running. For a consistent state of database and uploads, stop caddy, api and
# worker first (docs/self-hosting/backup-restore.md).
#
# Safe by construction:
#   - Everything is written to "<target>.partial" and verified (checksums, archive
#     listing, pg_restore --list). Only then is it renamed to "<target>".
#   - An existing target is never overwritten or modified; the script refuses.
#   - A failed run leaves no target behind, only the removed partial directory.
# Optional encryption: NENNBOX_BACKUP_AGE_RECIPIENT=<age public key> turns the result
# into "<target>.tar.age" (needs the `age` tool). Restore with
# NENNBOX_RESTORE_AGE_IDENTITY=<private key file>.
set -euo pipefail
cd "$(dirname "$0")/.."
# shellcheck source=deploy/common.sh
source deploy/common.sh
umask 077

target="${1:-backups/$(date +%Y%m%d-%H%M%S)}"
target="${target%/}"
recipient="${NENNBOX_BACKUP_AGE_RECIPIENT:-}"
final="$target"
[[ -z "$recipient" ]] || final="$target.tar.age"
partial="$target.partial"

fail() { echo "backup: $*" >&2; exit 1; }

if [[ -e "$target" || -e "$target.tar.age" ]]; then
  fail "$target already exists. Backups are never overwritten; choose a new name (for example with a timestamp)."
fi
[[ -z "$recipient" ]] || command -v age >/dev/null || fail "NENNBOX_BACKUP_AGE_RECIPIENT is set, but the 'age' tool is not installed."
mkdir -p "$(dirname "$target")"
# mkdir doubles as a lock: a second backup to the same target fails here.
mkdir -m 700 "$partial" 2>/dev/null || fail "$partial exists. If no other backup is running, it is a leftover of an interrupted run: remove it and try again."
cleanup() {
  result=$?
  rm -rf "$partial" "$target.tar.age.partial"
  if [[ $result != 0 ]]; then echo "backup: FAILED. Nothing was written to $final; existing backups are untouched." >&2; fi
}
trap cleanup EXIT

config="$(compose_config)" || fail "docker compose could not read the configuration ($config_file)."
"${compose[@]}" exec -T postgres pg_isready -U nennbox -d nennbox >/dev/null || fail "PostgreSQL is not running. Start it with: docker compose up -d --wait postgres"

"${compose[@]}" exec -T postgres pg_dump -U nennbox -d nennbox --format=custom > "$partial/database.dump"
# The data volume holds uploads and the generated secrets. Read it with the app image.
"${compose[@]}" run --rm --no-deps -T --entrypoint tar init -czf - -C /data . > "$partial/data.tar.gz"
# .env holds the SMTP password and your own settings.
if [[ -f "$config_file" ]]; then install -m 600 "$config_file" "$partial/env"; fi

# Verify what was just written before it may count as a backup.
[[ -s "$partial/database.dump" ]] || fail "the database dump is empty."
"${compose[@]}" exec -T postgres pg_restore --list < "$partial/database.dump" >/dev/null || fail "the database dump cannot be read by pg_restore."
tar -tzf "$partial/data.tar.gz" >/dev/null || fail "the data archive is damaged."
migrations="$("${compose[@]}" exec -T postgres psql -U nennbox -d nennbox -Atc 'select count(*) from drizzle.__drizzle_migrations')" || fail "could not read the schema version."
[[ "$migrations" =~ ^[0-9]+$ ]] || fail "unexpected schema version '$migrations'."

cat > "$partial/MANIFEST" <<MANIFEST
format=1
created_utc=$(date -u +%Y-%m-%dT%H:%M:%SZ)
project=$(compose_project "$config")
domain=$(compose_domain "$config")
image=$(compose_image "$config" api)
schema_migrations=$migrations
MANIFEST
(cd "$partial" && sha256sum database.dump data.tar.gz MANIFEST $([[ -f env ]] && echo env) > SHA256SUMS && sha256sum --check --strict --quiet SHA256SUMS)
chmod 600 "$partial"/*
sync

if [[ -n "$recipient" ]]; then
  tar -C "$partial" -cf - . | age -r "$recipient" -o "$target.tar.age.partial"
  # A hard link fails if the name exists, so this cannot replace another backup.
  ln "$target.tar.age.partial" "$final"
else
  # rename(2) of a directory onto an existing non-empty one fails instead of merging.
  mv -T "$partial" "$final"
fi
echo "Backup written to $final:"
ls -l "$final"
echo "It contains personal data and secrets. Store it encrypted and away from this server."
