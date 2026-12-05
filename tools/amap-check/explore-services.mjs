import {lineNumber,pageItems} from './model.mjs';
import {runQuery,stationLines} from './query.mjs';
import {lineHints} from './platforms.mjs';
import {matchHistoricRide,stopName} from './explore-history-stops.mjs';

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
 const location=xy(item),name=text(item?.name)||fallback;
 return location&&name?{id:String(item?.id??''),name,location}:null;
}
function apart(a,b){
 const rad=Math.PI/180, lat=(b[1]-a[1])*rad/2, lng=(b[0]-a[0])*rad/2;
 return 12742000*Math.asin(Math.min(1,Math.sqrt(Math.sin(lat)**2+Math.cos(a[1]*rad)*Math.cos(b[1]*rad)*Math.sin(lng)**2)));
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
export function createExploreServices(A,{city}){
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
 function input(v){
  if(v?.demo)throw Error('示例地点不能用于高德查询。');
  const p=xy(v);if(!p)throw Error('未获取到有效地图位置。');return p;
 }
 const coord=p=>A.LngLat?new A.LngLat(...p):p;
 const pages=(kind,options,method,args,read,current)=>pageItems(async n=>{
  if(n>100)return [];
  const r=await query(kind,{...options,pageIndex:n,pageSize:25},method,...args);
  if(r===null)return [];
  const values=read(r);
  if(!Array.isArray(values))throw Error('高德未返回可读取的搜索结果。');
  return values;
 },current);
 // Pagination normally coalesces records by ID. For directional lines an
 // absent or reused ID must not hide a conflicting platform or branch.
 function byLineName(c,name){
  return cached(c,'lineName',name,async()=>{
   const rows=await pages('LineSearch',{city:c,extensions:'all'},'search',[name],r=>Array.isArray(r.lineInfo)?r.lineInfo.map(l=>({
    id:JSON.stringify([l?.id,l?.name,l?.type,l?.start_stop,l?.end_stop,
     l?.via_stops?.map?.(s=>[s?.name,xy(s?.location)]),pathOf(l?.path)]),line:l
   })):null);
   return rows.map(r=>r.line).filter(Boolean);
  });
 }
 async function search(input){
  const word=text(input);if(!word)return [];
  const r=await query('PlaceSearch',{city:chosenCity(),citylimit:true,pageSize:25},'search',word);
  if(r===null)return [];
  if(!Array.isArray(r.poiList?.pois))throw Error('高德未返回可读取的地点。');
  return r.poiList.pois.flatMap(p=>{
   const item=place(p);if(!item)return [];
   return [text(p.address)?{...item,address:text(p.address)}:item];
  });
 }
 async function near(anchor,radius,current){
  if(!Number.isInteger(radius)||radius<=0||radius>50000)throw Error('站点半径应为 1 至 50000 米。');
  const center=input(anchor),opts={city:chosenCity(),citylimit:true,type:'150700|150500'};
  const pois=await pages('PlaceSearch',opts,'searchNearBy',['',coord(center),radius],r=>r.poiList?.pois,current);
  return pois.flatMap(p=>{
   const item=place(p),mode=stationMode(p);if(!item||!mode)return [];
   const distance=apart(center,item.location);if(distance>radius)return [];
   return [{...item,name:stopName(item.name),mode,distance,address:text(p.address),buslines:stationLines(p)}];
  }).sort((a,b)=>a.distance-b.distance);
 }
 async function candidates(stop){
  input(stop);
  const c=chosenCity(),s=place(stop);if(!s)throw Error('未获取到有效站点。');
  const name=stopName(s.name),opts={city:c,extensions:'all'};
  const known=stationLines(stop);
  if(!known.length){
   const rows=await cached(c,'station',name,()=>pages('StationSearch',{city:c},'search',[name],r=>r.stationInfo));
   // These are only lookup candidates. The directional record must still
   // actually stop at the selected physical position, even if IDs coincide.
   for(const row of rows)if(stopName(row?.name)===name&&xy(row)&&apart(s.location,xy(row))<=350)known.push(...stationLines(row));
  }
  const result=new Map();
  function include(l,fromName=false){
   if(!l?.id||!l.name||!Array.isArray(l.via_stops)||l.via_stops.length<2||result.has(l.id))return;
   const stops=l.via_stops.map(p=>place(p));
   if(stops.some(p=>!p))return;
   const base=lineNumber(l.name),railType=/地铁|轨道交通|轻轨|磁[浮悬]|SUBWAY|METRO/i;
   const rail=text(l.type)?railType.test(l.type):railType.test(base)||stop.mode==='metro'&&/号线/.test(base);
   const mode=rail?'metro':'bus';
   if(stop.mode&&stop.mode!==mode)return;
   if(fromName)remember(JSON.stringify([c,'line',l.id]),Promise.resolve({lineInfo:[l]}));
   result.set(l.id,{...l,mode,via_stops:stops,path:pathOf(l.path),
    start_stop:text(l.start_stop)||stops[0].name,end_stop:text(l.end_stop)||stops.at(-1).name});
  }
  const ids=new Set(known.map(l=>l.id));
  for(const id of ids){
   const r=await cached(c,'line',id,()=>query('LineSearch',opts,'searchById',id));
   for(const l of r?.lineInfo||[])if(String(l.id)===String(id))include(l);
  }
  // PlaceSearch sometimes supplies route labels only in the POI address.
  const hints=[...lineHints(stop),...lineHints({buslines:known}),...String(stop.address||'').split(/[;；、|]/).map(x=>x.trim())
   .filter(x=>/^(?:地铁|轨道交通|轻轨)?[0-9A-Za-z一二三四五六七八九十]+号线(?:支线)?$|^(?:地铁|轨道交通|轻轨)[\u3400-\u9fffA-Za-z0-9]{1,18}线$/.test(x))];
  const bases=[...result.values()].map(l=>lineNumber(l.name));
  for(const hint of new Set(hints))if(stop.feature!=='platform'&&bases.filter(n=>n===hint).length<2){
   const values=await byLineName(c,hint);
   // The station coordinate, route identity and mode must all match.
   const railAlias=v=>v.replace(/^(地铁|轨道交通|轻轨)/,'');
   for(const l of values)if(lineNumber(l.name)===hint||stop.mode==='metro'&&railAlias(lineNumber(l.name))===railAlias(hint))include(l,true);
  }
  return [...result.values()];
 }
 async function lines(stop){
  const pos=input(stop),name=stopName(stop.name);
  return (await candidates(stop)).flatMap(l=>{
   const boardIndex=l.via_stops.findIndex(p=>stopName(p.name)===name&&apart(pos,p.location)<=1);
   return boardIndex<0?[]:[{...l,boardIndex,boardable:boardIndex<l.via_stops.length-1}];
  });
 }
 async function metroStationLines(stop){
  const pos=input(stop),name=stopName(stop.name);
  return (await candidates(stop)).filter(l=>l.mode==='metro'&&l.via_stops.some(p=>
   stopName(p.name)===name&&apart(pos,p.location)<=350));
 }
 async function platforms(stop,anchor,radius){
  const center=input(anchor),poi=input(stop),name=stopName(stop.name),groups=new Map();
  if(!Number.isInteger(radius)||radius<1||radius>50000)throw Error('站点半径应为 1 至 50000 米。');
  // A POI can represent a whole station or both sides of a road. Surface each
  // real position independently and let the user pick its direction.
  for(const l of await candidates(stop))for(const [i,p] of l.via_stops.entries()){
   if(stopName(p.name)!==name||apart(poi,p.location)>(l.mode==='metro'?350:200))continue;
   const distance=apart(center,p.location);if(distance>radius)continue;
   const key=JSON.stringify([l.mode,...p.location]);
   if(!groups.has(key))groups.set(key,{...p,mode:l.mode,feature:'platform',distance,buslines:new Map(),toward:new Set()});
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
  for(const route of r.routes||[]){
   const data=walkData(route,route.distance);
   if(data.distance!==undefined&&data.path.length>=(data.distance===0?1:2))return data;
  }
  throw invalid();
 }
 async function plan(from,to,radius){
  const r=await query('Transfer',{city:chosenCity(),extensions:'all'},'search',coord(input(from)),coord(input(to)));
  if(r===null)return null;
  const plans=(Array.isArray(r.plans)?r.plans:[]).map(p=>itinerary(p,place(from,'起点'),place(to,'终点'))).filter(Boolean);
  if(!plans.length)throw invalid();
  if(!Number.isFinite(radius))return plans[0];
  return plans.find(p=>p.legs.every(l=>l.type!=='walk'||l.distance!==undefined&&l.distance<=radius))||plans[0];
 }
 async function historyDetail(ride,geometry){
  const c=chosenCity(),n=lineNumber(ride.name);
  const records=await byLineName(c,n);
  return matchHistoricRide(ride,records.map(l=>{
   const base=lineNumber(l.name),rail=/地铁|轨道交通|轻轨|磁[浮悬]|SUBWAY|METRO/i.test(l.type||base)||!l.type&&ride.mode==='metro'&&/号线/.test(base);
   return {...l,mode:rail?'metro':'bus',...(geometry?{
    via_stops:Array.isArray(l.via_stops)?l.via_stops.map(s=>({name:s?.name,location:xy(s?.location)})):[],
    path:pathOf(l.path)
   }:{})};
  }),geometry);
 }
 return {search,near,lines,metroStationLines,platforms,walk,plan,historyStops:ride=>historyDetail(ride,false),historyRide:ride=>historyDetail(ride,true)};
}
