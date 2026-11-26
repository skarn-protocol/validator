import {progress} from './console-ui.mjs';
import {parseAmount} from './transfer-input.mjs';
import {ax,ethers,setup,pchainBalanceNano,PCHAIN_KEY,loadState,saveState,PCHAIN,pTxStatus} from './lib.mjs';
const {owner,pvmapi,ctx,pk,pAddr,pBytes}=await setup();
const evm=new ax.evm.EVMApi(PCHAIN),sleep=ms=>new Promise(r=>setTimeout(r,ms));
const rpc=async(path,m,params)=>{const r=await fetch(PCHAIN+path,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({jsonrpc:'2.0',id:1,method:m,params}),signal:AbortSignal.timeout(15000)});const j=await r.json();if(j.error)throw Error('Fuji request failed');return j.result;};
async function waitP(txID){for(let i=0;i<90;i++){const s=await pTxStatus(PCHAIN,txID);if(s.status==='Committed')return;if(s.status==='Dropped')throw Error('P-chain transaction dropped');await sleep(2000);}throw Error('P-chain pending; rerun to resume');}
let st=loadState();
async function issueP(tx){await ax.addTxSignatures({unsignedTx:tx,privateKeys:[pk]});const {txID}=await pvmapi.issueSignedTx(tx.getSignedTx());st.pendingP=txID;saveState(st);await waitP(txID);delete st.pendingP;saveState(st);}
if(st.pendingP){await waitP(st.pendingP);delete st.pendingP;saveState(st);if(process.argv[2]==='topup_reserve'){progress('Previous P-Chain transaction completed. Review your reserve before adding more.');process.exit(0);}}
const action=process.argv[2];
if(action==='convert_c_to_p'){
 const {utxos:pending}=await pvmapi.getUTXOs({addresses:[pAddr],sourceChain:ctx.cBlockchainID});
 if(!pending.length&&!st.exportPending){
  const current=await pchainBalanceNano(pAddr),amount=300000000n>current?300000000n-current:0n;
  if(amount===0n){progress('P-Chain already funded');process.exit(0);}
  const evmAddress=ethers.computeAddress('0x'+Buffer.from(ax.secp256k1.getPublicKey(pk)).toString('hex'));
  if(BigInt(await rpc('/ext/bc/C/rpc','eth_getBalance',[evmAddress,'latest']))<amount*1000000000n+ethers.parseEther('0.01'))throw Error('Need more Fuji C-Chain AVAX');
  const nonce=BigInt(await rpc('/ext/bc/C/rpc','eth_getTransactionCount',[evmAddress,'pending']));
  const tx=ax.evm.newExportTxFromBaseFee(ctx,await evm.getBaseFee(),amount,ctx.pBlockchainID,ax.utils.hexToBuffer(evmAddress),[pBytes],nonce);
  await ax.addTxSignatures({unsignedTx:tx,privateKeys:[pk]});
  // Save a resume marker before broadcast; if interrupted, never export twice automatically.
  st.exportPending=true;saveState(st);const result=await evm.issueSignedTx(tx.getSignedTx());st.exportTx=result.txID;saveState(st);
 }
 let utxos=pending;for(let i=0;i<90&&!utxos.length;i++){await sleep(2000);utxos=(await pvmapi.getUTXOs({addresses:[pAddr],sourceChain:ctx.cBlockchainID})).utxos;}
 if(!utxos.length)throw Error('Export still pending; resume later. Do not repeat export.');
 await issueP(ax.pvm.newImportTx({sourceChainId:ctx.cBlockchainID,toAddressesBytes:[pBytes],feeState:await pvmapi.getFeeState(),fromAddressesBytes:[pBytes],utxos},ctx));delete st.exportPending;saveState(st);progress('Fuji C→P complete, destination is your own P-Chain address');
}else if(action==='topup_reserve'){
 if(!st.validationID)throw Error('No local registration');const vid=ax.Id.fromHex(st.validationID.replace(/^0x/,'')).toString();const v=await rpc('/ext/bc/P','platform.getL1Validator',{validationID:vid});
 if(!v.remainingBalanceOwner?.addresses?.includes(pAddr))throw Error('Validator is not owned by this wallet');
 const amount=process.argv[3]!==undefined?parseAmount(process.argv[3]):200000000n-BigInt(v.balance);if(amount<=0n)process.exit(0);
 if(await pchainBalanceNano(pAddr)<amount+50000000n)throw Error('Fund the P-Chain first');
 const {utxos}=await pvmapi.getUTXOs({addresses:[pAddr]});await issueP(ax.pvm.newIncreaseL1ValidatorBalanceTx({balance:amount,validationId:vid,feeState:await pvmapi.getFeeState(),fromAddressesBytes:[pBytes],utxos},ctx));progress('Reserve replenished');
}else throw Error('Unsupported action');
