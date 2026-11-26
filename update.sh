#!/bin/sh
# Update or migrate the existing container; preserve its exact node data mount.
set -eu
umask 077
BASE=https://validator.skarn.network
DIR=$(pwd -P)
SUDO=''; [ "$(id -u)" = 0 ] || SUDO=sudo
NAME=skarn-node
$SUDO docker inspect "$NAME" >/dev/null 2>&1 || NAME=zcore-validator
$SUDO docker inspect "$NAME" >/dev/null 2>&1 || { echo 'No existing node found. Use install.sh.'; exit 1; }
MOUNT=$($SUDO docker inspect "$NAME" --format '{{range .Mounts}}{{if eq .Destination "/root/.avalanchego"}}{{.Source}}{{end}}{{end}}')
[ -n "$MOUNT" ] || { echo 'No unambiguous node data mount found. Stop for manual migration.'; exit 1; }
$SUDO docker inspect skarn-node-before-update >/dev/null 2>&1 && { echo 'Previous rollback container exists. Review it first.'; exit 1; }
OLDID=$($SUDO docker exec "$NAME" sh -c 'curl -fsS --max-time 10 http://127.0.0.1:9650/ext/info -H "content-type: application/json" --data "{\"jsonrpc\":\"2.0\",\"id\":1,\"method\":\"info.getNodeID\"}"' | sed -n 's/.*"nodeID":"\([^"]*\)".*/\1/p')
[ -n "$OLDID" ] || { echo 'Cannot verify old identity; refusing migration.'; exit 1; }
printf 'Update %s and preserve %s? [y/N] ' "$NAME" "$OLDID" > /dev/tty
read -r ANSWER < /dev/tty
case "$ANSWER" in y|Y|yes|YES) :;; *) exit 0;; esac
mkdir -p "$DIR/.skarn-validator"
curl -fsSL --proto '=https' "$BASE/client.tar.gz" -o "$DIR/.skarn-validator/client.tar.gz"
curl -fsSL --proto '=https' "$BASE/manifest.json" -o "$DIR/.skarn-validator/manifest.json"
EXPECTED=$(sed -n 's/.*"client.tar.gz": "\([a-f0-9]*\)".*/\1/p' "$DIR/.skarn-validator/manifest.json")
[ "${#EXPECTED}" = 64 ]
printf '%s  %s\n' "$EXPECTED" "$DIR/.skarn-validator/client.tar.gz" | sha256sum -c -
tar xzf "$DIR/.skarn-validator/client.tar.gz" -C "$DIR/.skarn-validator"
$SUDO docker build -t skarn-validator-node:v1.15.2 "$DIR/.skarn-validator/node"
$SUDO docker build -t skarn-validator-status:2026-10-18 "$DIR/.skarn-validator/status"
PUB=$($SUDO docker inspect "$NAME" --format '{{range .Config.Env}}{{println .}}{{end}}' | sed -n 's/^PUBLIC_IP=//p')
$SUDO docker network create skarn-validator-net >/dev/null 2>&1 || true
$SUDO docker stop -t 60 "$NAME" >/dev/null
# Never remove data. Keep old container for rollback.
$SUDO docker rename "$NAME" skarn-node-before-update
rollback(){ $SUDO docker rm -f skarn-node >/dev/null 2>&1 || true; $SUDO docker rename skarn-node-before-update "$NAME"; $SUDO docker start "$NAME" >/dev/null; }
if ! $SUDO docker run -d --name skarn-node --restart unless-stopped --network skarn-validator-net --security-opt no-new-privileges --pids-limit 512 --stop-timeout 60 -e PUBLIC_IP="$PUB" -p 127.0.0.1:9650:9650 -p 9651:9651 -v "$MOUNT:/root/.avalanchego" skarn-validator-node:v1.15.2 >/dev/null; then rollback; exit 1; fi
NEWID=''; I=0
while [ "$I" -lt 30 ]; do
 NEWID=$($SUDO docker exec skarn-node sh -c 'curl -fsS --max-time 3 http://127.0.0.1:9650/ext/info -H "content-type: application/json" --data "{\"jsonrpc\":\"2.0\",\"id\":1,\"method\":\"info.getNodeID\"}"' 2>/dev/null | sed -n 's/.*"nodeID":"\([^"]*\)".*/\1/p' || true)
 [ -z "$NEWID" ] || break
 sleep 2; I=$((I+1))
done
[ "$NEWID" = "$OLDID" ] || { echo 'Identity verification failed; restoring old container.'; rollback; exit 1; }
for S in skarn-status zcore-status; do $SUDO docker rm -f "$S" >/dev/null 2>&1 || true; done
$SUDO docker run -d --name skarn-status --restart unless-stopped --network skarn-validator-net --read-only --cap-drop ALL --security-opt no-new-privileges --pids-limit 64 --memory 128m --cpus 0.25 -p 9055:9055 skarn-validator-status:2026-10-18 >/dev/null
printf 'Identity preserved: %s\nStatus: http://<server-ip>:9055\nWait for synchronization. Old container kept stopped for rollback.\n' "$NEWID"
