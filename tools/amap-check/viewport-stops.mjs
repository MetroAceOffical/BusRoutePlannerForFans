import {point} from './model.mjs';

const contains=([w,s,e,n],[x,y])=>x>=w&&x<=e&&y>=s&&y<=n;
const tileKey=(city,bounds)=>JSON.stringify([city,bounds]);
const sleep=ms=>new Promise(resolve=>setTimeout(resolve,ms));

function plan([w,s,e,n],zoom) {
  // At regional/world scales only show points already known for this city.
  if(zoom<8 || e-w>8 || n-s>6)return {tiles:[],sampled:true,pages:0,budget:0};
  const overview=zoom<14;
  const size=overview?Math.min(.1,.025*2**(13-Math.floor(zoom))):.0125;
  const x0=Math.floor(w/size),x1=Math.ceil(e/size)-1;
  const y0=Math.floor(s/size),y1=Math.ceil(n/size)-1;
  const sampled=overview||(x1-x0+1)*(y1-y0+1)>16;
  const cells=new Map();
  function cell(i,j) {
    const bounds=[i*size,j*size,(i+1)*size,(j+1)*size].map(v=>Number(v.toFixed(6)));
    cells.set(i+','+j,bounds);
  }
  if(sampled){
    // Take one cell near the middle of each ninth of the screen. This never
    // enumerates the grid of a huge or unusually wide map.
    for(let i=0;i<3;i++)for(let j=0;j<3;j++){
      cell(Math.floor((w+(i+.5)*(e-w)/3)/size),Math.floor((s+(j+.5)*(n-s)/3)/size));
    }
  }else{
    for(let i=x0;i<=x1;i++)for(let j=y0;j<=y1;j++)cell(i,j);
  }
  const distance=([x,y])=>Math.hypot((x+size/2-(w+e)/2)/(e-w),(y+size/2-(s+n)/2)/(n-s));
  const tiles=[...cells.values()].sort((a,b)=>distance(a)-distance(b));
  return {tiles,sampled,pages:overview?1:5,budget:overview?9:20};
}

function cooldown(error) {
  const code=String(error?.code||'')+' '+String(error?.message||error);
  if(/INVALID_USER|USERKEY|PRIVILEGE|DAILY|INVALID_PARAMS|SERVICE_NOT_(?:AVAILABLE|EXIST)|401|403/i.test(code))return 5*60_000;
  if(/LIMIT|QPS|TOO_FREQUENT|429/i.test(code))return 60_000;
  return 5_000;
}

/** fetchPage receives a 1-based page and rectangle in GCJ-02 coordinates.
 * rawCount can describe an SDK page before the adapter filtered non-bus POIs.
 * partial means these results may not cover every platform in the viewport.
 */
