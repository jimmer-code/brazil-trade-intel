#!/usr/bin/env bash
# Deploy brazil-trade-intel to Seoul (tencent) behind Caddy HTTPS.
# Dry-run by default: pass --yes to execute remote changes.
# Optional: BTI_DOMAIN (default: br.acity.me), BTI_REMOTE (default: ubuntu@43.131.233.151).
set -euo pipefail

APP_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
REMOTE="${BTI_REMOTE:-ubuntu@43.131.233.151}"
DOMAIN="${BTI_DOMAIN:-br.acity.me}"
REMOTE_DIR=/opt/brazil-trade-intel
DATA_DIR=/var/lib/brazil-trade-intel
ETC_DIR=/etc/brazil-trade-intel
ENV_FILE=/etc/brazil-trade-intel/env
NODE24_BIN=/opt/node24/bin/node
SERVICE_USER=brazil-trade-intel
SERVICE=brazil-trade-intel.service
MONITOR_SERVICE=brazil-trade-intel-monitor.service
MONITOR_TIMER=brazil-trade-intel-monitor.timer
CADDY_SRC="$APP_ROOT/deploy/brazil-trade-intel.caddy"
CADDY_SNIPPET=/etc/caddy/brazil-trade-intel.caddy
CADDY_LOG=/var/log/caddy/brazil-trade-intel.access.log
PORT=4370
APPLY=0
SKIP_TESTS=0

usage() {
  cat >&2 <<'EOF'
Usage: deploy/deploy.sh [--yes] [--domain <host>] [--skip-tests]

Without --yes, prints the exact planned actions without touching any server.
EOF
  exit 2
}

while [[ $# -gt 0 ]]; do
  case "$1" in
    --yes)
      APPLY=1
      shift
      ;;
    --domain)
      [[ $# -ge 2 ]] || usage
      DOMAIN="$2"
      shift 2
      ;;
    --skip-tests)
      SKIP_TESTS=1
      shift
      ;;
    -h|--help)
      usage
      ;;
    *)
      printf 'Unknown argument: %s\n' "$1" >&2
      usage
      ;;
  esac
done

