/* One palette for the original widget controls, TV.css, and the settings preview.
   Numeric IDs are stable across updates. No extra storage or network calls. */
window.OttAppearance = function OttAppearance(){
  'use strict';
  const labels=window.x2x.x2y.x37.x3f;
  const root=document.getElementById('css3'), image=document.getElementById('css2');
  const pictures=['img/bg.jpg','img/wallpapers/001.jpg','img/wallpapers/002.jpg','img/wallpapers/003.jpg'];
  const names=[
    ['Ocean','Океан','Океан'],['Lagoon','Лагуна','Лагуна'],
    ['Dusk','Закат','Захід сонця'],['Graphite','Графит','Графіт']
  ];
  // Base hue, saturation, accent hue, accent saturation
  const presets=[[215,54,168,80],[153,49,131,75],[348,51,5,92],[218,9,214,11]];
  const bound=(v,min,max,base)=>Number.isFinite(+v)?Math.max(min,Math.min(max,+v)):base;
  const hue=n=>((n%360)+360)%360;
  const color=(h,s,l,a=1)=>'hsla('+hue(Math.round(h))+','+Math.round(s)+'%,'+Math.round(l)+'%,'+a+')';
  let picture=-1;
  this.x1to=()=>[labels.x4g,labels.x4h,labels.x4i,labels.x4j,labels.x4k];
  this.x1tp=()=>[0,1,2,3,4];
  this.x1tq=()=>pictures.length;
  this.wallName=n=>names[n];
  this.x1wf=()=>{
    image.style.display=picture<0?'none':'';
    root.setAttribute('data-wall',String(picture));
  };
  this.x1wg=()=>{
    image.style.display='none';
    root.setAttribute('data-wall','-1');
  };
  this.x1wh=n=>{
    const index=Number(n);
    picture=Number.isInteger(index)&&pictures[index]?index:-1;
    if(picture>=0)image.src=pictures[picture];
    else image.removeAttribute('src');
    this.x1wf()
  };
  this.x1tr=(index,main,angle,sat,brightness,contrast,opacity,dark)=>{
    index=Number(index);
    const custom=index===4;
    const night=dark!==false&&dark!=='false'&&dark!==0;
    const saturation=bound(sat,5,100,100);
    const [h,s,ah,as]=custom
      ?[bound(main,0,359,223),saturation*.66,hue(bound(main,0,359,223)+180-bound(angle,-160,158,42)),saturation*.86]
      :presets[index]||presets[0];
    const b=custom?bound(brightness,5,100,100)/100:1;
    const c=custom?bound(contrast,5,100,75)/100:.75;
    const alpha=custom?bound(opacity,50,100,85)/100:.92;
    const surface=(l,a=1)=>color(h,s,night?l*(.4+.6*b):l-(1-b)*15,a);
    const ink=color(h,Math.min(32,s),night?92+c*7:21-c*14);
    const muted=color(h,Math.min(28,s),night?69+c*14:36-c*9);
    const accent=color(ah,as,night?68+4*c:24-c*6);
    const focus=color(ah,as*.77,night?17+b*6:78+b*6);
    const secondary=surface(night?18:88);
    const bg=surface(night?8:93);
    const line=color(h,Math.min(s,36),night?79:32,.12+.12*c);
    const track=surface(night?29:75);
    const fill=surface(night?14:99,alpha);
    const vars={
      mint:accent,focus,muted,edge:line,ink,track,fill,bg,secondary,
      bar:surface(night?12:98),panel:surface(night?16:100),
      raised:surface(night?21:88),selection:surface(night?20:92),
      feature:color(ah,as*.55,night?16*b+6:88),
      veil:surface(night?8:98,night ? .16 : .71),
      tint:surface(night?10:98,night ? .55 : .82),
      soft:surface(night?12:98,night ? .28 : .64),
      tile:surface(night?15:100,Math.max(.52,alpha-.21)),
      hero:surface(night?15:97,alpha),outline:color(ah,as*.6,night?65:34,.45),
      overlay:color(h,s,11,.94),bright:color(ah,as,73),button:color(ah,as*.75,24),
      pinned:surface(night?11:97,Math.max(.82,alpha))
    };
    const style=document.documentElement.style;
    if(style.setProperty)for(const key of Object.keys(vars))style.setProperty('--'+key,vars[key]);
    root.setAttribute('data-mode',night?'dark':'light');
    root.setAttribute('data-theme',String(index));
    // Keep the widget's color slots in sync for inline styles and detached panels.
    Object.assign(this,{x1tk:bg,x1d1:vars.bar,x1eo:secondary,x1ct:focus,x1d2:ink,x1d4:muted,
      x1en:ink,x1gt:fill,x1gn:focus,x1fy:secondary,x1r4:vars.panel,x1s6:vars.panel,
      x1gp:ink,x1tl:accent,x1gw:muted,x1h2:muted,x1gm:ink,x1h4:muted,x1gv:'transparent',
      x1gy:track,x1h0:accent,x1fu:track,x1fv:accent,x1ii:line});
    image.style.backgroundColor=bg;
  };
  this.preview=(wall,tune)=>{
    const heading=wall?'Фоновый рисунок':'Цветовая тема';
    const name=wall?(picture<0?'Без рисунка':names[picture][1]):'Предпросмотр';
    const help=wall?'Выберите фон стрелками ← →. Во время просмотра обои скрыты.':
      tune?'Изменение оттенка, насыщенности, яркости, контраста или непрозрачности включает тему «Настроить».':
      'Стрелки ← → меняют тему. Светлый и тёмный режимы доступны для каждой палитры.';
    return '<div class="apPreview"><div class="apTitle">'+heading+'</div>'+
      '<div class="apScene"><div class="apTop"><i></i>'+name+'</div>'+
      '<div class="apRow">01　 Кино HD</div><div class="apRow pick">02　 Дикая природа HD</div>'+
      '<div class="apRow">03　 Спорт плюс</div></div>'+
      '<div class="apHelp">'+help+'</div></div>'
  }
};
