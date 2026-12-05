import {esc,lineNumber,point} from './model.mjs';
import {distanceM} from './explore-model.mjs';
import {runQuery} from './query.mjs';

const rail=l=>l?.mode==='metro'||/地铁|轻轨|轨道交通|磁浮|metro|subway/i.test(l?.type||l?.name||'');
const clean=name=>String(name||'').replace(/[(（](?:地铁|公交车?)站[)）]|\s+/g,'');
const interchangeRadius=350;
export function metroStopIndex(stop,line){
 const pos=point(stop?.location),name=clean(stop?.name);
 if(!pos||!name)return -1;
 let index=-1,best=Infinity;
 for(const [i,s] of (line.via_stops||[]).entries()){
  if(clean(s.name)!==name)continue;
  const p=point(s.location);if(!p)continue;
  const distance=distanceM(pos,p);
  if(distance<=interchangeRadius&&distance<best){index=i;best=distance}
 }
 return index;
}
function lineKey(name){
 const n=lineNumber(name).replace(/\s|^(?:地铁|轨道交通|轻轨)/g,'');
 return n.match(/^([a-z]*\d+[a-z]?)号线/i)?.[1]?.toUpperCase()||n;
}
const hexColor=value=>typeof value==='string'&&/^#?[a-f\d]{6}$/i.test(value)?'#'+value.replace('#','').toUpperCase():'';
export const missingRailColor='#506272';
export function railLineBadge(line){
 if(!rail(line)||!line.name)return null;
 return {number:lineKey(line.name),color:hexColor(line.uicolor),title:lineNumber(line.name)};
}
function badgeTextColor(color){
 const [r,g,b]=color.slice(1).match(/../g).map(hex=>{
  const c=parseInt(hex,16)/255;
  return c<=.04045?c/12.92:((c+.055)/1.055)**2.4;
 });
 return .2126*r+.7152*g+.0722*b>.179?'#000':'#fff';
}
export function badgeMarkup(rows=[],interactive=false){
 return rows.map(({number,color,title,lineId,index})=>{
  const bg=hexColor(color)||missingRailColor,label=esc(title+(color?'':'（高德未提供线路色）'));
  const text=number.replace(/线$/,'').slice(0,3);
  const jump=interactive&&lineId&&Number.isInteger(index),tag=jump?'button':'span';
  const attrs=jump?'type="button" data-metro-line="'+esc(lineId)+'" data-metro-stop="'+index+'"':'role="img"';
  return '<'+tag+' class="metro-badge" '+attrs+' aria-label="'+(jump?'查看 ':'')+label+'" title="'+label+
   '" style="background:'+bg+';color:'+badgeTextColor(bg)+';--metro-number-size:'+(text.length>2?9:12)+'px">'+esc(text)+'</'+tag+'>';
 }).join('');
}

