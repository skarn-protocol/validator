#!/bin/sh
# Skarn validator installer. Run beside your private .env. Never source/upload it.
set -eu
umask 077
BASE=https://validator.skarn.network
DIR=$(pwd -P)
API_PORT=${API_PORT:-9650}
P2P_PORT=${P2P_PORT:-9651}
STATUS_PORT=${STATUS_PORT:-9055}
for PORT in "$API_PORT" "$P2P_PORT" "$STATUS_PORT"; do case "$PORT" in *[!0-9]*|'') echo 'Invalid port'; exit 1;; esac; [ "$PORT" -ge 1024 ] && [ "$PORT" -le 65535 ]; done
[ "$(uname -s)" = Linux ] || { echo 'This installer requires a Linux server.'; exit 1; }
SUDO=''; [ "$(id -u)" = 0 ] || SUDO=sudo
RED=''; WHITE=''; DIM=''; RESET=''; CYAN=''; GREEN=''; YELLOW=''
if [ "${TERM:-dumb}" != dumb ] && [ -z "${NO_COLOR+x}" ]; then
 RED=$(printf '\033[1;31m'); WHITE=$(printf '\033[1;37m')
 CYAN=$(printf '\033[1;36m'); GREEN=$(printf '\033[1;32m'); YELLOW=$(printf '\033[1;33m')
 DIM=$(printf '\033[37m'); RESET=$(printf '\033[0m')
