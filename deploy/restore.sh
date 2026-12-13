#!/usr/bin/env bash
# Restores a backup made by deploy/backup.sh. DESTRUCTIVE for the current state of
# this installation, but only after the backup has proven to be restorable.
#   deploy/restore.sh <backup-directory | backup.tar.age>
#
# Order of work (nothing is changed before step 4):
#   1. Verify the backup: required files, SHA256SUMS, archive listing, manifest.
#   2. Show which installation will be replaced; require the project name to be typed.
#   3. Rehearse: load the dump into a throw-away PostgreSQL, unpack the data archive
#      into a scratch volume, check the schema version against the installed image.
#   4. Save the current state to backups/pre-restore-<timestamp> (aborts if that fails).
#   5. Replace the installation. If this fails, the saved state is restored again.
# Encrypted backups (.tar.age): NENNBOX_RESTORE_AGE_IDENTITY=<private key file>.
# Unattended use: NENNBOX_RESTORE_CONFIRM=<project name> (the word "yes" is not enough).
set -euo pipefail
cd "$(dirname "$0")/.."
# shellcheck source=deploy/common.sh
source deploy/common.sh
umask 077

fail() { echo "restore: $*" >&2; exit 1; }
source_arg="${1:-}"
[[ -n "$source_arg" && ( -d "$source_arg" || -f "$source_arg" ) ]] || fail "usage: deploy/restore.sh <backup-directory | backup.tar.age>"

stamp="$(date +%Y%m%d-%H%M%S)-$$"
work=""
check_container=""
scratch_volumes=()
services_stopped=0
destructive=0
pre=""
pre_kind=logical
cleanup() {
  result=$?
  [[ -z "$check_container" ]] || "${docker_cmd[@]}" rm -f "$check_container" >/dev/null 2>&1 || true
  for volume in "${scratch_volumes[@]}"; do "${docker_cmd[@]}" volume rm -f "$volume" >/dev/null 2>&1 || true; done
  [[ -z "$work" ]] || rm -rf "$work"
  if [[ $result != 0 && $destructive == 0 ]]; then
    echo "restore: ABORTED before any change to the installation (the database and uploads are untouched)." >&2
    if [[ $services_stopped == 1 ]]; then echo "restore: caddy, api and worker were stopped for the safety backup; start them with: docker compose up -d" >&2; fi
  fi
  if [[ $result != 0 && $destructive == 1 ]]; then
    echo "restore: interrupted or failed after replacement began; installation may be incomplete. Previous state: ${pre:-none}. Source backup: $source_arg. See docs/self-hosting/backup-restore.md for recovery." >&2
  fi
  return "$result"
}
trap cleanup EXIT
trap 'exit 130' INT
trap 'exit 143' TERM

# --- 1. Verify the backup (no Docker needed) ---------------------------------------
src="$source_arg"
if [[ -f "$source_arg" ]]; then
  [[ "$source_arg" == *.tar.age ]] || fail "$source_arg is a file but not a .tar.age backup."
  command -v age >/dev/null || fail "the 'age' tool is needed for encrypted backups."
  [[ -r "${NENNBOX_RESTORE_AGE_IDENTITY:-}" ]] || fail "set NENNBOX_RESTORE_AGE_IDENTITY to the age private key file."
  mkdir -p backups
  work="$(mktemp -d backups/.restore-XXXXXX)"
  age -d -i "$NENNBOX_RESTORE_AGE_IDENTITY" "$source_arg" | tar -xf - -C "$work" || fail "$source_arg could not be decrypted or unpacked."
  src="$work"
fi
for file in database.dump data.tar.gz SHA256SUMS MANIFEST; do
  [[ -s "$src/$file" ]] || fail "$src/$file is missing or empty. This is not a complete backup."
done
required=(database.dump data.tar.gz MANIFEST)
[[ ! -e "$src/env" ]] || required+=(env)
for file in "${required[@]}"; do
  grep -qE "^[0-9a-f]{64}  $file\$" "$src/SHA256SUMS" || fail "SHA256SUMS does not cover $file."
