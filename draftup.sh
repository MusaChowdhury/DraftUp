#!/usr/bin/env bash
# ==============================================================================
# DraftUp — State-Aware Deployment & Infrastructure Launcher (Debian / Ubuntu)
# ==============================================================================
set -Eeuo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
INFRA_DIR="${ROOT_DIR}/infrastructure"
BACKEND_DIR="${ROOT_DIR}/backend"
FRONTEND_DIR="${ROOT_DIR}/frontend"

INFRA_ENV="${INFRA_DIR}/.env"
BACKEND_ENV="${BACKEND_DIR}/.env"
FRONTEND_ENV="${FRONTEND_DIR}/.env"

DOCKER_CMD=()

# Live detected state globals
INFRA_STATE="stopped"   # stopped | dev | prod | partial | unknown
APP_STATE="stopped"     # stopped | running | partial | unknown
PG_BINDING=""
REDIS_BINDING=""
BE_BINDING=""
FE_BINDING=""

# ------------------------------------------------------------------------------
# Terminal Styling & Visual Helpers
# ------------------------------------------------------------------------------
if [[ -t 1 ]] && [[ -z "${NO_COLOR:-}" ]]; then
  C_RESET=$'\033[0m'
  C_BOLD=$'\033[1m'
  C_DIM=$'\033[2m'
  C_BLUE=$'\033[38;5;39m'
  C_CYAN=$'\033[38;5;45m'
  C_GREEN=$'\033[38;5;82m'
  C_YELLOW=$'\033[38;5;220m'
  C_RED=$'\033[38;5;196m'
else
  C_RESET="" C_BOLD="" C_DIM="" C_BLUE="" C_CYAN="" C_GREEN="" C_YELLOW="" C_RED=""
fi

info()    { printf '  %s[INFO]%s %s\n' "${C_CYAN}" "${C_RESET}" "$*"; }
success() { printf '  %s[ OK ]%s %s\n' "${C_GREEN}" "${C_RESET}" "$*"; }
warn()    { printf '  %s[WARN]%s %s\n' "${C_YELLOW}" "${C_RESET}" "$*"; }
miss()    { printf '  %s[MISS]%s %s\n' "${C_RED}" "${C_RESET}" "$*" >&2; }
err()     { printf '  %s[ERR ]%s %s\n' "${C_RED}" "${C_RESET}" "$*" >&2; }

section() {
  printf '\n%s%s━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━%s\n' "${C_BOLD}" "${C_BLUE}" "${C_RESET}"
  printf '  %s%s%s\n' "${C_BOLD}" "$*" "${C_RESET}"
  printf '%s%s━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━%s\n' "${C_BOLD}" "${C_BLUE}" "${C_RESET}"
}

print_banner() {
  printf '\n'
  printf '%s%s  ╔════════════════════════════════════════════════════════════════════════╗%s\n' "${C_BOLD}" "${C_CYAN}" "${C_RESET}"
  printf '%s%s  ║%s   %sDraftUp%s  %s— Interactive Stack Launcher (Debian / Proxy-Ready)%s         %s%s║%s\n' \
    "${C_BOLD}" "${C_CYAN}" "${C_RESET}" "${C_BOLD}" "${C_RESET}" "${C_DIM}" "${C_RESET}" "${C_BOLD}" "${C_CYAN}" "${C_RESET}"
  printf '%s%s  ║%s   %sBuilt by Musa Chowdhury • ★ https://github.com/MusaChowdhury/DraftUp%s %s%s║%s\n' \
    "${C_BOLD}" "${C_CYAN}" "${C_RESET}" "${C_DIM}" "${C_RESET}" "${C_BOLD}" "${C_CYAN}" "${C_RESET}"
  printf '%s%s  ╚════════════════════════════════════════════════════════════════════════╝%s\n' "${C_BOLD}" "${C_CYAN}" "${C_RESET}"
}

prompt_default() {
  local prompt_text="$1"
  local default_val="$2"
  local var_name="$3"
  local input=""
  printf '  %s?%s %s %s[%s]%s: ' "${C_BOLD}" "${C_RESET}" "${prompt_text}" "${C_DIM}" "${default_val}" "${C_RESET}"
  read -r input
  printf -v "${var_name}" '%s' "${input:-${default_val}}"
}

prompt_yes_no() {
  local prompt_text="$1"
  local default_ans="${2:-N}"
  local hint="[y/N]"
  [[ "${default_ans}" =~ ^[Yy]$ ]] && hint="[Y/n]"
  local ans=""
  printf '  %s?%s %s %s%s%s: ' "${C_BOLD}" "${C_RESET}" "${prompt_text}" "${C_DIM}" "${hint}" "${C_RESET}"
  read -r ans
  ans="${ans:-${default_ans}}"
  [[ "${ans}" =~ ^[Yy]$ ]]
}

# ------------------------------------------------------------------------------
# 1. Upfront OS & Dependency Check (Report Beforehand — Never Auto-Install)
# ------------------------------------------------------------------------------
check_debian_os() {
  if [[ ! -r /etc/os-release ]]; then
    err 'Cannot read /etc/os-release. DraftUp launcher supports Debian-based Linux distributions only.'
    exit 1
  fi

  local os_id="" os_id_like="" pretty_name=""
  os_id="$(awk -F= '$1=="ID"{gsub(/"/,"",$2); print tolower($2)}' /etc/os-release)"
  os_id_like="$(awk -F= '$1=="ID_LIKE"{gsub(/"/,"",$2); print tolower($2)}' /etc/os-release)"
  pretty_name="$(awk -F= '$1=="PRETTY_NAME"{sub(/^[^=]*=/,""); gsub(/^"|"$/,""); print}' /etc/os-release)"

  if [[ "${os_id}" == "debian" ]] || [[ " ${os_id_like} " == *" debian "* ]] || [[ -f /etc/debian_version ]]; then
    success "OS verified: ${pretty_name:-Debian-based Linux}"
  else
    err "Unsupported OS detected: ${pretty_name:-${os_id:-unknown}}"
    err 'This script requires Debian or a Debian-based distribution (e.g., Debian, Ubuntu).'
    exit 1
  fi
}

