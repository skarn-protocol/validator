// Own-wallet Fuji atomic transfers. Each export is persisted before broadcast.
import fs from 'node:fs';
import {ax,ethers,setup,loadState,saveState,PCHAIN,pTxStatus} from './lib.mjs';
import {parseAmount} from './transfer-input.mjs';
import {showTransferScreen,paint,title,note} from './transfer-screen.mjs';
import {installRpcRetry} from './rpc-retry.mjs';
installRpcRetry();
async function main(){
const {pvmapi,ctx,pk,pAddr,pBytes}=await setup();
const evm=new ax.evm.EVMApi(PCHAIN);
const cAddress=ethers.computeAddress('0x'+Buffer.from(ax.secp256k1.getPublicKey(pk)).toString('hex'));
const cBytes=ax.utils.hexToBuffer(cAddress);
const atomicCAddress=pAddr.replace(/^P-/, 'C-');
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
async function prompt(text){if(globalThis.SKARN_LOCAL_OPERATOR?.prompt)return globalThis.SKARN_LOCAL_OPERATOR.prompt(text);const fd=fs.openSync('/dev/tty','r+');try{fs.writeSync(fd,text);const b=Buffer.alloc(256),n=fs.readSync(fd,b,0,b.length,null);return b.subarray(0,n).toString().trim();}finally{fs.closeSync(fd);}}
const rpc=async(path,method,params)=>{const r=await fetch(PCHAIN+path,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({jsonrpc:'2.0',id:1,method,params}),signal:AbortSignal.timeout(15000)});const j=await r.json();if(j.error||!r.ok)throw Error(j.error?.message||'Fuji RPC unavailable; retry later.');return j.result;};
let st=loadState();
if(st.exportPending || st.pendingP)throw Error('A previous transfer is pending. Preserve state; finish that transfer before starting another.');
let transfer=st.transfer;
if(!transfer){
 const [cBalance,pBalance]=await Promise.allSettled([
  rpc('/ext/bc/C/rpc','eth_getBalance',[cAddress,'latest']).then(BigInt),
  rpc('/ext/bc/P','platform.getBalance',{addresses:[pAddr]}).then(r=>BigInt(r.unlocked)),
 ]);
 for(const result of [cBalance,pBalance])if(result.status==='rejected'&&result.reason?.code==='RPC_CANCELLED')throw result.reason;
 showTransferScreen({cAddress,pAddress:pAddr,cBalance,pBalance});
 const choice=await prompt('  '+paint('1;37','Direction > '));if(choice==='0')process.exit(0);
 if(!['1','2'].includes(choice))throw Error('Choose 1 or 2.');
 const direction=choice==='1'?'c_to_p':'p_to_c';
 const amount=parseAmount(await prompt('  '+paint('1;37','Amount in AVAX > ')));
 const source=direction==='c_to_p'?cAddress:pAddr,destination=direction==='c_to_p'?pAddr:cAddress;
 console.log(); title('REVIEW TRANSFER');
 note(`From: ${source}`); note(`To:   ${destination}`);
 console.log('  Amount exported: '+paint('1;32',ethers.formatUnits(amount,9)+' AVAX'));
 note('Network fees are additional at export and deducted at import.');
 note('Validator reserve is not withdrawn.');
 if(!/^y(es)?$/i.test(await prompt('  '+paint('1;33','Confirm transfer [y/N] > '))))process.exit(0);
 const balance=direction==='c_to_p'?BigInt(await rpc('/ext/bc/C/rpc','eth_getBalance',[cAddress,'latest']))/1000000000n:BigInt((await rpc('/ext/bc/P','platform.getBalance',{addresses:[pAddr]})).unlocked);
 if(balance<amount+10000000n)throw Error('Insufficient available AVAX; leave 0.01 AVAX for export fees.');
 transfer={direction,amount:amount.toString(),phase:'prepared',cAddress,pAddress:pAddr};
 // Refuse to merge an older atomic export into a new transfer.
 const destinationAPI=direction==='c_to_p'?pvmapi:evm;
 const sourceChain=direction==='c_to_p'?ctx.cBlockchainID:ctx.pBlockchainID;
 if((await destinationAPI.getUTXOs({addresses:[direction==='c_to_p'?pAddr:atomicCAddress],sourceChain})).utxos.length)throw Error('An atomic export already awaits import. Resume it before making a new transfer.');
 let tx;
 if(direction==='c_to_p'){
  const nonce=BigInt(await rpc('/ext/bc/C/rpc','eth_getTransactionCount',[cAddress,'pending']));
  tx=ax.evm.newExportTxFromBaseFee(ctx,await evm.getBaseFee(),amount,ctx.pBlockchainID,cBytes,[pBytes],nonce);
 }else{
  const {utxos}=await pvmapi.getUTXOs({addresses:[pAddr]});
  tx=ax.pvm.newExportTx({destinationChainId:ctx.cBlockchainID,outputs:[ax.TransferableOutput.fromNative(ctx.avaxAssetID,amount,[pBytes])],fromAddressesBytes:[pBytes],utxos,feeState:await pvmapi.getFeeState()},ctx);
 }
 await ax.addTxSignatures({unsignedTx:tx,privateKeys:[pk]});
 st.transfer=transfer;saveState(st);
 const result=await (direction==='c_to_p'?evm:pvmapi).issueSignedTx(tx.getSignedTx());
 transfer.exportTx=result.txID;transfer.phase='exported';saveState(st);title('Export submitted');note(result.txID);
}else{
 if(transfer.cAddress!==cAddress||transfer.pAddress!==pAddr)throw Error('Pending transfer belongs to another wallet.');
 console.log(`Pending ${transfer.direction}: ${ethers.formatUnits(transfer.amount,9)} AVAX. No new export will be made.`);
 if(!/^y(es)?$/i.test(await prompt('Resume pending transfer [y/N] > ')))process.exit(0);
}
const direction=transfer.direction;
const destinationAPI=direction==='c_to_p'?pvmapi:evm;
async function wait(txID){
 for(let i=0;i<90;i++){
  if(direction==='c_to_p'){
   const {status}=await pTxStatus(PCHAIN,txID);
   if(['Committed','Accepted'].includes(status))return;
   if(['Dropped','Rejected'].includes(status))throw Error('Import rejected; preserve state and retry.');
  }else{
   // Fuji providers may omit getAtomicTxStatus; a positive accepted block height verifies import.
   try{
    const result=await rpc('/ext/bc/C/avax','avax.getAtomicTx',{txID,encoding:'hex'});
    if(BigInt(result.blockHeight||0)>0n)return;
   }catch(error){if(!/not found|unknown transaction/i.test(error.message))throw error;}
  }
  await sleep(2000);
 }
 throw Error('Import pending; use 2 - Move AVAX between wallets to resume.');
}
if(transfer.importTx){await wait(transfer.importTx);}else{
 const sourceChain=direction==='c_to_p'?ctx.cBlockchainID:ctx.pBlockchainID;
 let utxos=[];for(let i=0;i<60&&!utxos.length;i++){utxos=(await destinationAPI.getUTXOs({addresses:[direction==='c_to_p'?pAddr:atomicCAddress],sourceChain})).utxos;if(!utxos.length)await sleep(2000);}
 if(!utxos.length)throw Error('Export not available yet. Preserve state and use 2 - Move AVAX between wallets to resume; do not export again.');
 const tx=direction==='c_to_p'?ax.pvm.newImportTx({sourceChainId:ctx.cBlockchainID,toAddressesBytes:[pBytes],fromAddressesBytes:[pBytes],utxos,feeState:await pvmapi.getFeeState()},ctx):ax.evm.newImportTxFromBaseFee(ctx,cBytes,[pBytes],utxos,ctx.pBlockchainID,await evm.getBaseFee());
 await ax.addTxSignatures({unsignedTx:tx,privateKeys:[pk]});
 const result=await destinationAPI.issueSignedTx(tx.getSignedTx());transfer.importTx=result.txID;saveState(st);title('Import submitted');note(result.txID);await wait(result.txID);
}
st.lastTransfer={...transfer,completedAt:new Date().toISOString()};delete st.transfer;saveState(st);
console.log('  '+paint('1;32','Transfer complete. Open Wallet to refresh balances.'));
}
export const completion=main().catch(error=>{
 if(error.code==='RPC_CANCELLED'){
  console.log('  '+paint('1;33','Cancelled. Wallet and transfer state preserved.'));
  process.exitCode=78;
  return;
 }
 const message=String(error.shortMessage||error.message||'Fuji RPC unavailable').split('\n')[0].slice(0,240);
 console.error(paint('1;33','Transfer paused: '+message)+'\nPreserve wallet and state. Retry 2 - Move AVAX between wallets to resume without a new export.');
 process.exitCode=1;
});
