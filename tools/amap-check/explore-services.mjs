import {lineNumber,pageItems} from './model.mjs';
import {runQuery,stationLines} from './query.mjs';
import {lineHints} from './platforms.mjs';
import {matchHistoricRide,stopName} from './explore-history-stops.mjs';
import {shortCity} from './city-picker.mjs';
import {directionStopIndex} from './explore-stop.mjs';
import {groupRoutes} from './routes.mjs';

const text=v=>typeof v==='string'?v.trim():'';
const invalid=()=>new Error('高德返回的路线资料不完整，请重试。');
function meters(value){
 if(typeof value!=='number'&&!text(value))return;
 const n=Number(value);if(Number.isFinite(n)&&n>=0)return n;
}
function xy(value){
 const p=value?.location??value;
 const parts=typeof p==='string'?p.split(','):Array.isArray(p)?p:[p?.lng??p?.getLng?.(),p?.lat??p?.getLat?.()];
 if(parts.length!==2||!parts.every(v=>typeof v==='number'||typeof v==='string'&&v.trim()))return null;
 const pos=parts.map(Number);
 return Math.abs(pos[0])<=180&&Math.abs(pos[1])<=90?pos:null;
}
function place(item,fallback=''){
 const location=xy(item),name=text(item?.name)||fallback,cityName=text(item?.cityName)||text(item?.cityname);
 if(!location||!name)return null;
 return {id:String(item?.id??''),name,location,...(cityName?{cityName}:{})};
}
function apart(a,b){
 const rad=Math.PI/180, lat=(b[1]-a[1])*rad/2, lng=(b[0]-a[0])*rad/2;
 return 12742000*Math.asin(Math.min(1,Math.sqrt(Math.sin(lat)**2+Math.cos(a[1]*rad)*Math.cos(b[1]*rad)*Math.sin(lng)**2)));
}
function circleCityPoints(center,radius){
 const rad=Math.PI/180,step=radius/6371008.8,latitude=center[1]*rad;
 return [center,...Array.from({length:8},(_,i)=>{
  const heading=i*Math.PI/4;
  const lat=Math.asin(Math.sin(latitude)*Math.cos(step)+Math.cos(latitude)*Math.sin(step)*Math.cos(heading));
  const delta=Math.atan2(Math.sin(heading)*Math.sin(step)*Math.cos(latitude),Math.cos(step)-Math.sin(latitude)*Math.sin(lat));
  return [(center[0]+delta/rad+540)%360-180,lat/rad];
 })];
}
function pathOf(points){
 if(!Array.isArray(points))return [];
 const result=[];
 for(const v of points){
  const p=xy(v),last=result.at(-1);
  if(!p)return [];  // Missing vertices must not become a straight shortcut.
  if(!last||last[0]!==p[0]||last[1]!==p[1])result.push(p);
 }
 return result;
}
function stationMode(p){
 const typecode=p.typecode||p.typeCode;
 const codes=String(typecode||'').split(/[;|,]/).map(c=>c.trim());
 if(codes.includes('150500'))return 'metro';
 if(codes.some(c=>c.startsWith('1507')))return 'bus';
 if(typecode)return null;
 const type=String(p.type||'');
 if(/出入口|地铁口/.test(type))return null;
 if(/地铁站|轨道交通车站/.test(type))return 'metro';
 if(/公交车?站/.test(type))return 'bus';
 return null;
}
function stepsOf(raw){
 return (Array.isArray(raw)?raw:[]).map(s=>({instruction:text(s?.instruction),distance:meters(s?.distance),path:pathOf(s?.path)}));
}
function walkData(t,distance){
 const steps=stepsOf(t.steps),measured=meters(distance)??(
  steps.length&&steps.every(s=>s.distance!==undefined)?steps.reduce((sum,s)=>sum+s.distance,0):undefined
 );
 let path=pathOf(t.path);
 if(!path.length&&steps.length&&steps.every((s,i)=>s.path.length&&(!i||apart(s.path[0],steps[i-1].path.at(-1))<=1)))
  path=pathOf(steps.flatMap(s=>s.path));
 return {distance:measured,path,steps};
}
function itinerary(plan,from,to){
 if(!Array.isArray(plan?.segments)||!plan.segments.length)return null;
 const legs=[];
 for(const [i,s] of plan.segments.entries()){
  const t=s?.transit;
  if(!t)return null;
  if(s.transit_mode==='WALK'){
   const data=walkData(t,s.distance);
   const a=i===0?from:plan.segments[i-1]?.transit?.off_station;
   const b=i===plan.segments.length-1?to:plan.segments[i+1]?.transit?.on_station;
   const start=xy(t.origin)||data.path[0]||xy(a),end=xy(t.destination)||data.path.at(-1)||xy(b);
   if(!start||!end)return null;
   legs.push({type:'walk',...data,from:place({...a,location:start},'步行起点'),to:place({...b,location:end},'步行终点')});
  }else if(['BUS','SUBWAY','METRO_RAIL'].includes(s.transit_mode)){
   const start=place(t.on_station),end=place(t.off_station),name=text(t.lines?.[0]?.name);
   if(!start||!end||!name)return null;
   legs.push({type:'ride',mode:s.transit_mode==='BUS'?'bus':'metro',name,from:start,to:end,distance:meters(s.distance),path:pathOf(t.path)});
  }else return null; // Dropping an unsupported segment would break the itinerary.
 }
 return {legs};
}

