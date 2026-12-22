/* Overlay on the existing player. Tree nodes stay in memory for the current
   playlist only. All tune requests go through the original PIN/parse path. */
window.OttLive=(()=>{
 'use strict';
 const logoCache=new WeakMap();
 let bridge,current,previous,root,drawer,body,header,footer,detail,refresh,entries=[],list=[],focus=0,mode='',cursor=0,query='',keyboard=0,latin=false,sourceInput;
 const pagesize=7;
 const lang=k=>({ru:'Русский',en:'Английский',de:'Немецкий',fr:'Французский',uk:'Украинский',es:'Испанский',it:'Итальянский',fi:'Финский',pl:'Польский',kk:'Казахский',tr:'Турецкий',be:'Белорусский',pt:'Португальский'})[k]||String(k||'').toUpperCase();
 function node(parent,tag,cls,label){
  const n=document.createElement(tag);n.className=cls;
  if(label!=null)n.textContent=label;
  parent.appendChild(n);return n
 }
 function playing(item,d){
  if(!item||item.data!==d||!item.xxu()){close();current=null;return}
  if(d.broadcast||d.xuc){close();current=null;return}
  if(d.xum&&d.xum.type===x2x.x30.xhx.xrx.xs3){close();current=null;return}
  let group=item.xwx;
  while(group.xwx&&group.xwx!==group&&!group.xwx.xyh())group=group.xwx;
  if(root!==group){root=group;previous=current=null}
  if(current!==item){
   if(current&&id(current)!==id(item))previous=current;
   current=item
  }
  close()
 }
 const id=n=>String(n.data.href||n.data.xua||n.data.id)+'|'+n.data.title;
 const normalize=s=>String(s||'').toLowerCase().replace(/ё/g,'е').replace(/\s+/g,' ').trim();
 function index(){
  const found=new Map();
  function visit(parent,locked){
   for(const n of parent.xfu||[]){
    if(n.xxu()){
     const key=id(n),old=found.get(key);
     const block=locked||n.xur();
     if(!old||n===current)found.set(key,{n,locked:block||!!(old&&old.locked),text:normalize(n.data.title)});
     else if(block)old.locked=true
    }else if(n.xfu&&n.xfu.length)visit(n,locked||n.xur())
   }
  }
  visit(root,false);
  entries=Array.from(found.values());
  entries.forEach((v,i)=>v.number=i+1);
  list=entries;focus=Math.max(0,list.findIndex(x=>x.n===current))
 }
 function open(){
  index();if(!list.length)return;
  drawer=node(document.body,'aside','ottLive');
  header=node(drawer,'div','olHeader');
  body=node(drawer,'div','olBody');detail=node(drawer,'div','olDetail');
  footer=node(drawer,'div','olFooter');
  query='';mode='list';render();
  refresh=setInterval(()=>{if(mode==='list'||mode==='search')update();else if(mode==='audio')audio()},15000)
 }
 function close(){
  if(!drawer)return;
  if(sourceInput)sourceInput.blur();
  clearInterval(refresh);OttGuide.watch([]);
  drawer.remove();drawer=header=body=detail=footer=sourceInput=null;
  entries=[];list=[];paint=[];mode='';query=''
 }
 function reset(title,side,hint){
  const keysBox=drawer.querySelector('.olKeys');if(keysBox)keysBox.remove();
  header.textContent=body.textContent=detail.textContent='';
  node(header,'strong','',title);node(header,'span','',side);
  footer.textContent=hint;
  drawer.dataset.mode=mode;sourceInput=null;
  paint=[];OttGuide.watch([])
 }
 function render(){
  if(!drawer)return;
  if(mode==='audio')return audio();
  if(mode==='source')return source();
  if(mode==='tools')return tools();
  channels()
 }
 const time=t=>new Date(t).toTimeString().slice(0,5);
 let paint=[];
 function update(){OttGuide.watch(paint)}
 function info(pair,label){
  detail.textContent='';
  const e=pair.current,f=pair.next,now=OttGuide.clock();
  if(e&&e.poster){
   const poster=node(detail,'img','olPoster');poster.referrerPolicy='no-referrer';
   poster.onerror=()=>poster.remove();poster.src=e.poster
  }
  const main=node(detail,'div','olText');
  node(main,'div','olMeta',e?time(e.start)+' – '+time(e.end)+'    ·    Ещё '+Math.max(1,Math.ceil((e.end-now)/60000))+' мин':label);
  node(main,'div','olTitle',(e&&e.name)||'Программа недоступна');
  node(main,'div','olNext',f?'Далее    '+time(f.start)+'    '+f.name:e?'Следующая передача не указана':'')
 }
 function channels(){
  const search=mode==='search';
  reset(query?'Поиск  ·  '+query:'Каналы',list.length?(focus+1)+' / '+list.length:'0',
    search?'OK   Ввести     •     Назад   К результатам':'←   Поиск      →   Звук и EPG      OK   Смотреть');
  if(search)keys();
  if(!list.length){
   node(body,'div','olEmpty','Каналы не найдены');
   node(detail,'div','olNext','Измени запрос или нажми «Назад»');return
  }
  const start=Math.max(0,Math.min(focus-3,list.length-pagesize));
  for(let i=start;i<Math.min(start+pagesize,list.length);i++){
   const {n,locked,number}=list[i],d=n.data,active=i===focus;
   const row=node(body,'div','olRow'+(active?' olFocus':''));
   node(row,'span','olNo',n===current?'▶︎':String(number));
   let img=logoCache.get(n);
   if(!img){img=node(row,'img','olLogo');logoCache.set(n,img)}
   else row.appendChild(img);
   OttArtwork.load(img,null,d,'img/items/stream.png');
   const block=node(row,'div','olText');
   node(block,'div','olChannel',d.title);
   const desc=node(block,'div','olShow',locked?'Ограничение по возрасту':'');
   const bar=node(row,'div','olMeter'),fill=node(bar,'div','');
   if(locked){
    if(active)node(detail,'div','olNext','Для просмотра действуют настройки родительского контроля.');
    continue
   }
   const cb=(p,label)=>{
    const e=p.current;
    desc.textContent=e?e.name:label;
    bar.hidden=!e;
    if(e)fill.style.width=Math.max(0,Math.min(100,(OttGuide.clock()-e.start)*100/(e.end-e.start)))+'%';
    if(active&&drawer)info(p,label)
   };
   if(active)paint.unshift([d,cb]);else paint.push([d,cb])
  }
  update()
 }
 function option(i,name,note){
  const row=node(body,'div','olOption'+(cursor===i?' olFocus':''));
  node(row,'div','olChannel',name);
  if(note)node(row,'div','olShow',note)
 }
 function tools(){
  reset('Быстрые действия','','↑ ↓   Выбор       OK   Открыть       Назад   Каналы');
  option(0,'Поиск каналов','По всем группам плейлиста');
  option(1,'Звуковая дорожка',lang(LiveSession.preferred())||'Язык потока');
  option(2,'Телепрограмма','Дополнительные источники XMLTV и JSON');
  option(3,'Предыдущий канал',previous?previous.data.title:'Сначала выбери другой канал');
  node(detail,'div','olNext','В полноэкранном режиме нажми ← для списка каналов или → для возврата к предыдущему.')
 }
 let audioList=[];
 function audio(){
  audioList=LiveSession.tracks();
  cursor=Math.min(cursor,audioList.length);
  reset('Звук','Дорожек   '+audioList.length,'↑ ↓   Выбор       OK   Применить       Назад');
  const start=Math.max(0,Math.min(cursor-3,audioList.length-6));
  for(let i=start;i<=Math.min(start+6,audioList.length);i++){
   const t=audioList[i];
   if(t)option(i,(t.selected?'✓   ':'')+(lang(t.language)||'Дорожка '+(i+1)),['ID '+t.index+(window.OttPlatform&&parseFloat(OttPlatform.version)===5.5?' / поз. '+t.position:''),t.codec,t.bitrate?t.bitrate+' кбит/с':''].filter(Boolean).join('     ·     ')||'Нет метаданных');
   else option(i,'Сбросить выбор языка','Использовать порядок провайдера')
  }
  const note=LiveSession.audioNote();
  const retry=audioList[cursor]&&!audioList[cursor].selected&&LiveSession.canReopenAudio(audioList[cursor].index);
  const hint=retry?'OK ещё раз — открыть канал заново с этой дорожкой':
    audioList.length?'Предпочтительный язык   ·   '+(lang(LiveSession.preferred())||'По умолчанию'):'Дорожки появятся после запуска эфира AVPlay.';
  node(detail,'div','olNext',(note?note+'\n':'')+hint).style.whiteSpace='pre-line'
 }
 function source(){
  const cfg=OttGuide.settings();
  reset('Телепрограмма','EPG','↑ ↓   Выбор       OK   Изменить       Назад');
  option(0,'Источник из M3U',cfg.fromList?'Включён':'Отключён');
  option(1,'Добавить или заменить адрес',cfg.manual?'Свой источник включён':'HTTPS · XMLTV или JSON с {id}');
  option(2,'Отключить свой источник','Сохранить основную программу OttPlayer');
  node(detail,'div','olNext','Дополнительные источники действуют до выхода из приложения. Для XMLTV нужен файл .xml или .xml.gz.')
 }
 function input(){
  mode='input';reset('Адрес программы','HTTPS','OK   Сохранить      Назад   Отмена');
  node(body,'div','olNext','Введи ссылку на XMLTV или шаблон JSON, например https://example.org/epg/{id}');
  sourceInput=node(body,'input','olUrl');sourceInput.type='url';sourceInput.autocomplete='off';
  sourceInput.placeholder='https://';sourceInput.value=OttGuide.settings().manual;
  sourceInput.addEventListener('keydown',e=>e.stopPropagation());
  sourceInput.addEventListener('keyup',e=>e.stopPropagation());
  sourceInput.focus()
 }
 function search(){
  mode='search';keyboard=0;render()
 }
 function filter(){
  const parts=normalize(query).split(' ');
  list=entries.filter(a=>parts.every(word=>a.text.includes(word)||String(a.number)===word));focus=0;render()
 }
 const letters=()=>[...(latin?'ABCDEFGHIJKLMNOPQRSTUVWXYZ.,-+:/':'АБВГДЕЖЗИЙКЛМНОПРСТУФХЦЧШЩЪЫЬЭЮЯ'),'1','2','3','4','5','6','7','8','9','0',latin?'РУС':'ABC','␣','⌫','×','OK','↓'];
 function keys(){
  const k=node(drawer,'div','olKeys');
  node(k,'strong','',query||'Найти канал');
  const grid=node(k,'div','olGrid');
  letters().forEach((v,i)=>node(grid,'span',i===keyboard?'olFocus':'',v));
  node(k,'div','olShow','↓ или OK в нижнем ряду открывает результаты')
 }
 function pick(item){
  if(!item)return;
  let parent=item.xwx;
  while(parent&&parent!==parent.xwx){
   if(parent.xur()&&!item.data.xur()){close();bridge.notice('Открой защищённую группу через основное меню');return}
   parent=parent.xwx
  }
  close();bridge.tune(item)
 }
 function prev(){if(previous)pick(previous);else bridge.notice('Сначала переключи канал')}
 function key(e){
  const k=e.keyCode,back=k===10009||k===27||k===1000,ok=k===13||k===65376;
  if(!drawer){
   if(/^(INPUT|TEXTAREA)$/.test(e.target&&e.target.tagName)||!bridge||!current||current.data.xuc||current.data.xud||!bridge.full()||e.altKey||e.ctrlKey||e.shiftKey)return false;
   if(k===10190||(bridge.available()&&k===39)){if(!e.repeat)prev();return true}
   if(bridge.available()&&k===37){if(!e.repeat)open();return true}
   return false
  }
  if(mode==='input'){
   if(!back&&!ok)return false;
   if(ok&&!OttGuide.configure(sourceInput.value,OttGuide.settings().fromList)){footer.textContent='Проверь адрес HTTPS';return true}
   sourceInput.blur();mode='source';render();return true
  }
  if([415,19,413,10252,427,428,10190].includes(k)){close();if(k===10190){prev();return true}return false}
  if(e.repeat&&(ok||back))return true;
  if(back){
   if(mode==='list'){
    if(query){query='';filter()}else close()
   }else{
    mode=mode==='search'||mode==='tools'?'list':'tools';cursor=0;render()
   }
   return true
  }
  const dy=k===38?-1:k===40?1:0,dx=k===37?-1:k===39?1:0;
  if(mode==='search'){
   if(dy||dx){
    keyboard=(keyboard+dy*8+dx+48)%48;
    const buttons=drawer.querySelectorAll('.olGrid span');
    buttons.forEach((v,i)=>v.classList.toggle('olFocus',i===keyboard));return true
   }
   else if(ok){
    if(keyboard===42)latin=!latin;
    else if(keyboard===44)query=query.slice(0,-1);
    else if(keyboard===45)query='';
    else if(keyboard>=46)mode='list';
    else if(query.length<32)query+=keyboard===43?' ':letters()[keyboard];
    filter();return true
   }else if(k===8){query=query.slice(0,-1);filter();return true}
   else if(e.key&&e.key.length===1&&query.length<32){query+=e.key;filter();return true}
  }else if(mode==='list'){
   if(k===37){search();return true}
   if(k===39){mode='tools';cursor=1}
   if(dy&&list.length)focus=(focus+dy+list.length)%list.length;
   if(ok&&list[focus]){
    const item=list[focus];
    if(item.locked&&!item.n.data.xur()){close();bridge.notice('Открой защищённую группу через основное меню');return true}
    pick(item.n);return true
   }
  }else{
   const total=mode==='tools'?4:mode==='audio'?audioList.length+1:3;
   cursor=(cursor+dy+total)%total;
   if(ok&&mode==='tools'){
    if(cursor===0){search();return true}
    if(cursor===3){prev();return true}
    mode=cursor===1?'audio':'source';cursor=0
   }else if(ok&&mode==='audio'){
    if(cursor===audioList.length)LiveSession.forget();
    else LiveSession.selectTrack(audioList[cursor].index);
   }else if(ok&&mode==='source'){
    const cfg=OttGuide.settings();
    if(cursor===1){input();return true}
    OttGuide.configure(cursor===2?'':cfg.manual,cursor===0?!cfg.fromList:cfg.fromList)
   }
  }
  render();return true
 }
 document.addEventListener('visibilitychange',()=>{if(document.hidden)close()});
 return {audioChanged(){if(drawer&&mode==='audio')audio()},bind(b){bridge=b;try{window.tizen.tvinputdevice.registerKey('PreviousChannel')}catch(e){}},playing,key,close}
})();
