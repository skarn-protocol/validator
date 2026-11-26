import {formatUnits} from 'ethers';
import {paint,title,note} from './console-ui.mjs';
export function showRemoveScreen(s){
 if(process.env.SKARN_COLOR==='1')process.stdout.write('\x1b[2J\x1b[H');
 title('SKARN / REMOVE VALIDATOR');console.log();
 title('YOUR WALLETS / REFUND DESTINATIONS');
 note('P-Chain: '+s.pAddress);
 console.log('  Available: '+paint('1;32',formatUnits(s.pBalanceNano,9)+' AVAX'));
 note('Skarn: '+s.evmAddress);
 console.log('  GRNT available: '+paint('1;37',formatUnits(s.grntBalanceWei,18)));
 console.log();
 console.log('             '+paint('1;36','^')+'  '+paint('37','Remaining AVAX reserve -> P-Chain'));
 console.log('             '+paint('1;36','|')+'  '+paint('37','GRNT stake -> Skarn wallet'));
 console.log();
 title('YOUR VALIDATOR');
 const names=['Not registered','Registration pending','Active','Removal pending','Removed','Invalidated'];
 console.log('  Status: '+paint(s.validatorStatus===2?'1;32':'1;33',names[s.validatorStatus]||'Unknown'));
 console.log('  Reserve: '+paint(s.reserveNano===null?'1;33':'1;32',s.reserveNano===null?'unavailable':formatUnits(s.reserveNano,9)+' AVAX'));
 note('Validation ID: '+(s.validationID||'not registered'));
 console.log();
 console.log('  '+paint('1;33','Removal stops validation. Network fees apply.'));
 note('The remaining reserve is refunded after removal, minus applicable fees.');
 note('Node data and TLS/BLS identity are preserved.');
 note('0  Back');console.log();
}