// No map/panel, credential storage, telemetry or HTTP proxy. All requests go
// through the caller's existing SDK connection and its safe error handling.
export function createExploreServices(A,{city,lookupCity,lookupCities}){
 const currentCity=()=>text(typeof city==='function'?city():city);
 const cache=new Map();
 function remember(id,promise){
  const next={promise,until:Date.now()+5*60000};
  cache.delete(id);cache.set(id,next);
  if(cache.size>160)cache.delete(cache.keys().next().value);
  promise.catch(()=>{if(cache.get(id)===next)cache.delete(id)});
  return promise;
 }
 function cached(c,kind,key,load){
  const id=JSON.stringify([c,kind,key]),entry=cache.get(id);
  return entry&&Date.now()<entry.until?entry.promise:remember(id,load());
 }
 async function query(kind,options,method,...args){
  if(!A?.[kind])await runQuery(cb=>A.plugin('AMap.'+kind,()=>cb(A[kind]?'complete':'error',true)));
  return runQuery(cb=>new A[kind](options)[method](...args,(status,result)=>{
   // Keep null exclusive to the SDK's explicit no_data callback.
   cb(status==='complete'&&(!result||typeof result!=='object')?'error':status,result);
  }));
 }
 function chosenCity(){const c=currentCity();if(!c)throw Error('请先选择城市。');return c}
 async function resolvePlace(p){
  if(text(p?.cityName)||!lookupCity)return p;
  const position=xy(p);if(!position)return p;
  try{
   const cityName=await cached('','cityAt',position.join(','),async()=>{
    const name=text(await lookupCity(position));
    if(!name)throw Error('未能识别所在城市。');
    return name;
   });
   return {...p,cityName};
  }catch{return p}
 }
 async function cityFor(p){return text((await resolvePlace(p))?.cityName)||chosenCity()}
 function input(v){
  if(v?.demo)throw Error('示例地点不能用于高德查询。');
  const p=xy(v);if(!p)throw Error('未获取到有效地图位置。');return p;
 }
 const coord=p=>A.LngLat?new A.LngLat(...p):p;
 const pages=(kind,options,method,args,read,current,request=query)=>pageItems(async n=>{
  if(n>100)return [];
  const r=await request(kind,{...options,pageIndex:n,pageSize:25},method,...args);
  if(r===null)return [];
  const values=read(r);
  if(!Array.isArray(values))throw Error('高德未返回可读取的搜索结果。');
  return values;
 },current);
 // Pagination normally coalesces records by ID. For directional lines an
 // absent or reused ID must not hide a conflicting platform or branch.
 function byLineName(c,name,load=cached){
  return load(c,'lineName',name,async()=>{
   const rows=await pages('LineSearch',{city:c,extensions:'all'},'search',[name],r=>Array.isArray(r.lineInfo)?r.lineInfo.map(l=>({
    id:JSON.stringify([l?.id,l?.name,l?.type,l?.start_stop,l?.end_stop,
     l?.via_stops?.map?.(s=>[s?.name,xy(s?.location)]),pathOf(l?.path)]),line:l
   })):null);
   return rows.map(r=>r.line).filter(Boolean);
  });
 }
 async function search(input,{city:preferredCity,limit=false}={}){
  const word=text(input);if(!word)return [];
  const scope=text(preferredCity)||chosenCity();
  const r=await query('PlaceSearch',{city:scope,citylimit:limit,pageSize:25,extensions:'all'},'search',word);
  if(r===null)return [];
  if(!Array.isArray(r.poiList?.pois))throw Error('高德未返回可读取的地点。');
  return r.poiList.pois.flatMap(p=>{
   const item=place(p);if(!item||limit&&item.cityName&&shortCity(item.cityName)!==shortCity(scope))return [];
   if(limit&&!item.cityName)item.cityName=scope;
   return [text(p.address)?{...item,address:text(p.address)}:item];
  });
 }
 async function near(anchor,radius,current=()=>true,onPartial=()=>{}){
  if(!Number.isInteger(radius)||radius<=0||radius>50000)throw Error('站点半径应为 1 至 50000 米。');
  const center=input(anchor);
  async function retryNearby(load){
   try{return await load()}
   catch(e){
    if(!/QPS_HAS_EXCEEDED_THE_LIMIT|ACCESS_TOO_FREQUENT/.test(e?.message))throw e;
    await new Promise(ok=>setTimeout(ok,1100));
    return current()?load():null;
   }
  }
  const request=(...params)=>retryNearby(()=>query(...params));
  const queryRadius=opts=>pages('PlaceSearch',{type:'150700|150500',extensions:'all',...opts},
   'searchNearBy',['',coord(center),radius],r=>r.poiList?.pois,current,request);
  const pois=await queryRadius({citylimit:false});
  let partial=false;
  if(lookupCities&&current()){
   let cities=[];
   try{cities=await retryNearby(()=>lookupCities(circleCityPoints(center,radius)))}catch{partial=true}
   if(!current())return [];
   const [centerCity,...sampledCities]=cities;
   const present=new Set(pois.map(p=>shortCity(p.cityName||p.cityname)).filter(Boolean));
   const known=new Set();
   if(centerCity&&pois.length&&(!present.size||present.has(shortCity(centerCity))))known.add(shortCity(centerCity));
   for(const name of [centerCity,...sampledCities]){
    const key=shortCity(name);if(!current())return [];
    if(!key||known.has(key))continue;
    known.add(key);
    try{pois.push(...await queryRadius({city:name,citylimit:true}))}catch{partial=true}
   }
  }
  if(!current())return [];
  if(partial)onPartial();
  const seen=new Set();
  return pois.flatMap(p=>{
   const item=place(p),mode=stationMode(p);if(!item||!mode)return [];
   const distance=apart(center,item.location);if(distance>radius)return [];
   const key=JSON.stringify([item.id||item.name,mode,item.location]);
   if(seen.has(key))return [];
   seen.add(key);
   return [{...item,name:stopName(item.name),mode,distance,address:text(p.address),buslines:stationLines(p)}];
  }).sort((a,b)=>a.distance-b.distance);
 }
 function lineMode(l,modeHint){
  if(l.mode==='metro'||l.mode==='bus')return l.mode;
  const rail=/地铁|轨道交通|轻轨|磁[浮悬]|SUBWAY|METRO/i,base=lineNumber(l.name);
  return (text(l.type)?rail.test(l.type):rail.test(base)||modeHint==='metro'&&/号线/.test(base))?'metro':'bus';
 }
 async function candidates(stop,{includePeers=false,known=[],onKnown,current=()=>true,retry=false,details=false}={}){
  input(stop);
  const s=place(stop);if(!s)throw Error('未获取到有效站点。');
  const modeHint=stop.mode||stationMode(stop)||(/[（(]地铁站[）)]$/.test(s.name)?'metro':'');
  const hintsFromStop=stationLines(stop),name=stopName(s.name);
  const candidatesById=new Map(hintsFromStop.map(l=>[String(l.id),l]));
  const result=new Map();
  let issue='',indexMatched=false;
  function include(l){
   if(!l?.id||!l.name||!Array.isArray(l.via_stops)||l.via_stops.length<2||result.has(String(l.id)))return;
   const stops=l.via_stops.map(p=>place(p)||(details&&text(p?.name)?{name:p.name,location:null}:null));
   if(stops.some(p=>!p))return;
   const mode=lineMode(l,modeHint);
   if(modeHint&&modeHint!==mode)return;
   result.set(String(l.id),{...l,mode,via_stops:stops,path:pathOf(l.path),
    start_stop:text(l.start_stop)||stops[0].name,end_stop:text(l.end_stop)||stops.at(-1).name});
  }
  for(const l of known)include(l);
  if(onKnown)onKnown(detailMatches(s,[...result.values()],modeHint,true));
  const cityName=(await resolvePlace(s)).cityName,c=cityName||chosenCity(),opts={city:c,extensions:'all'};
  const load=(scope,kind,key,fetch)=>retry?remember(JSON.stringify([scope,kind,key]),fetch()):cached(scope,kind,key,fetch);
  async function recover(load){
   if(!current())return null;
   try{return await load()}catch(e){issue ||= e?.message||'查询失败';return null}
  }
  function collect(rows,limit){
   for(const row of rows||[]){
    const pos=xy(row);
    if(stopName(row?.name)!==name||!pos||apart(s.location,pos)>limit)continue;
    for(const l of stationLines(row))if(!candidatesById.has(String(l.id)))candidatesById.set(String(l.id),l);
   }
  }
  if(!candidatesById.size||includePeers||details){
   const rows=await recover(()=>load(c,'station',name,()=>pages('StationSearch',{city:c},'search',[name],r=>r.stationInfo)));
   indexMatched=!!rows?.some(row=>stationLines(row).length&&stopName(row?.name)===name&&xy(row)&&apart(s.location,xy(row))<=350);
   collect(rows,350);
  }
  let nearby=[];
  if(details&&!indexMatched){
   const r=await recover(()=>query('PlaceSearch',{city:c,citylimit:true,type:'150700|150500',pageSize:25,extensions:'all'},'searchNearBy','',coord(s.location),150));
   const pois=r?.poiList?.pois;
   nearby=(Array.isArray(pois)?pois:[]).filter(p=>stationMode(p)&&(!modeHint||stationMode(p)===modeHint)&&
    stopName(p?.name)===name&&xy(p)&&apart(s.location,xy(p))<=150);
   collect(nearby,150);
  }
  for(const [key,{id}] of candidatesById){
   if(!current())break;
   if(result.has(key))continue;
   const r=await recover(()=>load(c,'line',id,()=>query('LineSearch',opts,'searchById',id)));
   const matches=Array.isArray(r?.lineInfo)?r.lineInfo.filter(l=>String(l.id)===key):[];
   if(!matches.length&&details)issue ||= '部分线路方向暂未查到。';
   for(const l of matches)include(l);
  }
  // PlaceSearch sometimes supplies route labels only in the POI address.
  const hints=[...lineHints({buslines:[...candidatesById.values()]}),...[stop,...nearby].flatMap(p=>[...lineHints({...p,buslines:stationLines(p)}),
   ...String(p.address||'').split(/[;；、|]/).map(x=>x.trim()).filter(x=>/^(?:地铁|轨道交通|轻轨)?[0-9A-Za-z一二三四五六七八九十]+号线(?:支线)?$|^(?:地铁|轨道交通|轻轨)[\u3400-\u9fffA-Za-z0-9]{1,18}线$/.test(x))])];
  const bases=[...result.values()].map(l=>lineNumber(l.name));
  if(includePeers)hints.push(...bases);
  for(const hint of new Set(hints))if(current()&&(details||includePeers||stop.feature!=='platform')&&bases.filter(n=>n===hint).length<2){
   const values=await recover(()=>byLineName(c,hint,load));
   // The station coordinate, route identity and mode must all match.
   const railAlias=v=>v.replace(/^(地铁|轨道交通|轻轨)/,'');
   for(const l of values||[])if(lineNumber(l.name)===hint||modeHint==='metro'&&railAlias(lineNumber(l.name))===railAlias(hint)){
    include(l);
    if(result.has(String(l.id)))remember(JSON.stringify([c,'line',l.id]),Promise.resolve({lineInfo:[l]}));
   }
  }
  if(!details&&issue&&!result.size)throw Error(issue);
  return {routes:[...result.values()],indexMatched,issue,modeHint,cityName};
 }
 function detailMatches(stop,routes,mode,physical){
  const exact=routes.flatMap(l=>{
   const i=directionStopIndex(stop,l);
   return i<0?[]:[{...l,boardIndex:i,boardable:i<l.via_stops.length-1}];
  });
  const nearby=(line,limit)=>{
   const i=directionStopIndex(stop,line,{allowOtherPlatform:true});
   return i>=0&&apart(stop.location,line.via_stops[i].location)<=limit?i:-1;
  };
  const others=routes.flatMap(l=>{
   if(exact.some(row=>row.id===l.id)||l.mode==='metro'&&exact.length&&!exact.some(row=>row.mode==='metro')||
    l.mode!=='metro'&&(physical||exact.length))return [];
   const i=nearby(l,l.mode==='metro'?350:200);
   return i<0?[]:[{...l,boardIndex:i,boardable:i<l.via_stops.length-1}];
  });
  const rail=others.filter(l=>l.mode==='metro');
  if(mode==='metro'||others.length===rail.length)return [...exact,...rail];
  if(rail.length)return exact;
  // An aggregate POI without a precise match may be used only when one actual platform is unambiguous.
  const positions=others.map(l=>l.via_stops[l.boardIndex].location);
  return positions.every(p=>apart(positions[0],p)<=1)?others:exact;
 }
 async function stationDetails(stop,options={}){
  const {routes,indexMatched,issue,modeHint,cityName}=await candidates(stop,{...options,details:true});
  const lines=detailMatches(place(stop),routes,modeHint,stop.physical||stop.feature==='platform');
  const reason=issue?'高德查询未完成 · '+issue:!indexMatched?'站台索引未返回可核对的线路。':!lines.length?'未找到与此站位匹配的线路。':'';
  return {lines,partial:!!reason,reason,cityName};
 }
 async function lines(stop){
  return (await candidates(stop)).routes.flatMap(l=>{
   const boardIndex=directionStopIndex(stop,l);
   return boardIndex<0?[]:[{...l,boardIndex,boardable:boardIndex<l.via_stops.length-1}];
  });
 }
 async function boardingLines(stop){
  const groups=groupRoutes((await candidates(stop,{includePeers:true})).routes);
  return groups.flatMap(({directions})=>{
   const exact=directions.filter(l=>directionStopIndex(stop,l)>=0);
   if(!exact.length)return [];
   return [...exact,...directions.filter(l=>!exact.includes(l))].map(l=>{
    // A confirmed opposite direction may have its same-name platform several blocks away.
    const boardIndex=directionStopIndex(stop,l,{allowOtherPlatform:true});
    const p=l.via_stops[boardIndex];
    const boardingStop=p?{...p,mode:l.mode,cityName:p.cityName||stop.cityName,physical:true}:null;
    return {...l,boardIndex,boardingStop,boardable:!!p&&boardIndex<l.via_stops.length-1};
   });
  });
 }
 async function metroStationLines(stop){
  const pos=input(stop),name=stopName(stop.name);
  return (await candidates(stop)).routes.filter(l=>l.mode==='metro'&&l.via_stops.some(p=>
   stopName(p.name)===name&&apart(pos,p.location)<=350));
 }
 async function platforms(stop,anchor,radius){
  const center=input(anchor),poi=input(stop),name=stopName(stop.name),groups=new Map();
  if(!Number.isInteger(radius)||radius<1||radius>50000)throw Error('站点半径应为 1 至 50000 米。');
  // A POI can represent a whole station or both sides of a road. Surface each
  // real position independently and let the user pick its direction.
  for(const l of (await candidates(stop)).routes)for(const [i,p] of l.via_stops.entries()){
   if(stopName(p.name)!==name||apart(poi,p.location)>(l.mode==='metro'?350:200))continue;
   const distance=apart(center,p.location);if(distance>radius)continue;
   const key=JSON.stringify([l.mode,...p.location]);
   const lineCity=p.cityName||stop.cityName;
   if(!groups.has(key))groups.set(key,{...p,...(lineCity?{cityName:lineCity}:{}),mode:l.mode,feature:'platform',distance,buslines:new Map(),toward:new Set()});
   const group=groups.get(key),boardable=i<l.via_stops.length-1;
   // A loop may return to its departure platform as its final stop.
   if(!group.buslines.get(l.id)?.boardable)group.buslines.set(l.id,{id:l.id,name:l.name,start_stop:l.start_stop,end_stop:l.end_stop,boardable});
   if(boardable)group.toward.add('往'+l.end_stop);
  }
  return [...groups.values()].filter(g=>g.toward.size).map(({toward,buslines,...row})=>({
   ...row,buslines:[...buslines.values()],directionLabel:[...toward].join(' / ')
  })).sort((a,b)=>a.distance-b.distance);
 }
 async function walk(from,to){
  const a=input(from),b=input(to);
  if(a[0]===b[0]&&a[1]===b[1])return {distance:0,path:[a],steps:[]};
  const r=await query('Walking',{},'search',coord(a),coord(b));
  if(r===null)throw Error('高德未找到可步行的路线。');
  const straight=apart(a,b);
  for(const route of r.routes||[]){
   const data=walkData(route,route.distance);
   const {distance,path}=data;
   if(distance===undefined||path.length<(distance===0?1:2))continue;
   if(distance+2>=straight)return data;
   const start=path[0],end=path.at(-1),before=apart(a,start),after=apart(end,b);
   // AMap can snap the endpoints to a nearby road and measure only the part on it.
   // Account for the short gaps in the distance without drawing new path segments.
   if(distance>0&&before<=10&&after<=10&&distance+2>=apart(start,end)){
    return {...data,distance:Math.max(straight,distance+before+after)};
   }
  }
  throw invalid();
 }
 async function plan(from,to,radius){
  const a=input(from),b=input(to);
  const [startCity,endCity]=await Promise.all([cityFor(from),cityFor(to)]);
  if(shortCity(startCity)!==shortCity(endCity))return {legs:[],crossCity:true};
  const r=await query('Transfer',{city:startCity,extensions:'all'},'search',coord(a),coord(b));
  if(r===null)return null;
  const plans=(Array.isArray(r.plans)?r.plans:[]).map(p=>itinerary(p,place(from,'起点'),place(to,'终点'))).filter(Boolean);
  if(!plans.length)throw invalid();
  if(!Number.isFinite(radius))return plans[0];
  return plans.find(p=>p.legs.every(l=>l.type!=='walk'||l.distance!==undefined&&l.distance<=radius))||plans[0];
 }
 async function historyDetail(ride,geometry){
  const c=await cityFor(ride.from),n=lineNumber(ride.name);
  const records=await byLineName(c,n);
  return matchHistoricRide(ride,records.map(l=>{
   const base=lineNumber(l.name),rail=/地铁|轨道交通|轻轨|磁[浮悬]|SUBWAY|METRO/i.test(l.type||base)||!l.type&&ride.mode==='metro'&&/号线/.test(base);
   return {...l,mode:rail?'metro':'bus',...(geometry?{
    via_stops:Array.isArray(l.via_stops)?l.via_stops.map(s=>({name:s?.name,location:xy(s?.location)})):[],
    path:pathOf(l.path)
   }:{})};
  }),geometry);
 }
 return {search,near,lines,boardingLines,stationDetails,metroStationLines,platforms,walk,plan,resolvePlace,historyStops:ride=>historyDetail(ride,false),historyRide:ride=>historyDetail(ride,true)};
}