done
(cd "$src" && sha256sum --check --strict --quiet SHA256SUMS) || fail "checksum mismatch: the backup is damaged or was modified."
tar -tzf "$src/data.tar.gz" >/dev/null || fail "data.tar.gz is not a valid archive."
grep -qx 'format=1' "$src/MANIFEST" || fail "unknown backup format in MANIFEST."
backup_migrations="$(sed -n 's/^schema_migrations=//p' "$src/MANIFEST")"
[[ "$backup_migrations" =~ ^[0-9]+$ ]] || fail "MANIFEST has no valid schema version."
echo "Backup verified: $(sed -n 's/^created_utc=//p' "$src/MANIFEST"), image $(sed -n 's/^image=//p' "$src/MANIFEST")."

# --- 2. Identify the target and ask --------------------------------------------------
# A missing .env is taken from the backup; an existing one is never replaced.
install_env=0
if [[ ! -f "$config_file" && -f "$src/env" ]]; then
  install_env=1
  # Both interpolation and the services' env_file must use the backup until
  # confirmation. Keep config_file unchanged: that is the installation target.
  export NENNBOX_ENV_FILE="$(realpath "$src/env")"
  compose=("${docker_cmd[@]}" compose --env-file "$NENNBOX_ENV_FILE")
fi
config="$(compose_config)" || fail "docker compose cannot read the configuration ($config_file). Is this the installation directory?"
project="$(compose_project "$config")"
domain="$(compose_domain "$config")"
data_volume="$(compose_volume "$config" nennbox-data)"
postgres_volume="$(compose_volume "$config" nennbox-postgres)"
app_image="$(compose_image "$config" api)"
postgres_image="$(compose_image "$config" postgres)"
[[ -n "$project" && -n "$data_volume" && -n "$postgres_volume" && -n "$app_image" && -n "$postgres_image" ]] || fail "could not determine project, volumes and images from the Compose configuration."
cat <<SUMMARY
This will REPLACE the installation:
  project : $project
  domain  : $domain
  volumes : $postgres_volume, $data_volume
  backup  : $source_arg
  image   : $app_image
The current state is saved to backups/pre-restore-$stamp first.
SUMMARY
if [[ "${NENNBOX_RESTORE_CONFIRM:-}" != "$project" ]]; then
  if [[ -n "${NENNBOX_RESTORE_CONFIRM:-}" ]]; then fail "NENNBOX_RESTORE_CONFIRM must equal the project name '$project'."; fi
  [[ -t 0 ]] || fail "not interactive: set NENNBOX_RESTORE_CONFIRM=$project to confirm."
  read -r -p "Type the project name '$project' to continue: " answer
  [[ "$answer" == "$project" ]] || fail "aborted: the project name did not match."
fi

if [[ -n "${NENNBOX_RESTORE_SKIP_SAFETY:-}" && "$NENNBOX_RESTORE_SKIP_SAFETY" != "$project" ]]; then
  fail "NENNBOX_RESTORE_SKIP_SAFETY must equal the project name '$project'."
fi
if [[ $install_env == 1 ]]; then
  install -m 600 "$src/env" "$config_file"
  export NENNBOX_ENV_FILE="$config_file"
  compose=("${docker_cmd[@]}" compose --env-file "$config_file")
fi

# --- 3. Rehearse in throw-away containers and volumes -----------------------------------
stage_data() { # <data.tar.gz> <volume>: unpack as root so owners and modes survive
  "${docker_cmd[@]}" run --rm -i --user 0 --entrypoint tar -v "$2:/stage" "$app_image" -xzf - -C /stage < "$1"
}
scratch="${project}-restore-$stamp"
scratch_volumes+=("$scratch")
"${docker_cmd[@]}" volume create "$scratch" >/dev/null || fail "cannot create a scratch volume."
stage_data "$src/data.tar.gz" "$scratch" || fail "the data archive could not be unpacked."
"${docker_cmd[@]}" run --rm --user 0 --entrypoint test -v "$scratch:/stage:ro" "$app_image" -d /stage/secrets || fail "the data archive contains no secrets directory; it is not a NENNBOX backup."

