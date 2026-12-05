import {rideStopInfo} from './explore-ride-stops.mjs';
import {isPoint,legGeometry} from './explore-geometry.mjs';
import {distanceM} from './explore-model.mjs';

const prefix='metroace.bus-atlas.explore-history.v1.';
const maxPlaces=8,maxJourneys=12,maxLegs=200,maxMetadata=240_000,maxChars=1_200_000;
const roles=['origin','destination'];
const text=(s,n=100)=>typeof s==='string'?s.trim().slice(0,n):'';
const validId=s=>typeof s==='string'&&/^[\w-]{1,80}$/.test(s);
const empty=()=>({origin:[],destination:[],journeys:[]});
export function archivedArrivalDistance(record){
 if(!record||record.complete||!record.legs.length)return null;
 const d=distanceM(record.legs.at(-1).to.location,record.destination.location);
 return Number.isFinite(d)&&d<=record.radius?d:null;
}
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
 if(out&&isPoint(p.location))out.location=[...p.location];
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
 return {id,time,origin,destination,radius:j.radius,legs,complete:j.complete};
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
 return a.radius===b.radius&&a.complete===b.complete&&roles.every(k=>equal(a[k],b[k]))&&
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
 function update(scope,change){
  const key=keyFor(scope);
  if(!key)return false;
  try{
   const store=getStorage(),data=read(store.getItem(key),scope);
   if(change(data)===false)return false;
   const serialized=serialize(data);if(!serialized)return false;
   store.setItem(key,serialized);return true;
  }catch{return false}
 }
 return {
  journeyId:()=>globalThis.crypto?.randomUUID?.()??Date.now().toString(36)+'-'+Math.random().toString(36).slice(2),
  journeys:scope=>load(scope).journeys,
  places:(scope,role)=>roles.includes(role)?load(scope)[role]:[],
  rememberPlace(scope,role,input){
   const p=endpoint(input,scope);
   return !!p&&roles.includes(role)&&update(scope,data=>{data[role]=recent(data[role],p)});
  },
  saveJourney(scope,id,j){
   const row=snapshot(id,Date.now(),j,scope);
   return !!row&&update(scope,data=>promote(data,row));
  },
  updateJourney(scope,expected,j){
   const unavailable={status:'unavailable'},conflict={status:'conflict'},key=keyFor(scope);
   if(!key)return unavailable;
   try{
    const base=snapshot(expected?.id,expected?.time,expected,scope);
    if(!base)return unavailable;
    const store=getStorage(),before=store.getItem(key),data=read(before,scope),old=data.journeys.find(r=>r.id===base.id);
    if(!old||old.time!==base.time||!sameJourney(old,base))return conflict;
    const row=snapshot(old.id,old.time,j,scope);if(!row)return unavailable;
    if(sameJourney(old,row))return {status:'saved',record:old};
    row.time=Math.max(Date.now(),old.time+1);if(row.time>8640000000000000)return unavailable;
    for(let i=0;i<Math.min(old.legs.length,row.legs.length)&&sameLeg(old.legs[i],row.legs[i]);i++){
     row.legs[i]=keepDetails(old.legs[i],row.legs[i]);
    }
    promote(data,row);
    const raw=serialize(data);if(!raw)return unavailable;
    if(store.getItem(key)!==before)return conflict;
    store.setItem(key,raw);return {status:'saved',record:row};
   }catch{return unavailable}
  },
  completeStops(scope,id,legs){
   if(!validId(id)||!Array.isArray(legs))return false;
   return update(scope,data=>{
    const record=data.journeys.find(r=>r.id===id);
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
   });
  },
  completeGeometry(scope,id,legs){
   if(!validId(id)||!Array.isArray(legs))return false;
   return update(scope,data=>{
    const record=data.journeys.find(r=>r.id===id);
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
   });
  },
  toggleArchivedArrival(scope,expected,finish){
   if(!validId(expected?.id))return false;
   return update(scope,data=>{
    const r=data.journeys.find(it=>it.id===expected.id);
    if(!r||r.time!==expected.time||r.legs.length!==expected.legs.length||r.complete!==expected.complete||r.radius!==expected.radius)return false;
    if(finish){
     const d=archivedArrivalDistance(r);if(d===null||r.legs.length>=maxLegs)return false;
     r.legs.push({type:'walk',distance:d,distanceBasis:'straight',from:r.legs.at(-1).to,to:r.destination,confirmedFromHistory:true});
    }else{
     if(!r.complete||!r.legs.at(-1)?.confirmedFromHistory)return false;r.legs.pop();
    }
    r.complete=finish;return true;
   });
  },
  clear(scope){
   const key=keyFor(scope);if(!key)return false;
   try{getStorage().removeItem(key);return true}catch{return false}
  }
 };
}
