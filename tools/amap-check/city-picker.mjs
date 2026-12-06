import {regions} from './regions.mjs';
import {esc} from './model.mjs';
export const shortCity=s=>String(s||'').trim().replace(/特别行政区$|市$/u,'');
export function findCity(name,province){
 const key=shortCity(name);
 for(const [p,cs] of regions)if(!province||province===p){
  const city=cs.find(c=>c===name||shortCity(c)===key);if(city)return {province:p,city};
 }
 return null;
}
export function cityOptions(selected,{demo=false}={}){
 const option=(value,label=value)=>'<option value="'+esc(value)+'"'+(value===selected?' selected':'')+'>'+esc(label)+'</option>';
 const extra=demo?option('demo','江城示例'):'';
 const unlisted=selected&&selected!=='demo'&&!findCity(selected)?option(selected):'';
 return extra+unlisted+regions.map(([province,cities])=>'<optgroup label="'+esc(province)+'">'+cities.map(c=>option(c)).join('')+'</optgroup>').join('');
}
export function initCities(doc,onChange){
 const $=id=>doc.getElementById(id),box=$('cityPicker'),select=$('cityProvince'),list=$('cityChoices'),filter=$('cityFilter');
 let selected=findCity($('city').value);
 for(const [province] of regions)select.add(new Option(province,province));
 function render(){
  const q=filter.value.trim(),rows=q?regions.flatMap(([p,cs])=>cs.filter(c=>c.includes(q)||p.includes(q)).map(c=>[p,c])):regions.find(([p])=>p===select.value)?.[1].map(c=>[select.value,c])||[];
  list.replaceChildren();
  for(const [p,c] of rows){
   const b=doc.createElement('button');b.type='button';b.textContent=c;b.title=p+' · '+c;b.setAttribute('aria-pressed',String(selected?.city===c&&selected?.province===p));b.onclick=()=>choose(p,c);list.append(b);
  }
  if(q&&!rows.length){const b=doc.createElement('button');b.type='button';b.textContent='使用“'+q+'”搜索';b.onclick=()=>choose('',q);list.append(b)}
 }
 function set(province,name){
  selected=findCity(name,province)||findCity(name)||{province,city:name};
  $('city').value=selected.city;$('cityCaption').textContent=shortCity(selected.city);
  $('cityTrigger').title=selected.province+' '+selected.city;
  select.value=selected.province||regions[0][0];filter.value='';render();
 }
 function choose(p,c){const before=$('city').value;set(p,c);box.open=false;$('cityTrigger').focus();if(before!==$('city').value)onChange()}
 select.onchange=()=>{filter.value='';render()};filter.oninput=render;
 filter.onkeydown=e=>{if(e.key==='Enter'&&!e.isComposing){e.preventDefault();list.querySelector('button')?.click()}};
 // Native toggle events are queued. Initialize synchronously before opening so
 // a fast province change (including keyboard selection) is never overwritten.
 $('cityTrigger').addEventListener('click',()=>{if(!box.open){filter.value='';select.value=selected?.province||regions[0][0];render()}});
 doc.addEventListener('click',e=>{if(box.open&&!box.contains(e.target))box.open=false});
 box.addEventListener('keydown',e=>{if(e.key==='Escape'&&box.open){e.preventDefault();e.stopPropagation();box.open=false;$('cityTrigger').focus()}});
 set(selected.province,selected.city);return {set};
}