if [[ ! "$DOMAIN" =~ ^[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?(\.[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?)+$ ]]; then
  printf 'ERROR: invalid hostname for BTI_DOMAIN: %s\n' "$DOMAIN" >&2
  exit 2
fi

[[ -f "$APP_ROOT/src/server-main.ts" ]] || { printf 'ERROR: src/server-main.ts not found under %s\n' "$APP_ROOT" >&2; exit 1; }
[[ -f "$CADDY_SRC" ]] || { printf 'ERROR: %s missing\n' "$CADDY_SRC" >&2; exit 1; }
[[ -f "$APP_ROOT/deploy/$SERVICE" ]] || { printf 'ERROR: deploy/%s missing\n' "$SERVICE" >&2; exit 1; }
[[ -f "$APP_ROOT/deploy/$MONITOR_SERVICE" ]] || { printf 'ERROR: deploy/%s missing\n' "$MONITOR_SERVICE" >&2; exit 1; }
[[ -f "$APP_ROOT/deploy/$MONITOR_TIMER" ]] || { printf 'ERROR: deploy/%s missing\n' "$MONITOR_TIMER" >&2; exit 1; }

if (( APPLY == 0 )); then
  cat <<EOF
DRY RUN (no SSH, no rsync, no remote changes; pass --yes after Jimmy approves):
  Target host:        $REMOTE
  Domain:             $DOMAIN (HTTPS -> 127.0.0.1:$PORT)
  Node runtime:       $NODE24_BIN (system node on Seoul tencent is v20.20.2)
  System user:        $SERVICE_USER (nologin, dedicated static user)
  Directories:
    $REMOTE_DIR        root:$SERVICE_USER 0750 (code, zero runtime node_modules)
    $DATA_DIR          $SERVICE_USER:$SERVICE_USER 0750 (SQLite WAL ledger)
    $ETC_DIR           root:$SERVICE_USER 0750
    $ENV_FILE          root:$SERVICE_USER 0600 (preserved; never overwritten)

Planned steps with --yes:
  1. Run local checks ($( ((SKIP_TESTS == 1)) && echo "skipped via --skip-tests" || echo "npm run check" )) and validate Caddy snippet if local caddy exists.
  2. Verify $NODE24_BIN exists and is Node >= 24 on $REMOTE.
  3. Create static user $SERVICE_USER and directories with strict permissions on $REMOTE.
  4. Verify $ENV_FILE exists with mode 0600 (never overwritten) and port $PORT is free (unless $SERVICE already active).
  5. Rsync app code + templates + deploy files to $REMOTE:$REMOTE_DIR (excluding .git, node_modules, data, *.sqlite*, .env, tests, artifacts).
  6. Install $SERVICE, $MONITOR_SERVICE, $MONITOR_TIMER; daemon-reload; restart $SERVICE; probe http://127.0.0.1:$PORT/v1/healthz; enable service & monitor timer.
  7. Install $CADDY_SNIPPET, ensure $CADDY_LOG (caddy:caddy 0640), run caddy validate on candidate copy, back up /etc/caddy/Caddyfile to /root/ops-backups/, add import if missing, reload caddy.
  8. Verify https://$DOMAIN/v1/healthz responds HTTP 200.
EOF
  exit 0
fi

SSH=(ssh -o BatchMode=yes -o StrictHostKeyChecking=accept-new "$REMOTE")
RSH="ssh -o BatchMode=yes -o StrictHostKeyChecking=accept-new"

echo "==> [1/8] local checks"
if (( SKIP_TESTS == 0 )); then
  (cd "$APP_ROOT" && npm run check)
fi
if command -v caddy >/dev/null 2>&1; then
  tmp_local_caddy="$(mktemp)"
  sed "s/^br\.acity\.me {/$DOMAIN {/" "$CADDY_SRC" > "$tmp_local_caddy"
  caddy adapt --config "$tmp_local_caddy" >/dev/null
  rm -f -- "$tmp_local_caddy"
else
  echo "    (local caddy not installed; server-side caddy validate will run in step 7)"
fi

echo "==> [2/8] verify /opt/node24/bin/node on $REMOTE"
"${SSH[@]}" "
  set -euo pipefail
  [[ -x $NODE24_BIN ]] || { echo 'ERROR: $NODE24_BIN missing or not executable (install Node 24 there first)' >&2; exit 1; }
  major=\$($NODE24_BIN -p 'Number(process.versions.node.split(\".\")[0])')
  (( major >= 24 )) || { echo \"ERROR: $NODE24_BIN must be Node >= 24 (got v\$major)\" >&2; exit 1; }
  echo \"    found \$($NODE24_BIN -v) at $NODE24_BIN\"
"

echo "==> [3/8] ensure static user and directories"
"${SSH[@]}" "
  set -euo pipefail
  if ! id -u $SERVICE_USER >/dev/null 2>&1; then
    sudo useradd --system --no-create-home --shell /usr/sbin/nologin --user-group $SERVICE_USER
  fi
  sudo mkdir -p $REMOTE_DIR $DATA_DIR $ETC_DIR /root/ops-backups
  sudo chown root:$SERVICE_USER $REMOTE_DIR $ETC_DIR
  sudo chmod 0750 $REMOTE_DIR $ETC_DIR
  sudo chown $SERVICE_USER:$SERVICE_USER $DATA_DIR
  sudo chmod 0750 $DATA_DIR
"

echo "==> [4/8] preflight env file (preserved) and port"
"${SSH[@]}" "
  set -euo pipefail
  sudo test -f $ENV_FILE || { echo 'ERROR: missing $ENV_FILE (create from .env.example with mode 0600 first)' >&2; exit 1; }
  mode=\$(sudo stat -c '%a' $ENV_FILE)
  [[ \"\$mode\" == '600' ]] || { echo \"ERROR: $ENV_FILE mode must be 600 (got \$mode)\" >&2; exit 1; }
  if ! sudo systemctl is-active --quiet $SERVICE; then
    if sudo ss -tlnH 'sport = :$PORT' | grep -q .; then
      echo 'ERROR: port $PORT is already in use' >&2; exit 1
    fi
  fi
"

echo "==> [5/8] rsync code -> $REMOTE:$REMOTE_DIR"
rsync -az --delete \
  --exclude '.git/' \
  --exclude 'node_modules/' \
  --exclude 'data/' \
  --exclude '*.sqlite*' \
  --exclude '.env' \
  --exclude 'tests/' \
  --exclude 'artifacts/' \
  --exclude 'integrations/' \
  --exclude '.DS_Store' \
  --rsync-path="sudo rsync" \
  -e "$RSH" "$APP_ROOT/" "$REMOTE:$REMOTE_DIR/"
"${SSH[@]}" "
  set -euo pipefail
  sudo chown -R root:$SERVICE_USER $REMOTE_DIR
  sudo chmod 0750 $REMOTE_DIR
  sudo chmod 0750 $REMOTE_DIR/deploy/deploy.sh
"

echo "==> [6/8] systemd units, local healthz, monitor timer"
"${SSH[@]}" "
  set -euo pipefail
  sudo cp $REMOTE_DIR/deploy/$SERVICE /etc/systemd/system/$SERVICE
  sudo cp $REMOTE_DIR/deploy/$MONITOR_SERVICE /etc/systemd/system/$MONITOR_SERVICE
  sudo cp $REMOTE_DIR/deploy/$MONITOR_TIMER /etc/systemd/system/$MONITOR_TIMER
  sudo systemctl daemon-reload
  sudo systemctl restart $SERVICE
  for i in 1 2 3 4 5 6 7 8 9 10; do
    curl -fsS --max-time 5 http://127.0.0.1:$PORT/v1/healthz && break
    [[ \$i == 10 ]] && { echo 'ERROR: local healthz failed; Caddy and monitor timer were not touched' >&2; exit 1; }
    sleep 1
  done
  echo
  sudo systemctl enable $SERVICE >/dev/null
  sudo systemctl enable --now $MONITOR_TIMER >/dev/null
"

echo "==> [7/8] Caddy validate & reload"
rendered="$(mktemp)"
trap 'rm -f -- "$rendered"' EXIT
sed "s/^br\.acity\.me {/$DOMAIN {/" "$CADDY_SRC" > "$rendered"
if ! grep -qxF "$DOMAIN {" "$rendered"; then
  printf 'ERROR: failed to substitute domain %s in %s\n' "$DOMAIN" "$CADDY_SRC" >&2
  exit 1
fi
rsync -az --rsync-path="sudo rsync" -e "$RSH" "$rendered" "$REMOTE:$CADDY_SNIPPET.new"
"${SSH[@]}" "
  set -euo pipefail
  trap 'sudo rm -f $CADDY_SNIPPET.new /etc/caddy/Caddyfile.bti-check' EXIT
  sudo mkdir -p /var/log/caddy
  sudo touch $CADDY_LOG
  sudo chown caddy:caddy $CADDY_LOG
  sudo chmod 0640 $CADDY_LOG
  sudo cp /etc/caddy/Caddyfile /etc/caddy/Caddyfile.bti-check
  sudo sed -i '\\#^import $CADDY_SNIPPET\$#d' /etc/caddy/Caddyfile.bti-check
  printf '\nimport %s\n' '$CADDY_SNIPPET.new' | sudo tee -a /etc/caddy/Caddyfile.bti-check >/dev/null
  sudo caddy validate --adapter caddyfile --config /etc/caddy/Caddyfile.bti-check >/dev/null
  sudo install -o root -g caddy -m 0640 $CADDY_SNIPPET.new $CADDY_SNIPPET
  if ! sudo grep -qxF 'import $CADDY_SNIPPET' /etc/caddy/Caddyfile; then
    sudo cp /etc/caddy/Caddyfile /root/ops-backups/Caddyfile.pre-bti-\$(date -u +%Y%m%dT%H%M%SZ)
    printf '\nimport %s\n' '$CADDY_SNIPPET' | sudo tee -a /etc/caddy/Caddyfile >/dev/null
  fi
  sudo systemctl reload caddy
"

echo "==> [8/8] verify https://$DOMAIN/v1/healthz"
curl -fsS --max-time 10 "https://$DOMAIN/v1/healthz"
echo
echo "deployed: https://$DOMAIN/"