image_migrations="$("${docker_cmd[@]}" run --rm --entrypoint node "$app_image" -e "console.log(JSON.parse(require('node:fs').readFileSync('/app/packages/adapter-postgres/migrations/meta/_journal.json','utf8')).entries.length)")" || fail "could not read the schema version of $app_image."
(( backup_migrations <= image_migrations )) || fail "the backup has $backup_migrations schema migrations, but $app_image only knows $image_migrations. Set NENNBOX_VERSION to the version that made the backup (or newer)."

check_container="nennbox-restore-check-$$"
"${docker_cmd[@]}" run -d --name "$check_container" --network none --tmpfs /var/lib/postgresql/data \
  -e POSTGRES_USER=nennbox -e POSTGRES_DB=nennbox -e POSTGRES_PASSWORD=rehearsal "$postgres_image" >/dev/null || fail "cannot start the rehearsal database."
for _ in $(seq 1 60); do
  "${docker_cmd[@]}" exec "$check_container" pg_isready -h 127.0.0.1 -U nennbox -d nennbox >/dev/null 2>&1 && break
  sleep 1
done
"${docker_cmd[@]}" exec "$check_container" pg_isready -h 127.0.0.1 -U nennbox -d nennbox >/dev/null || fail "the rehearsal database did not start."
"${docker_cmd[@]}" exec -i "$check_container" pg_restore --list < "$src/database.dump" >/dev/null || fail "database.dump cannot be read by pg_restore."
"${docker_cmd[@]}" exec -i "$check_container" pg_restore -U nennbox -d nennbox --clean --if-exists --no-owner --exit-on-error < "$src/database.dump" || fail "database.dump does not load into an empty database."
rehearsed="$("${docker_cmd[@]}" exec "$check_container" psql -U nennbox -d nennbox -Atc 'select count(*) from drizzle.__drizzle_migrations')" || fail "the rehearsal database has no schema version."
[[ "$rehearsed" == "$backup_migrations" ]] || fail "the dump has $rehearsed schema migrations, the manifest says $backup_migrations."
"${docker_cmd[@]}" rm -f "$check_container" >/dev/null; check_container=""
echo "Rehearsal succeeded: the dump loads and the archive unpacks."

