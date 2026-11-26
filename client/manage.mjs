import fs from 'node:fs';
import {paint,success,warning,failure} from './console-ui.mjs';
import {showStatus} from './status-screen.mjs';
import {showRefillScreen} from './refill-screen.mjs';
import {showRemoveScreen} from './remove-screen.mjs';
import {parseAmount} from './transfer-input.mjs';
import {spawnSync} from 'node:child_process';
import {status} from './status.mjs';
import {nextAction,guidance} from './policy.mjs';
import {ethers,loadState} from './lib.mjs';
import {installRpcRetry,RpcCancelled} from './rpc-retry.mjs';
installRpcRetry();
const command=process.argv[2]||'diagnose';
const allowed=['balances','diagnose','install','repair','topup','remove','transfer'];
if(!allowed.includes(command))throw Error('Unsupported local operation');
function prompt(text){const fd=fs.openSync('/dev/tty','r+');try{fs.writeSync(fd,paint('1;33',text));const b=Buffer.alloc(256),n=fs.readSync(fd,b,0,b.length,null);return b.subarray(0,n).toString().trim();}finally{fs.closeSync(fd);}}
function confirm(text){return /^y(es)?$/i.test(prompt(text+' [y/N] '));}
let actionExecuted=false;
function execute(file,args=[]){actionExecuted=true;const r=spawnSync(process.execPath,['--import','./rpc-retry.mjs',file,...args],{cwd:'/app',stdio:'inherit',env:{...process.env,SKARN_RPC_RETRY:'1'},timeout:25*60*1000});if(r.status===78)throw new RpcCancelled();if(r.status!==0)throw Error('Local operation incomplete. Keep state and wallet backup; diagnose and resume.');}
function verified(s){if(s.validatorStatus===2&&s.active&&!s.reserveLow&&s.nodeHealthy&&s.consensusHealthy){fs.writeFileSync('/state/installation-complete.json',JSON.stringify({nodeID:loadState().nodeID,validationID:s.validationID,verifiedAt:new Date().toISOString()}),{mode:0o600});}else{try{fs.unlinkSync('/state/installation-complete.json');}catch{}}}
try{
 if(command==='transfer'){execute('transfer.mjs');process.exit(0);}
 let s=await status();if(command==='topup')showRefillScreen(s);else if(command==='remove')showRemoveScreen(s);else showStatus(s);verified(s);
 if(command==='balances'||command==='diagnose'){warning('Recommended: '+(s.validatorStatus===3?'Resume removal with the remove menu option.':guidance[nextAction(s)]));process.exit(0);}
 if(command==='topup'){
  while(true){
   const input=prompt('  AVAX to add (0 = back) > ');
   if(/^0(?:[.,]0+)?$/.test(input))process.exit(0);
   let amount;
   try{amount=parseAmount(input);}catch(error){warning(error.message);continue;}
   if(!s.nodeHealthy||!s.consensusHealthy||s.validatorStatus!==2||!s.active){warning('Refill requires an active healthy validator and healthy network. Use menu 5 to repair, or 0 to go back.');continue;}
   if(s.reserveNano===null){warning('Reserve unavailable. Return and retry later.');continue;}
   if(BigInt(s.pBalanceNano)<amount+50000000n){warning('Not enough available P-Chain AVAX. Keep 0.05 AVAX for fees; use menu 2 to move more AVAX.');continue;}
   if(!confirm(`Add ${ethers.formatUnits(amount,9)} AVAX from your P-Chain wallet to the validator reserve? Network fees additional.`))continue;
   execute('fund.mjs',['topup_reserve',ethers.formatUnits(amount,9)]);
   break;
  }
 }else if(command==='remove'){
  if(![1,2,3].includes(s.validatorStatus)){warning('No current validator registration to remove.');prompt('  0 = back > ');process.exit(0);}
  const reply=prompt('  Remove validator and refund wallets? [y/N, 0 = back] > ');
  if(reply==='0'||!/^y(es)?$/i.test(reply))process.exit(0);
  if(!s.nodeHealthy||!s.consensusHealthy)throw Error('Consensus is unhealthy. Do not reduce the validator set now.');
  if(![1,2,3].includes(s.validatorStatus))throw Error('No removable registration was verified.');
  execute('unstake.mjs');
 }else{
  for(let i=0;i<8;i++){
   s=await status();verified(s);
   if(s.validatorStatus===3)throw Error('Removal is pending. Use remove to resume, not a new registration.');
   const action=nextAction(s);
   if(['done','wait_sync','fund_wallet','install_node'].includes(action)){(action==='done'?success:warning)(guidance[action]);break;}
   if(command==='topup'&&!s.registered)throw Error('Register this node first.');
   const amount=s.reserveNano===null?200000000n:(200000000n>BigInt(s.reserveNano)?200000000n-BigInt(s.reserveNano):0n);
   const detail=action==='register_validator'?'Lock 1 GRNT; allocate 0.2 AVAX from your P-Chain wallet to your node; SKRN and P-Chain fees additional.':`Add ${ethers.formatUnits(amount,9)} AVAX to this validator reserve; P-Chain fees additional.`;
   if(!confirm(guidance[action]+' '+detail))break;
   execute(action==='register_validator'?'register.mjs':'fund.mjs',action==='register_validator'?[]:[action]);
  }
 }
 s=await status();verified(s);
 if(actionExecuted){if(command==='topup')showRefillScreen(s);else showStatus(s);}
}catch(error){if(error.code==='RPC_CANCELLED'){warning('Cancelled. Wallet and transfer state preserved.');process.exitCode=78;}else{failure('Operation stopped: a local check or transaction did not complete. No private information was uploaded. Preserve .env and state, check balances/consensus, then retry.');process.exitCode=1;}}