fi
info(){ printf '  %s%s%s\n' "$CYAN" "$*" "$RESET"; }
success(){ printf '  %s%s%s\n' "$GREEN" "$*" "$RESET"; }
warning(){ printf '  %s%s%s\n' "$YELLOW" "$*" "$RESET"; }
clear_screen(){ [ "${TERM:-dumb}" = dumb ] || printf '\033[2J\033[H' > /dev/tty; }
brand(){
 printf '%s' "$RED"
 cat <<'LOGO'
        .--------.
       / /  ||  \ \      S K A R N
      | '.__  __.' |     VALIDATOR CONSOLE
       \  \____/  /
        '.__==__.'
LOGO
 printf '%s\n' "$RESET"
}
draw_menu(){
 clear_screen
 {
  brand
  printf '  %sVALIDATOR CONSOLE%s  %s/  FUJI TESTNET%s\n' "$WHITE" "$RESET" "$DIM" "$RESET"
  printf '\n'
  wallet_overview
  printf '  %s----------------------------------------------------------%s\n' "$DIM" "$RESET"
  printf '  %s1%s  Wallet / receive funds\n' "$RED" "$RESET"
  printf '  %s2%s  Move AVAX between wallets / C-Chain <-> P-Chain\n' "$RED" "$RESET"
  printf '  %s3%s  Install validator\n' "$RED" "$RESET"
  printf '  %s4%s  Refill validator reserve / maintenance\n' "$RED" "$RESET"
  printf '  %s5%s  Repair validator\n' "$RED" "$RESET"
  printf '  %s6%s  Remove validator\n' "$RED" "$RESET"
  printf '  %s0%s  Exit\n' "$DIM" "$RESET"
  printf '  %s----------------------------------------------------------%s\n' "$DIM" "$RESET"
  printf '  %sSelect an option > %s' "$WHITE" "$RESET"
 } > /dev/tty
}
pause_menu(){ printf '\n%sPress Enter to return to the menu...%s ' "$DIM" "$RESET" > /dev/tty; read -r REPLY < /dev/tty; }
ask(){ printf '%s%s%s [y/N] ' "$WHITE" "$1" "$RESET" > /dev/tty; read -r answer < /dev/tty; case "$answer" in y|Y|yes|YES) return 0;; *) return 1;; esac; }
ensure_env(){
 [ ! -L "$DIR/.env" ] || { echo 'Use a regular local .env file, not a symbolic link.'; return 1; }
 if [ ! -e "$DIR/.env" ]; then printf '%s\n' 'PRIVATE_KEY=' > "$DIR/.env"; fi
 [ -f "$DIR/.env" ] || { echo '.env must be a regular file.'; return 1; }
 chmod 600 "$DIR/.env"
 if ! grep -Eq '^[[:space:]]*PRIVATE_KEY[[:space:]]*=' "$DIR/.env"; then
  printf '\nPRIVATE_KEY=\n' >> "$DIR/.env"
 fi
}
wallet_ready(){
 # Validate locally without printing the value or executing .env as shell code.
 awk '
 /^[[:space:]]*PRIVATE_KEY[[:space:]]*=/ {
  value=$0; sub(/^[^=]*=/, "", value)
  gsub(/^[[:space:]]+|[[:space:]\r]+$/, "", value)
  gsub(/^\042|\042$/, "", value)
  gsub(/^\047|\047$/, "", value)
  sub(/^0x/, "", value)
  ready=(length(value)==64 && value !~ /[^a-fA-F0-9]/)
 }
 END { exit !ready }
 ' "$DIR/.env"
}
wallet_has_value(){
 python3 - "$DIR/.env" <<'PYKEY'
import re, sys
from pathlib import Path
for line in Path(sys.argv[1]).read_text().splitlines():
 m = re.match(r"^\s*(PRIVATE_KEY|EVM_PRIVATE_KEY|PCHAIN_PRIVATE_KEY)\s*=\s*(.*)$", line)
 if m and m[2].strip().strip("\"'").strip():
  sys.exit(0)
sys.exit(1)
PYKEY
}
setup_wallet(){
 ensure_env || return 1
 if [ "$1" = edit ]; then
  if command -v nano >/dev/null; then nano "$DIR/.env" < /dev/tty > /dev/tty
  else printf 'Edit the local file with your editor: %s/.env\n' "$DIR"; fi
  wallet_overview
  return
 fi
 wallet_has_value && { echo 'A key already exists in .env. Nothing was changed. New wallet creation is blocked.'; return 0; }
 echo 'Create a new wallet locally and save its private key in .env.'
 echo 'You must back up this key and fund the new wallet via the faucets.'
 ask 'Create this new wallet now?' || return 0
 python3 - "$DIR/.env" <<'PYKEY'
import os, re, secrets, stat, sys
from pathlib import Path
path = Path(sys.argv[1])
# Read the existing file without following symlinks. Never print its contents.
fd = os.open(path, os.O_RDONLY | os.O_NOFOLLOW)
with os.fdopen(fd) as source:
 if not stat.S_ISREG(os.fstat(source.fileno()).st_mode):
  sys.exit('Use a regular .env file.')
 content = source.read()
lines = content.splitlines(keepends=True)
for line in lines:
 m = re.match(r"^\s*(PRIVATE_KEY|EVM_PRIVATE_KEY|PCHAIN_PRIVATE_KEY)\s*=\s*(.*)$", line)
 if m and m[2].strip().strip("\"'").strip():
  sys.exit('A key already exists. Nothing was changed.')
order = 0xFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFEBAAEDCE6AF48A03BBFD25E8CD0364141
key = '0x' + format(secrets.randbelow(order - 1) + 1, '064x')
updated = [ 'PRIVATE_KEY=' + key + '\n' if re.match(r'^\s*PRIVATE_KEY\s*=', line) else line for line in lines ]
# Replace only empty PRIVATE_KEY entries and retain all other settings.
import tempfile
fd, temp = tempfile.mkstemp(prefix='.env-', dir=path.parent)
try:
 with os.fdopen(fd, 'w') as target:
  target.write(''.join(updated)); target.flush(); os.fsync(target.fileno())
 if path.is_symlink() or path.read_text() != content:
  sys.exit('.env changed during setup. Nothing was replaced; try again.')
 if os.geteuid() == 0:
  metadata = path.stat(); os.chown(temp, metadata.st_uid, metadata.st_gid)
 os.replace(temp, path)
finally:
 if os.path.exists(temp): os.unlink(temp)
print('New wallet saved locally in .env (permissions 600).')
print('Back up the key securely before funding or registering this wallet.')
print('Faucets: https://dashboard.skarn.network/faucet')
PYKEY
 wallet_overview
}
install_dependencies(){
 PACKAGES=''
 command -v curl >/dev/null || PACKAGES="$PACKAGES curl"
 command -v tar >/dev/null || PACKAGES="$PACKAGES tar"
 command -v sha256sum >/dev/null || PACKAGES="$PACKAGES coreutils"
 command -v nano >/dev/null || PACKAGES="$PACKAGES nano"
 command -v python3 >/dev/null || PACKAGES="$PACKAGES python3"
 command -v ss >/dev/null || PACKAGES="$PACKAGES iproute2"
 [ -s /etc/ssl/certs/ca-certificates.crt ] || PACKAGES="$PACKAGES ca-certificates"
 command -v docker >/dev/null || PACKAGES="$PACKAGES docker.io"
 if [ -n "$PACKAGES" ]; then
  command -v apt-get >/dev/null || { echo 'Automatic dependency installation requires Ubuntu or Debian.'; exit 1; }
  echo "Missing dependencies:$PACKAGES"
  ask 'Install these dependencies from the system package repository?' || exit 0
  $SUDO apt-get update
  $SUDO apt-get install -y $PACKAGES
 fi
 if ! $SUDO docker info >/dev/null 2>&1; then
  command -v systemctl >/dev/null || { echo 'Docker is installed but its daemon is unavailable. Start Docker and rerun.'; exit 1; }
  ask 'Enable and start the Docker service?' || exit 0
  $SUDO systemctl enable --now docker
 fi
 $SUDO docker info >/dev/null
}
clear_screen
brand > /dev/tty
printf '%sPreparing your validator console...%s\n\n' "$DIM" "$RESET" > /dev/tty
if [ ! -f "$DIR/.skarn-validator/state/key-removed" ] || [ -e "$DIR/.env" ]; then ensure_env; fi
install_dependencies
mkdir -p "$DIR/.skarn-validator" "$DIR/.skarn-validator/state"
# sudo controls Docker; the isolated client must use the private file owner's UID.
OWNER_PATH="$DIR/.skarn-validator/state"
[ ! -f "$DIR/.env" ] || OWNER_PATH="$DIR/.env"
CLIENT_UID=$(stat -c %u "$OWNER_PATH")
CLIENT_GID=$(stat -c %g "$OWNER_PATH")
if [ "$(id -u)" = 0 ]; then
 chown -R "$CLIENT_UID:$CLIENT_GID" "$DIR/.skarn-validator/state"
