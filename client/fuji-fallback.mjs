// PublicNode provides P-Chain and C-Chain JSON-RPC, but not C atomic / X / info APIs.
export function fujiAlternative(url,body){
 let parsed;try{parsed=new URL(String(url));}catch{return null;}
 if(parsed.origin!=='https://api.avax-test.network')return null;
 if(parsed.pathname==='/ext/bc/P'&&/^(platform\.get\w+)$/.test(body?.method||''))return 'https://avalanche-fuji-p-chain-rpc.publicnode.com';
 if(parsed.pathname==='/ext/bc/C/rpc'&&/^(eth_(get\w+|call|chainId|blockNumber|baseFee|estimateGas)|net_version)$/.test(body?.method||''))return 'https://avalanche-fuji-c-chain-rpc.publicnode.com';
 return null;
}
