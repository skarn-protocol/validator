# Skarn validator — local signer and isolated monitoring

The approved status design is in `status/preview.html`. Production service: https://validator.skarn.network. Sources, public bundle, Docker definitions, gateway configuration and deployment scripts are all stored here for recovery on another host.

## Operator installation (Linux)

On Ubuntu/Debian, the installer offers to install Docker and missing dependencies from the system package repository, then starts Docker when needed. Create a dedicated directory and run:

```sh
mkdir -p skarn-validator && cd skarn-validator
curl -fsSLO https://validator.skarn.network/install.sh
sh install.sh
```

On startup, the installer creates `.env` with `PRIVATE_KEY=` when missing, or adds the variable without replacing existing entries. It enforces permissions 600 and shows whether the local key is configured in the menu. Fill it locally with `nano .env`; wallet actions validate it again, so restarting the menu is unnecessary. The shell never sources or uploads the file. Only the ephemeral local signer container mounts it read-only. The node and status container do not receive it or the Docker socket. State stays in `.skarn-validator/state` and must be backed up privately.

The terminal console clears the screen on entry and between actions, displays a red ASCII Skarn helmet and wordmark, and waits for Enter after operation results. `NO_COLOR` disables colors; a `dumb` terminal also disables screen clearing.

When the wallet is missing, a dedicated setup screen offers **N** to generate a new wallet locally after confirmation, or **E** to edit `.env` with nano and use an existing wallet. New keys use the system cryptographic random generator and the secp256k1 range, are saved with mode 600, and are never printed. Back up a new key before funding its wallet through the faucets. Generation is blocked if any nonempty `PRIVATE_KEY`, `EVM_PRIVATE_KEY`, or `PCHAIN_PRIVATE_KEY` exists, including an invalid value; review existing values manually. Wallet operations stay blocked until `PRIVATE_KEY` is valid.

The main menu displays the EVM, Fuji C-Chain and P-Chain addresses plus AVAX C/P, native SKRN and GRNT balances. EVM and P-Chain derive from the same key unless an existing `PCHAIN_PRIVATE_KEY` override is configured. Opening Wallet refreshes balances. The read-only wallet reader uses the file owner's UID/GID, mounts only `.env`, and never signs or changes validator state. RPC failures display unavailable, independently for each balance. Funding hints apply to a new registration (1 GRNT, at least 0.02 SKRN for fees and P-Chain funding); registered validators still need node and reserve checks in the action flow.

After successful registration, install.sh explains that the operator can choose **K** to delete `.env` once the wallet key is securely backed up offline. Node and status keep working. Recreate it temporarily for signed maintenance or unstaking, then remove it again. File deletion does not guarantee forensic erasure on SSDs, snapshots or backups. Never delete node identity/data or registration state.

The node uses Docker volume `skarn-validator-data`. Never delete it: it contains TLS/BLS identity and chain data. Open TCP 9651 for peers. RPC 9650 is bound to localhost; the separate status page uses 9055. Monitoring permits GET/HEAD only, caches RPC results and has memory/CPU limits. Its failure does not stop the node.

## Registration and maintenance

Fuji testnet only: chain 7527. The local client checks network consensus before signing, requires 1 GRNT and SKRN for gas, derives the wallet's P-Chain address, and can export Fuji AVAX from its own C-Chain address and import it on P-Chain. Registration allocates 0.2 test AVAX to maintenance while retaining a fee buffer. Replenishment is suggested below 0.15 AVAX and restores the reserve to 0.2 AVAX. Actual duration depends on network fees.

**Wallet > K** removes the local `.env` only after the operator types `REMOVE KEY` (case insensitive), acknowledging that the key is backed up outside the server. It preserves containers, TLS/BLS identity, chain data and validator state. The signer never deletes the wallet automatically after an operation. Services can be inspected under Repair validator even without a wallet. After explicit removal, startup does not recreate `.env` until the operator chooses wallet setup.

Each financial action needs the operator's local terminal confirmation. Registration resumes from on-chain state. Export markers prevent automatic double exports after interruption. Unknown or unhealthy Skarn consensus blocks validator registration and removal. Own-wallet C↔P transfers use Fuji atomic transactions and do not depend on Skarn validator status. Automated policy/HTTP isolation tests and Docker builds pass. Real ARM64 Ubuntu acceptance covered dependency installation, C→P transfer, registration, diagnosis, removal and return of 1 GRNT plus the remaining AVAX reserve.

## AI trust boundary

`agent/server.mjs` is now only a static public installer server. The AI route was removed at the owner's request. No Codecraft credential is mounted or deployed. All decisions and signing happen locally through the install.sh menu and the isolated client container.

AI supplies a short explanation. Actions, chains, amounts and executable paths are selected and checked by local deterministic policy. AI cannot execute arbitrary code. Provider failure is explicitly shown and falls back to that same local policy. No conversation or wallet data is logged on the backend.

## Deployment and disaster recovery

