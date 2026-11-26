// Persist only public deposit addresses; never the private key.
import fs from 'node:fs';
import {ethers,ax,EVM_KEY,PCHAIN_KEY,NET,pchainAddr} from './lib.mjs';
const pub=ax.secp256k1.getPublicKey(ax.utils.hexToBuffer(PCHAIN_KEY));
const wallet={chainId:NET.chainId,blockchainId:NET.blockchainId,evmAddress:new ethers.Wallet(EVM_KEY).address,cAddress:ethers.computeAddress('0x'+Buffer.from(pub).toString('hex')),pAddress:pchainAddr()};
fs.writeFileSync('/state/wallet-public.json.tmp',JSON.stringify(wallet),{mode:0o600});
fs.renameSync('/state/wallet-public.json.tmp','/state/wallet-public.json');
