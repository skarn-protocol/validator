import {formatUnits} from 'ethers';
import {paint,title,note} from './console-ui.mjs';
export function showRefillScreen(s){
 if(process.env.SKARN_COLOR==='1')process.stdout.write('\x1b[2J\x1b[H');
 title('SKARN / REFILL VALIDATOR RESERVE');console.log();
 title('YOUR WALLET / P-CHAIN');
 note(s.pAddress);
 console.log('  Available balance: '+paint('1;32',formatUnits(s.pBalanceNano,9)+' AVAX'));
 note('Need more? Deposit Fuji AVAX on C-Chain, then use menu 2.');
 console.log();
 console.log('             '+paint('1;36','|'));
 console.log('             '+paint('1;36','v')+'  '+paint('37','AVAX you choose to add'));
 console.log();
 title('YOUR VALIDATOR / MAINTENANCE RESERVE');
 const names=['Not registered','Registration pending','Active','Removal pending','Removed','Invalidated'];
 console.log('  Status:  '+paint(s.validatorStatus===2&&s.active?'1;32':'1;33',names[s.validatorStatus]||'Unknown'));
 console.log('  Reserve: '+paint(s.reserveNano===null||s.reserveLow?'1;33':'1;32',s.reserveNano===null?'unavailable':formatUnits(s.reserveNano,9)+' AVAX'));
 console.log('  Time left: '+paint(s.reserveSeconds===null||s.reserveLow?'1;33':'1;32',s.reserveSeconds===null?'unavailable':(Number(s.reserveSeconds)/86400).toFixed(2)+' days'));
 note('Time is an estimate at the current network fee.');
 console.log();
 note('This adds AVAX to the reserve; it does not replace the current balance.');
 note('Keep 0.05 AVAX available in P-Chain for transaction fees.');
 note('0  Back');console.log();
}
