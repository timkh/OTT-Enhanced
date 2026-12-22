/* Worker for bounded XMLTV imports. No external entities or markup evaluation.
   Keep the first few unexpired programmes for each channel. */
'use strict';
const text=s=>s.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g,'$1').replace(/&(amp|quot|lt|gt|apos|#\d+|#x[\da-f]+);/gi,(_,k)=>{
 if(k[0]==='#'){const n=Number(k.slice(1).replace(/^x/,'0x'));return n<=1114111?String.fromCodePoint(n):''}
 return ({amp:'&',lt:'<',gt:'>',quot:'"',apos:"'"})[k]||''
}).trim();
function attr(s,k){const m=s.match(new RegExp('(?:^|\\s)'+k+'\\s*=\\s*(?:"([^"]*)"|\'([^\']*)\')','i'));return m?text(m[1]||m[2]||''):''}
function stamp(s){
 const a=s.match(/^(\d{4})(\d\d)(\d\d)(\d\d)(\d\d)(\d\d)?\s*([+-]\d\d:?\d\d|Z|UTC|GMT)?$/);
 if(!a)return NaN;
 return Date.parse(a[1]+'-'+a[2]+'-'+a[3]+'T'+a[4]+':'+a[5]+':'+(a[6]||'00')+(a[7]||'Z').replace(/GMT|UTC/,'Z'))
}
// Feed complete records to the index. Do not retain a second full copy of a
// large guide (TVs often have less memory available than desktop browsers).
function schedule(now){
 const index=new Map(),names=new Map(),decoder=new TextDecoder('utf-8');
 let pending='',bytes=0,opened=false,closed=false;
 function record(kind,attrs,body){
  if(kind==='channel'){
   const id=attr(attrs,'id'),re=/<display-name\b[^>]*>([\s\S]*?)<\/display-name>/gi;
   let m;
   while(id&&names.size<30000&&(m=re.exec(body)))names.set('name:'+text(m[1]).toLowerCase(),id);
   return
  }
  const start=stamp(attr(attrs,'start')),end=stamp(attr(attrs,'stop'));
  if(!(end>now&&start<now+86400000&&end>start))return;
  const id=attr(attrs,'channel'),m=body.match(/<title\b[^>]*>([\s\S]*?)<\/title>/i);
  if(!id||!m)return;
  let rows=index.get(id);
  if(!rows){if(index.size>=15000)return;index.set(id,rows=[])}
  if(rows.length===8&&start>=rows[7].start)return;
  const poster=attr((body.match(/<icon\b([^>]*)>/i)||[])[1]||'','src');
  rows.push({start,end,title:text(m[1]).slice(0,240),poster:poster.slice(0,2048)});
  rows.sort((a,b)=>a.start-b.start);
  if(rows.length>8)rows.pop()
 }
 function scan(part){
  pending+=part;
  const tags=/<(tv|channel|programme)\b([^>]*)>|<\/tv\s*>/gi;
  let m,last=0;
  while((m=tags.exec(pending))){
   if(!m[1]){closed=true;last=tags.lastIndex;break}
   const kind=m[1].toLowerCase();
   if(kind==='tv'){opened=true;last=tags.lastIndex;continue}
   if(!opened||/\/\s*$/.test(m[2])){last=tags.lastIndex;continue}
   const endTag='</'+kind+'>',end=pending.indexOf(endTag,tags.lastIndex);
   if(end<0){last=m.index;break}
   record(kind,m[2],pending.slice(tags.lastIndex,end));
   last=tags.lastIndex=end+endTag.length
  }
  pending=pending.slice(last);
  if(pending.length>2*1024*1024)throw Error('Oversize XMLTV record')
 }
 function push(chunk){
  bytes+=chunk.byteLength;
  if(bytes>64*1024*1024)throw Error('XMLTV limit');
  for(let i=0;i<chunk.length;i+=65536)scan(decoder.decode(chunk.subarray(i,i+65536),{stream:true}))
 }
 function finish(){
  scan(decoder.decode());
  if(!opened||!closed)return null;
  for(const [name,id] of names)if(index.has(id))index.set(name,index.get(id));
  return index
 }
 return {push,finish}
}
async function ingest(r,table){
 const reader=r.body&&r.body.getReader?r.body.getReader():null;
 let prefix=new Uint8Array(0);
 if(!reader){
  if(Number(r.headers.get('content-length'))>64*1024*1024)throw Error();
  prefix=new Uint8Array(await r.arrayBuffer())
 }else while(prefix.length<2){
  const block=await reader.read();if(block.done)break;
  if(!prefix.length)prefix=block.value;
  else{const tmp=new Uint8Array(prefix.length+block.value.length);tmp.set(prefix);tmp.set(block.value,prefix.length);prefix=tmp}
 }
 // Some servers already decoded a .gz file through HTTP Content-Encoding.
 const gzip=prefix[0]===31&&prefix[1]===139;
 let stream=null;
 if(gzip&&typeof DecompressionStream==='function'&&typeof ReadableStream==='function'&&
    typeof ReadableStream.prototype.pipeThrough==='function'){
  try{stream=new DecompressionStream('gzip')}catch(e){}
 }
 let first=true;
 function read(){
  if(first){first=false;return Promise.resolve({done:false,value:prefix})}
  return reader?reader.read():Promise.resolve({done:true})
 }
 if(stream){
  const raw=new ReadableStream({async pull(controller){
   const b=await read();if(b.done)controller.close();else controller.enqueue(b.value)
  }});
  const decoded=raw.pipeThrough(stream).getReader();
  while(true){const b=await decoded.read();if(b.done)break;table.push(b.value)}
  return
 }
 let inflate;
 if(gzip){
  importScripts('lib/ott-inflate.js');
  inflate=new self.OttInflate({windowBits:31,chunkSize:32768});
  inflate.onData=table.push
 }
 while(true){
  const b=await read();if(b.done)break;
  if(!inflate)table.push(b.value);
  else if(!inflate.push(b.value,false)||inflate.err||inflate.strm.avail_in)throw Error('gzip')
 }
 if(inflate&&!inflate.ended)throw Error('Incomplete gzip')
}
self.onmessage=async({data:{url,time}})=>{
 try{
  const r=await fetch(url,{credentials:'omit',referrerPolicy:'no-referrer'});
  if(!r.ok)throw Error();
  const table=schedule(time);
  await ingest(r,table);self.postMessage(table.finish())
 }catch(e){self.postMessage(null)}
};