Run `python3 deploy/publish.py` from this checkout. It builds the public archive/manifest, transfers source to the existing host, builds the isolated backend and validates Caddy before reloading. No cloud resources are provisioned.

Current host: azureuser@20.15.107.188; remote directory `/root/skarn/validator-service`. DNS validator.skarn.network points here. `deploy/compose.yaml`, `Caddyfile.fragment`, `Caddyfile.full` and `Caddyfile.before` are preserved locally. For a replacement host, update the SSH destination in publish.py, restore the gateway/dependencies, point DNS to it, and republish using credentials from the private local `.env`. Never commit generated agent.env.

To restore an operator node, restore its private identity/data volume and local signer state from its offline backup before starting. Never run two instances of one node identity concurrently. Existing Docker operators can download `/update.sh` and run it locally. It reuses the exact data mount, verifies the same NodeID, and retains a stopped rollback container; migration still needs operator acceptance testing. The old public ZCore installer is archived in `origem/`; a legacy container is detected and installation stops rather than generating a replacement identity accidentally.

## Validation

```sh
node --test skarn/validator/tests/*.test.mjs
sh -n skarn/validator/install.sh
python3 skarn/validator/deploy/build-bundle.py
```

Incident evidence and consensus recovery scripts: `../incidentes/2026-10-18-consenso`. The dashboard degradation warning must reflect real health; it must not be hidden to permit registrations.

## Local management menu

Interactive RPC reads retry connection failures, HTTP errors and non-JSON responses every five seconds with a colored connection warning. Type `0` followed by Enter during the retry countdown to cancel; wallet files and pending transfer state are preserved. Transaction broadcasts and valid JSON-RPC application errors are never automatically retried. The read-only home overview continues to show unavailable balances without blocking the menu.

Fuji P-Chain and C-Chain JSON-RPC reads fall back to PublicNode when the official endpoint fails, including wallet balances on the home screen. Atomic C-Chain, X and info APIs are not available on PublicNode and retain the official endpoint with retries. The desktop client in `../desktop` reuses the signer locally while Linux-only signing still reads the local `.env`.

Run `sh install.sh` from the Linux operator folder. The menu can show Fuji AVAX on C-Chain/P-Chain and Skarn SKRN/GRNT balances, install and resume registration, diagnose local/network health, repair interrupted registration or depleted reserves, transfer own AVAX C↔P/import pending exports, top up the validator, remove/refund the validator, and restart stopped node/status containers. Each signing action displays its allocation and asks for confirmation; fees are additional. Available P-Chain wallet balance is separate from locked maintenance reserve. Reserve duration uses current P-Chain validator fee price and may change.

No private wallet files are sent remotely. Shell never sources `.env`; only the short-lived local client reads it. Node and monitor run without wallet mounts. A missing `.env` is created as a mode-600 template for wallet actions; container inspection is available without it. Successful active/funded/healthy verification displays the explicit key-removal option. Node volume and TLS/BLS identity are always preserved; removing stake does not delete node data. An unhealthy network blocks registration and removal. The script cannot repair network-wide consensus from a user's host and never changes quorum, identities or blockchain data automatically.

Current node stack: AvalancheGo and Subnet-EVM v1.15.3, protocol 47 (image updated 2026-11-25; hosts still on v1.15.2 from the 2026-10-24 rollout until the reset). Both release archives are SHA256-verified for AMD64 and ARM64. Systemd nodes were upgraded one at a time, preserving NodeIDs and data; see `../incidentes/2026-10-24-avalanchego/README.md`. Real stake removal passed on Fuji with GRNT and AVAX returned to the operator wallet. See `acceptance/2026-10-18` for test evidence.

The home screen separates available GRNT from the validator stake, checks stake ownership and converts its on-chain weight to GRNT through the StakingManager. The maintenance panel shows locked AVAX, estimated days/hours and daily cost using the current P-Chain fee. Reserve below 0.15 AVAX is highlighted with Fund validator guidance; SKRN below 0.02 and available P-Chain AVAX below 0.05 also trigger fee warnings. Unavailable RPC data is shown explicitly rather than estimated from a default fee.

## Simplified console

The main menu has six entries: Wallet / deposit addresses, Fund validator, Install validator, Repair validator, Remove validator, and Transfer AVAX / C-Chain ↔ P-Chain. Wallet contains existing-key setup, new-wallet creation and explicit key removal. Repair includes inspection and restarting existing node/status containers; those service operations work without a wallet key. Deposit addresses are stored separately in `state/wallet-public.json` with no secrets, so the read-only balance/staking/reserve panel works after `.env` removal. It does not mount the wallet key. Deposit Fuji AVAX at the C-Chain address shown in Wallet. Transfer AVAX asks for a direction, an amount (up to nine decimal places, decimal comma accepted), and confirmation. Export fees are additional; import fees reduce the received amount. Transfers use available wallet funds and do not withdraw the validator reserve. Fund validator replenishes the reserve from available P-Chain AVAX after a separate confirmation. Pending transfers are saved locally and resumed without an automatic second export.
