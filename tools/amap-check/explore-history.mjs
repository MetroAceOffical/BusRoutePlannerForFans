import {rideStopInfo} from './explore-ride-stops.mjs';
import {isPoint,legGeometry} from './explore-geometry.mjs';
import {distanceM} from './explore-model.mjs';
import {findCity,shortCity} from './city-picker.mjs';

const prefix='metroace.bus-atlas.explore-history.v1.';
const cityPrefix=prefix+'city.', portableKey=prefix+'portable';
const maxPlaces=8,maxJourneys=12,maxLegs=200,maxMetadata=240_000,maxChars=1_200_000;
const maxPortableJourneys=300;
const roles=['origin','destination'];
const text=(s,n=100)=>typeof s==='string'?s.trim().slice(0,n):'';
const validId=s=>typeof s==='string'&&/^[\w-]{1,80}$/.test(s);
const empty=()=>({origin:[],destination:[],journeys:[]});
const cityName=s=>findCity(text(s,64))?.city||text(s,64);
const sameCity=(a,b)=>!!a&&shortCity(a)===shortCity(b);
function keyFor(scope){
 if(scope?.demo===true)return prefix+'demo';
 const city=scope?.city;
 return scope?.demo===false&&typeof city==='string'&&city.trim()&&city.length<=64?prefix+'city.'+city.trim():null;
}
function historicName(s){
 const name=text(s);
 return ['我的位置','当前位置','设备定位'].includes(name)?'上次定位点':name;
}
function inScope(p,scope){return p?.city==null||scope?.demo===true||p.city===scope?.city}
function labelled(p,scope){
 const name=historicName(p?.name);
 if(!name||!inScope(p,scope)||(scope?.demo?p.demo!==true:p.demo!==false&&p.demo!==undefined))return null;
 return scope?.demo?{name,demo:true}:{name};
}
function legPlace(p,scope){
 const out=labelled(p,scope);
 if(out){
  if(isPoint(p.location))out.location=[...p.location];
  const cityName=text(p.cityName,64);if(cityName)out.cityName=cityName;
 }
 return out;
}
function endpoint(p,scope){
 const out=legPlace(p,scope);
 if(!out?.location)return null;
 if(text(p.id,80))out.id=text(p.id,80);
 if(text(p.side))out.side=text(p.side);
 if(p.mode==='metro'||p.mode==='bus')out.mode=p.mode;
 return out;
}
function leg(row,scope){
 const from=legPlace(row?.from,scope),to=legPlace(row?.to,scope);
 if(!from||!to||!inScope(row,scope)||!Number.isFinite(row.distance)||row.distance<0)return null;
 const base={type:row.type,from,to,distance:row.distance};
 if(row.type==='walk'){
  if(row.distanceBasis==='straight'){base.distanceBasis='straight';if(row.confirmedFromHistory===true)base.confirmedFromHistory=true}
 }else if(row.type==='ride'&&text(row.name)&&['bus','metro'].includes(row.mode)){
  Object.assign(base,{name:text(row.name),mode:row.mode},rideStopInfo({...row,from,to}));
 }else return null;
 return Object.assign(base,legGeometry(row,base));
}
function snapshot(id,time,j,scope){
 if(!validId(id)||!Number.isSafeInteger(time)||time<=0||time>8640000000000000||!Number.isInteger(j?.radius)||j.radius<1||j.radius>50000||
    typeof j.complete!=='boolean'||!Array.isArray(j.legs)||j.legs.length>maxLegs||j.complete&&!j.legs.length)return null;
 const origin=endpoint(j.origin,scope),destination=endpoint(j.destination,scope);
 if(!origin||!destination||!inScope(j,scope))return null;
 const legs=Array.from(j.legs,l=>leg(l,scope));
 if(legs.some(l=>!l))return null;
 return {id,time,origin,destination,radius:j.radius,...(j.radiusMode==='straight'?{radiusMode:'straight'}:{}),legs,complete:j.complete};
}
export function snapshotJourney(j){
 return snapshot(j?.id,j?.time,j,{demo:j?.origin?.demo===true});
}
function read(raw,scope){
 const out=empty();
 if(!raw||raw.length>maxChars)return out;
 let data;
 try{data=JSON.parse(raw)}catch{return out}
 for(const role of roles)if(Array.isArray(data?.[role]))
  out[role]=data[role].slice(0,maxPlaces).map(p=>endpoint(p,scope)).filter(Boolean);
 if(Array.isArray(data?.journeys))out.journeys=data.journeys.slice(0,maxJourneys)
  .map(j=>snapshot(j?.id,j?.time,j,scope)).filter(Boolean);
 return out;
}
function recent(list,place){
 const same=p=>p.name===place.name&&p.side===place.side&&p.location[0]===place.location[0]&&p.location[1]===place.location[1];
 return [place,...list.filter(p=>!same(p))].slice(0,maxPlaces);
}
function promote(data,row){
 data.journeys=[row,...data.journeys.filter(s=>s.id!==row.id)].slice(0,maxJourneys);
 for(const role of roles)data[role]=recent(data[role],row[role]);
}
function endpointCities(row){
 return roles.map(role=>cityName(row[role]?.cityName)).filter(Boolean);
}
function sharedData(raw){
 const data=empty();data.homes=new Map();
 if(!raw)return data;
 if(raw.length>maxChars){data.invalid=true;return data}
 let entries;
 try{entries=JSON.parse(raw)?.journeys}catch{}
 if(!Array.isArray(entries)||entries.length>maxPortableJourneys){data.invalid=true;return data}
 for(const entry of entries){
  const row=snapshotJourney(entry);if(!row){data.invalid=true;continue}
  data.journeys.push(row);data.homes.set(row,cityName(entry.homeCity));
 }
 return data;
}
function serializeShared(data){
 if(data.invalid||data.journeys.length>maxPortableJourneys)return null;
 return serialize({journeys:data.journeys.map(row=>({...row,homeCity:data.homes.get(row)||undefined}))});
}
function serialize(data){
 const raw=JSON.stringify(data);
 if(raw.length>maxChars||raw.length>maxMetadata&&
    JSON.stringify(data,(k,v)=>k==='path'||k==='stopLocations'?undefined:v).length>maxMetadata)return null;
 return raw;
}
const equal=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
// Old replay records can gain missing locations, direction or station lists
// without changing their itinerary or timestamp. Known values must still agree.
const compatible=(a,b)=>a==null||b==null||equal(a,b);
function sameLeg(a,b){
 return ['type','mode','name','distance','distanceBasis','confirmedFromHistory'].every(k=>a[k]===b[k])&&
  ['from','to'].every(k=>a[k].name===b[k].name&&compatible(a[k].location,b[k].location))&&
  compatible(a.end_stop,b.end_stop)&&compatible(a.stopNames,b.stopNames);
}
function sameJourney(a,b){
 return a.radius===b.radius&&a.radiusMode===b.radiusMode&&a.complete===b.complete&&roles.every(k=>equal(a[k],b[k]))&&
  a.legs.length===b.legs.length&&a.legs.every((l,i)=>sameLeg(l,b.legs[i]));
}
function keepDetails(saved,next){
 const merged={...next,...saved,from:{...next.from,...saved.from},to:{...next.to,...saved.to}};
 if(saved.stopLocations&&next.stopLocations)merged.stopLocations=saved.stopLocations.map((p,i)=>p??next.stopLocations[i]);
 return merged;
}
export function createExploreHistory(getStorage=()=>globalThis.localStorage){
 function load(scope){
  const key=keyFor(scope);
  try{if(key)return read(getStorage().getItem(key),scope)}catch{}
  return empty();
 }
 function source(store,scope,key=keyFor(scope)){
  if(!key)return null;
  const before=store.getItem(key),shared=key===portableKey;
  const data=shared?sharedData(before):read(before,scope);
  return {key,before,scope,shared,data};
 }
 function sources(store,scope){
  const primary=keyFor(scope),keys=new Set(primary?[primary]:[]);
  if(!scope?.demo){
   for(let i=0;i<store.length;i++){
    const key=store.key(i);if(key?.startsWith(cityPrefix))keys.add(key);
   }
  }
  keys.add(portableKey);
  return [...keys].map(key=>source(store,key.startsWith(cityPrefix)?{city:key.slice(cityPrefix.length),demo:false}:scope,key));
 }
 function belongs(row,recordSource,scope,all=false){
  if((row.origin.demo===true)!==(scope?.demo===true))return false;
  if(scope?.demo||all)return true;
  const home=recordSource.shared?recordSource.data.homes.get(row):recordSource.scope.city;
  const cities=endpointCities(row);
  if(cities.some(name=>sameCity(name,scope?.city)))return true;
  return cities.length<(recordSource.shared?1:2)&&sameCity(home,scope?.city);
 }
 function entries(store,scope,all=false){
  return sources(store,scope).flatMap(s=>s.data.journeys.filter(row=>belongs(row,s,scope,all)).map(row=>({row,source:s})));
 }
 function listed(scope,all=false){
  try{
   const rows=new Map();
   for(const {row,source:s} of entries(getStorage(),scope,all)){
    const home=s.shared?s.data.homes.get(row):s.scope?.city;
    const item=all&&!row.origin.demo&&!endpointCities(row).length&&home?
     {...row,origin:{...row.origin,cityName:home},destination:{...row.destination,cityName:home}}:row;
    if(!rows.has(row.id))rows.set(row.id,item);
   }
   return [...rows.values()].sort((a,b)=>b.time-a.time);
  }catch{return []}
 }
 function write(store,s){
  const raw=s.shared?serializeShared(s.data):serialize(s.data);
  if(!raw||store.getItem(s.key)!==s.before)return false;
  store.setItem(s.key,raw);return true;
 }
 function replace(s,row,old,home){
  const {data,shared}=s;
  if(!shared){promote(data,row);return}
  const oldHome=data.homes.get(old);
  data.journeys=[row,...data.journeys.filter(saved=>saved!==old)];
  data.homes.set(row,home||oldHome);
 }
 function update(scope,change,id){
  try{
   const store=getStorage(),entry=id?entries(store,scope).find(item=>item.row.id===id):null;
   const s=id?entry?.source:source(store,scope);
   return !!s&&change(s.data,entry?.row)!==false&&write(store,s);
  }catch{return false}
 }
 function places(scope,role){
  if(!roles.includes(role))return [];
  const prior=load(scope)[role].filter(p=>scope?.demo||!p.cityName||sameCity(p.cityName,scope?.city));
  const selected=listed(scope).map(row=>row[role])
   .filter(p=>scope?.demo||sameCity(p.cityName,scope?.city));
  return [...prior].reverse().reduce(recent,[...selected].reverse().reduce(recent,[]));
 }
 return {
  journeyId:()=>globalThis.crypto?.randomUUID?.()??Date.now().toString(36)+'-'+Math.random().toString(36).slice(2),
  journeys:scope=>listed(scope),
  allJourneys:scope=>listed(scope,true),
  places,
  rememberPlace(scope,role,input){
   const p=endpoint(input,scope);
   if(!p||!roles.includes(role)||!keyFor(scope))return false;
   const city=cityName(p.cityName);
   const home=!scope.demo&&city?{demo:false,city}:scope;
   return update(home,data=>{data[role]=recent(data[role],p)});
  },
  saveJourney(scope,id,j){
   const row=snapshot(id,Date.now(),j,scope);
   if(!row||!keyFor(scope))return false;
   const origin=cityName(row.origin.cityName),destination=cityName(row.destination.cityName);
   const cross=origin&&destination&&!sameCity(origin,destination);
   if(scope.demo||!cross)return update(scope.demo||!origin?scope:{demo:false,city:origin},data=>promote(data,row));
   try{
    const store=getStorage(),s=source(store,scope,portableKey);
    const old=s.data.journeys.find(r=>!r.origin.demo&&r.id===id);
    replace(s,row,old,origin);return write(store,s);
   }catch{return false}
  },
  importJourneys(scope,records){
   if(!Array.isArray(records)||records.length>maxPortableJourneys)return null;
   try{
    const store=getStorage(),s=source(store,scope,portableKey),report={added:0,duplicates:0};
    if(s.data.invalid)return null;
    const modes=[{demo:false,city:scope?.city},{demo:true}];
    const known=modes.map(view=>new Set(entries(store,view,true).map(({row})=>row.id)));
    for(const raw of records){
     const row=snapshotJourney(raw);if(!row)return null;
     const ids=known[Number(row.origin.demo===true)];
     if(ids.has(row.id)){report.duplicates++;continue}
     ids.add(row.id);s.data.journeys.push(row);s.data.homes.set(row,cityName(scope?.city));report.added++;
    }
    return !report.added||write(store,s)?report:null;
   }catch{return null}
  },
  updateJourney(scope,expected,j){
   const unavailable={status:'unavailable'},conflict={status:'conflict'},key=keyFor(scope);
   if(!key)return unavailable;
   try{
    const base=snapshot(expected?.id,expected?.time,expected,scope);
    if(!base)return unavailable;
    const store=getStorage(),entry=entries(store,scope).find(({row})=>row.id===base.id);
    const old=entry?.row,s=entry?.source;
    if(!old||old.time!==base.time||!sameJourney(old,base))return conflict;
    const row=snapshot(old.id,old.time,j,scope);if(!row)return unavailable;
    if(sameJourney(old,row))return {status:'saved',record:old};
    row.time=Math.max(Date.now(),old.time+1);if(row.time>8640000000000000)return unavailable;
    for(let i=0;i<Math.min(old.legs.length,row.legs.length)&&sameLeg(old.legs[i],row.legs[i]);i++){
     row.legs[i]=keepDetails(old.legs[i],row.legs[i]);
    }
    replace(s,row,old);
    if(store.getItem(s.key)!==s.before)return conflict;
    return write(store,s)?{status:'saved',record:row}:unavailable;
   }catch{return unavailable}
  },
  completeStops(scope,id,legs){
   if(!validId(id)||!Array.isArray(legs))return false;
   return update(scope,(_data,record)=>{
    if(!record||legs.length!==record.legs.length)return false;
    let changed=false;
    for(const [i,saved] of record.legs.entries()){
     const incoming=leg(legs[i],scope);
     if(saved.type!==incoming?.type||saved.from.name!==incoming.from?.name||saved.to.name!==incoming.to?.name||
        saved.distance!==incoming.distance||saved.mode!==incoming.mode||saved.name!==incoming.name)return false;
     if(saved.type!=='ride'||saved.stopNames)continue;
     const info=rideStopInfo(incoming);
     if(!info.stopNames||saved.end_stop&&info.end_stop&&saved.end_stop!==info.end_stop)continue;
     Object.assign(saved,info);changed=true;
    }
    return changed;
   },id);
  },
  completeGeometry(scope,id,legs){
   if(!validId(id)||!Array.isArray(legs))return false;
   return update(scope,(_data,record)=>{
    if(!record||record.legs.length!==legs.length)return false;
    let changed=false;
    for(const [i,saved] of record.legs.entries()){
     const found=leg(legs[i],scope);
     if(!found||['type','mode','name','distance','distanceBasis'].some(k=>found[k]!==saved[k])||
        ['from','to'].some(k=>saved[k].name!==found[k].name)||
        saved.end_stop&&found.end_stop&&saved.end_stop!==found.end_stop||
        saved.stopNames&&found.stopNames&&JSON.stringify(saved.stopNames)!==JSON.stringify(found.stopNames))return false;
     let geometry=false;
     for(const k of ['from','to']){
      const old=saved[k].location,p=found[k].location;
      if(old&&p&&distanceM(old,p)>1)return false;
      if(!old&&p){saved[k].location=p;geometry=true}
     }
     if(!saved.path&&found.path){saved.path=found.path;geometry=true}
     if(found.stopLocations){
      const locs=saved.stopLocations??Array(found.stopLocations.length).fill(null);
      for(const [n,p] of found.stopLocations.entries()){
       if(!p)continue;
       if(locs[n]&&distanceM(locs[n],p)>1)return false;
       if(!locs[n]){locs[n]=p;geometry=true}
      }
      saved.stopLocations=locs;
     }
     if(!saved.stopNames&&found.stopNames){
      saved.stopNames=found.stopNames;if(found.stopsSource)saved.stopsSource=found.stopsSource;
      changed=true;
     }
     if(!saved.end_stop&&found.end_stop){saved.end_stop=found.end_stop;changed=true}
     if(geometry){saved.geometrySource='current';changed=true}
    }
    return changed;
   },id);
  },
  removeJourney(scope,expected){
   const base=snapshot(expected?.id,expected?.time,expected,scope);
   if(!base)return false;
   return update(scope,(data,record)=>{
    const index=data.journeys.indexOf(record);
    if(!record||record.time!==base.time||!sameJourney(record,base))return false;
    data.journeys.splice(index,1);
   },base.id);
  },
  clear(scope){
   const key=keyFor(scope);if(!key)return false;
   try{
    const store=getStorage(),changes=[];
    for(const s of sources(store,scope)){
     if(s.key===key){changes.push({s,raw:null});continue}
     const kept=s.data.journeys.filter(row=>!belongs(row,s,scope));
     if(kept.length===s.data.journeys.length)continue;
     s.data.journeys=kept;
     const raw=s.shared?serializeShared(s.data):serialize(s.data);
     if(!raw)return false;
     changes.push({s,raw});
    }
    if(changes.some(({s})=>store.getItem(s.key)!==s.before))return false;
    const done=[];
    try{
     for(const row of changes){
      if(row.raw===null)store.removeItem(row.s.key);else store.setItem(row.s.key,row.raw);
      done.push(row);
     }
    }catch(e){
     for(const {s} of done.reverse())if(s.before===null)store.removeItem(s.key);else store.setItem(s.key,s.before);
     throw e;
    }
    return true;
   }catch{return false}
  }
 };
}
