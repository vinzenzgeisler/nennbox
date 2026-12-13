# shellcheck shell=bash
# Shared by deploy/backup.sh and deploy/restore.sh (sourced, not executed).
# Provides the Docker command, the Compose command and a few lookups. Nothing
# here changes state.

docker_cmd=(docker)
docker info >/dev/null 2>&1 || docker_cmd=(sudo -n --preserve-env=COMPOSE_FILE,COMPOSE_PROFILES,COMPOSE_PROJECT_NAME,NENNBOX_ENV_FILE,NENNBOX_VERSION,NENNBOX_IMAGE,NENNBOX_WEB_IMAGE,NENNBOX_RESTORE_SKIP_SAFETY,NENNBOX_RESTORE_CONFIRM,NENNBOX_BACKUP_AGE_RECIPIENT,NENNBOX_RESTORE_AGE_IDENTITY docker)
config_file="${NENNBOX_ENV_FILE:-.env}"
compose=("${docker_cmd[@]}" compose --env-file "$config_file")

# Rendered Compose configuration: project name, images, volumes.
compose_config() { "${compose[@]}" config; }

# compose_project <config>: the Compose project name (includes COMPOSE_PROJECT_NAME from .env).
compose_project() { sed -n 's/^name: //p' <<<"$1" | head -1; }

# compose_domain <config>: NENNBOX_DOMAIN as the stack sees it.
compose_domain() { sed -n 's/^ *NENNBOX_DOMAIN: *//p' <<<"$1" | head -1 | tr -d "\"'"; }

# compose_image <config> <service>: image reference of one service.
compose_image() {
  awk -v svc="  $2:" '
    $0 == svc { found = 1; next }
    found && /^  [^ ]/ { exit }
    found && /^    image:/ { print $2; exit }' <<<"$1"
}

# compose_volume <config> <key>: real Docker volume name of a Compose volume.
compose_volume() {
  awk -v key="  $2:" '
    /^volumes:/ { in_volumes = 1; next }
    in_volumes && /^[^ ]/ { in_volumes = 0 }
    in_volumes && $0 == key { found = 1; next }
    in_volumes && found && /^  [^ ]/ { found = 0 }
    in_volumes && found && /^    name:/ { print $2; exit }' <<<"$1"
}