// A 0.01 degree cell and its eight neighbours cover 350 m across China.
const cell=v=>Math.floor(v*100);
export function metroIndex(){
 const grid=new Map(),colors=new Map(),routes=new Map(),seen=new WeakSet();
 function add(lines){
  for(const l of lines){
   if(!rail(l)||!l.name||!l.via_stops?.length||seen.has(l.via_stops))continue;
   if((l.status!=null&&String(l.status)!=='1')||/在建|规划|停运/.test(l.name))continue;
   seen.add(l.via_stops);
   const lineId=l.id?String(l.id):'';
   if(lineId)routes.set(lineId,l);
   const {number,title:name,color}=railLineBadge(l);
   if(color||!colors.has(number))colors.set(number,color);
   for(const [index,stop] of l.via_stops.entries()){
    const pos=point(stop.location);
    if(!pos||!stop.name)continue;
    const key=cell(pos[0])+','+cell(pos[1]);
    if(!grid.has(key))grid.set(key,new Map());
    grid.get(key).set(number+'/'+pos+'/'+stop.name,{pos,name,number,station:clean(stop.name),lineId,index});
   }
  }
 }
 function match(s,line){
  const pos=point(s?.location);if(!pos)return [];
  const own=rail(line)?lineKey(line.name):'',sameStation=own||s.mode==='metro'||/地铁站[)）]$/.test(s.name);
  const x=cell(pos[0]),y=cell(pos[1]),matches=new Map();
  for(let i=x-1;i<=x+1;i++)for(let j=y-1;j<=y+1;j++){
   for(const {pos:p,name,number,station,lineId,index} of grid.get(i+','+j)?.values()||[]){
    if(number===own||sameStation&&station!==clean(s.name))continue;
    const distance=distanceM(pos,p);
    if(distance>(sameStation?interchangeRadius:200)||distance>=matches.get(number)?.distance)continue;
    const title=(sameStation?'换乘 ':'附近 ')+name+' · '+station+(sameStation?'':' · 直线约 '+Math.round(distance)+' 米');
    matches.set(number,{number,color:colors.get(number),title,distance,lineId,index});
   }
  }
  return [...matches.values()].sort((a,b)=>a.number.localeCompare(b.number,'zh',{numeric:true}));
 }
 function stations([west,south,east,north]){
  const stops=new Map();
  for(const entries of grid.values())for(const {pos,station,name,lineId} of entries.values()){
   const [x,y]=pos;if(!lineId||x<west||x>east||y<south||y>north)continue;
   const key=JSON.stringify([station,pos]);
   if(!stops.has(key))stops.set(key,{name:station,location:pos,mode:'metro',lines:new Set()});
   stops.get(key).lines.add(name);
  }
  return [...stops.values()].map(({lines,...stop})=>({...stop,directionLabel:[...lines].join(' / ')}));
 }
 function linesAt(stop){
  return [...routes.values()].filter(line=>metroStopIndex(stop,line)>=0);
 }
 function target(lineId,index){
  const line=routes.get(lineId);
  if(Number.isInteger(index)&&point(line?.via_stops[index]?.location))return {line,index};
 }
 return {add,match,stations,linesAt,target,has:name=>colors.has(lineKey(name))};
}

// Share the city catalog between the station layer and route details.
export function metroCatalog(A,city,refresh,delay=850){
 const cities=new Map();
 function ensure(lines=[]){
  const c=city();
  if(!cities.has(c)){
   if(cities.size>=4)cities.delete(cities.keys().next().value);
   cities.set(c,metroIndex());
  }
  const index=cities.get(c);
  index.add(lines);
  if(index.loaded||index.loading||Date.now()<(index.retry||0))return;
  index.loading=true;
  const current=()=>city()===c&&cities.get(c)===index;
  const pause=()=>new Promise(ok=>setTimeout(ok,delay));
  async function query(word,pageIndex=1){
   const svc=new A.LineSearch({city:c,citylimit:true,pageSize:25,pageIndex,extensions:'all'});
   const rows=(await runQuery(cb=>svc.search(word,cb)))?.lineInfo||[];
   index.add(rows);return rows.length;
  }
  async function load(){
   // "号线" finds the numbered lines. Named and suburban lines can be
   // omitted, so use station POI addresses as search hints, never as proof.
   for(let page=1;page<=4;page++){
    await pause();if(!current())return;
    const count=await query('号线',page);
    if(current())refresh();
    if(count<25)break;
   }
   await pause();if(!current())return;
   const svc=new A.PlaceSearch({city:c,citylimit:true,type:'150500',pageSize:50});
   const places=(await runQuery(cb=>svc.search('地铁站',cb)))?.poiList?.pois||[];
   const hints=new Set(places.flatMap(p=>String(p.address||'').split(/[;；]/))
    .map(n=>n.trim()).filter(n=>n.length<=20&&/线(?:[（(].+[)）])?$/.test(n)&&!index.has(n)));
   for(const hint of [...hints].slice(0,12)){
    await pause();if(!current())return;
    if(!index.has(hint))await query(hint);
   }
   index.loaded=true;
  }
  load().catch(()=>{index.retry=Date.now()+60000}).finally(()=>{
   index.loading=false;if(current())refresh(!index.loaded&&index.retry>Date.now());
  });
 }
 return {ensure,match:(s,l)=>cities.get(city())?.match(s,l)||[],stations:bounds=>cities.get(city())?.stations(bounds)||[],
  linesAt:s=>cities.get(city())?.linesAt(s)||[],target:(id,index)=>cities.get(city())?.target(id,index)};
}