fi
# Download public sources only; no .env is read or sent by this shell.
curl -fsSL --proto '=https' --max-time 120 "$BASE/client.tar.gz" -o "$DIR/.skarn-validator/client.tar.gz"
curl -fsSL --proto '=https' --max-time 30 "$BASE/manifest.json" -o "$DIR/.skarn-validator/manifest.json"
EXPECTED=$(sed -n 's/.*"client.tar.gz": "\([a-f0-9]*\)".*/\1/p' "$DIR/.skarn-validator/manifest.json")
[ "${#EXPECTED}" = 64 ] || { echo 'Invalid bundle manifest'; exit 1; }
printf '%s  %s\n' "$EXPECTED" "$DIR/.skarn-validator/client.tar.gz" | sha256sum -c -
tar -xzf "$DIR/.skarn-validator/client.tar.gz" -C "$DIR/.skarn-validator"
install_node(){
case "$(uname -m)" in aarch64|arm64) NODE_ARCH=arm64;; x86_64) NODE_ARCH=amd64;; *) echo "Unsupported CPU architecture"; return 1;; esac
if $SUDO docker inspect skarn-node >/dev/null 2>&1; then
 [ "$($SUDO docker inspect skarn-node --format '{{.State.Running}}')" = true ] || { ask 'Start the existing node, preserving its identity and data?' || return; $SUDO docker start skarn-node >/dev/null; }
