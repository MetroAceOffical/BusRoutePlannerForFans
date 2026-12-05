import {cleanStation,lineNumber,point,positionKey} from './model.mjs';

const xy=p=>point(p)?.join(',')||'';
const inBox=(p,b)=>p&&p[0]>=b[0]&&p[0]<=b[2]&&p[1]>=b[1]&&p[1]<=b[3];
export function platformDirections(stop,lines){
 const location=positionKey(stop.location),name=cleanStation(stop.name),matched=new Map();
 if(!location||!name)return [];
 for(const line of lines){
  if(!line.id||!line.via_stops?.length||matched.has(line.id))continue;
  const boardIndex=line.via_stops.findIndex(p=>positionKey(p.location)===location&&
   ((stop.id&&p.id===stop.id)||cleanStation(p.name)===name));
  if(boardIndex>=0)matched.set(line.id,{...line,ready:true,boardIndex,boardable:boardIndex<line.via_stops.length-1});
 }
 return [...matched.values()];
}
export function lineHints(p){
 const fromAddress=String(p.address||'').split(/[;；、|]/).map(x=>x.trim()).filter(x=>x.length<=32&&/^(?:[\u4e00-\u9fa5A-Za-z]*\d+[A-Za-z]*路(?:区间|快车)?|.{1,18}(?:专线|公交线|接驳线))$/.test(x));
 return [...new Set([...(p.buslines||[]).map(l=>lineNumber(l.name||'')).filter(n=>n!=='公交线路'),...fromAddress])];
}
export function visibleStops(pois,lines,bounds){
 if(!bounds)return [];
 const groups=new Map();
 function at(s){const p=point(s.location);if(!inBox(p,bounds))return;
  const name=cleanStation(s.name),coord=xy(p),key=JSON.stringify([name,coord]);
  if(!groups.has(key))groups.set(key,{name,coord,location:p,sources:new Map(),stopIds:new Set(),dirs:new Map(),to:new Set()});return groups.get(key);
 }
 for(const p of pois){
  const g=at(p);if(!g)continue;
  const key=p.id||g.name;const prev=g.sources.get(key);if(!prev||p.buslines?.length)g.sources.set(key,p);
 }
 for(const l of lines){
  if(!l?.id||!Array.isArray(l.via_stops))continue;
  const to=l.end_stop||l.via_stops.at(-1)?.name,from=l.start_stop||l.via_stops[0]?.name;
  l.via_stops.forEach((s,i)=>{const g=at(s);if(!g)return;
   if(s.id)g.stopIds.add(s.id);g.dirs.set(l.id,{id:l.id,name:l.name,start_stop:from,end_stop:to});
   if(i===l.via_stops.length-1&&from)g.to.add('由'+cleanStation(from)+'到站');else if(to)g.to.add('往'+cleanStation(to));
  });
 }
 const byPosition=new Map();
 for(const g of groups.values()){
  const sources=[...g.sources.values()],rows=[];
  if(g.dirs.size){
   const destinations=[...g.to];rows.push({id:g.stopIds.values().next().value||sources[0]?.id,name:g.name,location:g.location,feature:'platform',buslines:[...g.dirs.values()],directionLabel:destinations.slice(0,2).join(' / ')+(destinations.length>2?' 等':'')});
  }
  for(const s of sources){
   if(g.dirs.size&&(sources.length===1||g.stopIds.has(s.id)))continue;
   const dirs=[...new Set((s.buslines||[]).map(l=>l.end_stop).filter(Boolean))];
   rows.push({...s,name:g.name,location:g.location,feature:'poi',directionLabel:dirs.length===1?'往'+dirs[0]:''});
  }
  if(!byPosition.has(g.coord))byPosition.set(g.coord,[]);byPosition.get(g.coord).push(...rows);
 }
 return [...byPosition.values()].map(rows=>rows.length===1?rows[0]:{...rows[0],coincident:rows,directionLabel:'同址 '+rows.length+' 条记录'});
}
const dist2=(a,b)=>((a[0]-b[0])*Math.cos(b[1]*Math.PI/180))**2+(a[1]-b[1])**2;
const sleep=()=>new Promise(r=>setTimeout(r,350));
// A few targeted line requests can locate platforms along an entire corridor.
// POI coordinates remain available when a provider exposes no directional stops.
export function createPlatformLookup({lookup,station,onChange=()=>{},pause=sleep,now=Date.now}){
 const ttl=8*60e3,lru=new Map(),names=new Map(),records=new Map();let epoch=0,chain=Promise.resolve(),cooldown=0;
 const key=(c,id)=>JSON.stringify([c,id]);
 function put(store,k,data,limit){store.delete(k);store.set(k,{time:now(),data});if(store.size>limit)store.delete(store.keys().next().value)}
 function read(store,k){const x=store.get(k);if(!x)return;if(now()-x.time>=ttl){store.delete(k);return}return x.data}
 function values(store,c){const r=[];for(const k of store.keys()){const v=read(store,k);if(v&&v.city===c)r.push(v.value)}return r}
 function ingest(city,ls){for(const l of ls)if(l.id&&l.via_stops?.length)put(lru,key(city,l.id),{city,value:l},100)}
 const cancel=()=>{epoch++};
 function enrich({city,bounds,zoom,items}){
  const ticket=++epoch;
  if(zoom<8||!bounds||!items?.length||now()<cooldown)return Promise.resolve();
  async function work(){
   const center=[(bounds[0]+bounds[2])/2,(bounds[1]+bounds[3])/2],within=items.filter(p=>inBox(point(p.location),bounds));
   const near=within.sort((a,b)=>dist2(point(a.location),center)-dist2(point(b.location),center)).slice(0,12);
   const detailed=zoom>=16;
   let calls=0,fallbacks=0;const wanted=new Set();
   const current=()=>ticket===epoch&&calls<(detailed?5:2)&&now()>=cooldown;
   try{
    // Prefer one route from each visible stop over many routes from one interchange.
    for(const p of near){
     if(!current())break;
     let hints=lineHints(p);
     if(!hints.length){
      const name=cleanStation(p.name),k=key(city,'stop:'+name);
      let raw=read(names,k);
      if(!raw){if(fallbacks>=(detailed?2:1))continue;fallbacks++;calls++;raw=(await station(city,name))||[];if(ticket!==epoch)return;
       raw=raw.filter(s=>cleanStation(s.name)===name&&point(s.location));put(names,k,raw,160);
       raw.forEach(s=>put(records,key(city,[s.id,xy(s.location),s.name]),{city,value:s},240));
       onChange();await pause();
      }
      hints=raw.filter(s=>dist2(point(s.location),point(p.location))<(.45/111)**2).flatMap(lineHints);
     }
     if(hints[0])wanted.add(hints[0]);
     if(wanted.size>=(detailed?3:1))break;
    }
    for(const name of wanted){
     if(!current())break;
     const k=key(city,'line:'+name);if(read(names,k))continue;
     calls++;const ls=await lookup(city,name);if(ticket!==epoch)return;
     ingest(city,(ls||[]).filter(l=>lineNumber(l.name)===name));put(names,k,true,160);onChange();
     if(current())await pause();
    }
   }catch{if(ticket===epoch)cooldown=now()+60000}
  }
  chain=chain.then(()=>{if(ticket===epoch)return work()});return chain;
 }
 return {enrich,cancel,ingest,lines:c=>values(lru,c),stations:c=>values(records,c)};
}
