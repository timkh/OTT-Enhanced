/* Only the legacy OTT RPC contract. No URL, login, response body or token in the UI. */
window.OttRPC = (function(){
  'use strict';
  const endpoint='https://api.ottplayer.tv:9000/api/v1.0/';
  const status={time:'—',login:'—',data:'—'};
  let notice,timer;
  const lists=['get_devices','get_groups','get_channels','get_playlists'];
  function show(message){
    if(!document.body)return;
    if(!notice){
      notice=document.createElement('div');
      notice.style.cssText='position:fixed;left:5%;bottom:6%;z-index:2147483646;background:#361826;color:white;padding:16px 22px;font:24px sans-serif;max-width:90%';
      document.body.appendChild(notice);
    }
    notice.textContent=message;notice.hidden=false;
    clearTimeout(timer);timer=setTimeout(()=>{notice.hidden=true},11000);
  }
  function call(body,done){
    const method=body.method;
    const slot=method==='get_time'?'time':method==='login'?'login':'data';
    const important=slot==='login'||lists.includes(method)||method==='register_device';
    let finished=false, timeout, xhr;
    function finish(code,reply){
      if(finished)return;
      finished=true;clearTimeout(timeout);
      status[slot]=method+' '+code;
      if(important&&code!=='OK'&&code!=='SESSION'){
        show('OTT 1.4.1  •  '+status[slot]+'   |   '+status.time);
      }else if(important&&code==='OK'&&notice)notice.hidden=true;
      done(reply||null)
    }
    function parse(){
      if(finished)return;
      if(!xhr.status)return finish('NET-0');
      if(xhr.status!==200)return finish('HTTP '+xhr.status);
      let r;
      try{r=JSON.parse(xhr.responseText.replace(/^\uFEFF/,''))}catch(e){return finish('JSON')}
      if(!r||typeof r!=='object'||Array.isArray(r))return finish('FORMAT');
      if(r.id!=null&&String(r.id)!==String(body.id))return finish('ID');
      if(r.error!=null){
        const code=r.error==='Login failed'?'DENIED':r.error==='Session invalid'?'SESSION':'RPC';
        return finish(code,r);
      }
      const v=r.result;
      if(!('result' in r)||
         (method==='login'&&!(typeof v==='string'&&v.trim()||typeof v==='number'&&v>0))||
         (lists.includes(method)&&(!Array.isArray(v)||v.some(x=>!x||typeof x!=='object')))||
         (method==='get_time'&&(!v||typeof v.Result!=='string')))return finish('FORMAT');
      r.error=null;finish('OK',r)
    }
    status[slot]=method+' …';
    try{
      xhr=new XMLHttpRequest();
      xhr.open('POST',endpoint,true);
      xhr.setRequestHeader('Content-Type','application/json');
      xhr.onload=parse;
      xhr.onerror=()=>finish('NET-0');
      xhr.onabort=()=>finish('ABORT');
      xhr.ontimeout=()=>finish('TIMEOUT');
      const ms=method==='get_channels'?30000:12000;
      timeout=setTimeout(()=>{if(!finished){finish('TIMEOUT');xhr.abort()}},ms);
      xhr.send(JSON.stringify(body))
    }catch(e){if(finished)throw e;finish('REQUEST')}
  }
  return {call,summary:()=>[status.time,status.login,status.data].join('   |   ')}
})();