else
 if command -v ss >/dev/null; then
  for PORT in "$API_PORT" "$P2P_PORT" "$STATUS_PORT"; do
   if ss -H -lnt "sport = :$PORT" | sed -n '1p' | read -r LINE; then echo "Port $PORT is already in use. Choose free API_PORT, P2P_PORT and STATUS_PORT; do not stop another node automatically."; exit 1; fi
  done
 fi
 if $SUDO docker inspect zcore-validator >/dev/null 2>&1; then echo 'Existing legacy node detected. Do not run two nodes with the same identity. Use the documented migration first.'; exit 1; fi
 ask 'Build and start your Skarn node and read-only status page?' || exit 0
  $SUDO docker build --build-arg TARGETARCH="$NODE_ARCH" -t skarn-validator-node:v1.15.2 "$DIR/.skarn-validator/node"
  $SUDO docker build -t skarn-validator-status:2026-10-18 "$DIR/.skarn-validator/status"
 $SUDO docker network create skarn-validator-net >/dev/null 2>&1 || true
 $SUDO docker run -d --name skarn-node --restart unless-stopped --network skarn-validator-net --security-opt no-new-privileges --pids-limit 512 --stop-timeout 60 -p "127.0.0.1:$API_PORT:9650" -e NODE_STAKING_PORT="$P2P_PORT" -p "$P2P_PORT:$P2P_PORT" -v skarn-validator-data:/root/.avalanchego skarn-validator-node:v1.15.2 >/dev/null
fi
if ! $SUDO docker inspect skarn-status >/dev/null 2>&1; then
  $SUDO docker build -t skarn-validator-status:2026-10-18 "$DIR/.skarn-validator/status"
 # No wallet mount, Docker socket or node data volume is exposed to status.
 $SUDO docker run -d --name skarn-status --restart unless-stopped --network skarn-validator-net --read-only --cap-drop ALL --security-opt no-new-privileges --pids-limit 64 --memory 128m --cpus 0.25 -p "$STATUS_PORT:9055" skarn-validator-status:2026-10-18 >/dev/null
 echo "Open TCP $P2P_PORT for peering. Status port: $STATUS_PORT."
