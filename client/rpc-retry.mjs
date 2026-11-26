// Retry read-only RPC requests, never a transaction submission.
import fs from 'node:fs';
import readline from 'node:readline';
import {paint} from './console-ui.mjs';
import {fujiAlternative} from './fuji-fallback.mjs';

export class RpcCancelled extends Error {
 constructor(){super('RPC connection cancelled. Wallet and transfer state preserved.');this.code='RPC_CANCELLED';}
}
export class RpcUnavailable extends Error {
 constructor(){super('Could not connect to the RPC. Please try again.');this.code='RPC_UNAVAILABLE';}
}
export const isReadRequest=body=>{
 const requests=Array.isArray(body)?body:[body];
 return requests.length>0&&requests.every(r=>typeof r?.method==='string'&&
  /^(?:eth_(?:get\w+|call|chainId|blockNumber|baseFee|estimateGas)|(?:platform|avax|avm|info)\.get\w+|net_version)$/.test(r.method));
};

export function waitForRetry(delay=5000){
 if(globalThis.SKARN_LOCAL_OPERATOR?.waitForRetry)return globalThis.SKARN_LOCAL_OPERATOR.waitForRetry(delay);
 return new Promise((resolve,reject)=>{
  let input,rl,timer,finished=false;
  const finish=cancel=>{
   if(finished)return;
   finished=true;
   clearTimeout(timer);rl?.close();input?.destroy();
   process.off('SIGINT',cancelSignal);
   cancel?reject(new RpcCancelled()):resolve();
  };
  const cancelSignal=()=>finish(true);
  try{
   input=fs.createReadStream('/dev/tty');
   rl=readline.createInterface({input,terminal:false});
   rl.on('line',line=>{if(line.trim()==='0')finish(true);});
   input.on('error',()=>finish(true));
   process.once('SIGINT',cancelSignal);
   console.log('  '+paint('1;33',`Could not connect to the RPC. Retrying in ${delay/1000} seconds…`));
   console.log('  '+paint('1;36','Type 0 + Enter to cancel and return to the menu.'));
   timer=setTimeout(()=>finish(false),delay);
  }catch{finish(true);}
 });
}

export function createRpcFetch(fetchImpl,{hosts,wait=waitForRetry,timeout=15000}={}){
 let pendingRetry=null,cancelled=false;
 return async function rpcFetch(url,options={}){
  const target=String(url);
  if(!hosts.has(new URL(target).origin))return fetchImpl(url,options);
  let body;
  try{body=JSON.parse(options.body);}catch{return fetchImpl(url,options);}
  const canRetry=isReadRequest(body);
  while(true){
   if(cancelled)throw new RpcCancelled();
   try{
    const response=await fetchImpl(url,{...options,signal:AbortSignal.timeout(timeout)});
    if(!response.ok)throw new RpcUnavailable();
    let data;
    try{data=await response.clone().json();}catch{throw new RpcUnavailable();}
    const entries=Array.isArray(data)?data:[data];
    if(!entries.length||entries.some(r=>!r||typeof r!=='object'||(!('result' in r)&&!('error' in r))))throw new RpcUnavailable();
    return response; // Valid RPC errors (insufficient funds, rejected tx, etc.) are not retried.
   }catch(error){
    if(!canRetry)throw new RpcUnavailable();
    const alternative=fujiAlternative(url,body);
    if(alternative){try{const response=await fetchImpl(alternative,{...options,signal:AbortSignal.timeout(timeout)});const result=await response.clone().json();if(response.ok&&result&&'result' in result)return response;}catch{}}
    if(!pendingRetry)pendingRetry=wait().catch(error=>{cancelled=true;throw error;}).finally(()=>{pendingRetry=null;});
    await pendingRetry;
   }
  }
 };
}

let installed=false;
export function installRpcRetry(){
 if(installed)return;
 installed=true;
 const network=JSON.parse(fs.readFileSync(new URL('./network.json',import.meta.url),'utf8'));
 globalThis.fetch=createRpcFetch(globalThis.fetch.bind(globalThis),{
  hosts:new Set([new URL(network.pchainApi).origin,new URL(network.rpc).origin]),
 });
}
if(process.env.SKARN_RPC_RETRY==='1'){
 installRpcRetry();
 process.on('uncaughtException',error=>{
  if(error.code==='RPC_CANCELLED'){
   console.log('  '+paint('1;33','Cancelled. Wallet and transfer state preserved.'));
   process.exit(78);
  }
  console.error(error);process.exit(1);
 });
}
