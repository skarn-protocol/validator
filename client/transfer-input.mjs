export function parseAmount(text){
 const normalized=text.trim().replace(',','.');
 if(!/^(0|[1-9]\d*)(\.\d{1,9})?$/.test(normalized))throw Error('Enter a positive AVAX amount with at most 9 decimals.');
 const [whole,fraction='']=normalized.split('.');
 const amount=BigInt(whole)*1000000000n+BigInt(fraction.padEnd(9,'0'));
 if(amount<=0n)throw Error('Amount must be greater than zero.');
 return amount;
}
