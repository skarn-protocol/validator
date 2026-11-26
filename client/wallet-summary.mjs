// Read-only wallet and validator overview. No signing or local state writes.
import { ethers } from 'ethers';
import * as ax from '@avalabs/avalanchejs';
import fs from 'node:fs';
import {fujiAlternative} from './fuji-fallback.mjs';
const NET=JSON.parse(fs.readFileSync(new URL('./network.json',import.meta.url),'utf8'));
let wallet;
try { wallet=JSON.parse(fs.readFileSync('/state/wallet-public.json','utf8')); }catch{}
if(!wallet || wallet.chainId!==NET.chainId || wallet.blockchainId!==NET.blockchainId || !ethers.isAddress(wallet.evmAddress) || !ethers.isAddress(wallet.cAddress) || !/^P-fuji1[0-9a-z]+$/.test(wallet.pAddress)){
 console.log('  Wallet not configured. Open Wallet to use an existing key or create a wallet.');
 process.exit(0);
}
const {evmAddress:evm,cAddress,pAddress}=wallet;
async function rpc(url, method, params) {
 try{
 const response = await fetch(url, {
  method: 'POST', headers: { 'content-type': 'application/json' },
  body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }),
  signal: AbortSignal.timeout(8000),
 });
 if (!response.ok) throw Error('Unavailable');
 const data = await response.json();
 if (data.error || data.result === undefined) throw Error('Unavailable');
 return data.result;
 }catch(error){const alternative=fujiAlternative(url,{method});if(!alternative)throw error;return rpc(alternative,method,params);}
}
const balanceCall = new ethers.Interface(['function balanceOf(address) view returns (uint256)']);
const results = await Promise.allSettled([
 rpc(NET.pchainApi + '/ext/bc/C/rpc', 'eth_getBalance', [cAddress, 'latest']).then(BigInt),
 rpc(NET.pchainApi + '/ext/bc/P', 'platform.getBalance', { addresses: [pAddress] }).then(r => BigInt(r.unlocked)),
 rpc(NET.rpc, 'eth_getBalance', [evm, 'latest']).then(BigInt),
 rpc(NET.rpc, 'eth_call', [{ to: NET.contracts.GARNET, data: balanceCall.encodeFunctionData('balanceOf', [evm]) }, 'latest']).then(BigInt),
]);
const amount = (i, decimals) => results[i].status === 'fulfilled'
 ? ethers.formatUnits(results[i].value, decimals) : 'unavailable';
