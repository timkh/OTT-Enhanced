/* Visible rows only. Programme data stays in RAM. No playlist URL is sent
   to any schedule provider. External sources require explicit activation. */
window.OttGuide=(()=>{
 'use strict';
 const limits=window.OttPlatform||{parallel:3,rows:120,lite:false};
 const cache=new Map(), native=new WeakMap(), pending=new Set(), bundled=new Map();
 let queued=[],visible=new Map(),timer,workers=0,revision=0;
 let manual='',fromList=false;
 function valid(url){
  if(!/^https:\/\//i.test(url)||url.length>2048)return false;
  try{const u=new URL(url);return !!u.hostname&&!u.username&&!u.password}catch(e){return false}
 }
 function configure(value,enabled){
  value=value.trim();
  if(value&&!valid(value))return false;
  manual=value;fromList=enabled;
  revision++;cache.clear();bundled.clear();queued=[];visible.clear();
  return true
 }
 const clock=()=>{try{return x2x.x2z.xch.xbg()}catch(e){return Date.now()}};
 function stamp(t){
  if(typeof t==='string'&&!/^\d+$/.test(t))return Date.parse(t);
  return Number(t)*(Number(t)<1e11?1000:1)
 }
 function normalize(rows){
  if(!Array.isArray(rows))return [];
  const now=clock();
  return rows.filter(Boolean).map(e=>{
   const start=stamp(e.start_utc!=null?e.start_utc:e.start);
   const end=stamp(e.stop_utc!=null?e.stop_utc:e.stop!=null?e.stop:e.end!=null?e.end:(start+Number(e.duration)));
   const poster=e.poster||e.image||e.icon||e.cover;
   return {start,end,name:String(e.name||e.title||'').trim().slice(0,240),poster:typeof poster==='string'&&valid(poster)?poster:''}
  }).filter(e=>e.name&&isFinite(e.start)&&isFinite(e.end)&&e.end>e.start&&e.end>now&&e.start<now+86400000)
   .sort((a,b)=>a.start-b.start).slice(0,16)
 }
 function pair(rows){
  const t=clock(),current=rows.find(e=>e.start<=t&&t<e.end);
  return {current,next:rows.find(e=>e.start>=(current?current.end:t+1))}
 }
 function local(d){
  try{
   const a=d.xvp(true),b=d.xvy(4,true)||[];
   return normalize([a,...b.filter(e=>e!==a)])
  }catch(e){return []}
 }
 function getNative(d){
  let rows=local(d);
  if(pair(rows).current||typeof d.xuu!=='function')return Promise.resolve(rows);
  const recent=native.get(d);
  if(recent&&recent.until>Date.now())return recent.job;
  const job=new Promise(resolve=>{
   let done=false;
   const finish=()=>{if(!done){done=true;clearTimeout(t);resolve(local(d))}};
   const t=setTimeout(finish,6500);
   try{d.xuu(true,finish)}catch(e){finish()}
  });
  native.set(d,{until:Date.now()+45000,job});
  return job
 }
 function fetchIndex(url){
  const saved=bundled.get(url);
  if(saved&&saved.until>Date.now())return saved.job;
  const job=new Promise(resolve=>{
   let worker,ended=false;
   const end=data=>{if(ended)return;ended=true;clearTimeout(timeout);if(worker)worker.terminate();resolve(data)};
   const timeout=setTimeout(()=>end(null),limits.lite?45000:25000);
   try{
    worker=new Worker('js/xmltv.js');
    worker.onmessage=e=>end(e.data);
    worker.onerror=e=>{e.preventDefault();end(null)};
    worker.postMessage({url,time:clock()})
   }catch(e){end(null)}
  });
  if(bundled.size>=3)bundled.delete(bundled.keys().next().value);
  const entry={job,until:Date.now()+900000};bundled.set(url,entry);
  job.then(r=>{if(!r)entry.until=Date.now()+60000});
  return job
 }
 async function extra(d,source){
  const id=String(d.guideId||d.epg_id||d.title||'').trim();
  if(!id)return [];
  if(!source.includes('{id}')){
   const index=await fetchIndex(source);
   if(!index)return [];
   return normalize(index.get(id)||index.get('name:'+String(d.title).trim().toLowerCase()))
  }
  const ctrl=typeof AbortController==='function'?new AbortController():null;
  let timeout;
  const deadline=new Promise(resolve=>{
   timeout=setTimeout(()=>{if(ctrl)ctrl.abort();resolve(null)},5500)
  });
  try{
   const init={credentials:'omit',referrerPolicy:'no-referrer'};
   if(ctrl)init.signal=ctrl.signal;
   const r=await Promise.race([fetch(source.replace('{id}',encodeURIComponent(id)),init),deadline]);
   if(!r||!r.ok||Number(r.headers.get('content-length'))>2000000)return [];
   const j=await Promise.race([r.json(),deadline]);if(!j)return [];
   return normalize(Array.isArray(j)?j:(j.data&&j.data[id])||j[id]||j.programmes)
  }catch(e){return []}finally{clearTimeout(timeout)}
 }
 function publish(d,rows,label,ttl,rev){
  if(revision!==rev)return;
  const entry={rows,label,until:Date.now()+ttl};
  cache.delete(d);cache.set(d,entry);
  if(cache.size>limits.rows)cache.delete(cache.keys().next().value);
  const cb=visible.get(d);if(cb)cb(pair(rows),label)
 }
 async function request(d,rev){
  const sources=[...new Set([manual,...(fromList?d.guideSources||[]:[])].filter(valid))];
  let answered=false;
  const base=getNative(d);
  const fallback=base.then(rows=>{
   if(!answered&&pair(rows).current)publish(d,rows,'OttPlayer',sources.length?30000:180000,rev);
   return rows
  });
  let upcoming=[];
  for(const url of sources){
   if(revision!==rev||!visible.has(d))break;
   const rows=await extra(d,url);
   if(pair(rows).current){
    answered=true;
    publish(d,rows,url.includes('{id}')?'JSON':'XMLTV',180000,rev);return
   }
   if(rows.length)upcoming=rows
  }
  const rows=await fallback;
  if(!pair(rows).current)publish(d,rows.length?rows:upcoming,'Нет актуальной программы',45000,rev)
 }
 function pump(){
  while(workers<limits.parallel&&queued.length){
   const d=queued.shift();
   if(!visible.has(d)||pending.has(d))continue;
   pending.add(d);workers++;
   const rev=revision;
   request(d,rev).catch(()=>publish(d,[],'Нет данных',30000,rev)).finally(()=>{
    workers--;pending.delete(d);
    if(rev!==revision&&visible.has(d))queued.unshift(d);
    pump()
   })
  }
 }
 function watch(items){
  clearTimeout(timer);visible=new Map(items);queued=[];
  for(const [d,cb] of visible){
   const hit=cache.get(d);
   const rows=hit?hit.rows:local(d),p=pair(rows);
   if(hit&&!p.current&&hit.label!=='Нет актуальной программы'){
    const fallback=pair(local(d));
    if(fallback.current)Object.assign(p,fallback)
   }
   cb(p,p.current?((hit&&hit.label)||'OttPlayer'):hit?'Нет актуальной программы':'Загрузка программы…');
   if(!hit||hit.until<=Date.now()||(!p.current&&hit.rows.length&&hit.rows[0].end<=clock()))queued.push(d)
  }
  timer=setTimeout(pump,limits.lite?180:135)
 }
 return {watch,clock,configure,settings:()=>({manual,fromList})}
})();
