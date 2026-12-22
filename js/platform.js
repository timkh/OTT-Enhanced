// Device age affects only background work. AVPlay and decompression use feature checks.
window.OttPlatform=(function(){
 'use strict';
 const ua=String(navigator.userAgent||'');
 let version=(/Tizen[ /]([0-9]+(?:\.[0-9]+)?)/i.exec(ua)||[])[1]||'';
 try{
  const v=window.tizen.systeminfo.getCapability('http://tizen.org/feature/platform.version');
  if(typeof v==='string'&&/^\d+\.\d+(?:\.\d+)?$/.test(v))version=v
 }catch(e){}
 const major=Number((/Chrom(?:e|ium)\/(\d+)/i.exec(ua)||[])[1]||0);
 const lite=version?parseFloat(version)<6.5:major>0&&major<84;
 if(lite&&document.documentElement)document.documentElement.setAttribute('data-ott-lite','1');
 return Object.freeze({version:version,lite:lite,parallel:lite?2:3,rows:lite?72:120,
  label:(version?'Tizen '+version:'TV')+(lite?' · Эко':'')})
})();
