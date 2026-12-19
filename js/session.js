/* One in-memory policy per application run. No URLs in diagnostics. */
window.LiveSession = (function(){
'use strict';
const delays=[1,2,4,8,15];
const profiles=[[4,6],[6,10],[10,16],[15,25]], names=['Авто','Быстрый','Баланс','Стабильный','Максимальный'];
let mode=0,level=1,events=[],stable=0,active=null,panel,stalls=0,retries=0,last='—',hiddenAt=0;
const now=()=>performance.now();
function reset(){level=1;events=[];stable=0}
function incident(){
  stable=0;
  events=events.filter(t=>now()-t<300000);
  events.push(now());
  if(events.length>=2){level=Math.min(3,level+1);events=[]}
}
function good(delta){
  stable+=delta;
  if(stable>=600000){level=Math.max(0,level-1);stable=0;events=[]}
}
const target=()=>profiles[mode?mode-1:level];
function close(p){try{if(['READY','PLAYING','PAUSED'].includes(p.getState()))p.stop()}catch(e){}
  try{p.close()}catch(e){}}
function stop(){
  const s=active;active=null;
  if(s){clearTimeout(s.timer);close(s.p)}
}
// Timing evidence only. AVPlay may receive identical pictures with advancing timestamps.
// Keep one observation in RAM. Never inspect media bytes or start extra connections.
function observe(s,kind,length,anchor){
  if(s.warned||s.paused||document.hidden||s.phase!=='play'||!s.started)return;
  if(length<2300||length>11000){s.pattern=null;return}
  const old=s.pattern, at=now();
  const matches=old&&old.kind===kind&&Math.abs(old.length-length)<=1200&&
    Math.abs(old.anchor-anchor)<=1100&&
    (kind==='end'?at-old.at<30000:Math.abs(at-old.at-length)<1800);
  s.pattern={kind,length,anchor,at,count:matches?old.count+1:1};
  if(s.pattern.count>=3){
    s.warned=true;
    if(s.ui.warning)s.ui.warning()
  }
}
function canRestart(s){
  return s&&!s.paused&&!document.hidden&&navigator.onLine!==false&&
    (s.phase==='play'||s.phase==='retry'||s.phase==='prepare'||s.exhausted)
}
function restart(s){
  if(active!==s||!canRestart(s))return;
  ++s.gen;clearTimeout(s.timer);close(s.p);
  Object.assign(s,{tries:0,pendingRetry:false,exhausted:false,pattern:null,warned:false,phase:'manual'});
  s.ui.wait();open(s)
}
function open(s){
  if(active!==s)return;clearTimeout(s.timer);
  if(document.hidden||navigator.onLine===false){s.phase='offline';return}
  if(s.pendingRetry){s.tries++;s.pendingRetry=false}
  if(s.gen)retries++;
  if(!s.warned&&s.pattern&&s.pattern.kind==='rewind')s.pattern=null;
  const p=s.p, gen=++s.gen;
  const valid=()=>active===s&&gen===s.gen;
  const guard=f=>(...args)=>{if(valid())f(...args)};
  Object.assign(s,{phase:'prepare',first:null,origin:null,interrupted:false,deferred:null,paused:false,start:now(),mark:now(),pos:null,progress:-1,buffer:false,started:false,motion:now(),applied:target(),counted:false});
  s.fail=guard(reason=>{
    if(s.paused||document.hidden){s.deferred=reason||"unknown";return}
    last=String(reason||'unknown');
    if(!/^[a-zA-Z0-9_ -]{1,60}$/.test(last))last='player error';
    if(last==='end-live'&&s.origin!=null&&s.pos!=null&&!s.interrupted){
      observe(s,'end',s.pos-s.origin,0)
    }else if(!s.warned)s.pattern=null;
    ++s.gen;s.buffer=false;
    close(p);
    if(/NOT_SUPPORTED|INVALID_URI|INVALID_PARAMETER|DRM|UNSUPPORTED|NotSupportedError|InvalidValuesError/i.test(last)){
      s.phase='error';s.ui.end();return
    }
    if(navigator.onLine===false){s.phase='offline';return}
    if(!s.counted&&s.started)incident();
    if(s.tries>=delays.length){
      clearTimeout(s.timer);s.phase='error';s.exhausted=true;
      s.ui.end(true);return
    }
    s.phase='retry';s.pendingRetry=true;
    const wait=delays[s.tries];
    s.ui.wait();
    if(active===s)s.timer=setTimeout(()=>{if(s.phase==='retry')open(s)},wait*1000)
  });
  const listener={
    onerror:s.fail,onstreamcompleted:guard(()=>s.fail('end-live')),
    onbufferingstart:guard(()=>{
      if(s.buffer||s.paused||document.hidden)return;
      s.buffer=true;s.mark=now();s.progress=-1;
      if(s.started&&!s.counted){stalls++;incident();s.counted=true}
      s.ui.wait()
    }),
    onbufferingprogress:guard(n=>{if(!s.buffer)return;if(n>s.progress){s.mark=now();s.progress=n}s.ui.percent(n)}),
    onbufferingcomplete:guard(()=>{if(s.buffer){s.buffer=false;s.mark=now();s.ui.ready()}}),
    oncurrentplaytime:guard(ms=>{
      if(s.phase!=='play'||!Number.isFinite(ms)||s.paused||document.hidden||ms===s.pos)return;
      if(s.pos===null){s.origin=s.pos=ms;return}
      if(ms<s.pos){
        if(!s.buffer)observe(s,'rewind',s.pos-ms,ms);
        s.pos=ms;return
      }
      if(s.started&&!s.buffer)good(Math.min(2000,now()-s.mark));
      s.pos=ms;s.motion=s.mark=now();s.counted=false;
      if(s.buffer){s.buffer=false;s.ui.ready()}
      if(!s.started){
        s.started=true;s.tries=0;s.first=Math.round(now()-s.start);
        if(s.audio!=null)try{p.setSelectTrack('AUDIO',s.audio)}catch(e){}
        s.ui.live()
      }
      s.ui.time(ms)
    }),
    onevent:guard(s.ui.event),onsubtitlechange:()=>{},ondrmevent:()=>{}
  };
  const failed=guard(e=>s.fail(e&&e.name||String(e||'prepare')));
  try{
    p.open(s.url);if(!valid())return;p.setListener(listener);if(!valid())return;
    try{
      p.setBufferingParam('PLAYER_BUFFER_FOR_PLAY','PLAYER_BUFFER_SIZE_IN_SECOND',s.applied[0]);
      p.setBufferingParam('PLAYER_BUFFER_FOR_RESUME','PLAYER_BUFFER_SIZE_IN_SECOND',s.applied[1])
    }catch(e){s.applied=null;last='buffer: '+e.name}
    if(!valid())return;p.setDisplayRect(0,0,1920,1080);if(!valid())return;
    p.prepareAsync(guard(()=>{
      try{if(s.phase!=='prepare')return;
        if(document.hidden){s.deferred='hidden prepare';return}
        s.phase='play';s.motion=s.mark=now();p.play();if(valid())s.ui.info()}catch(e){failed(e)}
    }),failed)
  }catch(e){failed(e)}
}
function tick(){
  const s=active;
  if(s&&!document.hidden&&!s.paused){
    if(s.phase==='offline'&&navigator.onLine!==false)open(s);
    else if(s.phase==='prepare'&&now()-s.start>Math.max(20000,(s.applied||[0])[0]*1000+12000))s.fail('prepare timeout');
    else if(s.phase==='play'&&(now()-s.motion>40000||now()-s.mark>(s.buffer?Math.max(20000,((s.applied||[0,0])[1]+8)*1000):12000)))s.fail('stall')
  }
  if(panel&&!panel.hidden)render()
}
function resume(){
  const s=active;
  if(!s||!s.paused)return;
  s.paused=false;s.motion=s.mark=now();
  if(s.deferred){flush(s);return}
  try{s.p.play()}catch(e){s.fail(e.name||'resume')}
}
let selected=null;
function render(){
  const s=active;
  if(!canRestart(s)||s!==selected)selected=null;
  const phases={prepare:'Подключение',play:'Воспроизведение',retry:'Повтор',offline:'Ожидание сети',error:'Недоступен'};
  const state=s?(s.paused?'Пауза':s.buffer?'Буферизация':phases[s.phase]||'Открытие'):'Нет активного эфира AVPlay HLS';
  const lines=[
    'OTT Enhanced 1.4.1     •     '+names[mode],
    (s?'AVPlay HLS     /     ':'')+state,
    'Буфер, с     '+(s&&s.applied?s.applied.join('/'):'—')+'    →    '+target().join('/')+'       Старт    '+(s&&s.first!=null?s.first+' мс':'—'),
    'Повтор канала  '+(s?s.tries:0)+'/'+delays.length+'     За сеанс  '+retries+'     Остановки  '+stalls,
    'Последняя ошибка    '+last
  ];
  if(s&&s.warned)lines.push('Возможен цикл   •   '+(s.pattern.kind==='end'?'Короткие завершения':'Откаты времени')+'   ~'+Math.round(s.pattern.length/1000)+' с');
  if(window.OttArtwork)lines.push(OttArtwork.summary());
  if(window.OttRPC)lines.push(OttRPC.summary());
  lines.push('← →   Профиль со следующего открытия     Назад   Закрыть');
  if(canRestart(s))lines.push(selected?'OK    Переоткрыть поток       ↑   Отмена':'↓   Переоткрыть поток');
  panel.className='ottInfo'+(selected?' armed':'');
  panel.textContent=lines.join('\n')
}
function toggle(){
  if(!panel){panel=document.createElement('div');panel.hidden=true;document.body.appendChild(panel)}
  selected=null;panel.hidden=!panel.hidden;render()
}
let press=0,held=false,key=0,shortPress;
function cancelKey(){clearTimeout(press);key=0;press=0;held=false;shortPress=null}
function eat(e){e.stopImmediatePropagation();e.preventDefault()}
window.addEventListener('keydown',e=>{
  const k=e.keyCode;
  if(key===k&&key){eat(e);return}
  if(panel&&!panel.hidden){
    if([37,39,10009,27,13,457,73,38,40].includes(k)){
      eat(e);
      if(k===40||k===38){selected=(k===40&&canRestart(active))?active:null;render()}
      else if(k===13&&selected){
        const previous=selected;toggle();key=k;held=true;restart(previous)
      }
      else if(k===37||k===39){selected=null;mode=(mode+(k===37?4:1))%5;render()}
      else if(k!==38&&k!==40){toggle();key=k;held=true}
    }
    return
  }
  if(e.ctrlKey||e.altKey||e.shiftKey||/^(INPUT|TEXTAREA)$/.test(e.target&&e.target.tagName)||e.target&&e.target.isContentEditable)return;
  if(k===73&&!e.repeat){eat(e);toggle();return}
  if((k===457||k===13)&&!key&&document.body&&document.body.onkeydown){
    eat(e);key=k;
    const fn=document.body.onkeydown;
    shortPress=()=>{if(document.body.onkeydown===fn)fn.call(document.body,e)};
    press=setTimeout(()=>{held=true;toggle()},1100)
  }
},true);
window.addEventListener('keyup',e=>{
  if(!key||e.keyCode!==key)return;
  eat(e);const fn=held?null:shortPress;cancelKey();if(fn)fn()
},true);
window.addEventListener('blur',cancelKey);
document.addEventListener('visibilitychange',()=>{
  if(document.hidden){
    hiddenAt=now();cancelKey();
    if(active){active.interrupted=true;if(!active.warned)active.pattern=null}
    return
  }
  if(now()-hiddenAt>1800000)reset();
  if(active){active.motion=active.mark=active.start=now();flush(active)}
});
function flush(s){if(s.deferred&&!s.paused){const r=s.deferred;s.deferred=null;s.fail(r)}}
window.addEventListener('online',tick);
window.addEventListener('offline',()=>{
 const s=active;
 if(!s||s.phase!=='retry')return;
 clearTimeout(s.timer);s.phase='offline'
});
window.addEventListener('pagehide',stop);
setInterval(tick,2000);
return {start(p,url,ui){stop();active={p,url,ui,gen:0,tries:0};open(active)},
  stop,resume,exhausted:()=>!!(active&&active.exhausted),ended:()=>!!active&&active.phase==='error', running:()=>!!active,audio(i){if(active)active.audio=i},
  pause(b){if(active&&active.phase!=='error'){active.paused=b;if(b){active.interrupted=true;if(!active.warned)active.pattern=null}active.motion=active.mark=now();flush(active)}},target}
})();