const color = process.env.SKARN_COLOR === '1';
const paint = (code, text) => color ? `\x1b[${code}m${text}\x1b[0m` : text;
const heading = text => console.log('  ' + paint('1;36', text));
const muted = text => paint('37', text);
const warning = text => paint('1;33', text);
const [c, p, sk, gr] = results.map(r => r.status === 'fulfilled' ? r.value : null);
heading('WALLET ADDRESSES');
if (cAddress.toLowerCase() === evm.toLowerCase()) {
 console.log('  ' + muted('Skarn / Fuji C-Chain ') + evm);
} else {
 console.log('  ' + muted('EVM / Skarn ') + evm);
 console.log('  ' + muted('AVAX C-Chain ') + cAddress + '  ' + muted('Deposit Fuji AVAX here'));
}
console.log('  ' + muted('P-Chain     ') + pAddress);
console.log();
heading('BALANCES');
for (const [i, label, decimals, purpose] of [
 [0, 'AVAX C-Chain', 18, 'Deposit Fuji AVAX here'],
 [1, 'AVAX P-Chain', 9, 'Available for validator reserve'],
 [2, 'SKRN', 18, 'Skarn transaction fees'],
 [3, 'GRNT available', 18, 'Wallet / not in staking'],
]) {
 const value = results[i].status === 'fulfilled' ? results[i].value : null;
 const text = amount(i, decimals);
 const low = value === null || value === 0n || (i === 2 && value < ethers.parseEther('0.02')) || (i === 1 && value < 50000000n);
 const formatted = paint(low ? '1;33' : '1;32', text);
 console.log('  ' + muted(label.padEnd(16)) + formatted + '  ' + muted(purpose));
}
let registered=false, validatorStatus=null, staking=null, reserve=null, feeRate=null;
try {
 const fs=await import('node:fs');
 const state=JSON.parse(fs.readFileSync('/state/validator-state.json','utf8'));
 if(state.chainId===NET.chainId && state.blockchainId===NET.blockchainId && state.subnetId===NET.subnetId && state.validationID){
  const abi=new ethers.Interface(['function getValidator(bytes32) view returns(tuple(uint8 status,bytes nodeID,uint64 sw,uint64 sn,uint64 rn,uint64 weight,uint64 startTime,uint64 endTime))']);
  const raw=await rpc(NET.rpc,'eth_call',[{to:NET.contracts.ValidatorManager,data:abi.encodeFunctionData('getValidator',[state.validationID])},'latest']);
  const validator=abi.decodeFunctionResult('getValidator',raw)[0];
  validatorStatus=Number(validator.status);
  registered=[1,2,3].includes(validatorStatus);
  if(registered){
   const stakeAbi=new ethers.Interface(['function getStakingValidator(bytes32) view returns(tuple(address owner,uint16 delegationFeeBips,uint64 minStakeDuration,uint64 uptimeSeconds))','function weightToValue(uint64) view returns(uint256)']);
   const stakeResults=await Promise.allSettled([
    (async()=>{
     const ownerRaw=await rpc(NET.rpc,'eth_call',[{to:NET.contracts.StakingManager,data:stakeAbi.encodeFunctionData('getStakingValidator',[state.validationID])},'latest']);
     const stakeOwner=stakeAbi.decodeFunctionResult('getStakingValidator',ownerRaw)[0].owner;
     if(stakeOwner.toLowerCase()!==evm.toLowerCase())throw Error('Different owner');
     const valueRaw=await rpc(NET.rpc,'eth_call',[{to:NET.contracts.StakingManager,data:stakeAbi.encodeFunctionData('weightToValue',[validator.weight])},'latest']);
     return stakeAbi.decodeFunctionResult('weightToValue',valueRaw)[0];
    })(),
    rpc(NET.pchainApi+'/ext/bc/P','platform.getL1Validator',{validationID:ax.Id.fromHex(state.validationID.replace(/^0x/,'')).toString()}).then(v=>BigInt(v.balance)),
    rpc(NET.pchainApi+'/ext/bc/P','platform.getValidatorFeeState',{}).then(v=>BigInt(v.price)),
   ]);
   [staking,reserve,feeRate]=stakeResults.map(r=>r.status==='fulfilled'?r.value:null);
  }else staking=0n;
 }
}catch {}
if(validatorStatus!==null){
 console.log();
 heading('VALIDATOR / STAKING');
 const statusText=['Not registered','Registration pending','Active','Removal pending','Removed','Invalidated'][validatorStatus]||'Unknown';
 console.log('  '+muted('Status        ')+paint(validatorStatus===2?'1;32':'1;33',statusText));
 console.log('  '+muted('GRNT staking  ')+(staking===null?warning('unavailable'):paint(staking>0n?'1;32':'37',ethers.formatEther(staking)+' GRNT')));
 if(registered){
  console.log();
  heading('MAINTENANCE RESERVE');
  console.log('  '+muted('Reserve       ')+(reserve===null?warning('unavailable'):paint(reserve<150000000n?'1;33':'1;32',ethers.formatUnits(reserve,9)+' AVAX')));
  if(reserve!==null && feeRate!==null && feeRate>0n){
   const hours=reserve/feeRate/3600n;
   const duration=hours===0n?'less than 1 hour':`${hours/24n} days ${hours%24n} hours`;
   console.log('  '+muted('Time left     ')+paint(reserve<150000000n?'1;33':'1;32',duration));
   console.log('  '+muted('Fee / day     ')+ethers.formatUnits(feeRate*86400n,9)+' AVAX');
   console.log('  '+muted('Estimate at current P-Chain fee; may change.'));
  }else console.log('  '+muted('Time left     ')+warning('unavailable / open Wallet to refresh'));
  if(reserve!==null && reserve<150000000n)console.log('  '+warning('[!] LOW RESERVE / use 4 - Refill validator reserve to restore to 0.2 AVAX.'));
  if(reserve===null && validatorStatus===2)console.log('  '+warning('[!] Reserve unavailable / open Wallet to refresh.'));
 }
 if(validatorStatus===3)console.log('  '+warning('Removal pending / resume with Remove validator.'));
}
if(sk!==null && sk<ethers.parseEther('0.02'))console.log('  '+warning('[!] LOW SKRN / below 0.02 for transaction fees.'));
if(registered && p!==null && p<50000000n)console.log('  '+warning('[!] LOW P-CHAIN WALLET / keep 0.05 AVAX for maintenance fees.'));
const missing = [];
if (gr !== null && gr < ethers.parseEther('1')) missing.push('1 GRNT to register');
if (sk !== null && sk < ethers.parseEther('0.02')) missing.push('SKRN for fees (0.02 minimum)');
if (p !== null && p < 250000000n) {
  missing.push('Deposit Fuji AVAX on C-Chain, then use 2 - Move AVAX between wallets: C -> P');
}
if (missing.length && !registered) {
 console.log();
 console.log('  ' + warning('[!] FUNDING NEEDED FOR NEW REGISTRATION'));
 for (const item of missing) console.log('      ' + warning('- ' + item));
 console.log('  ' + muted('Faucets: ') + paint('36', 'https://dashboard.skarn.network/faucet'));
}
if (results.some(r => r.status === 'rejected')) console.log('  ' + warning('[!] Some balances unavailable. Open Wallet to refresh.'));
console.log();
