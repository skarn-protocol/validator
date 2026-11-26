import {formatUnits} from 'ethers';
import {paint,title,note} from './console-ui.mjs';
export {paint,title,note};
const color=process.env.SKARN_COLOR==='1';
export function showTransferScreen({cAddress,pAddress,cBalance,pBalance}){
 if(color)process.stdout.write('\x1b[2J\x1b[H');
 title('SKARN / MOVE AVAX BETWEEN WALLETS');
 note('FUJI TESTNET');
 console.log();
 for(const [label,address,result,decimals] of [
  ['C-Chain',cAddress,cBalance,18],['P-Chain',pAddress,pBalance,9],
 ]){
  title(label);
  note(address);
  console.log('  Available: '+(result.status==='fulfilled'
   ?paint(result.value>0n?'1;32':'1;33',formatUnits(result.value,decimals)+' AVAX')
   :paint('1;33','unavailable / retry later')));
  console.log();
 }
 note('Moves your wallet balance. Does not refill or withdraw validator reserve.');
 note('Network fees apply. Leave AVAX in the source wallet for fees.');
 console.log();
 console.log('  '+paint('1;31','1')+'  C-Chain -> P-Chain '+paint('37','/ prepare AVAX for your validator'));
 console.log('  '+paint('1;31','2')+'  P-Chain -> C-Chain '+paint('37','/ return available AVAX to C-Chain'));
 note('0  Back');
 console.log();
}
