import {point} from './model.mjs';
import {runQuery} from './query.mjs';
import {createViewportStops} from './viewport-stops.mjs';
import {visibleStops,createPlatformLookup} from './platforms.mjs';
import {railLineBadge} from './metro-transfers.mjs';

function mapView(map,city){
 const b=map.getBounds?.(),sw=point(b?.getSouthWest?.()),ne=point(b?.getNorthEast?.());
 return sw&&ne&&city?{city,zoom:map.getZoom(),bounds:[...sw,...ne]}:null;
}
export function busPoi(p){
 if(!p||!p.name||!point(p.location))return false;
 if(p.typecode)return String(p.typecode).split(/[;|]/).some(c=>c.startsWith('1507'));
 return !p.type||String(p.type).includes('公交车站')||String(p.type).includes('公交站');
}
export function attachStopLayer(A,map,scene,{city,status,loadRail=()=>{},railStops=()=>[]}){
 let enabled=true,paused=false,gone=false,state=null;
 // The viewport and its directional lookups share the same user's quota.
 let nextRequest=0,queue=Promise.resolve();
 function manual(){nextRequest=Math.max(nextRequest,Date.now()+1250)}
 function background(start){
  const r=queue.then(async()=>{
   while(nextRequest>Date.now())await new Promise(ok=>setTimeout(ok,Math.max(1,nextRequest-Date.now())));
   if(gone||paused||!enabled)throw new Error('站点图层已暂停');
   nextRequest=Date.now()+1150;return start();
  });queue=r.catch(()=>{});return r;
 }
 const places=async({city,bounds:[w,s,e,n],page})=>{
  const service=new A.PlaceSearch({city,citylimit:true,type:'150700',pageSize:25,pageIndex:page});
  const polygon=new A.Polygon({path:[[w,s],[e,s],[e,n],[w,n]]});
  const r=await background(()=>runQuery(cb=>service.searchInBounds('',polygon,cb))),p=r?.poiList,rows=p?.pois||[];
  return {items:rows.filter(busPoi),rawCount:rows.length,total:p?.count==null?undefined:Number(p.count)};
 };
 function publish(){
  if(gone||paused||!enabled)return;
  const v=mapView(map,city());if(!v)return;
  const local=state?.city===v.city?state:null,features=visibleStops([...(local?.items||[]),...info.stations(v.city)],info.lines(v.city),v.bounds);
  const rail=railStops(v.bounds);
  scene.setAmbient([...features,...rail]);
  const hint=v.zoom<8?'只显示已加载的站点，请放大地图':v.zoom<16?'放大到街区可看站名和方向':'点击站点查看线路';
  const problem=local?.error?.message||'';
  const counts='公交 '+features.length+' 处 · 地铁 '+rail.length+' 处 · ';
  status(counts+(local?.error?(/QPS|FREQUENT|OVER_LIMIT/.test(problem)?'高德暂时限流，请稍后重试。':'公交站点查询未完成（'+problem+'），可点重试。'):
   (local?.loading?'正在载入…':local?.partial?'已显示部分 · '+hint:hint)),!!local?.error);
 }
 const info=createPlatformLookup({
  station:async(city,name)=>{const svc=new A.StationSearch({city,pageIndex:1,pageSize:25});
   return (await background(()=>runQuery(cb=>svc.search(name,cb))))?.stationInfo||[]},
  lookup:async(city,name)=>{const svc=new A.LineSearch({city,pageIndex:1,pageSize:25,extensions:'all'});
   return (await background(()=>runQuery(cb=>svc.search(name,cb))))?.lineInfo||[]},
  onChange:publish
 });
 const feed=createViewportStops({debounceMs:420,minIntervalMs:1150,fetchPage:places,onUpdate:s=>{
  if(gone||paused||!enabled||s.city!==city())return;
  state=s;publish();const v=mapView(map,city());
  if(v&&!s.loading&&!s.error&&v.zoom>=8)info.enrich({...v,items:s.items});
 }});
 function refresh(){if(gone||paused||!enabled)return;
  const v=mapView(map,city());if(v){if(v.zoom>=8)loadRail();feed.show(v)}
 }
 const update=()=>refresh();const stop=()=>{info.cancel();feed.clear()};
 for(const evt of ['complete','zoomend','moveend','resize'])map.on(evt,update);
 map.on('movestart',stop);map.on('zoomstart',stop);
 function clear(){state=null;info.cancel();feed.clear();scene.setAmbient([])}
 function setEnabled(v){enabled=v;clear();if(enabled&&!paused)refresh();else status('公交和地铁站点图层已关闭',false)}
 function setPaused(v){if(v===paused)return;paused=v;clear();if(!paused&&enabled)refresh()}
 function observe(c,ls){info.ingest(c,ls.filter(l=>!railLineBadge(l)));if(enabled&&!paused&&c===city())publish()}
 function retry(){if(enabled&&!paused)feed.retry()}
 function destroy(){gone=true;info.cancel();feed.destroy();for(const evt of ['complete','zoomend','moveend','resize'])map.off(evt,update);map.off('movestart',stop);map.off('zoomstart',stop)}
 return {manual,refresh,refreshRail:publish,setEnabled,setPaused,clear,observe,known:c=>info.lines(c),retry,destroy};
}
