#!/usr/bin/env python3
"""Keep public wallet identity in .env; never execute or print its contents."""
import json, os, re, stat, sys, tempfile
from pathlib import Path
mode, folder = sys.argv[1:]
root = Path(folder)
path = root / '.env'
cache = root / '.skarn-validator/state/wallet-public.json'
fd = os.open(path, os.O_RDONLY | os.O_NOFOLLOW)
with os.fdopen(fd) as source:
    metadata = os.fstat(source.fileno())
    if not stat.S_ISREG(metadata.st_mode):
        raise SystemExit('Use a regular .env file.')
    content = source.read()
variables = {}
for line in content.splitlines():
    match = re.match(r'^\s*([A-Za-z0-9_]+)\s*=\s*(.*)$', line)
    if match:
        variables[match[1]] = match[2].strip().strip('\"\'')
fields = {'WALLET_ADDRESS': 'evmAddress', 'CCHAIN_ADDRESS': 'cAddress', 'PCHAIN_ADDRESS': 'pAddress', 'WALLET_CHAIN_ID': 'chainId', 'WALLET_BLOCKCHAIN_ID': 'blockchainId'}
if mode == 'import':
    if not cache.exists() and all(variables.get(key) for key in fields):
        wallet = {field: variables[key] for key, field in fields.items()}
        wallet['chainId'] = int(wallet['chainId'])
        cache.parent.mkdir(parents=True, exist_ok=True)
        cache.write_text(json.dumps(wallet))
        os.chmod(cache, 0o600)
    raise SystemExit(0)
if mode not in ('sync', 'remove'):
    raise SystemExit('Unsupported operation')
updates = {}
if cache.exists():
    wallet = json.loads(cache.read_text())
    updates.update({key: str(wallet[field]) for key, field in fields.items()})
if mode == 'remove':
    updates.update({key: '' for key in ('PRIVATE_KEY', 'EVM_PRIVATE_KEY', 'PCHAIN_PRIVATE_KEY')})
lines = []
for line in content.splitlines(keepends=True):
    match = re.match(r'^\s*([A-Za-z0-9_]+)\s*=', line)
    if not match or match[1] not in updates:
        lines.append(line)
if lines and not lines[-1].endswith('\n'):
    lines[-1] += '\n'
lines += [f'{key}={value}\n' for key, value in updates.items()]
fd, temporary = tempfile.mkstemp(prefix='.env-wallet-', dir=root)
try:
    with os.fdopen(fd, 'w') as target:
        target.write(''.join(lines)); target.flush(); os.fsync(target.fileno())
    if os.geteuid() == 0:
        os.chown(temporary, metadata.st_uid, metadata.st_gid)
    if path.is_symlink() or path.read_text() != content:
        raise SystemExit('.env changed; retry without replacing it.')
    os.replace(temporary, path)
finally:
    if os.path.exists(temporary):
        os.unlink(temporary)
