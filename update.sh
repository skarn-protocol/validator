#!/bin/sh
# ============================================================================
# ZCore Network - validator UPDATE.
# Pulls the latest image from Docker Hub and restarts the node.
#
#   curl -fsSL https://raw.githubusercontent.com/zcr-network/validator/main/update.sh | sh
#
# YOUR IDENTITY IS PRESERVED. This script never touches the data volume
# (zcore-data), which holds your NodeID + BLS key and the chain state. Only the
# container is replaced, so you keep the SAME NodeID and stay registered.
#
# Run this whenever Avalanche activates a network upgrade on Fuji: a node on an
# outdated version loses the primary network and every Warp operation
# (register/remove/activate validator) stops working across the whole network.
# ============================================================================
set -e
say() { printf '%s\n' "$*"; }

# root / sudo wrapper (docker needs root on most servers)
SUDO=""
if [ "$(id -u)" -ne 0 ]; then
  if command -v sudo >/dev/null 2>&1; then SUDO="sudo"; fi
fi

IMAGE="zcorenetwork/validator:latest"
NAME="zcore-validator"
VOLUME="zcore-data"
# a pagina de status e uma imagem SEPARADA (mostra a versao do no); atualizada junto
STATUS_IMAGE="zcorenetwork/validator-status:latest"
STATUS_NAME="zcore-status"

BAR="======================================================================================"
printf '\n%s\n' "$BAR"
printf '   ZCORE VALIDATOR - UPDATE\n'
printf '%s\n\n' "$BAR"

if ! command -v docker >/dev/null 2>&1; then
  say "✕ Docker not found. Install the node first:"
  say "  curl -fsSL https://raw.githubusercontent.com/zcr-network/validator/main/install.sh | sh"
  exit 1
fi

if ! $SUDO docker inspect "$NAME" >/dev/null 2>&1; then
  say "✕ Container \"$NAME\" not found on this server."
  say "  Nothing to update. To install:"
  say "  curl -fsSL https://raw.githubusercontent.com/zcr-network/validator/main/install.sh | sh"
  exit 1
fi

# version BEFORE (best effort - the API is bound to localhost)
OLD=$($SUDO docker exec "$NAME" sh -c 'curl -s -m 5 -X POST http://127.0.0.1:9650/ext/info -H "content-type: application/json" -d "{\"jsonrpc\":\"2.0\",\"id\":1,\"method\":\"info.getNodeVersion\"}"' 2>/dev/null | grep -o 'avalanchego/[0-9.]*' || true)
[ -n "$OLD" ] && say "   current version : $OLD"

say "   1/4  pulling the latest image from Docker Hub…"
$SUDO docker pull "$IMAGE" >/dev/null

say "   2/4  stopping the node…"
$SUDO docker stop "$NAME" >/dev/null 2>&1 || true

# Reuse the EXACT same run options via compose when available; otherwise recreate
# the container by hand with the same ports/volume. The volume is never removed.
say "   3/4  replacing the container (identity volume \"$VOLUME\" is kept)…"
if [ -f docker-compose.yml ] && $SUDO docker compose version >/dev/null 2>&1; then
  $SUDO docker compose up -d --force-recreate >/dev/null
else
  PUB=$($SUDO docker inspect "$NAME" --format '{{range .Config.Env}}{{println .}}{{end}}' 2>/dev/null | grep '^PUBLIC_IP=' | cut -d= -f2- || true)
  $SUDO docker rm -f "$NAME" >/dev/null 2>&1 || true
  $SUDO docker run -d --name "$NAME" --restart unless-stopped \
    -e PUBLIC_IP="$PUB" \
    -p 127.0.0.1:9650:9650 \
    -p 9651:9651 \
    -v "$VOLUME":/root/.avalanchego \
    "$IMAGE" >/dev/null
fi

# Pagina de status: imagem SEPARADA (zcorenetwork/validator-status), e e ela que mostra a versao do no.
# Recriada preservando a configuracao real do install.sh (rede, NODE_URL e porta publicada), lida do
# proprio container - nao da pra assumir valores fixos aqui.
if $SUDO docker inspect "$STATUS_NAME" >/dev/null 2>&1; then
  say "   3b/4 updating the status page…"
  S_NET=$($SUDO docker inspect "$STATUS_NAME" --format '{{range $k, $v := .NetworkSettings.Networks}}{{$k}}{{end}}' 2>/dev/null | head -1)
  S_URL=$($SUDO docker inspect "$STATUS_NAME" --format '{{range .Config.Env}}{{println .}}{{end}}' 2>/dev/null | grep '^NODE_URL=' | cut -d= -f2- || true)
  S_PORT=$($SUDO docker inspect "$STATUS_NAME" --format '{{range $p, $c := .HostConfig.PortBindings}}{{range $c}}{{.HostPort}}{{end}}{{end}}' 2>/dev/null | head -1)
  $SUDO docker pull "$STATUS_IMAGE" >/dev/null 2>&1 || true
  $SUDO docker rm -f "$STATUS_NAME" >/dev/null 2>&1 || true
  $SUDO docker run -d --name "$STATUS_NAME" --restart unless-stopped \
    ${S_NET:+--network "$S_NET"} \
    ${S_URL:+-e NODE_URL="$S_URL"} \
    ${S_PORT:+-p "$S_PORT":"$S_PORT"} \
    "$STATUS_IMAGE" >/dev/null 2>&1 || say "   ⚠ status page failed to restart (non-fatal)"
fi

say "   4/4  waiting for the node to come back…"
i=0
NEW=""
while [ $i -lt 20 ]; do
  sleep 6
  NEW=$($SUDO docker exec "$NAME" sh -c 'curl -s -m 5 -X POST http://127.0.0.1:9650/ext/info -H "content-type: application/json" -d "{\"jsonrpc\":\"2.0\",\"id\":1,\"method\":\"info.getNodeVersion\"}"' 2>/dev/null | grep -o 'avalanchego/[0-9.]*' || true)
  [ -n "$NEW" ] && break
  i=$((i + 1))
done

NODEID=$($SUDO docker exec "$NAME" sh -c 'curl -s -m 5 -X POST http://127.0.0.1:9650/ext/info -H "content-type: application/json" -d "{\"jsonrpc\":\"2.0\",\"id\":1,\"method\":\"info.getNodeID\"}"' 2>/dev/null | grep -o 'NodeID-[A-Za-z0-9]*' || true)

printf '\n%s\n' "$BAR"
if [ -n "$NEW" ]; then
  say "   ✓ UPDATED"
  say "     version : ${NEW}"
  [ -n "$NODEID" ] && say "     NodeID  : ${NODEID}   (unchanged - you are still registered)"
else
  say "   ⚠ The node is still starting. Check again in a minute:"
  say "     docker logs -f $NAME"
fi
say ""
say "   Status page : http://<your-server-ip>:9055"
say "   Dashboard   : https://dashboard.zcore.network/validators"
printf '%s\n\n' "$BAR"
