/* Installed controls and remote playlist logos have separate lifetimes. */
window.OttArtwork=(function(){
  'use strict';
  const base='img/items/';
  const isLocal=path=>/^img\/items\/(stream|playlist|folderWeb|m3u|broadcast|groups|search|info|favorites|unknown|bstream|next)\.png$/.test(path);
  const state=new WeakMap();
  const stats={ok:0,failed:0};
  function path(raw,origin){
    if(typeof raw!=='string')return '';
    let u=raw.trim().replace(/&amp;/gi,'&');
    if(!u||/^(null|undefined|none|-)$/i.test(u))return '';
    u=u.replace(/^https?:\/\/widget1?\.ottplayer\.tv\/(img\/items\/[^/?#]+\.png)(?:[?#].*)?$/i,'$1');
    if(isLocal(u))return u;
    if(/^data:image\/(png|jpe?g|gif|webp);base64,/i.test(u))return u;
    if(u.startsWith('//'))u='https:'+u;
    if(/^https?:\/\//i.test(u))return u;
    if(!/^https?:\/\//i.test(origin||''))return '';
    try{const a=new URL(u,origin);return /^https?:$/.test(a.protocol)?a.href:''}catch(e){return ''}
  }
  function candidates(data,origin){
    if(!data)return [];
    const result=[];
    for(const entry of [data.pict,data.logo,data.logo_30x30,data['tvg-logo'],data.tvg_logo,data.icon,data.logo_url]){
      const u=path(entry,origin);
      if(u&&!result.includes(u))result.push(u)
    }
    return result;
  }
  function playlistLogo(line,origin){
    const attrs=/(?:^|\s)(tvg-logo|logo)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^,\s]+))/ig;
    let m,logo='';
    while((m=attrs.exec(line))){
      const p=path(m[2]||m[3]||m[4],origin);
      if(!p)continue;
      if(m[1].toLowerCase()==='tvg-logo')return p;
      logo=p
    }
    return logo
  }
  function load(el,box,source,fallback,fit){
    const obj=typeof source==='string'?{pict:source}:source;
    const queue=candidates(obj);
    const local=path(fallback)||path(obj&&obj.artFallback)||base+'stream.png';
    if(queue.length||fallback||obj&&obj.artFallback){
      if(!queue.includes(local))queue.push(local)
    }
    const prev=state.get(el),key=JSON.stringify(queue);
    if(prev&&prev.key===key&&prev.box===box&&queue.length&&!prev.failed)return;
    if(prev)prev.cancel();
    const task={key,box,cancel:()=>{}};
    state.set(el,task);
    el.style.display='none';
    el.removeAttribute('src');
    function next(){
      if(state.get(el)!==task)return;
      const src=queue.shift();
      if(!src){task.failed=true;return}
      const img=document.createElement('img'),remote=/^https?:/i.test(src);
      let done=false,timer;
      function cancel(){
        done=true;clearTimeout(timer);img.onload=img.onerror=null;
        task.cancel=()=>{}
      }
      task.cancel=cancel;
      function failed(){
        if(done||state.get(el)!==task)return;
        cancel();if(remote)stats.failed++;
        next()
      }
      img.onerror=failed;
      img.onload=()=>{
        if(done||state.get(el)!==task)return;
        const w=img.naturalWidth||img.width,h=img.naturalHeight||img.height;
        if(!w||!h)return failed();
        cancel();if(remote)stats.ok++;
        if(fit)fit(el,box,w,h);
        el.src=src;el.style.display='block';
      };
      if(remote)timer=setTimeout(failed,7000);
      img.src=src;
    }
    next()
  }
  return {load,candidates,playlistLogo,summary:()=> 'Логотипы из сети   '+stats.ok+' загружено   /   '+stats.failed+' ошибок'}
})();