export function createViewportStops({fetchPage,onUpdate,debounceMs=240,minIntervalMs=280,
  pageSize=25,ttlMs=300_000,maxCacheTiles=160,now=Date.now}) {
  const cache=new Map();
  let current=null,timer=null,busy=false,destroyed=false,nextRequestAt=0;
  let blockedUntil=0,lastError=null;

  function expire(){
    for(const [key,value] of cache)if(value.expires<=now())cache.delete(key);
  }
  function touch(key,value){
    cache.delete(key);cache.set(key,value);
    while(cache.size>Math.max(1,maxCacheTiles))cache.delete(cache.keys().next().value);
  }
  function publish(v,loading,error=null){
    if(current!==v||destroyed)return;
    const all=new Map();
    for(const entry of cache.values())if(entry.city===v.city){
      for(const [key,p] of entry.points)if(contains(v.bounds,p.xy))all.set(key,p.item);
    }
    const partial=!!error||v.sampled||v.tiles.some(t=>!cache.get(t.key)?.complete);
    const state={city:v.city,items:[...all.values()],loading,partial,error};
    onUpdate(state);
    return state;
  }
  function finish(v,error=null){
    v.done=true;v.finishedAt=now();v.error=error;
    const state=publish(v,false,error);
    v.resolve(state);
  }
  function nextTile(v){
    if(v.requests>=v.budget)return null;
    // Give each tile a first page before using the budget on dense tiles.
    let choice=null,lowest=v.pages;
    for(const tile of v.tiles){
      const entry=cache.get(tile.key),page=entry?.page||0;
      if(!entry?.complete&&!entry?.stalled&&page<lowest){choice=tile;lowest=page}
    }
    return choice;
  }
  function storePage(v,tile,page,response){
    const {items,total,rawCount}=response;
    if(!Array.isArray(items))throw new Error('站点查询返回了无效数据');
    const entry=cache.get(tile.key)||{city:v.city,points:new Map()};
    const previous=entry.points.size;
    for(const item of items){
      const xy=point(item?.location);
      if(!xy)continue;
      // One provider ID can represent platforms on both sides of the road.
      const key=JSON.stringify([item.id||item.name||'',...xy]);
      entry.points.set(key,{xy,item});
    }
    const count=rawCount??items.length;
    const hasTotal=total!=null&&total!==''&&Number.isFinite(Number(total))&&Number(total)>=0;
    // Broken paging can repeat an entire page. Preserve those points and
    // report partial coverage instead of issuing identical queries.
    entry.stalled=page>1&&items.length>=pageSize&&previous===entry.points.size;
    entry.complete=!entry.stalled&&(hasTotal?page*pageSize>=Number(total):count<pageSize);
    entry.page=page;entry.expires=now()+ttlMs;
    touch(tile.key,entry);
  }
  async function pump(){
    if(busy||destroyed||!current?.ready||current.done)return;
    busy=true;
    const v=current;
    try{
      while(current===v&&!destroyed){
        const tile=nextTile(v);
        if(!tile){finish(v);break}
        if(now()<blockedUntil){finish(v,lastError);break}
        const delay=nextRequestAt-now();
        if(delay>0)await sleep(delay);
        if(current!==v||destroyed)break;
        const page=(cache.get(tile.key)?.page||0)+1;
        v.requests++;nextRequestAt=now()+minIntervalMs;
        const result=await fetchPage({city:v.city,bounds:tile.bounds.slice(),page});
        if(destroyed)break;
        // A superseded request can warm the cache but can never paint an old view.
        storePage(v,tile,page,result);
        if(current===v&&nextTile(v))publish(v,true);
      }
    }catch(cause){
      lastError=cause instanceof Error?cause:new Error(String(cause));
      blockedUntil=now()+cooldown(lastError);
      if(current===v&&!destroyed)finish(v,lastError);
    }finally{
      busy=false;
      if(current!==v)void pump();
    }
  }
  function cancel(){
    clearTimeout(timer);timer=null;
    current?.resolve();current=null;
  }
  function clear(){
    cancel();
    if(!destroyed)onUpdate({city:'',items:[],partial:false,loading:false,error:null});
  }
  function show(input,force=false){
    if(destroyed)return Promise.resolve();
    const city=String(input?.city??'').trim(),bounds=input?.bounds,zoom=Number(input?.zoom);
    if(!city||!Array.isArray(bounds)||bounds.length!==4||!bounds.every(Number.isFinite)||
      bounds[0]>=bounds[2]||bounds[1]>=bounds[3]||!Number.isFinite(zoom)){clear();return Promise.resolve()}
    const key=JSON.stringify([city,Math.floor(zoom),...bounds.map(n=>n.toFixed(6))]);
    if(!force&&key===current?.key&&(!current.done||current.error||now()-current.finishedAt<ttlMs))return current.promise;
    cancel();expire();
    const schedule=plan(bounds,zoom);
    const tiles=schedule.tiles.map(b=>({bounds:b,key:tileKey(city,b)}));
    for(const t of tiles){const entry=cache.get(t.key);if(entry)touch(t.key,entry)}
    const v=current={...schedule,city,bounds:bounds.slice(),zoom,key,tiles,requests:0};
    v.promise=new Promise(resolve=>{v.resolve=resolve});
    if(!nextTile(v))finish(v);
    else if(now()<blockedUntil)finish(v,lastError);
    else{
      publish(v,true);
      timer=setTimeout(()=>{if(current===v){v.ready=true;void pump()}},debounceMs);
    }
    return v.promise;
  }
  return {show,clear,retry:()=>current?show(current,true):Promise.resolve(),destroy(){
    cancel();destroyed=true;cache.clear();
  }};
}