check_dependencies_upfront() {
  local missing_required=()

  if command -v docker >/dev/null 2>&1; then
    success 'Required tool found: docker'
    if docker compose version >/dev/null 2>&1; then
      local compose_ver
      compose_ver="$(docker compose version --short 2>/dev/null || echo 'v2')"
      success "Required tool found: docker compose (${compose_ver})"
    else
      miss 'Missing required plugin: docker compose (v2)'
      missing_required+=('docker-compose-plugin')
    fi
  else
    miss 'Missing required tool: docker'
    missing_required+=('docker')
  fi

  if [[ ${#missing_required[@]} -gt 0 ]]; then
    printf '\n'
    err 'Cannot continue — install Docker Engine + Docker Compose plugin first:'
    printf '    https://docs.docker.com/engine/install/debian/\n\n' >&2
    exit 1
  fi
}

random_hex_32() {
  od -An -N32 -tx1 /dev/urandom | tr -d ' \n'
}

validate_admin_username() {
  local u="$1"
  local len="${#u}"
  (( len >= 6 && len <= 20 )) || return 1
  [[ "${u}" =~ ^[A-Za-z0-9_]+$ ]] || return 1
  [[ "${u}" =~ [a-z] ]] || return 1
  [[ "${u}" =~ [A-Z] ]] || return 1
  [[ "${u}" =~ [0-9] ]] || return 1
  [[ "${u}" =~ _ ]] || return 1
  return 0
}

validate_admin_password() {
  local p="$1"
  local len="${#p}"
  (( len >= 8 && len <= 20 )) || return 1
  [[ "${p}" =~ [a-z] ]] || return 1
  [[ "${p}" =~ [A-Z] ]] || return 1
  [[ "${p}" =~ [0-9] ]] || return 1
  [[ "${p}" =~ [@\$!%*?\&] ]] || return 1
  return 0
}

ensure_key_present() {
  local file="$1"
  local key="$2"
  local label="$3"
  local fallback="$4"
  local cur
  cur="$(get_env_val "${file}" "${key}" "")"
  if [[ -z "${cur}" ]]; then
    local rel="${file#${ROOT_DIR}/}"
    warn "${key} is missing in ${rel}."
    local new_val=""
    prompt_default "${label}" "${fallback}" new_val
    set_env_val "${file}" "${key}" "${new_val}"
  fi
}

ensure_env_files_and_values() {
  local mode="${1:-prod}" # "prod" or "dev"

  # 1. Check if any .env file is missing and offer to create from .env.example
  local missing_pairs=()
  [[ -f "${INFRA_ENV}" ]]    || missing_pairs+=("${INFRA_DIR}/.env.example:${INFRA_ENV}")
  [[ -f "${BACKEND_ENV}" ]]  || missing_pairs+=("${BACKEND_DIR}/.env.example:${BACKEND_ENV}")
  [[ -f "${FRONTEND_ENV}" ]] || missing_pairs+=("${FRONTEND_DIR}/.env.example:${FRONTEND_ENV}")

  if [[ ${#missing_pairs[@]} -gt 0 ]]; then
    printf '\n'
    warn 'Missing .env file(s) detected:'
    local pair dst
    for pair in "${missing_pairs[@]}"; do
      dst="${pair#*:}"
      printf '    - %s\n' "${dst#${ROOT_DIR}/}"
    done
    if prompt_yes_no 'Create missing .env file(s) from .env.example templates now?' 'Y'; then
      local src
      for pair in "${missing_pairs[@]}"; do
        src="${pair%%:*}"
        dst="${pair#*:}"
        cp "${src}" "${dst}"
        chmod 600 "${dst}"
        success "Created ${dst#${ROOT_DIR}/}"
      done
    else
      err 'Setup cancelled. Create the missing .env file(s) and run ./draftup.sh again.'
      return 1
    fi
  fi

  # 2. Check required infrastructure/.env values
  ensure_key_present "${INFRA_ENV}" 'STORAGE_DIR'       'Persistent storage path (STORAGE_DIR)' "${HOME}/storage"
  local storage_dir
  storage_dir="$(get_env_val "${INFRA_ENV}" 'STORAGE_DIR' '')"
  if [[ "${storage_dir}" == '/path/to/storage' ]]; then
    warn 'STORAGE_DIR in infrastructure/.env is still set to placeholder /path/to/storage.'
    local fixed_storage=""
    prompt_default 'Enter persistent storage directory' "${HOME}/storage" fixed_storage
    set_env_val "${INFRA_ENV}" 'STORAGE_DIR' "${fixed_storage}"
  fi

  ensure_key_present "${INFRA_ENV}" 'PGVECTOR_DB'       'PostgreSQL database (PGVECTOR_DB)'         'default'
  ensure_key_present "${INFRA_ENV}" 'PGVECTOR_USER'     'PostgreSQL username (PGVECTOR_USER)'       'admin_default'
  ensure_key_present "${INFRA_ENV}" 'PGVECTOR_PASSWORD' 'PostgreSQL password (PGVECTOR_PASSWORD)'   'admin_default'
  ensure_key_present "${INFRA_ENV}" 'PGVECTOR_PORT'     'PostgreSQL port (PGVECTOR_PORT)'           '6000'
  ensure_key_present "${INFRA_ENV}" 'REDIS_PORT'        'Redis port (REDIS_PORT)'                   '6100'

  # 3. Ensure backend/.env required keys & sync check with infrastructure/.env
  local infra_db infra_user infra_pass infra_pg_port infra_redis_port
  infra_db="$(get_env_val "${INFRA_ENV}" 'PGVECTOR_DB' 'default')"
  infra_user="$(get_env_val "${INFRA_ENV}" 'PGVECTOR_USER' 'admin_default')"
  infra_pass="$(get_env_val "${INFRA_ENV}" 'PGVECTOR_PASSWORD' 'admin_default')"
  infra_pg_port="$(get_env_val "${INFRA_ENV}" 'PGVECTOR_PORT' '6000')"
  infra_redis_port="$(get_env_val "${INFRA_ENV}" 'REDIS_PORT' '6100')"

  ensure_key_present "${BACKEND_ENV}" 'PGVECTOR_HOST_DEV'  'PGVECTOR_HOST_DEV'  '127.0.0.1'
  ensure_key_present "${BACKEND_ENV}" 'PGVECTOR_HOST_PROD' 'PGVECTOR_HOST_PROD' 'pgvector'
  ensure_key_present "${BACKEND_ENV}" 'REDIS_HOST_DEV'     'REDIS_HOST_DEV'     '127.0.0.1'
  ensure_key_present "${BACKEND_ENV}" 'REDIS_HOST_PROD'    'REDIS_HOST_PROD'    'redis'
  ensure_key_present "${BACKEND_ENV}" 'REDIS_DB'           'REDIS_DB'           '0'

  local be_db be_user be_pass be_pg_port be_redis_port
  be_db="$(get_env_val "${BACKEND_ENV}" 'PGVECTOR_DB' '')"
  be_user="$(get_env_val "${BACKEND_ENV}" 'PGVECTOR_USER' '')"
  be_pass="$(get_env_val "${BACKEND_ENV}" 'PGVECTOR_PASSWORD' '')"
  be_pg_port="$(get_env_val "${BACKEND_ENV}" 'PGVECTOR_PORT' '')"
  be_redis_port="$(get_env_val "${BACKEND_ENV}" 'REDIS_PORT' '')"

  if [[ "${be_db}" != "${infra_db}" || "${be_user}" != "${infra_user}" || "${be_pass}" != "${infra_pass}" || "${be_pg_port}" != "${infra_pg_port}" || "${be_redis_port}" != "${infra_redis_port}" ]]; then
    warn 'Postgres/Redis settings in backend/.env are missing or differ from infrastructure/.env.'
    if prompt_yes_no 'Sync backend/.env Postgres/Redis credentials & ports from infrastructure/.env?' 'Y'; then
      set_env_val "${BACKEND_ENV}" 'PGVECTOR_DB'       "${infra_db}"
      set_env_val "${BACKEND_ENV}" 'PGVECTOR_USER'     "${infra_user}"
      set_env_val "${BACKEND_ENV}" 'PGVECTOR_PASSWORD' "${infra_pass}"
      set_env_val "${BACKEND_ENV}" 'PGVECTOR_PORT'     "${infra_pg_port}"
      set_env_val "${BACKEND_ENV}" 'REDIS_PORT'        "${infra_redis_port}"
      success 'Synced backend/.env database & Redis settings.'
    fi
  fi

  if [[ "${mode}" == "prod" ]]; then
    ensure_key_present "${BACKEND_ENV}" 'FASTAPI_BACKEND_PORT'      'Backend port (FASTAPI_BACKEND_PORT)'         '8000'
    ensure_key_present "${BACKEND_ENV}" 'FASTAPI_JWT_EXPIRE_IN_MIN' 'JWT expiry in minutes (FASTAPI_JWT_EXPIRE_IN_MIN)' '15'

    # Validate initial admin username
    local admin_u
    admin_u="$(get_env_val "${BACKEND_ENV}" 'FASTAPI_INITIAL_USER_NAME' '')"
    if ! validate_admin_username "${admin_u}"; then
      warn "FASTAPI_INITIAL_USER_NAME ('${admin_u:-<empty>}') in backend/.env is missing or invalid."
      info 'Rule: 6-20 chars with lowercase, uppercase, digit, and underscore (_).'
      while true; do
        prompt_default 'Enter valid FASTAPI_INITIAL_USER_NAME' 'Admin_default1' admin_u
        validate_admin_username "${admin_u}" && break
        warn 'Invalid username format. Example: Admin_default1'
      done
      set_env_val "${BACKEND_ENV}" 'FASTAPI_INITIAL_USER_NAME' "${admin_u}"
    fi

    # Validate initial admin password
    local admin_p
    admin_p="$(get_env_val "${BACKEND_ENV}" 'FASTAPI_INITIAL_USER_PASSWORD' '')"
    if ! validate_admin_password "${admin_p}"; then
      warn 'FASTAPI_INITIAL_USER_PASSWORD in backend/.env is missing or invalid.'
      info 'Rule: 8-20 chars with lowercase, uppercase, digit, and one of: @ $ ! % * ? &'
      while true; do
        prompt_default 'Enter valid FASTAPI_INITIAL_USER_PASSWORD' 'Admin_default1!' admin_p
        validate_admin_password "${admin_p}" && break
        warn 'Invalid password format. Example: Admin_default1!'
      done
      set_env_val "${BACKEND_ENV}" 'FASTAPI_INITIAL_USER_PASSWORD' "${admin_p}"
    fi

    # Check JWT signing key
    local jwt_k
    jwt_k="$(get_env_val "${BACKEND_ENV}" 'FASTAPI_JWT_SIGNING_KEY' '')"
    if [[ ${#jwt_k} -lt 32 || "${jwt_k}" =~ ^0+$ || "${jwt_k}" == replace_with* ]]; then
      warn 'FASTAPI_JWT_SIGNING_KEY in backend/.env is unset or still using the placeholder.'
      if prompt_yes_no 'Generate a random 64-character FASTAPI_JWT_SIGNING_KEY now?' 'Y'; then
        jwt_k="$(random_hex_32)"
        set_env_val "${BACKEND_ENV}" 'FASTAPI_JWT_SIGNING_KEY' "${jwt_k}"
        success 'Generated and saved FASTAPI_JWT_SIGNING_KEY in backend/.env.'
      else
        prompt_default 'Enter FASTAPI_JWT_SIGNING_KEY' "$(random_hex_32)" jwt_k
        set_env_val "${BACKEND_ENV}" 'FASTAPI_JWT_SIGNING_KEY' "${jwt_k}"
      fi
    fi

    # Check frontend/.env NEXT_PUBLIC_BACKEND_URL
    local fe_url
    fe_url="$(get_env_val "${FRONTEND_ENV}" 'NEXT_PUBLIC_BACKEND_URL' '')"
    if [[ -z "${fe_url}" || "${fe_url}" == http://127.0.0.1* || "${fe_url}" == http://localhost* ]]; then
      warn "NEXT_PUBLIC_BACKEND_URL in frontend/.env is '${fe_url:-<empty>}'."
      local new_fe_url=""
      prompt_default 'Public Backend URL (or press Enter to keep)' "${fe_url:-http://127.0.0.1:8000}" new_fe_url
      set_env_val "${FRONTEND_ENV}" 'NEXT_PUBLIC_BACKEND_URL' "${new_fe_url%/}"
    fi
  fi

  return 0
}

resolve_docker_cmd() {
  local allow_prompt="${1:-true}"
  if [[ ${#DOCKER_CMD[@]} -gt 0 ]]; then
    return 0
  fi

  if docker info >/dev/null 2>&1; then
    DOCKER_CMD=(docker)
    return 0
  fi

  if sudo -n docker info >/dev/null 2>&1; then
    DOCKER_CMD=(sudo docker)
    return 0
  fi

  if [[ "${allow_prompt}" != "true" ]] || [[ ! -t 0 ]]; then
    return 1
  fi

  warn "Current user cannot access /var/run/docker.sock directly; using 'sudo docker'."
  sudo -v
  if sudo docker info >/dev/null 2>&1; then
    DOCKER_CMD=(sudo docker)
    return 0
  fi

  err 'Docker daemon is not running or inaccessible even with sudo.'
  err 'Start it with: sudo systemctl enable --now docker'
  exit 1
}

# ------------------------------------------------------------------------------
# 2. Live Container & Mode Detection (Dev vs Prod Infra + App)
# ------------------------------------------------------------------------------
is_container_running() {
  local cname="$1"
  local state
  state="$("${DOCKER_CMD[@]}" inspect -f '{{.State.Running}}' "${cname}" 2>/dev/null || echo 'false')"
  [[ "${state}" == "true" ]]
}

get_container_host_binding() {
  local cname="$1"
  local raw
  raw="$("${DOCKER_CMD[@]}" inspect -f '{{range $p, $conf := .NetworkSettings.Ports}}{{if $conf}}{{(index $conf 0).HostIp}}:{{(index $conf 0).HostPort}} {{end}}{{end}}' "${cname}" 2>/dev/null || true)"
  printf '%s' "${raw%% *}"
}

detect_stack_state() {
  local allow_prompt="${1:-true}"
  if ! resolve_docker_cmd "${allow_prompt}"; then
    INFRA_STATE="unknown"
    APP_STATE="unknown"
    return 0
  fi

  local pg_up=false redis_up=false be_up=false fe_up=false
  PG_BINDING="" REDIS_BINDING="" BE_BINDING="" FE_BINDING=""

  if is_container_running 'pgvector'; then
    pg_up=true
    PG_BINDING="$(get_container_host_binding 'pgvector')"
  fi
  if is_container_running 'redis'; then
    redis_up=true
    REDIS_BINDING="$(get_container_host_binding 'redis')"
  fi
  if is_container_running 'draft_up_backend'; then
    be_up=true
    BE_BINDING="$(get_container_host_binding 'draft_up_backend')"
  fi
  if is_container_running 'draft_up_frontend'; then
    fe_up=true
    FE_BINDING="$(get_container_host_binding 'draft_up_frontend')"
  fi

  # Classify Infra: dev (host ports published) vs prod (internal network only)
  if [[ "${pg_up}" == false && "${redis_up}" == false ]]; then
    INFRA_STATE="stopped"
  elif [[ "${pg_up}" == true && "${redis_up}" == true ]]; then
    if [[ -n "${PG_BINDING}" || -n "${REDIS_BINDING}" ]]; then
      INFRA_STATE="dev"
    else
      INFRA_STATE="prod"
    fi
  else
    INFRA_STATE="partial"
  fi

  # Classify App containers
  if [[ "${be_up}" == false && "${fe_up}" == false ]]; then
    APP_STATE="stopped"
  elif [[ "${be_up}" == true && "${fe_up}" == true ]]; then
    APP_STATE="running"
  else
    APP_STATE="partial"
  fi
}

is_anything_running() {
  [[ "${INFRA_STATE}" != "stopped" && "${INFRA_STATE}" != "unknown" ]] || \
  [[ "${APP_STATE}" != "stopped" && "${APP_STATE}" != "unknown" ]]
}

print_live_state_banner() {
  if [[ "${INFRA_STATE}" == "unknown" ]]; then
    return 0
  fi

  if [[ "${APP_STATE}" == "running" && "${INFRA_STATE}" == "prod" ]]; then
    success "Active Stack : Deployment Mode RUNNING (Backend: ${BE_BINDING:-internal}, Frontend: ${FE_BINDING:-internal}, Infra: internal prod)"
  elif [[ "${APP_STATE}" == "stopped" && "${INFRA_STATE}" == "dev" ]]; then
    success "Active Stack : Only Infra Mode RUNNING (PostgreSQL: ${PG_BINDING}, Redis: ${REDIS_BINDING})"
  elif [[ "${APP_STATE}" == "stopped" && "${INFRA_STATE}" == "prod" ]]; then
    info 'Active Stack : Prod Infrastructure RUNNING (internal-only; App containers stopped)'
  elif [[ "${APP_STATE}" == "stopped" && "${INFRA_STATE}" == "stopped" ]]; then
    info 'Active Stack : Stopped (no DraftUp containers running)'
  else
    warn "Active Stack : Partial/Mixed (Infra: ${INFRA_STATE}, App: ${APP_STATE})"
  fi
}

# ------------------------------------------------------------------------------
# 3. .env Read / In-Place Update & Host/Port Prompts
# ------------------------------------------------------------------------------
get_env_val() {
  local file="$1"
  local key="$2"
  local fallback="${3:-}"
  if [[ ! -f "${file}" ]]; then
    printf '%s' "${fallback}"
    return 0
  fi
  local raw=""
  raw="$(awk -F= -v k="${key}" '
    $0 !~ /^[[:space:]]*#/ && $1 == k {
      sub(/^[^=]*=/, "")
      gsub(/^[[:space:]]*["'\'']|["'\''][[:space:]]*$/, "")
      print
      exit
    }
  ' "${file}")"
  raw="${raw//\$HOME/${HOME}}"
  raw="${raw//\$\{HOME\}/${HOME}}"
  if [[ -n "${raw}" ]]; then
    printf '%s' "${raw}"
  else
    printf '%s' "${fallback}"
  fi
}

set_env_val() {
  local file="$1"
  local key="$2"
  local val="$3"
  local tmp="${file}.tmp.$$"
  awk -v k="${key}" -v v="${val}" '
    BEGIN { found = 0 }
    $0 ~ "^[[:space:]]*" k "=" {
      print k "=" v
      found = 1
      next
    }
    { print }
    END {
      if (!found) print k "=" v
    }
  ' "${file}" > "${tmp}"
  mv "${tmp}" "${file}"
}

validate_ipv4() {
  local ip="$1"
  [[ "${ip}" =~ ^([0-9]{1,3}\.){3}[0-9]{1,3}$ ]] || return 1
  local IFS='.'
  local -a octets
  read -r -a octets <<< "${ip}"
  local o
  for o in "${octets[@]}"; do
    (( 10#${o} >= 0 && 10#${o} <= 255 )) || return 1
  done
  return 0
}

prompt_bind_host() {
  local label="$1"
  local default_host="$2"
  local out_var="$3"
  local val=""
  while true; do
    prompt_default "${label} Host" "${default_host}" val
    [[ "${val}" == "localhost" ]] && val="127.0.0.1"
    if validate_ipv4 "${val}"; then
      printf -v "${out_var}" '%s' "${val}"
      return 0
    fi
    warn "Invalid IPv4 address '${val}'. Enter e.g. 0.0.0.0, 127.0.0.1, or a local IP."
  done
}

prompt_port() {
  local label="$1"
  local default_port="$2"
  local out_var="$3"
  local val=""
  while true; do
    prompt_default "${label} Port" "${default_port}" val
    if [[ "${val}" =~ ^[0-9]+$ ]] && (( val >= 1 && val <= 65535 )); then
      printf -v "${out_var}" '%s' "${val}"
      return 0
    fi
    warn "Invalid port '${val}'. Must be between 1 and 65535."
  done
}

probe_host_for_bind() {
  local bind_ip="$1"
  if [[ "${bind_ip}" == "0.0.0.0" ]]; then
    printf '127.0.0.1'
  else
    printf '%s' "${bind_ip}"
  fi
}

ensure_storage_dirs() {
  local storage_dir
  storage_dir="$(get_env_val "${INFRA_ENV}" "STORAGE_DIR" "${HOME}/storage")"
  if [[ "${storage_dir}" == "/path/to/storage" ]]; then
    err 'STORAGE_DIR in infrastructure/.env is still set to /path/to/storage. Update infrastructure/.env first.'
    return 1
  fi
  if mkdir -p "${storage_dir}/draft_up/pgvector" "${storage_dir}/draft_up/redis" 2>/dev/null; then
    success "Storage directories ready: ${storage_dir}/draft_up"
  else
    info "Creating storage directories under ${storage_dir}/draft_up with sudo..."
    sudo mkdir -p "${storage_dir}/draft_up/pgvector" "${storage_dir}/draft_up/redis"
    success "Storage directories ready: ${storage_dir}/draft_up"
  fi
}

is_tcp_open() {
  local host="$1"
  local port="$2"
  (echo >/dev/tcp/"${host}"/"${port}") >/dev/null 2>&1
}

wait_for_tcp() {
  local name="$1"
  local host="$2"
  local port="$3"
  local retries="${4:-35}"

  printf '  %s[WAIT]%s Waiting for %s (%s:%s) ' "${C_CYAN}" "${C_RESET}" "${name}" "${host}" "${port}"
  local i
  for ((i = 1; i <= retries; i++)); do
    if is_tcp_open "${host}" "${port}"; then
      printf ' %sready!%s\n' "${C_GREEN}" "${C_RESET}"
      return 0
    fi
    printf '.'
    sleep 1
  done
  printf ' %stimed out!%s\n' "${C_RED}" "${C_RESET}"
  return 1
}

wait_for_backend_ready() {
  local host="$1"
  local port="$2"
  local retries="${3:-45}"

  if ! command -v curl >/dev/null 2>&1; then
    wait_for_tcp 'Backend' "${host}" "${port}" "${retries}"
    return $?
  fi

  local url="http://${host}:${port}/alive"
  printf '  %s[WAIT]%s Waiting for Backend (%s) ' "${C_CYAN}" "${C_RESET}" "${url}"
  local i code
  for ((i = 1; i <= retries; i++)); do
    code="$(curl -s -o /dev/null -w '%{http_code}' "${url}" || true)"
    if [[ "${code}" == "204" || "${code}" == "200" ]]; then
      printf ' %shealthy (HTTP %s)!%s\n' "${C_GREEN}" "${code}" "${C_RESET}"
      return 0
    fi
    printf '.'
    sleep 1
  done
  printf ' %sstill starting (check docker logs if needed)%s\n' "${C_YELLOW}" "${C_RESET}"
  return 0
}

stop_app_containers_if_running() {
  if [[ "${APP_STATE}" == "stopped" ]]; then
    return 0
  fi
  info 'Stopping running App containers (Backend / Frontend)...'
  if [[ -f "${FRONTEND_DIR}/docker-compose.yml" && -f "${FRONTEND_ENV}" ]]; then
    (cd "${FRONTEND_DIR}" && "${DOCKER_CMD[@]}" compose -f docker-compose.yml --env-file "${FRONTEND_ENV}" down) || true
  else
    "${DOCKER_CMD[@]}" rm -f draft_up_frontend >/dev/null 2>&1 || true
  fi

  if [[ -f "${BACKEND_DIR}/docker-compose.yml" && -f "${BACKEND_ENV}" ]]; then
    (cd "${BACKEND_DIR}" && "${DOCKER_CMD[@]}" compose -f docker-compose.yml --env-file "${BACKEND_ENV}" down) || true
  else
    "${DOCKER_CMD[@]}" rm -f draft_up_backend >/dev/null 2>&1 || true
  fi
  APP_STATE="stopped"
}

stop_infra_containers() {
  if [[ "${INFRA_STATE}" == "stopped" ]]; then
    return 0
  fi
  local compose_file="docker-compose.dev.yml"
  [[ "${INFRA_STATE}" == "prod" ]] && compose_file="docker-compose.prod.yml"

  if [[ -f "${INFRA_ENV}" ]]; then
    (cd "${INFRA_DIR}" && "${DOCKER_CMD[@]}" compose -f "${compose_file}" --env-file "${INFRA_ENV}" down) || true
  else
    "${DOCKER_CMD[@]}" rm -f pgvector redis >/dev/null 2>&1 || true
  fi
  INFRA_STATE="stopped"
}

# ------------------------------------------------------------------------------
# 4. Mode 1: Deployment Mode (Smart Prod Infra Check + Host/Port Prompts)
# ------------------------------------------------------------------------------
run_deployment_mode() {
  section '1) Deployment Mode — Full Docker Stack'
  resolve_docker_cmd true
  detect_stack_state true
  ensure_env_files_and_values 'prod' || return 1
  ensure_storage_dirs || return 1

  local def_be_host def_be_port def_fe_host def_fe_port
  if [[ -n "${BE_BINDING}" ]]; then
    def_be_host="${BE_BINDING%:*}"
    def_be_port="${BE_BINDING##*:}"
  else
    def_be_host="$(get_env_val "${BACKEND_ENV}" "BACKEND_BIND_HOST" "0.0.0.0")"
    def_be_port="$(get_env_val "${BACKEND_ENV}" "FASTAPI_BACKEND_PORT" "8000")"
  fi

  if [[ -n "${FE_BINDING}" ]]; then
    def_fe_host="${FE_BINDING%:*}"
    def_fe_port="${FE_BINDING##*:}"
  else
    def_fe_host="$(get_env_val "${FRONTEND_ENV}" "FRONTEND_BIND_HOST" "0.0.0.0")"
    def_fe_port="$(get_env_val "${FRONTEND_ENV}" "FRONTEND_PORT" "3000")"
  fi

  local be_host be_port fe_host fe_port
  printf '\n  %s[Backend]%s\n' "${C_BOLD}" "${C_RESET}"
  prompt_bind_host 'Backend'  "${def_be_host}" be_host
  prompt_port      'Backend'  "${def_be_port}" be_port

  printf '\n  %s[Frontend]%s\n' "${C_BOLD}" "${C_RESET}"
  prompt_bind_host 'Frontend' "${def_fe_host}" fe_host
  prompt_port      'Frontend' "${def_fe_port}" fe_port

  set_env_val "${BACKEND_ENV}"  'BACKEND_BIND_HOST'    "${be_host}"
  set_env_val "${BACKEND_ENV}"  'FASTAPI_BACKEND_PORT' "${be_port}"
  set_env_val "${FRONTEND_ENV}" 'FRONTEND_BIND_HOST'   "${fe_host}"
  set_env_val "${FRONTEND_ENV}" 'FRONTEND_PORT'        "${fe_port}"

  local be_url admin_user admin_pass
  be_url="$(get_env_val "${FRONTEND_ENV}" "NEXT_PUBLIC_BACKEND_URL" "")"
  admin_user="$(get_env_val "${BACKEND_ENV}" "FASTAPI_INITIAL_USER_NAME" "")"
  admin_pass="$(get_env_val "${BACKEND_ENV}" "FASTAPI_INITIAL_USER_PASSWORD" "")"

  printf '\n'
  # Smart Infra handling: reuse if already running in Prod mode, switch if in Dev mode, start if stopped
  if [[ "${INFRA_STATE}" == "prod" ]]; then
    success '[Step 1/3] Prod Infrastructure (pgvector + redis, internal-only) is already running — skipping infra startup.'
  elif [[ "${INFRA_STATE}" == "dev" ]]; then
    info "[Step 1/3] Dev Infrastructure detected (${PG_BINDING}, ${REDIS_BINDING}) — switching to internal Prod Infrastructure..."
    (
      cd "${INFRA_DIR}"
      "${DOCKER_CMD[@]}" compose -f docker-compose.prod.yml --env-file "${INFRA_ENV}" up -d
    )
  else
    info '[Step 1/3] Starting Prod Infrastructure (PostgreSQL + Redis on draft_up_network)...'
    (
      cd "${INFRA_DIR}"
      "${DOCKER_CMD[@]}" compose -f docker-compose.prod.yml --env-file "${INFRA_ENV}" up -d
    )
  fi

  info "[Step 2/3] Building & starting Backend (${be_host}:${be_port})..."
  (
    cd "${BACKEND_DIR}"
    "${DOCKER_CMD[@]}" compose -f docker-compose.yml --env-file "${BACKEND_ENV}" up -d --build
  )
  wait_for_backend_ready "$(probe_host_for_bind "${be_host}")" "${be_port}" 45

  info "[Step 3/3] Building & starting Frontend (${fe_host}:${fe_port})..."
  (
    cd "${FRONTEND_DIR}"
    "${DOCKER_CMD[@]}" compose -f docker-compose.yml --env-file "${FRONTEND_ENV}" up -d --build
  )
  wait_for_tcp 'Frontend' "$(probe_host_for_bind "${fe_host}")" "${fe_port}" 30 || true

  printf '\n%s%s  ╔════════════════════════════════════════════════════════════════════════╗%s\n' "${C_BOLD}" "${C_GREEN}" "${C_RESET}"
  printf '%s%s  ║  Deployment Stack Running                                              ║%s\n' "${C_BOLD}" "${C_GREEN}" "${C_RESET}"
  printf '%s%s  ╚════════════════════════════════════════════════════════════════════════╝%s\n' "${C_BOLD}" "${C_GREEN}" "${C_RESET}"
  printf '    • Frontend Bound To   : %shttp://%s:%s%s\n' "${C_CYAN}" "${fe_host}" "${fe_port}" "${C_RESET}"
  printf '    • Backend Bound To    : %shttp://%s:%s%s\n' "${C_CYAN}" "${be_host}" "${be_port}" "${C_RESET}"
  printf '    • Baked Backend URL   : %s%s%s (from frontend/.env)\n' "${C_CYAN}" "${be_url}" "${C_RESET}"
  printf '    • Postgres & Redis    : %sInternal Docker network (draft_up_network)%s\n' "${C_DIM}" "${C_RESET}"
  printf '    • Default Admin User  : %s%s%s\n' "${C_BOLD}" "${admin_user}" "${C_RESET}"
  printf '    • Default Admin Pass  : %s%s%s %s(from backend/.env)%s\n' "${C_BOLD}" "${admin_pass}" "${C_RESET}" "${C_DIM}" "${C_RESET}"
  printf '\n  %sReverse Proxy Note:%s Enable WebSockets on your Backend proxy route (%s/logs/realtime%s).\n\n' \
    "${C_YELLOW}" "${C_RESET}" "${C_BOLD}" "${C_RESET}"
}

# ------------------------------------------------------------------------------
# 5. Mode 2: Only Infra Mode (Smart Dev Infra Check + Host/Port Prompts)
# ------------------------------------------------------------------------------
run_only_infra_mode() {
  section '2) Only Infra Mode — PostgreSQL + Redis'
  resolve_docker_cmd true
  detect_stack_state true
  ensure_env_files_and_values 'dev' || return 1
  ensure_storage_dirs || return 1

  local def_pg_host def_pg_port def_redis_host def_redis_port
  if [[ -n "${PG_BINDING}" ]]; then
    def_pg_host="${PG_BINDING%:*}"
    def_pg_port="${PG_BINDING##*:}"
  else
    def_pg_host="$(get_env_val "${INFRA_ENV}" "PGVECTOR_BIND_HOST" "127.0.0.1")"
    def_pg_port="$(get_env_val "${INFRA_ENV}" "PGVECTOR_PORT" "6000")"
  fi

  if [[ -n "${REDIS_BINDING}" ]]; then
    def_redis_host="${REDIS_BINDING%:*}"
    def_redis_port="${REDIS_BINDING##*:}"
  else
    def_redis_host="$(get_env_val "${INFRA_ENV}" "REDIS_BIND_HOST" "127.0.0.1")"
    def_redis_port="$(get_env_val "${INFRA_ENV}" "REDIS_PORT" "6100")"
  fi

  local pg_host pg_port redis_host redis_port
  printf '\n  %s[PostgreSQL]%s\n' "${C_BOLD}" "${C_RESET}"
  prompt_bind_host 'PostgreSQL' "${def_pg_host}" pg_host
  prompt_port      'PostgreSQL' "${def_pg_port}" pg_port

  printf '\n  %s[Redis]%s\n' "${C_BOLD}" "${C_RESET}"
  prompt_bind_host 'Redis'      "${def_redis_host}" redis_host
  prompt_port      'Redis'      "${def_redis_port}" redis_port

  local pg_dev_connect redis_dev_connect
  pg_dev_connect="$(probe_host_for_bind "${pg_host}")"
  redis_dev_connect="$(probe_host_for_bind "${redis_host}")"

  set_env_val "${INFRA_ENV}"   'PGVECTOR_BIND_HOST' "${pg_host}"
  set_env_val "${INFRA_ENV}"   'PGVECTOR_PORT'      "${pg_port}"
  set_env_val "${INFRA_ENV}"   'REDIS_BIND_HOST'    "${redis_host}"
  set_env_val "${INFRA_ENV}"   'REDIS_PORT'         "${redis_port}"

  # Keep backend/.env dev connection host/port synced automatically
  set_env_val "${BACKEND_ENV}" 'PGVECTOR_HOST_DEV'  "${pg_dev_connect}"
  set_env_val "${BACKEND_ENV}" 'PGVECTOR_PORT'      "${pg_port}"
  set_env_val "${BACKEND_ENV}" 'REDIS_HOST_DEV'     "${redis_dev_connect}"
  set_env_val "${BACKEND_ENV}" 'REDIS_PORT'         "${redis_port}"

  printf '\n'
  stop_app_containers_if_running

  # Smart Infra handling: skip recreate if Dev Infra is already running on the exact requested bindings
  if [[ "${INFRA_STATE}" == "dev" && "${PG_BINDING}" == "${pg_host}:${pg_port}" && "${REDIS_BINDING}" == "${redis_host}:${redis_port}" ]]; then
    success "Dev Infrastructure is already running on ${PG_BINDING} and ${REDIS_BINDING} — nothing to restart."
  elif [[ "${INFRA_STATE}" == "prod" ]]; then
    info "Internal Prod Infrastructure detected — switching to host-bound Dev Infrastructure (${pg_host}:${pg_port}, ${redis_host}:${redis_port})..."
    (
      cd "${INFRA_DIR}"
      "${DOCKER_CMD[@]}" compose -f docker-compose.dev.yml --env-file "${INFRA_ENV}" up -d
    )
    wait_for_tcp 'PostgreSQL' "${pg_dev_connect}" "${pg_port}" 30
    wait_for_tcp 'Redis'      "${redis_dev_connect}" "${redis_port}" 20
  else
    info "Starting Dev Infrastructure (${pg_host}:${pg_port}, ${redis_host}:${redis_port})..."
    (
      cd "${INFRA_DIR}"
      "${DOCKER_CMD[@]}" compose -f docker-compose.dev.yml --env-file "${INFRA_ENV}" up -d
    )
    wait_for_tcp 'PostgreSQL' "${pg_dev_connect}" "${pg_port}" 30
    wait_for_tcp 'Redis'      "${redis_dev_connect}" "${redis_port}" 20
  fi

  local pg_db pg_user pg_pass
  pg_db="$(get_env_val "${INFRA_ENV}" "PGVECTOR_DB" "")"
  pg_user="$(get_env_val "${INFRA_ENV}" "PGVECTOR_USER" "")"
  pg_pass="$(get_env_val "${INFRA_ENV}" "PGVECTOR_PASSWORD" "")"

  printf '\n%s%s  ╔════════════════════════════════════════════════════════════════════════╗%s\n' "${C_BOLD}" "${C_GREEN}" "${C_RESET}"
  printf '%s%s  ║  Infrastructure Running                                                ║%s\n' "${C_BOLD}" "${C_GREEN}" "${C_RESET}"
  printf '%s%s  ╚════════════════════════════════════════════════════════════════════════╝%s\n' "${C_BOLD}" "${C_GREEN}" "${C_RESET}"
  printf '    • PostgreSQL Bound To : %s%s:%s%s (db: %s, user: %s, pass: %s)\n' "${C_CYAN}" "${pg_host}" "${pg_port}" "${C_RESET}" "${pg_db}" "${pg_user}" "${pg_pass}"
  printf '    • Redis Bound To      : %s%s:%s%s\n\n' "${C_CYAN}" "${redis_host}" "${redis_port}" "${C_RESET}"
  printf '  %sRun Backend / Frontend manually when needed:%s\n' "${C_BOLD}" "${C_RESET}"
  printf '    • Backend  : %scd backend && uv sync && uv run main.py%s\n' "${C_DIM}" "${C_RESET}"
  printf '    • Frontend : %scd frontend && npm ci && npm run dev%s\n\n' "${C_DIM}" "${C_RESET}"
}

# ------------------------------------------------------------------------------
# 6. Mode 3: Smart Stop & Full Reset (Written 'RESET' Confirmation)
# ------------------------------------------------------------------------------
get_data_dir() {
  local storage_dir
  storage_dir="$(get_env_val "${INFRA_ENV}" "STORAGE_DIR" "${HOME}/storage")"
  storage_dir="${storage_dir/#\~/${HOME}}"
  storage_dir="${storage_dir//\$HOME/${HOME}}"
  if [[ -z "${storage_dir}" || "${storage_dir}" == "/" || "${storage_dir}" == "/path/to/storage" ]]; then
    printf ''
    return 0
  fi
  printf '%s/draft_up' "${storage_dir%/}"
}

perform_full_reset() {
  section 'Full Reset — Wipe All Data & Start Over'
  resolve_docker_cmd true

  local data_dir
  data_dir="$(get_data_dir)"

  printf '\n  %s%sWARNING: DESTRUCTIVE ACTION%s\n' "${C_BOLD}" "${C_RED}" "${C_RESET}"
  printf '  This will permanently:\n'
  printf '    • Stop & remove all DraftUp containers (Backend, Frontend, PostgreSQL, Redis)\n'
  if [[ -n "${data_dir}" ]]; then
    printf '    • Delete ALL database & Redis data in: %s%s%s\n' "${C_RED}" "${data_dir}" "${C_RESET}"
  fi
  printf '\n  %s?%s Type %s%sRESET%s in all caps to confirm (anything else cancels): ' \
    "${C_BOLD}" "${C_RESET}" "${C_BOLD}" "${C_RED}" "${C_RESET}"

  local confirm_text=""
  read -r confirm_text
  if [[ "${confirm_text}" != "RESET" ]]; then
    info "Confirmation did not match 'RESET'. Cancelled — nothing was wiped."
    return 0
  fi

  info 'Stopping and removing all DraftUp containers & network...'
  stop_app_containers_if_running
  stop_infra_containers
  "${DOCKER_CMD[@]}" rm -f draft_up_frontend draft_up_backend pgvector redis >/dev/null 2>&1 || true
  "${DOCKER_CMD[@]}" network rm draft_up_network >/dev/null 2>&1 || true

  if [[ -n "${data_dir}" && -d "${data_dir}" ]]; then
    info "Wiping persistent data directory: ${data_dir} ..."
    if ! rm -rf "${data_dir:?}" 2>/dev/null; then
      sudo rm -rf "${data_dir:?}"
    fi
    success "Deleted data directory: ${data_dir}"
  else
    info 'No persistent data directory found on disk (already clean).'
  fi

  if prompt_yes_no 'Also reset .env files back to .env.example defaults?' 'N'; then
    [[ -f "${INFRA_DIR}/.env.example" ]]    && cp "${INFRA_DIR}/.env.example" "${INFRA_ENV}"
    [[ -f "${BACKEND_DIR}/.env.example" ]]  && cp "${BACKEND_DIR}/.env.example" "${BACKEND_ENV}"
    [[ -f "${FRONTEND_DIR}/.env.example" ]] && cp "${FRONTEND_DIR}/.env.example" "${FRONTEND_ENV}"
    success 'Reset infrastructure/.env, backend/.env, and frontend/.env to template defaults.'
  fi

  success 'Full reset complete! You can now start fresh anytime with ./draftup.sh.'
}

stop_services() {
  section '3) Stop / Reset DraftUp'
  resolve_docker_cmd true
  detect_stack_state true

  # If nothing is running, offer Full Reset directly
  if ! is_anything_running; then
    info 'No DraftUp containers are currently running.'
    perform_full_reset
    return 0
  fi

  # Case A: Only Infra is running (no App containers)
  if [[ "${APP_STATE}" == "stopped" ]]; then
    printf '    %s1)%s Stop %s Infra containers (keep data)  %s[Default]%s\n' "${C_GREEN}" "${C_RESET}" "${INFRA_STATE^^}" "${C_DIM}" "${C_RESET}"
    printf '    %s2)%s %sStop & RESET%s (wipe all data — requires typing '\''RESET'\'')\n\n' "${C_GREEN}" "${C_RESET}" "${C_RED}" "${C_RESET}"
    local infra_choice=""
    prompt_default 'Choose option (1-2)' '1' infra_choice
    if [[ "${infra_choice}" == "2" ]]; then
      perform_full_reset
    else
      info "Stopping running ${INFRA_STATE^^} Infrastructure (PostgreSQL + Redis)..."
      stop_infra_containers
      success 'Infrastructure containers stopped (data preserved).'
    fi
    return 0
  fi

  # Case B: App + Infra are running
  printf '    %s1)%s Stop App containers only (keep %s Infra & data)\n' "${C_GREEN}" "${C_RESET}" "${INFRA_STATE^^}"
  printf '    %s2)%s Stop ALL containers (keep data)  %s[Default]%s\n' "${C_GREEN}" "${C_RESET}" "${C_DIM}" "${C_RESET}"
  printf '    %s3)%s %sStop ALL & RESET%s (wipe all data — requires typing '\''RESET'\'')\n\n' "${C_GREEN}" "${C_RESET}" "${C_RED}" "${C_RESET}"
  local choice=""
  prompt_default 'Choose option (1-3)' '2' choice

  if [[ "${choice}" == "3" ]]; then
    perform_full_reset
    return 0
  fi

  stop_app_containers_if_running

  if [[ "${choice}" == "2" ]]; then
    stop_infra_containers
    success 'Stopped App, PostgreSQL, and Redis containers (data preserved).'
  else
    success 'Stopped App containers (PostgreSQL & Redis left running).'
  fi
}

print_usage() {
  cat <<EOF
Usage: ./draftup.sh [command]

Commands (omit for state-aware interactive menu):
  deploy    Spin up / update Full Deployment Stack (auto-detects existing Infra)
  infra     Spin up / switch to Only Infra Mode (auto-detects existing Infra/App)
  stop      Stop running DraftUp containers (or Reset & wipe data)
  reset     Stop everything and wipe all data (requires typing 'RESET')
  help      Show this help message
EOF
}

# ------------------------------------------------------------------------------
# Main State-Aware Interactive Menu
# ------------------------------------------------------------------------------
main_menu() {
  print_banner
  check_debian_os
  check_dependencies_upfront
  detect_stack_state true
  print_live_state_banner

  local deploy_desc="Full Docker stack (default host: 0.0.0.0)"
  local infra_desc="PostgreSQL + Redis only (default host: 127.0.0.1)"

  if [[ "${APP_STATE}" == "running" && "${INFRA_STATE}" == "prod" ]]; then
    deploy_desc="Rebuild / rebind App (keeps running Prod Infra)"
    infra_desc="Switch to Only Infra Mode (stops App & exposes DB/Redis ports)"
  elif [[ "${INFRA_STATE}" == "dev" ]]; then
    deploy_desc="Switch Dev Infra -> Prod Infra & deploy full App stack"
    infra_desc="Keep or rebind running Dev Infra (${PG_BINDING}, ${REDIS_BINDING})"
  elif [[ "${INFRA_STATE}" == "prod" ]]; then
    deploy_desc="Start App stack (reuses running internal Prod Infra)"
    infra_desc="Switch internal Prod Infra -> host-bound Dev Infra"
  fi

  local stop_label="Stop / Reset "
  local stop_desc="Shut down running containers or wipe all data"
  if ! is_anything_running; then
    stop_label="Reset Data   "
    stop_desc="Wipe all saved data & start fresh (requires typing 'RESET')"
  fi

  printf '\n  %sSelect Mode:%s\n' "${C_BOLD}" "${C_RESET}"
  printf '    %s1)%s %sDeployment Mode%s  — %s\n' "${C_GREEN}" "${C_RESET}" "${C_BOLD}" "${C_RESET}" "${deploy_desc}"
  printf '    %s2)%s %sOnly Infra Mode%s  — %s\n' "${C_GREEN}" "${C_RESET}" "${C_BOLD}" "${C_RESET}" "${infra_desc}"
  printf '    %s3)%s %s%s%s  — %s\n' "${C_GREEN}" "${C_RESET}" "${C_BOLD}" "${stop_label}" "${C_RESET}" "${stop_desc}"
  printf '    %s0)%s Exit\n\n' "${C_GREEN}" "${C_RESET}"

  local choice=""
  while true; do
    prompt_default 'Enter choice (0-3)' '1' choice
    case "${choice}" in
      1) run_deployment_mode; exit 0 ;;
      2) run_only_infra_mode; exit 0 ;;
      3) stop_services; exit 0 ;;
      0|q|Q|exit)
        info 'Goodbye!'
        exit 0
        ;;
      *)
        warn "Invalid choice '${choice}'. Please select 0-3."
        ;;
    esac
  done
}

case "${1:-}" in
  "")             main_menu ;;
  deploy|prod)    print_banner; check_debian_os; check_dependencies_upfront; run_deployment_mode ;;
  infra|dev)      print_banner; check_debian_os; check_dependencies_upfront; run_only_infra_mode ;;
  stop)           print_banner; check_debian_os; check_dependencies_upfront; stop_services ;;
  reset)          print_banner; check_debian_os; check_dependencies_upfront; detect_stack_state true; perform_full_reset ;;
  -h|--help|help) print_usage ;;
  *)              err "Unknown command: $1"; print_usage; exit 1 ;;
esac
