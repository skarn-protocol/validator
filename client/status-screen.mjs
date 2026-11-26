import {ethers} from 'ethers';
import {title,note,paint} from './console-ui.mjs';
export function showStatus(s){
 const row=(label,value,code='37')=>console.log('  '+paint('37',label.padEnd(21))+paint(code,value));
 console.log(); title('SKARN / AVALANCHE FUJI TESTNET');console.log();
 title('WALLET ADDRESSES');
 if(s.evmAddress.toLowerCase()===s.cAddress.toLowerCase())row('Skarn / Fuji C-Chain',s.evmAddress,'1;37');
 else {row('EVM / Skarn',s.evmAddress,'1;37');row('Fuji C-Chain',s.cAddress,'1;37');}
 row('P-Chain',s.pAddress,'1;37');console.log();
 title('BALANCES');
 for(const [label,value,decimals,min] of [
  ['AVAX C-Chain',s.cBalanceWei,18,1n],['AVAX P-Chain',s.pBalanceNano,9,50000000n],
  ['SKRN',s.skrnBalanceWei,18,ethers.parseEther('0.02')],['GRNT available',s.grntBalanceWei,18,1n],
 ])row(label,ethers.formatUnits(value,decimals)+(label.startsWith('AVAX')?' AVAX':''),BigInt(value)>=min?'1;32':'1;33');
 note('P-Chain balance is available AVAX, separate from validator reserve.');
 note('GRNT available excludes tokens in staking.');console.log();
 title('VALIDATOR');
 row('Node',s.nodeInstalled?(s.nodeHealthy?'healthy':'syncing or unhealthy'):'unavailable',s.nodeHealthy?'1;32':'1;33');
 row('Network consensus',s.consensusHealthy?'healthy':'degraded or unavailable',s.consensusHealthy?'1;32':'1;33');
 row('Status',['unknown','pending registration','active','pending removal','completed','invalidated'][s.validatorStatus]||'unknown',s.validatorStatus===2?'1;32':'1;33');
 row('Validation ID',s.validationID||'not registered');console.log();
 title('MAINTENANCE RESERVE');
 row('Reserve',s.reserveNano===null?'unavailable':ethers.formatUnits(s.reserveNano,9)+' AVAX',s.reserveNano===null||s.reserveLow?'1;33':'1;32');
 row('Time left',s.reserveSeconds===null?'unavailable':(Number(s.reserveSeconds)/86400).toFixed(2)+' days',s.reserveSeconds===null||s.reserveLow?'1;33':'1;32');
 note('Estimate at current P-Chain fee; may change.');console.log();
}
