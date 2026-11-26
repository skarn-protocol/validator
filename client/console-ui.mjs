const color=process.env.SKARN_COLOR==='1';
export const paint=(code,text)=>color?`\x1b[${code}m${text}\x1b[0m`:String(text);
export const title=text=>console.log('  '+paint('1;36',text));
export const note=text=>console.log('  '+paint('37',text));
export const success=text=>console.log('  '+paint('1;32',text));
export const warning=text=>console.log('  '+paint('1;33',text));
export const failure=text=>console.error('  '+paint('1;31',text));
export function progress(...items){
 const text=items.join(' ');
 const code=/✅|🎉|complete|replenished|ACTIVE|already sufficient/i.test(text)?'1;32':/waiting|retry|settling|pending|best-effort/i.test(text)?'1;33':/→|STEP|BEFORE|AFTER/i.test(text)?'1;36':'37';
 console.log(paint(code,text));
}
