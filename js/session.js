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
// AVPlay uses stream indices (they need not equal array offsets).
const languageKey='ott.audio.language.v1';
function lang(v){
 const k=String(v||'').trim().toLowerCase().split(/[-_]/)[0];
 return ({rus:'ru',eng:'en',deu:'de',ger:'de',fra:'fr',fre:'fr',ita:'it',ukr:'uk',spa:'es',por:'pt',pol:'pl',kaz:'kk',bel:'be',tur:'tr',fin:'fi'})[k]||
   (/^[a-z]{2,3}$/.test(k)&&!['und','mul','zxx'].includes(k)?k:'')
}
let preferred='';
try{preferred=lang(localStorage.getItem(languageKey))}catch(e){}
function setPreference(key){
 preferred=lang(key);
 try{if(preferred)localStorage.setItem(languageKey,preferred);else localStorage.removeItem(languageKey)}catch(e){}
}
function streamIndex(t){
 const v=t&&t.index;
 return (Number.isInteger(v)||typeof v==='string'&&/^\d+$/.test(v))&&Number(v)>=0?Number(v):null
}
function currentAudio(s){
 try{return Array.from(s.p.getCurrentStreamInfo()).find(t=>t&&t.type==='AUDIO')}catch(e){}
}
// The original Samsung widget kept the slot in the unfiltered stream table.
// AVPlay's documented track index stays the default. Only try the other
// convention on 5.5 for the two-track 0/1 case, with a preceding video.
function positionLayout(list){
 if(!window.OttPlatform||parseFloat(OttPlatform.version)!==5.5||
    list.length!==2||list[0].index!==0||list[1].index!==1||!list[0].afterVideo)return '';
 return list[0].position+','+list[1].position
}
function tracks(){
 const s=active;
 if(!s||s.phase!=='play')return [];
 const current=currentAudio(s);
 function meta(t){
  try{return typeof t.extra_info==='string'?JSON.parse(t.extra_info)||{}:t.extra_info||{}}catch(e){return {}}
 }
 try{
  const all=Array.from(s.p.getTotalTrackInfo());
  const video=all.findIndex(t=>t&&t.type==='VIDEO');
  return all.map((t,position)=>({t,position})).filter(row=>row.t&&row.t.type==='AUDIO'&&streamIndex(row.t)!==null).map(({t,position})=>{
   const index=streamIndex(t),selected=streamIndex(current)===index;
   const m=Object.assign({},meta(t),selected?meta(current):{});
   const rate=Number(m.bit_rate||m.Bit_rate||m.bitrate);
   return {index,position,afterVideo:video>=0&&video<position,selected,language:lang(m.language||m.track_lang),codec:String(m.fourCC||m.codec||'').slice(0,20),
     bitrate:Number.isFinite(rate)&&rate>0?Math.round(rate/1000):0}
  })
 }catch(e){return []}
}
function remember(i,language){
 if(!active)return;
 active.audio=i;active.manual=true;
 const track=tracks().find(t=>t.index===i);
 active.audioLang=language||(track&&track.language)||'';
 if(active.audioLang)setPreference(active.audioLang)
}
function clearAudio(s){
 if(s.pending)clearTimeout(s.pending.timer);
 s.pending=null;s.failedAudio=null;s.audioNote='';s.audioLog='';s.startAudio=null
}
function refreshAudio(){
 if(window.OttLive&&OttLive.audioChanged)OttLive.audioChanged()
}
function canReopenAudio(i){
 const s=active;
 return !!(s&&s.failedAudio&&s.failedAudio.index===i&&canRestart(s)&&s.phase==='play')
}
// setSelectTrack returns void. Only the player's current audio ID confirms the change.
// Keep one request per stream. Never persist an unconfirmed preference.
function requestAudio(s,item,source,early){
 const manual=source!=='auto',legacy=source==='legacy';
 const list=tracks(),slot=list.findIndex(t=>t.index===item.index);
 if(slot<0)return false;
 const id=item.index,gen=s.gen;
 if(s.pending&&s.pending.id===id&&s.pending.source!=='auto')return true;
 const layout=positionLayout(list);
 const slotFirst=!!layout&&s.confirmedSlots===layout;
 const supersedes=!!s.pending;
 clearAudio(s);s.audioCheck=3;
 const q=s.pending={id,source};
 const valid=()=>active===s&&s.gen===gen&&s.pending===q&&s.phase==='play';
 const number=(slot+1)+'/'+list.length;
 let attempts=0,elapsed=0,nextTry=0,error='',started=false,actual=null;
 let byPosition=false,command=id;
 const sent=[];
 function route(){return layout&&sent.length?' · команды '+sent.join(', '):''}
 function log(result){
  s.audioLog='ID '+id+' → '+(actual===null?'?':actual)+'   ·   '+result+route()+'   ·   '+attempts+' из 2'
 }
 function finish(ok,code){
  if(!valid())return;
  s.pending=null;q.confirmed=ok;
  log(code);
  if(ok&&layout&&attempts)s.confirmedSlots=byPosition?layout:'';
  if(ok&&manual)remember(id,item.language);
  if(!ok&&manual&&!early&&!['NotSupportedError','Paused','DuplicateID'].includes(code))s.failedAudio=item;
  s.audioNote=ok?'Выбрана дорожка '+number+(byPosition?' · позиция '+command:''):
   code==='Paused'?'Сначала продолжи просмотр':
   code==='NotSupportedError'?'AVPlay не поддерживает смену звука':
   code==='DuplicateID'?'Телевизор вернул одинаковые ID дорожек':
   'AVPlay · '+code+' · ID '+id+' → '+(actual===null?'?':actual)+route();
  refreshAudio();
  if(legacy&&started&&s.ui.audioNotice)s.ui.audioNotice(s.audioNote)
 }
 function poll(){
  if(!valid())return;
  actual=streamIndex(currentAudio(s));
  if(s.paused){finish(false,'Paused');return}
  if(list.filter(t=>t.index===id).length>1){finish(false,'DuplicateID');return}
  let playing=false;
  try{playing=s.p.getState()==='PLAYING'}catch(e){}
  if(actual===id&&(!supersedes||elapsed>=500)){finish(true,'OK');return}
  if(elapsed>=7000){finish(false,error||(attempts?'Timeout':'NotPlaying'));return}
  if(playing&&!s.buffer&&attempts<2&&elapsed>=nextTry){
   // Re-read before the retry: an HLS discontinuity can change the table.
   if(layout&&attempts){
    const fresh=tracks();
    if(positionLayout(fresh)!==layout){finish(false,'TracksChanged');return}
   }
   const alternate=attempts===1&&(!error||error==='InvalidValuesError'||error==='Rejected');
   byPosition=!!layout&&(slotFirst?!alternate:alternate)&&
     (actual===0||actual===1)&&actual!==id;
   command=byPosition?list[slot].position:id;
   attempts++;nextTry=elapsed+2500;
   try{
    if(typeof s.p.setSelectTrack!=='function'){finish(false,'NotSupportedError');return}
    sent.push(command);
    const result=s.p.setSelectTrack('AUDIO',command);
    error=result===false?'Rejected':''
   }catch(e){
    error=e&&/^(InvalidStateError|InvalidValuesError|NotSupportedError|TypeMismatchError|UnknownError)$/.test(e.name)?e.name:'AVPlayError';
    if(error==='InvalidValuesError'&&layout&&attempts===1&&actual!==null&&actual!==id)nextTry=elapsed+250;
    else if(error==='NotSupportedError'||error==='InvalidValuesError'||error==='TypeMismatchError'){finish(false,error);return}
   }
   if(!valid())return;
   actual=streamIndex(currentAudio(s));
   if(actual===id&&!supersedes){finish(true,'OK');return}
  }
  s.audioNote=attempts?'Переключение на дорожку '+number+'…':'Ожидание воспроизведения…';
  log(error||'ожидание');
  elapsed+=250;q.timer=setTimeout(poll,250)
 }
 poll();started=true;
 return !!s.pending||!!q.confirmed
}
function selectTrack(i){
 const s=active,item=tracks().find(t=>t.index===i);
 if(!item)return false;
 if(canReopenAudio(i)&&!item.selected){
  clearAudio(s);s.startAudio=item;
  s.audioNote='Повторное открытие канала…';
  restart(s);return true
 }
 return requestAudio(s,item,'panel',false)
}
function nextAudio(){
 const s=active,list=tracks();
 if(!list.length)return 'Нет доступных дорожек';
 // A second remote event must not cycle past a still unconfirmed request.
 if(s.pending&&s.pending.source!=='auto')return s.audioNote;
 const prev=list.findIndex(t=>t.selected);
 const next=list[((prev<0?0:prev)+1)%list.length];
 requestAudio(s,next,'legacy',false);
 return s.audioNote
}
function matchAudio(s){
 if(s.pending)return true;
 if(s.startAudio){
  const wanted=s.startAudio,list=tracks();
  const item=list.find(t=>t.index===wanted.index&&(!wanted.language||wanted.language===t.language||!t.language));
  if(!item){
   if(s.audioCheck>=3){s.startAudio=null;s.audioNote='Дорожка исчезла после открытия канала';refreshAudio()}
   return false
  }
  s.startAudio=null;
  requestAudio(s,item,'panel',true);refreshAudio();return true
 }
 const wanted=s.manual?s.audioLang:preferred;
 if(!wanted&&s.audio==null)return true;
 const list=tracks();
 const item=list.find(t=>t.index===s.audio&&(!wanted||t.language===wanted))||
  (wanted&&list.find(t=>t.language===wanted&&t.selected))||(wanted&&list.find(t=>t.language===wanted));
 if(!item)return false;
 if(!item.selected)requestAudio(s,item,'auto',false);
 return true
}
// Only one owner for live suspend/restore. Pending prepare is discarded, never
// resumed with a stale callback. A retry already in flight retains its budget.
function hide(s){
 clearAudio(s);
 s.interrupted=true;s.continuous=0;
 if(!s.warned)s.pattern=null;
 clearTimeout(s.timer);clearTimeout(s.watch);
 if(s.phase==='retry'){s.phase='waiting';return}
 if(s.phase==='play'&&s.started){
  s.phase='suspended';
  try{s.p.suspend();return}catch(e){}
 }
 if(['prepare','play','suspended','restoring'].includes(s.phase)){
  ++s.gen;close(s.p);s.phase='reopen'
 }
}
function show(s){
 s.motion=s.mark=s.start=now();
 if(s.phase==='waiting'){s.phase='retry';s.timer=setTimeout(()=>open(s),delays[s.tries]*1000);return}
 if(s.phase==='reopen'){if(!s.paused)open(s);return}
 if(s.phase!=='suspended')return;
 const gen=s.gen;
 s.phase='restoring';
 function done(ok){
  if(active!==s||s.gen!==gen||s.phase!=='restoring'||document.hidden)return;
  clearTimeout(s.watch);
  if(!ok||s.deferred){
   ++s.gen;close(s.p);s.phase='reopen';
   if(!s.paused)open(s);
   return
  }
  s.phase='play';s.motion=s.mark=now();s.pos=null;s.buffer=false;
  s.audioCheck=0;
  if(s.paused)try{if(s.p.getState()==='PLAYING')s.p.pause()}catch(e){}
  if(s.ui.ready)s.ui.ready()
 }
 s.watch=setTimeout(()=>done(false),10000);
 try{
  if(typeof s.p.restoreAsync==='function'){
   s.p.restoreAsync(null,0,false,()=>done(true),()=>done(false));return
  }
 }catch(e){}
 // The synchronous method is optional on devices with partial AVPlay.
 if(typeof s.p.restore!=='function'){done(false);return}
 try{s.p.restore();done(true)}catch(e){done(false)}
}