# --- 4. Save the current state ---------------------------------------------------------
# Physical safety copies are only made with the entire stack stopped. They are
# forensic/recovery copies, not a claim that a corrupt database becomes healthy.
# An inspect failure is not proof of absence: fail closed on daemon/permission errors.
volume_state() {
  local detail
  if detail="$("${docker_cmd[@]}" volume inspect "$1" 2>&1)"; then
    volume_present=1
  elif grep -qi 'no such volume' <<< "$detail"; then
    volume_present=0
  else
    echo "restore: cannot determine whether volume $1 exists: $detail" >&2
    return 1
  fi
}
raw_copy() {
  mkdir -m 700 "$pre" || return 1
  for pair in "postgres:$postgres_volume" "data:$data_volume"; do
    key="${pair%%:*}"; volume="${pair#*:}"
    volume_state "$volume" || return 1
    if [[ $volume_present == 1 ]]; then
      "${docker_cmd[@]}" run --rm --user 0 --entrypoint tar -v "$volume:/source:ro" "$app_image" -czf - -C /source . > "$pre/$key.tar.gz" || return 1
      tar -tzf "$pre/$key.tar.gz" >/dev/null || return 1
    else
      touch "$pre/$key.absent"
    fi
  done
  if [[ -f "$config_file" ]]; then install -m 600 "$config_file" "$pre/env" || return 1; fi
  (cd "$pre" && find . -maxdepth 1 -type f ! -name SHA256SUMS -print0 | sort -z | xargs -0 sha256sum > SHA256SUMS && sha256sum --check --strict --quiet SHA256SUMS) || return 1
  chmod 600 "$pre"/* || return 1
  sync || return 1
}
raw_rollback() {
  "${compose[@]}" down || return 1
  (cd "$pre" && sha256sum --check --strict --quiet SHA256SUMS) || return 1
  for pair in "postgres:$postgres_volume" "data:$data_volume"; do
    key="${pair%%:*}"; volume="${pair#*:}"
    volume_state "$volume" || return 1
    if [[ $volume_present == 1 ]]; then
      "${docker_cmd[@]}" volume rm "$volume" >/dev/null || return 1
    fi
    if [[ -f "$pre/$key.tar.gz" ]]; then
      "${docker_cmd[@]}" volume create "$volume" >/dev/null || return 1
      "${docker_cmd[@]}" run --rm -i --user 0 --entrypoint tar -v "$volume:/stage" "$app_image" -xzf - -C /stage < "$pre/$key.tar.gz" || return 1
    fi
  done
  echo "restore: physical copies restored; the original database may still be corrupt. Services remain stopped." >&2
}
volume_state "$data_volume" || fail "volume inspection failed; nothing was replaced."
data_present=$volume_present
volume_state "$postgres_volume" || fail "volume inspection failed; nothing was replaced."
if [[ $data_present == 1 || $volume_present == 1 ]]; then
  services_stopped=1
  "${compose[@]}" stop caddy api worker
  pre="backups/pre-restore-$stamp"
  if "${compose[@]}" up -d --wait postgres && NENNBOX_BACKUP_AGE_RECIPIENT= bash deploy/backup.sh "$pre"; then
    echo "Logical safety backup saved in $pre."
  else
    [[ "${NENNBOX_RESTORE_SKIP_SAFETY:-}" == "$project" ]] || fail "the safety backup failed; nothing was replaced. For an unreadable database only, retry with NENNBOX_RESTORE_SKIP_SAFETY=$project to require offline volume copies instead."
    "${compose[@]}" stop || fail "cannot stop all services for physical safety copies."
    pre_kind=physical
    pre="backups/pre-restore-$stamp-physical"
    mkdir -p backups
    raw_copy || fail "physical safety copy failed; nothing was replaced. Partial copy retained in $pre."
    echo "WARNING: no logical safety backup. Offline volume copies saved in $pre (the database may be corrupt)." >&2
  fi
else
  echo "No existing installation found (new server): no safety backup needed."
fi

# --- 5. Replace the installation ---------------------------------------------------------
apply() { # <backup dir> <stage volume>
  volume_state "$postgres_volume" || return 1
  "${compose[@]}" down || return 1
  # An empty database volume: the restored secrets carry the matching password.
  if [[ $volume_present == 1 ]]; then
    "${docker_cmd[@]}" volume rm "$postgres_volume" >/dev/null || return 1
  fi
  # As the app user (the stack drops all capabilities, so even root could not delete its files).
  "${compose[@]}" run --rm --no-deps -T -v "$2:/stage:ro" --entrypoint sh init -c 'find /data -mindepth 1 -delete && cp -a /stage/. /data/' || return 1
  "${compose[@]}" up -d --wait postgres || return 1
  "${compose[@]}" exec -T postgres pg_restore -U nennbox -d nennbox --clean --if-exists --no-owner --exit-on-error < "$1/database.dump" || return 1
  "${compose[@]}" up -d --wait || return 1
}
destructive=1
if ! apply "$src" "$scratch"; then
  echo "restore: FAILED while replacing the installation." >&2
  if [[ -n "$pre" ]]; then
    echo "restore: rolling back to the state saved in $pre ..." >&2
    if [[ "$pre_kind" == physical ]]; then
      raw_rollback || echo "restore: ROLLBACK FAILED. Physical copies retained in $pre; follow the offline recovery procedure in docs/self-hosting/backup-restore.md." >&2
      exit 1
    fi
    rollback="${project}-rollback-$stamp"
    scratch_volumes+=("$rollback")
    if "${docker_cmd[@]}" volume create "$rollback" >/dev/null && stage_data "$pre/data.tar.gz" "$rollback" && apply "$pre" "$rollback"; then
      echo "restore: rolled back; the installation is in its previous state. Details: docker compose logs." >&2
    else
      echo "restore: ROLLBACK FAILED. Your previous state is intact in $pre; restore it with: NENNBOX_RESTORE_SKIP_SAFETY=$project bash deploy/restore.sh $pre" >&2
    fi
  else
    echo "restore: there was no previous state to roll back to. Fix the cause and run the restore again." >&2
  fi
  exit 1
fi
echo "Restore finished. Open https://$domain and sign in."
[[ -z "$pre" ]] || echo "The previous state is kept in $pre. Delete it when you no longer need it; it contains personal data and secrets."