fi
}
cleanup_env(){

success 'The local signer has exited. The node and status page do not need .env.'
if [ -f "$DIR/.skarn-validator/state/installation-complete.json" ]; then
 success 'Registration and funded reserve were verified. Preserve node data and TLS/BLS keys.'
 warning 'Use Wallet > K after saving the key outside this server.'
 warning 'Deletion requires typing REMOVE KEY; the key stays until then.'
else
 warning 'Setup has not been fully verified yet. .env is kept to allow resuming.'
fi
}
need_wallet(){
 ensure_env || return 1
 wallet_ready || { echo 'Set a valid PRIVATE_KEY in your local .env, then return to this menu. Edit it with: nano .env'; return 1; }
}
run_local(){
 RESOLVER=/etc/resolv.conf
 [ ! -s /run/systemd/resolve/resolv.conf ] || RESOLVER=/run/systemd/resolve/resolv.conf
 need_wallet || return 0
 rm -f "$DIR/.skarn-validator/state/installation-complete.json"
 CLIENT_BUILD_LOG="$DIR/.skarn-validator/client-build.log"
 printf '%s  Preparing local client...%s\r' "$DIM" "$RESET" > /dev/tty
 if ! $SUDO docker build -q -t skarn-validator-client:2026-10-18 "$DIR/.skarn-validator/client" > "$CLIENT_BUILD_LOG" 2>&1; then
  printf '\n%s  [!] Client preparation failed.%s\n' "$RED" "$RESET"
  printf '  Details: %s\n' "$CLIENT_BUILD_LOG"
  return 0
 fi
 LOCAL_COLOR=0; [ -z "$RED" ] || LOCAL_COLOR=1
 clear_screen
 $SUDO docker run --rm -it -e SKARN_COLOR="$LOCAL_COLOR" --user "$CLIENT_UID:$CLIENT_GID" --network host -v "$RESOLVER:/etc/resolv.conf:ro" -e NODE_API_PORT="$API_PORT" --read-only --cap-drop ALL --security-opt no-new-privileges --pids-limit 64 --memory 512m --tmpfs /tmp:rw,noexec,nosuid,size=16m -v "$DIR/.env:/operator/.env:ro" -v "$DIR/.skarn-validator/state:/state" skarn-validator-client:2026-10-18 "$1" < /dev/tty || { LOCAL_EXIT=$?; [ "$LOCAL_EXIT" = 78 ] || warning 'Local operation paused. State and node data preserved.'; return 0; }
 [ "$1" = topup ] || cleanup_env
}
wallet_overview(){
 if ! $SUDO docker image inspect skarn-validator-client:2026-10-18 >/dev/null 2>&1 || [ "${WALLET_CLIENT_READY:-0}" != 1 ]; then
  printf '%s  Loading wallet balances...%s\r' "$DIM" "$RESET"
  if ! $SUDO docker build -q -t skarn-validator-client:2026-10-18 "$DIR/.skarn-validator/client" >/dev/null 2>&1; then
   printf '  [!] Wallet overview unavailable: client build failed.\n'; return 0
  fi
  WALLET_CLIENT_READY=1
 fi
 WALLET_COLOR=0; [ -z "$RED" ] || WALLET_COLOR=1
 [ "${TERM:-dumb}" = dumb ] || printf '\033[2K\r'
 if [ -f "$DIR/.env" ] && wallet_ready; then
  $SUDO docker run --rm --user "$CLIENT_UID:$CLIENT_GID" --read-only --cap-drop ALL --security-opt no-new-privileges --network none -v "$DIR/.env:/operator/.env:ro" -v "$DIR/.skarn-validator/state:/state" --entrypoint node skarn-validator-client:2026-10-18 wallet-public.mjs >/dev/null 2>&1 || { warning 'Wallet address derivation failed. Existing addresses were preserved; check your key.'; return 0; }
 fi
 python3 "$DIR/.skarn-validator/env-wallet.py" import "$DIR"
 python3 "$DIR/.skarn-validator/env-wallet.py" sync "$DIR"
 if [ "$(id -u)" = 0 ]; then chown -R "$CLIENT_UID:$CLIENT_GID" "$DIR/.skarn-validator/state"; fi
 if ! wallet_ready; then warning 'READ-ONLY WALLET / No private key. Transfers, registration, refill and removal require your existing key.'; fi
 $SUDO docker run --rm -e SKARN_COLOR="$WALLET_COLOR" --user "$CLIENT_UID:$CLIENT_GID" --read-only --cap-drop ALL --security-opt no-new-privileges --pids-limit 64 --memory 256m --tmpfs /tmp:rw,noexec,nosuid,size=16m -v "$DIR/.skarn-validator/state:/state:ro" --entrypoint node skarn-validator-client:2026-10-18 wallet-summary.mjs 2>/dev/null || printf '  [!] Wallet overview unavailable. Check .env and retry.\n'
}
remove_local_key(){
 if [ ! -f "$DIR/.env" ] || [ -L "$DIR/.env" ]; then echo 'No regular local .env to remove.'; return 0; fi
 printf '%sREMOVE PRIVATE KEY FROM THIS SERVER%s\n\n' "$RED" "$RESET"
 success 'Your node continues running with its existing TLS/BLS identity.'
 info 'Removing the wallet key does not stop, unregister or refund the validator.'
 warning 'The wallet key is needed again for top-ups, transfers or removal.'
 warning 'Keep it in a local wallet or a secure backup outside this server.'
 warning 'Only wallet private keys are cleared. Public addresses and other .env settings are preserved.'
 echo
 printf '%sAfter saving your key, type REMOVE KEY to confirm: %s' "$YELLOW" "$RESET" > /dev/tty
 read -r KEY_CONFIRM < /dev/tty
 if [ "$(printf '%s' "$KEY_CONFIRM" | tr '[:lower:]' '[:upper:]')" != 'REMOVE KEY' ]; then echo 'Cancelled. Your .env was preserved.'; return 0; fi
 python3 "$DIR/.skarn-validator/env-wallet.py" remove "$DIR"
 touch "$DIR/.skarn-validator/state/key-removed"
 success 'Private keys cleared. Public wallet addresses remain in .env. Validator containers were not changed.'
}
wallet_settings(){
 while :; do
  clear_screen; wallet_overview
  info 'Deposit SKRN and GRNT to EVM / Skarn; Fuji AVAX to C-Chain.'
  warning 'Depositing to the wallet does not replenish the validator reserve.'
  echo
  if [ -f "$DIR/.env" ] && wallet_ready; then
   info 'K  Remove private key from this server'
  else
   warning 'No private key on this server. Deposits and viewing need no key.'
   info 'E  Use your existing wallet: edit .env'
   info 'N  Create a new wallet (different deposit addresses)'
  fi
  echo '0  Back'
  printf '%sSelect an option > %s' "$WHITE" "$RESET" > /dev/tty; read -r WALLET_CHOICE < /dev/tty
  case "$WALLET_CHOICE" in
   k|K) remove_local_key; pause_menu;;
   e|E) setup_wallet edit; pause_menu;;
   n|N) setup_wallet create; pause_menu;;
   0) return;;
  esac
 done
}
repair_validator(){
 for NAME in skarn-node skarn-status; do
  if $SUDO docker inspect "$NAME" >/dev/null 2>&1; then
   $SUDO docker inspect "$NAME" --format '{{.Name}} running={{.State.Running}} exit={{.State.ExitCode}} restartCount={{.RestartCount}}'
   if [ "$($SUDO docker inspect "$NAME" --format '{{.State.Running}}')" != true ]; then ask "Start $NAME preserving its existing configuration and data?" && $SUDO docker start "$NAME" || true; fi
  else echo "$NAME not installed / use Install validator."; fi
 done
 if [ -f "$DIR/.env" ] && wallet_ready; then
  ask 'Check and resume validator registration or maintenance?' && run_local repair || true
 else
  warning 'Node repairs need no wallet key. Signed registration or reserve changes require your existing wallet key.'
 fi
}
while :; do
 draw_menu
 read -r CHOICE < /dev/tty
 clear_screen
 case "$CHOICE" in
  0) exit 0;;
  1) wallet_settings; continue;;
  2)
   if [ -f "$DIR/.env" ] && wallet_ready; then run_local transfer
   else warning 'Transfer requires your existing wallet key. Use Wallet > E to restore it temporarily.'; fi;;
  3)
   if [ ! -f "$DIR/.env" ] || ! wallet_ready; then warning 'Registration requires your existing wallet private key, or a new wallet for a new validator.'; wallet_settings; fi
   if [ -f "$DIR/.env" ] && wallet_ready; then install_node; run_local install; fi;;
  4)
   if [ -f "$DIR/.env" ] && wallet_ready; then run_local topup
   else warning 'To sign the reserve top-up here, use Wallet > E to restore your existing key temporarily.'; echo 'You can also sign the reserve top-up with an external wallet that supports Avalanche L1 validators.'; fi;;
  5) repair_validator;;
  6)
   if [ -f "$DIR/.env" ] && wallet_ready; then run_local remove
   else warning 'Removal requires signing with your existing wallet. Use Wallet > E to restore its key temporarily.'; fi;;
  *) echo 'Choose 0-6.';;
 esac
 pause_menu
done