function stop(){
  const s=active;active=null;
  if(s){clearAudio(s);clearTimeout(s.watch);clearTimeout(s.timer);close(s.p)}
}
// Timing evidence only. AVPlay may receive identical pictures with advancing timestamps.
// Keep one observation in RAM. Never inspect media bytes or start extra connections.
function observe(s,kind,length,anchor){
  if(s.warned||s.paused||document.hidden||s.phase!=='play'||!s.started)return;
  if(length<2300||length>11000){s.pattern=null;return}
  const old=s.pattern, at=now();
  const matches=old&&old.kind===kind&&Math.abs(old.length-length)<=1200&&
    Math.abs(old.anchor-anchor)<=1100&&
    (kind!=='rewind'?at-old.at<45000:Math.abs(at-old.at-length)<1800);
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
  const wanted=s.startAudio;clearAudio(s);s.startAudio=wanted;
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
  s.confirmedSlots='';
  const p=s.p, gen=++s.gen;
  const valid=()=>active===s&&gen===s.gen;
  const guard=f=>(...args)=>{if(valid())f(...args)};
  Object.assign(s,{phase:'prepare',continuous:0,audioCheck:0,first:null,origin:null,interrupted:false,deferred:null,paused:false,start:now(),mark:now(),pos:null,progress:-1,buffer:false,started:false,motion:now(),applied:target(),counted:false});
  s.fail=guard(reason=>{
    if(s.paused||document.hidden||s.phase==='restoring'){s.deferred=reason||"unknown";return}
    last=String(reason||'unknown');
    if(!/^[a-zA-Z0-9_ -]{1,60}$/.test(last))last='player error';
    if((last==='end-live'||/CONNECTION_FAILED|NETWORK/i.test(last))&&s.origin!=null&&s.pos!=null&&!s.interrupted){
      // Some providers terminate the repeated short clip with a network error.
      observe(s,last==='end-live'?'end':'drop',s.pos-s.origin,0)
    }else if(!s.warned)s.pattern=null;
    clearAudio(s);++s.gen;s.buffer=false;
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
      if(s.buffer||s.paused||document.hidden||s.phase==='restoring')return;
      s.continuous=0;s.firstMark=now();s.buffer=true;s.mark=now();s.progress=-1;
      if(s.started&&!s.counted){stalls++;incident();s.counted=true}
      s.ui.wait()
    }),
    onbufferingprogress:guard(n=>{if(!s.buffer)return;if(n>s.progress){s.mark=now();s.progress=n}s.ui.percent(n)}),
    onbufferingcomplete:guard(()=>{if(s.buffer){s.buffer=false;s.mark=now();s.ui.ready()}}),
    oncurrentplaytime:guard(ms=>{
      if(s.phase!=='play'||!Number.isFinite(ms)||s.paused||document.hidden||ms===s.pos)return;
      if(s.pos===null){s.origin=s.pos=ms;s.firstMark=now();return}
      if(ms<s.pos){
        s.continuous=0;
        if(!s.buffer)observe(s,'rewind',s.pos-ms,ms);
        s.pos=ms;return
      }
      if(s.started&&!s.buffer){
        const dt=now()-s.mark;
        good(Math.min(2000,dt));
        s.continuous=dt>4000?0:s.continuous+Math.min(dt,ms-s.pos);
        if(s.continuous>=30000)s.tries=0
      }
      s.pos=ms;s.motion=s.mark=now();s.counted=false;
      if(s.buffer){s.buffer=false;s.ui.ready()}
      if(!s.started){
        s.started=true;if(!s.interrupted&&now()-s.firstMark<=4000)s.continuous=Math.min(now()-s.firstMark,ms-s.origin);s.first=Math.round(now()-s.start);

        s.ui.live()
      }
      if(s.audioCheck<3&&now()-s.start>=s.audioCheck*1500){
        s.audioCheck++;
        if(matchAudio(s))s.audioCheck=3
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
        s.phase='play';s.motion=s.mark=now();p.play();if(valid()&&s.startAudio)matchAudio(s);if(valid())s.ui.info()}catch(e){failed(e)}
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
  if(s.phase==='reopen'){open(s);return}
  if(s.phase!=='play')return;
  if(s.deferred){flush(s);return}
  try{s.p.play()}catch(e){s.fail(e.name||'resume')}
}
let selected=null;
function render(){
  const s=active;
  if(!canRestart(s)||s!==selected)selected=null;
  const phases={restoring:'Возврат к эфиру',prepare:'Подключение',play:'Воспроизведение',retry:'Повтор',offline:'Ожидание сети',error:'Недоступен'};
  const state=s?(s.paused?'Пауза':s.buffer?'Буферизация':phases[s.phase]||'Открытие'):'Нет активного эфира AVPlay HLS';
  const lines=[
    'OTT 1.5.3   ·   '+names[mode]+(window.OttPlatform?'   ·   '+OttPlatform.label:''),
    (s?'AVPlay HLS     /     ':'')+state,
    'Буфер, с     '+(s&&s.applied?s.applied.join('/'):'—')+'    →    '+target().join('/')+'       Старт    '+(s&&s.first!=null?s.first+' мс':'—'),
    'Повтор канала  '+(s?s.tries:0)+'/'+delays.length+'     За сеанс  '+retries+'     Остановки  '+stalls,
    'Последняя ошибка    '+last
  ];
  if(s&&s.audioLog)lines.push('Звук    '+s.audioLog);
  if(s&&s.warned)lines.push('Возможен цикл   •   '+(s.pattern.kind==='rewind'?'Откаты времени':s.pattern.kind==='end'?'Короткие завершения':'Короткие обрывы')+'   ~'+Math.round(s.pattern.length/1000)+' с');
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
  if(!key&&(!panel||panel.hidden)&&window.OttLive&&OttLive.key(e)){eat(e);return}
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
    if(active)hide(active)
    return
  }
  if(now()-hiddenAt>1800000)reset();
  if(active)show(active)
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
  stop,resume,exhausted:()=>!!(active&&active.exhausted),ended:()=>!!active&&active.phase==='error', running:()=>!!active,tracks,selectTrack,nextAudio,canReopenAudio,audioNote:()=>active&&active.audioNote||"",preferred:()=>preferred,forget:()=>{setPreference('');if(active){clearAudio(active);active.audioCheck=3;active.audioLang='';active.manual=false;active.audio=null}},
  pause(b){if(active&&active.phase!=='error'){active.paused=b;if(b){active.continuous=0;active.interrupted=true;if(!active.warned)active.pattern=null}active.motion=active.mark=now();flush(active)}},target}
})();
