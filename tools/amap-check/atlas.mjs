import {decorateMapControls,decorateAction} from './explore-icons.mjs';
import {createExplorer} from './explore.mjs';
import {createExploreServices} from './explore-services.mjs';
import {directionStopIndex,sameStopPosition} from './explore-stop.mjs';
import {createDemoServices,demoStop} from './explore-demo.mjs';
import {createExploreOverlay} from './explore-overlay.mjs';
import {exploreMap} from './explore-map.mjs';
import {createTrailLabels} from './explore-guides.mjs';
import {runQuery,stationLines,sdkUrl} from './query.mjs';
import {esc as E,lineNumber,point,coordinate,pageItems,cleanStation,samePlatform} from './model.mjs';
import {drawSampleRoads,sampleStation,sampleScene,sampleViewBox,P} from './sample.mjs';
import {liveScene,routeColor} from './scene.mjs';

import {groupRoutes,groupLineHits,relatedDirection} from './routes.mjs';
import {chooseDirection,createTrail} from './navigation.mjs';
import {renderPanel,fitSequence as fitGrid,toggleSequence} from './detail.mjs';
import {initFullscreen} from './fullscreen.mjs';
import {initSplitLayout} from './split-layout.mjs';
import {initCities,shortCity} from './city-picker.mjs';
import {locateDevice,cityAt,citiesAt,followDrag} from './my-location.mjs';
import {metroCatalog,metroStopIndex,railLineBadge} from './metro-transfers.mjs';
import {attachStopLayer} from './stop-layer.mjs';
import {platformDirections} from './platforms.mjs';
import {credentialStore,credentialOrigin,storageKey,validPair} from './credentials.mjs';

const $=id=>document.getElementById(id),panel=$('panel'),nearResults=$('nearResults'),dialog=$('access'),root=document.documentElement;
const labels={station:'站台',line:'线路',place:'地点',poi:'公交站',ambient:'站台位置'};
let A,map,scene,stopLayer,serial=0,screen='detail',station,lines=[],focus='',results=null,picking=false,center=null,pickRadius=200,placeRadius=500,areaMode='',areaName='',sampleZoom=1,manualMove=false,lastQuery='',pending=null;
const trail=createTrail(),directionCache=new Map();
let located=null,locatedIndex=-1,viewQuery='',viewKind='all',directionRequest=0,directionStatus='',sampleTarget='s',pickBase=0;
const city=()=>$('city').value.trim();
let locationRequest=0,devicePin=null;
const cityPicker=initCities(document,()=>changeCity());
function cancelLocation(){locationRequest++;$('myLocation').disabled=false;$('myLocation').removeAttribute('aria-busy')}
function removeDevicePin(){if(devicePin){map?.remove(devicePin);devicePin=null}}
function say(s){$('announce').textContent=s}
let lastNote='',feedbackTimer;
function note(s,feedback=false){
 lastNote=s;say(s);
 if(!feedback)return;
 const el=$('mapFeedback');clearTimeout(feedbackTimer);el.textContent=s;el.hidden=false;
 feedbackTimer=setTimeout(()=>{el.hidden=true},6500);
}
function mode(s){$('panelMode').textContent=s}
function pulse(el){el.classList.remove('arrive');void el.offsetWidth;el.classList.add('arrive')}
function liveCity(){return city()||'未选城市'}
function cancel(){cancelLocation();manualMove=false;directionRequest++;directionStatus='';return ++serial}
function errorText(e){return e?.message||'查询失败'}
const sysMotion=matchMedia('(prefers-reduced-motion:reduce)');
let reduce=false;
// The site's shared theme control also handles system and cross-tab changes.
new MutationObserver(()=>{
 if(!map)return;
 map.setMapStyle(root.dataset.theme==='dark'?'amap://styles/dark':'amap://styles/normal');
 if(explorer.active){explorer.repaint();return}if(screen==='detail'){renderDetail();drawRoutes()}
}).observe(root,{attributes:true,attributeFilter:['data-theme']});
function motion(){const off=reduce||sysMotion.matches;root.dataset.reduce=String(off);$('motion').textContent=off?'动效关':'动效开';$('motion').setAttribute('aria-pressed',String(!off));$('motion').disabled=sysMotion.matches}
motion();sysMotion.addEventListener('change',motion);$('motion').onclick=()=>{reduce=!reduce;motion()};

const groups=()=>groupRoutes(lines),activeLine=()=>lines.find(l=>l.id===focus);
function fitSequence(){fitGrid(panel)}
new ResizeObserver(fitSequence).observe(panel);
function canLocate(s){return map?!!point(s?.location):!!P[s?.id]}
let metro;
const transfers=(s,l)=>metro?.match(s,l)||(s?.metro?[{number:'2',color:'#C5003E',title:s.metro}]:[]);
function renderDetail(){
 metro?.ensure(lines);
 mode(station?.mode==='metro'?'地铁站详情':station?'站台详情':'线路详情');
 renderPanel(panel,{transfers,gs:groups(),station,lines,focus,live:!!map,city:liveCity(),located,locatedIndex,directionStatus,canLocate,color:(i,l)=>map?routeColor(i,l):'var(--r'+l.id+')'});
}
function drawRoutes(){
 const displayed=groups().map((g,i)=>({...chooseDirection(g,focus),colorIndex:i}));
 if(map)scene.detail(station,displayed,focus,located);else sampleScene(station,displayed,focus,located,sampleZoom);
}
function locateAt(i,save=true){
 const l=activeLine(),s=l?.via_stops?.[i];if(!s||!canLocate(s))return;
 if(save&&locatedIndex!==i)checkpoint();locatedIndex=i;located=s;manualMove=true;
 renderDetail();if(map)scene.locate(s);else{sampleTarget=s.id;sampleZoom=Math.max(1.8,sampleZoom);sampleView()}
 normalBubble(s);note('已定位第 '+(i+1)+' 站 · '+s.name+'。');
}
function clickMapStop(s){
 if(explorer.active){explorer.mapStop(map?{...s,location:point(s.location)}:demoStop(s.id));return}
 const i=activeLine()?.via_stops?.findIndex(x=>samePlatform(x,s))??-1;
 if(i>=0){locateAt(i);return}
 if(activeLine()&&canLocate(s)){normalBubble(s);return}
 checkpoint();if(map)resolveStop(s);else sample(s.id);
}
function highlight(id,switching=false){
 overlay.closeBubble();if(explorer.active){explorer.chooseLine(id);return}
 const l=lines.find(x=>x.id===id);if(!l?.ready)return;
 if(!switching)checkpoint();focus=!switching&&focus===id?'':id;directionRequest++;directionStatus='';located=null;locatedIndex=-1;manualMove=true;
 if(focus&&station?.mode==='metro'){
  locatedIndex=metroStopIndex(station,l);located=l.via_stops?.[locatedIndex]||null;
 }else if(focus&&map&&switching&&station){
  locatedIndex=directionStopIndex(station,l,{allowOtherPlatform:true});located=l.via_stops?.[locatedIndex]||null;
 }
 renderDetail();drawRoutes();
 if(map){if(located)scene.locate(located);else scene.fit(focus)}else{sampleZoom=1;sampleTarget=station.id;sampleView()}
 if(focus)ensureDirections(l);
 note(focus?lineNumber(l.name)+'。可切换行车方向，或点站名定位。':'已显示本站全部线路。');
}
async function ensureDirections(base){
 const g=groups().find(g=>g.directions.some(d=>d.id===base.id));if(!map||!g||g.directions.length>1)return;
 const ticket=serial,req=++directionRequest,key=JSON.stringify([city(),base.id]);
 directionStatus='正在核对其他方向…';renderDetail();
 try{
  let peers=directionCache.get(key);
  if(!peers){const candidates=await getPages('line',lineNumber(base.name),ticket);
   if(ticket!==serial||req!==directionRequest||focus!==base.id)return;
   const compatible=candidates.filter(l=>l.id&&l.id!==base.id&&relatedDirection(base,l));
   peers=(groupRoutes([base,...compatible]).find(g=>g.directions.includes(base))?.directions||[]).filter(d=>d!==base);directionCache.set(key,peers);if(directionCache.size>80)directionCache.delete(directionCache.keys().next().value);
  }
  if(ticket!==serial||req!==directionRequest||focus!==base.id)return;
  if(station?.mode==='metro')addMetroDirections(peers);
  else for(const l of peers)if(!lines.some(d=>d.id===l.id))lines.push({...l,ready:true,boardable:station?false:undefined});
  directionStatus='仅收录此方向';renderDetail();
 }catch{if(ticket===serial&&req===directionRequest){directionStatus='其他方向暂未查到';renderDetail()}}
}
function changeDirection(){
 const g=groups().find(g=>g.directions.some(l=>l.id===focus));if(!g||g.directions.length<2)return;
 const list=g.directions,i=list.findIndex(l=>l.id===focus),next=list[(i+1)%list.length];
 if(!next.ready){note(next.error?'该方向未载入，请重试该方向。':'正在读取该方向，请稍后再切换。');return}
 highlight(next.id,true);panel.querySelector('.direction')?.focus({preventScroll:true});
}
function sample(k='s'){if(center)cleanArea();$('expSampleChoices').replaceChildren();
 const s=sampleStation(k);station=s.station;lines=s.lines;focus='';located=null;locatedIndex=-1;sampleTarget=k;screen='detail';renderDetail();sampleView();note('示例地图 · 点击线路可切换方向、点站名定位。连接高德后即可探索真实城市。')}
function sampleClick(e){if(explorer.picking){const p=expMap.picked(e);if(p)explorer.mapPick(p);return}const el=e.target.closest('[data-station],[data-route]');if(!el)return;if(el.dataset.station)clickMapStop({id:el.dataset.station,name:P[el.dataset.station]?.[2]});else highlight(el.dataset.route)}
$('mapwrap').onclick=sampleClick;$('mapwrap').onkeydown=e=>{if(['Enter',' '].includes(e.key)){e.preventDefault();sampleClick(e)}};
function sampleView(){ $('map').setAttribute('viewBox',sampleViewBox(sampleTarget,sampleZoom).join(' '));drawRoutes() }
function zoom(by){manualMove=true;if(map){map.setZoom(Math.max(3,Math.min(20,Math.round(map.getZoom())+by)),true);return}
 if(explorer.active){expMap.zoom(by);overlay.paint();return}sampleZoom=Math.max(1,Math.min(3,sampleZoom+by*.5));sampleView();overlay.refresh()}
$('zoomIn').onclick=()=>zoom(1);$('zoomOut').onclick=()=>zoom(-1);$('resetZoom').onclick=()=>{if(explorer.active){explorer.fit();overlay.refresh();return}overlay.closeBubble();if(map){if(screen==='idle')map.setCity(city());else scene.fit(focus)}else{sampleZoom=1;sampleView()}};
function updateRadius(){
 scene?.setPicking(picking);
 const visible=picking||!!center;$('radiusForm').hidden=!visible;$('pick').setAttribute('aria-pressed',String(picking));$('liveMap').classList.toggle('is-picking',picking);
 nearResults.hidden=true;
 if(visible&&$('detailPanel').hidden)$('detailToggle').click();
 const value=areaMode==='place'?placeRadius:pickRadius;$('radius').value=value;document.querySelectorAll('[data-r]').forEach(b=>b.setAttribute('aria-pressed',String(+b.dataset.r===value)));
}
function syncNav(){if(explorer.active){$('navBack').disabled=false;$('navBack').setAttribute('aria-disabled','false');return}$('navBack').disabled=!trail.length;$('navBack').setAttribute('aria-disabled',String(!trail.length));$('navReset').disabled=false;$('navReset').setAttribute('aria-disabled','false')}
function checkpoint(camera){
 trail.push({cityName:city(),screen,station,lines:[...lines],focus,located,locatedIndex,results,picking,center,pickRadius,placeRadius,areaMode,areaName,pickBase,
  viewQuery,viewKind,lastQuery,sampleZoom,sampleTarget,scroll:panel.scrollTop,note:lastNote,camera:camera||(map?[map.getZoom(),point(map.getCenter())]:null)});
 syncNav();
}
function restore(s){
 const t=cancel();pending=null;scene?.clear();
 if(!map)$('expSampleChoices').replaceChildren();
 ({screen,station,lines,focus,located,locatedIndex,results,picking,center,pickRadius,placeRadius,areaMode,areaName,pickBase,viewQuery,viewKind,lastQuery,sampleZoom,sampleTarget}=s);
 $('q').value=viewQuery;$('kind').value=viewKind;$('kind').onchange();updateRadius();manualMove=true;
 if(screen==='idle')idle();
 else if(screen==='hits'&&results)showHits(results);
 else if(screen==='detail'){renderDetail();drawRoutes();if(!map)sampleView();
  else{if(located)scene.locate(located);const unfinished=lines.filter(l=>!l.ready&&!l.error);if(unfinished.length)loadDirections(t,unfinished);if(focus&&activeLine())ensureDirections(activeLine())}
 }
 if(map&&s.camera?.[1])map.setZoomAndCenter(s.camera[0],s.camera[1],true);
 panel.scrollTop=s.scroll;note(s.note);syncNav();
}
function back(){overlay.closeBubble();if(explorer.active){explorer.back();return}const s=trail.pop();if(s){
 if(map&&s.cityName!==city()){cityPicker.set('',s.cityName);$('mapTitle').textContent=city()+' · 漫游地图';stopLayer.clear();stopLayer.refresh()}
 restore(s)
}}
function reset(){
 overlay.closeBubble();if(explorer.active)explorer.exit();
 removeDevicePin();
 cancel();pending=null;trail.clear();pickBase=0;cleanArea();pickRadius=200;placeRadius=500;updateRadius();
 $('q').value=viewQuery=lastQuery='';$('kind').value=viewKind='all';$('kind').onchange();located=null;locatedIndex=-1;panel.scrollTop=0;
 if(map){idle();map.setCity(city()||'北京')}else{sampleZoom=1;sample();sampleView()}syncNav();
}
$('navBack').onclick=back;$('navReset').onclick=reset;
function cleanArea(){picking=false;center=null;areaMode='';areaName='';updateRadius()}
function idle(){
 screen='idle';located=null;locatedIndex=-1;station=null;lines=[];focus='';results=null;scene?.clear();mode('探索城市');
 panel.innerHTML='<div class="eyeline">CITY / '+E(liveCity())+'</div><h2>从哪里出发？</h2><p>点地图上的公交站或地铁站，查看经停线路。放大到街区可以看站名和开往方向，也可以搜索站台或地点。</p>';
 note('');
}
function loading(title,desc){screen='loading';mode('正在查询');panel.innerHTML='<div class="eyeline">TRANSIT / SEARCH</div><h2>'+E(title)+'</h2><p>'+E(desc)+'</p>';note(desc)}
function showHits(data,fit=true){screen='hits';located=null;locatedIndex=-1;panel.scrollTop=0;results=data;focus='';station=null;lines=[];mode(data.mode||'搜索结果');
 const rows='<div class="rows">'+data.hits.map((h,i)=>{const p=h.item;
  const tail=h.kind==='ambient'?(p.directionLabel||coordinate(p.location)):h.kind==='station'?([stationLines(p)[0]?.end_stop?'往'+stationLines(p)[0].end_stop:'',coordinate(p.location)].filter(Boolean).join(' · ')):h.kind==='line'?[p.start_stop,p.end_stop].filter(Boolean).join(' → '):h.kind==='poi'?Math.round(h.distance)+' 米':(p.address||coordinate(p.location));
  const label=p.mode==='metro'&&['poi','ambient','station'].includes(h.kind)?'地铁站':labels[h.kind];
  const subtitle=[h.kind==='poi'?p.cityName:'',label,h.directions?.length>1?h.directions.length+' 个方向':''].filter(Boolean).join(' · ');
  return '<button class="rowbtn" data-hit="'+i+'"><span class="keynum">'+String(i+1).padStart(2,'0')+'</span><span>'+E(h.kind==='line'?lineNumber(p.name):p.name)+'<br><span class="small">'+E(subtitle)+'</span></span><small>'+E(tail)+'</small></button>';
 }).join('')+'</div>';
 const nearby=Boolean(data.center||data.pinAtCenter);
 panel.innerHTML='<div class="eyeline">CITY / '+E(map?liveCity():'江城示例')+'</div><h2>'+E(data.title)+'</h2><p>'+E(data.desc)+'</p>'+
 (data.pinAtCenter?'<button class="btn" data-action="mapcenter">从地图中心开始</button>':'')+(nearby?'':rows);
 nearResults.innerHTML=nearby?rows:'';nearResults.hidden=!nearby||!data.hits.length;nearResults.scrollTop=0;
 if(fit&&map)scene.choices(data.hits,chooseHit,data.center,data.radius);
 else if(fit&&data.center)expMap.choices(data.hits.map(h=>h.item),stop=>chooseHit(data.hits.findIndex(h=>h.item===stop)),{location:data.center},data.radius);
 note(data.desc);pulse(panel);
}
function chooseHit(i){
 const h=results?.hits[i];if(!h)return;checkpoint();
 if(!map){sample(h.item.id);return}
 if(h.kind==='ambient'){openAmbient(h.item,false,false);return}
 if(h.kind==='station'){selectStation(h.item);return}
 if(h.kind==='line'){showLine(h.item,h.directions);return}
 if(h.kind==='place'){picking=false;near(h.item.location,'place',h.item.name);return}
 openNearbyStop(h.item);
}
async function openNearbyStop(stop){
 const ticket=cancel();
 const resolved=await services().resolvePlace(stop);if(ticket!==serial)return;
 if(resolved.cityName&&shortCity(resolved.cityName)!==shortCity(city())){
  cityPicker.set('',resolved.cityName);$('mapTitle').textContent=city()+' · 漫游地图';
  stopLayer?.clear();stopLayer?.refresh();
 }
 resolveStop(resolved);
}
async function getPages(kind,word,ticket){
 const c=city();return pageItems(async n=>{
  stopLayer?.manual();const opts={city:c,pageIndex:n,pageSize:25,citylimit:true};
  const svc=kind==='station'?new A.StationSearch(opts):kind==='line'?new A.LineSearch({...opts,extensions:'all'}):new A.PlaceSearch(opts);
  const r=await runQuery(cb=>svc.search(word,cb));
  return (kind==='station'?r?.stationInfo:kind==='line'?r?.lineInfo:r?.poiList?.pois)||[];
 },()=>serial===ticket);
}
function canSearch(action){if(map)return true;pending=action;openAccess();return false}
async function search(){
 if(explorer.active)return;overlay.closeBubble();
 if(!city()||!$('q').value.trim())return;
 if(!canSearch(search))return;
 const word=$('q').value.trim(),kind=$('kind').value;checkpoint();viewQuery=lastQuery=word;viewKind=kind;
 cleanArea();const ticket=cancel();scene.clear();loading(word,'正在 '+city()+' 查找…');
 const kinds=kind==='all'?['station','line','place']:[kind];
 const groups=await Promise.allSettled(kinds.map(k=>getPages(k,word,ticket)));
 if(ticket!==serial)return;const hits=[],errors=[];
 groups.forEach((r,i)=>{if(r.status==='fulfilled')r.value.forEach(item=>hits.push({kind:kinds[i],item}));else errors.push(labels[kinds[i]]+'查询'+errorText(r.reason))});
 const combined=groupLineHits(hits);const desc=[combined.length?'找到 '+combined.length+' 个候选，请按地图编号和方向选择。':'在'+liveCity()+'未找到可显示的候选。',errors.join('，')].filter(Boolean).join(' ');
 showHits({title:word,desc,hits:combined});
}
$('searchForm').onsubmit=e=>{e.preventDefault();search()};
$('kind').onchange=()=>{$('q').placeholder={all:'搜站台、线路或地点',station:'输入站台名称',line:'输入线路名称',place:'输入地点名称'}[$('kind').value]};
function changeCity(position=null){
 overlay.closeBubble();
 cancelLocation();removeDevicePin();if(!map||!city())return;
 if(explorer.active){
  $('mapTitle').textContent=city()+' · 漫游地图';map.setCity(city());explorer.cityChanged(city());return;
 }
 stopLayer?.clear();const repeat=!position&&lastQuery&&lastQuery===$('q').value.trim();
 cancel();trail.clear();syncNav();cleanArea();idle();viewQuery=lastQuery='';$('mapTitle').textContent=city()+' · 漫游地图';
 if(position){$('q').value='';map.setZoomAndCenter(16,position,true);stopLayer?.refresh()}
 else{map.setCity(city());if(repeat)search()}
}
function browseCity({province,city:name},before){
 if(name.replace(/市$/,'')===city().replace(/市$/,''))return;
 const wasPicking=picking;
 checkpoint(before);cancel();pending=null;overlay.closeBubble();stopLayer.clear();
 cityPicker.set(province,name);$('mapTitle').textContent=city()+' · 漫游地图';
 if($('q').value.trim()===lastQuery)$('q').value='';
 viewQuery=lastQuery='';cleanArea();idle();
 if(wasPicking)togglePick();
 stopLayer.refresh();note('地图中心已进入'+city()+'，搜索范围已更新。');
}
async function locateMe(){
 if(!canSearch(locateMe))return;
 const request=++locationRequest,active=()=>request===locationRequest;
 const b=$('myLocation');b.disabled=true;b.setAttribute('aria-busy','true');note('正在定位并确认所在城市…',true);
 try{
  const result=await locateDevice(A,navigator.geolocation,active);if(!active()||!result)return;
  cityPicker.set(result.province,result.city);changeCity(result.location);
  devicePin=new A.CircleMarker({center:result.location,radius:7,strokeColor:'#fff',strokeWeight:3,fillColor:'#1674bb',fillOpacity:1,zIndex:240,bubble:false});
  map.add(devicePin);note('已定位到'+result.city+'。蓝点为设备位置'+(Number.isFinite(result.accuracy)?'，精度约 '+Math.round(result.accuracy)+' 米':'')+'。',true);
 }catch(e){if(active())note('定位未完成。'+errorText(e),true)}
 finally{if(active())cancelLocation()}
}
$('myLocation').onclick=locateMe;
async function near(pos,source='pick',name=''){
 if(!point(pos)||(map&&!city()))return;
 const ticket=cancel();center=pos;areaMode=source;areaName=name;const radius=source==='place'?placeRadius:pickRadius;updateRadius();scene?.choices([],()=>{},pos,radius);
 const title=name?name+'附近':'附近的站台';loading(title,'正在查找 '+radius+' 米内的公交站和地铁站…');
 try{
  stopLayer?.manual();let partial=false;
  const stops=await services().near(map?pos:{location:pos,demo:true},radius,()=>ticket===serial,()=>{partial=true});if(ticket!==serial)return;
  const hits=stops.map(item=>({kind:'poi',item,distance:item.distance}));
  const summary=radius+' 米内'+(hits.length?'找到 '+hits.length+' 个站点，按距离排列。':'未找到公交站或地铁站，可调整半径。');
  showHits({title,mode:'周边站台',desc:summary+(partial?'部分城市的站点查询未完成。':''),hits,center:pos,radius,areaMode:source,areaName:name});
 }catch(e){if(ticket===serial)showHits({title,desc:'周边查询未完成 · '+errorText(e),hits:[],center:pos,radius,areaMode:source,areaName:name})}
}
function togglePick(){if(!canSearch(togglePick))return;if(picking){while(trail.length>pickBase+1)trail.pop();if(trail.length)back();else{cancel();cleanArea();idle()}return}
 pickBase=trail.length;checkpoint();cancel();picking=true;areaMode='pick';center=null;updateRadius();showHits({title:'选一点，找站台',mode:'选点找站',desc:'点击地图空白处，查询所选半径内的公交站和地铁站。',hits:[],pinAtCenter:true})}
$('pick').onclick=togglePick;
function radius(v){if(!Number.isInteger(v)||v<1||v>50000)return;if(areaMode==='place')placeRadius=v;else pickRadius=v;updateRadius();if(center)near(center,areaMode,areaName)}
$('radiusForm').onsubmit=e=>{e.preventDefault();radius(+$('radius').value)};document.querySelectorAll('[data-r]').forEach(b=>b.onclick=()=>radius(+b.dataset.r));
decorateAction($('applyRadius'),'check','应用自定义半径',true);
async function resolveStop(s){
 if(point(s.location)){
  const known=platformDirections(s,[...lines,...(stopLayer?.known(s.cityName||city())||[])]);
  if(s.mode==='metro'||known.length&&known.every(railLineBadge)){selectMetroStation(s,known);return}
  selectPhysical(s,known);return;
 }
 const ticket=cancel();cleanArea();scene.clear();loading(s.name,'正在核对具体站台与行车方向…');
 try{const rows=await getPages('station',cleanStation(s.name),ticket);if(ticket!==serial)return;
  const matched=rows.filter(r=>cleanStation(r.name)===cleanStation(s.name));
  if(matched.length===1){selectStation(matched[0]);return}
  showHits({title:s.name,desc:rows.length?'请对照位置和方向选择具体站台。':'高德没有返回与此位置可核对的公交站台。',hits:rows.map(item=>({kind:'station',item}))});
 }catch(e){if(ticket===serial)showHits({title:s.name,desc:'站台查询未完成 · '+errorText(e),hits:[]})}
}
// Keep a clicked platform anchored to its returned coordinate, even when the
// provider reuses one POI/station ID for both directions across the street.
function openAmbient(s,_pickMode=false,save=true){
 if(explorer.active){explorer.mapStop({...s,location:point(s.location)});return}overlay.closeBubble();
 if(s.mode==='metro'&&!s.coincident?.length&&activeLine()){clickMapStop(s);return}
 if(save)checkpoint();
 if(s.coincident?.length){cancel();cleanArea();showHits({title:cleanStation(s.name),mode:'同址站台',desc:'这些站点共用同一坐标，请选择站台。',hits:s.coincident.map(item=>({kind:'ambient',item}))});return}
 if(s.mode==='metro'){selectMetroStation(s);return}
 if(s.feature==='platform'){selectPhysical(s);return}
 resolveStop(s);
}
async function selectPhysical(s,confirmed,{retry=false,physical=true}={}){
 const api=services(),c=s.cityName||s.cityname||city();
 const known=confirmed||platformDirections(s,stopLayer?.known(c)||[]);
 const selected=retry?focus:'',t=detailStart(),current=()=>t===serial;
 if(physical&&known.length)manualMove=true;
 station={...s,cityName:s.cityName||s.cityname,physical,lookupPhysical:s.physical===true,incomplete:false,lookupPending:true,lookupIssue:'',side:coordinate(s.location)+(s.directionLabel?' · '+s.directionLabel:'')};
 lines=[];stopLayer?.manual();
 const apply=found=>{
  const byId=new Map(lines.map(l=>[String(l.id),l]));
  for(const l of found)byId.set(String(l.id),{...l,ready:true});
  lines=[...byId.values()];if(lines.some(l=>l.id===selected))focus=selected;
  renderDetail();drawRoutes();
 };
 try{
  note('正在核对 '+s.name+' 的经停方向…');
  const result=await api.stationDetails(s,{known,current,retry,onKnown:found=>{if(current())apply(found)}});
  if(!current())return;
  station.cityName=result.cityName||station.cityName;
  station.lookupPending=false;station.incomplete=result.partial;station.lookupIssue=result.reason;
  apply(result.lines);
  const actualCity=station.cityName||c;
  if(shortCity(actualCity)===shortCity(city()))lines.forEach(remember);
  stopLayer?.observe(actualCity,lines);
  if(!manualMove)scene.fit(focus);
  if(!focus&&!located)note(lines.length?'按实际站位核对了 '+lines.length+' 个线路方向。':result.reason,!!result.reason);
 }catch(e){if(current()){
  station.lookupPending=false;station.incomplete=true;station.lookupIssue='站台详情未载入 · '+errorText(e);
  renderDetail();note(station.lookupIssue,true);
 }}
}
const cache=new Map();
function remember(line){cache.set(city()+'/'+line.id,line);if(cache.size>100)cache.delete(cache.keys().next().value)}
function cached(row){const saved=cache.get(city()+'/'+row.id);return saved?{...row,...saved,ready:true}:{...row,ready:false}}
function detailStart(){located=null;locatedIndex=-1;panel.scrollTop=0;const t=cancel();cleanArea();screen='detail';focus='';scene.clear();return t}
async function loadLine(row,t){
 try{
  stopLayer?.manual();const svc=new A.LineSearch({city:city(),extensions:'all'}),r=await runQuery(cb=>svc.searchById(row.id,cb));if(t!==serial)return;
  const found=r?.lineInfo?.find(l=>String(l.id)===String(row.id));if(!found)throw new Error('高德未返回该方向');
  Object.assign(row,found,{ready:true,error:''});remember(row);
 }catch(e){if(t===serial)row.error=errorText(e)}
}
let drawTimer;
function redraw(t,done=false){
 if(t!==serial)return;
 const draw=()=>{if(t!==serial)return;renderDetail();drawRoutes();if(done&&!manualMove)scene.fit(focus)};
 if(done){clearTimeout(drawTimer);draw()}else if(!drawTimer){drawTimer=setTimeout(()=>{drawTimer=null;draw()},220)}
 if(done)drawTimer=null;
}
async function loadDirections(t,target){
 let index=0,limitError='';
 async function worker(){while(t===serial&&index<target.length&&!limitError){
  const row=target[index++];await loadLine(row,t);if(t!==serial)return;
  if(/LIMIT|FREQUENT|PRIVILEGES|INVALID_USER/.test(row.error||''))limitError=row.error;
  redraw(t);if(index<target.length&&!limitError)await new Promise(r=>setTimeout(r,260));
 }}
 await Promise.all([worker(),worker()]);if(t!==serial)return;
 if(limitError)for(const l of target.slice(index))l.error='已暂停 · '+limitError;
 redraw(t,true);const count=lines.filter(l=>l.ready).length;
 if(t===serial&&map&&lines.some(l=>l.ready))stopLayer?.observe(city(),lines.filter(l=>l.ready));
 if(!located)note('已载入 '+count+' / '+lines.length+' 个方向。'+(count?'点击彩色线路或卡片查看完整站序。':'可在面板中查看数据状态。'));
}
function selectStation(s){
 if(map&&point(s.location)){
  if(s.mode==='metro'||/[（(]地铁站[）)]$/.test(s.name)||String(s.typecode??s.typeCode)==='150500'){
   selectMetroStation({...s,mode:'metro'});return;
  }
  const known=stationLines(s).map(cached).filter(l=>l.ready);
  selectPhysical(s,known,{physical:false});return;
 }
 const t=detailStart();station=s;lines=stationLines(s).map(cached);renderDetail();drawRoutes();
 note('正在展开 '+(s.name||'本站')+' 的经停线路…');loadDirections(t,lines.filter(l=>!l.ready));
}
function addMetroDirections(directions){
 const before=lines.length;
 for(const line of directions){
  if(!railLineBadge(line)||!line.id||lines.some(l=>l.id===line.id))continue;
  const boardIndex=metroStopIndex(station,line);
  if(boardIndex>=0)lines.push({...line,ready:true,boardIndex,boardable:boardIndex<line.via_stops.length-1});
 }
 return lines.length>before;
}
async function selectMetroStation(s,confirmed=[]){
 metro.ensure(confirmed);
 return selectPhysical({...s,mode:'metro'},[...confirmed,...metro.linesAt(s)],{physical:false});
}
function showLine(l,directions=[l],stopIndex){
 const t=detailStart();station=null;lines=directions.map(d=>d.path?.length||d.via_stops?.length?{...d,ready:true}:cached(d));focus=l.id;
 const stop=l.via_stops?.[stopIndex];
 if(canLocate(stop)){located=stop;locatedIndex=stopIndex;manualMove=true}
 renderDetail();drawRoutes();
 if(located){
  scene.locate(located);
  const row=panel.querySelector('[data-stop-index="'+locatedIndex+'"]');
  row?.scrollIntoView({block:'nearest'});row?.focus({preventScroll:true});
  normalBubble(located);
  note('已定位 · '+lineNumber(l.name)+' · '+located.name,true);
 }
 loadDirections(t,lines.filter(x=>!x.ready)).then(()=>{if(t===serial&&focus===l.id)ensureDirections(l)});
}
function jumpMetro({metroLine,metroStop}){
 const target=metro?.target(metroLine,Number(metroStop));
 if(!target){note('地铁站位暂不可用，请重新打开线路。',true);return}
 const {line,index}=target;
 if(explorer.active){explorer.previewTransfer(line,index);return}
 overlay.closeBubble();checkpoint();
 if($('detailPanel').hidden)$('detailToggle').click();
 showLine(line,[line],index);
}
panel.onclick=nearResults.onclick=e=>{
 const b=e.target.closest('button');if(!b)return;
 if(b.dataset.metroLine!==undefined){jumpMetro(b.dataset);return}
 if(b.dataset.line!==undefined){const g=groups()[+b.dataset.line];if(g)highlight(chooseDirection(g,focus).id);return}
 if(b.dataset.stopIndex!==undefined){locateAt(+b.dataset.stopIndex);return}
 if(b.dataset.hit!==undefined){chooseHit(+b.dataset.hit);return}
 if(b.dataset.retry!==undefined){const l=lines[+b.dataset.retry];if(!l?.error)return;l.error='';renderDetail();loadDirections(serial,[l]);return}
 switch(b.dataset.action){
 case 'direction':changeDirection();break;
 case 'allPositions':if(station){checkpoint();resolveStop({name:station.name})}break;
 case 'retryStation':if(station?.lookupIssue)selectPhysical({...station,physical:station.lookupPhysical},lines,{retry:true,physical:station.physical});break;
 case 'sequenceLayout':toggleSequence(panel);break;
 case 'access':openAccess();break;
 case 'mapcenter':checkpoint();near(map.getCenter());break;
 }
};
const allowCredentials=window.top===window.self&&credentialOrigin(location.origin);
const vault=credentialStore(()=>window.localStorage);
let busy=false,connected=false,remembered=false;
function accessActions(){
 $('retrySaved').hidden=!remembered||busy||connected;
 $('forget').hidden=!remembered;
 $('clear').hidden=!connected||remembered;
}
function forgetSaved(){
 if(!vault.forget()){$('accessStatus').textContent='浏览器未允许删除本地资料。可在浏览器的网站数据设置中清除此地址的数据。';return}
 remembered=false;empty();delete window._AMapSecurityConfig;location.reload();
}
$('forget').onclick=forgetSaved;
$('retrySaved').onclick=()=>{const p=vault.read();if(p)connectWith(p,true,true);else{remembered=false;accessActions();$('accessStatus').textContent='本地没有可用的凭据，请重新输入。'}};
addEventListener('storage',e=>{
 if(!allowCredentials||(e.key!==storageKey&&e.key!==null))return;
 const had=remembered;remembered=!!vault.read();
 if(had&&!remembered){if(connected||busy){empty();delete window._AMapSecurityConfig;location.reload();return}}
 accessActions();
});
function openAccess(){if(!dialog.open)dialog.showModal();if(!allowCredentials){$('connect').hidden=true;$('accessStatus').textContent='请在 MetroAce 的 HTTPS 正式网站或本机独立页面中连接高德。'}}
$('settings').onclick=()=>{pending=null;openAccess()};
$('closeAccess').onclick=()=>{pending=null;dialog.close()};dialog.oncancel=()=>{pending=null};
function empty(){$('key').value='';$('security').value=''}
dialog.onclose=empty;empty();
addEventListener('pagehide',()=>{empty();delete window._AMapSecurityConfig});
addEventListener('pageshow',e=>{if(e.persisted)location.reload()});
$('clear').onclick=()=>{empty();delete window._AMapSecurityConfig;location.reload()};
function startMap(pair,remember,automatic){
 const reopenExplore=explorer.active;if(reopenExplore)explorer.exit();overlay.closeBubble();
 A=window.AMap;if(!A?.Map||!A.StationSearch||!A.LineSearch||!A.PlaceSearch)throw new Error();
 $('mapwrap').hidden=true;$('liveMap').hidden=false;
 map=new A.Map('liveMap',{zoom:12,center:[116.43,39.94],resizeEnable:true,isHotspot:true,mapStyle:root.dataset.theme==='dark'?'amap://styles/dark':'amap://styles/normal'});
 metro=metroCatalog(A,city,failed=>{
  scene.refreshTransfers();
  stopLayer?.refreshRail();
  if(explorer.active)explorer.refreshTransfers();
  else if(screen==='detail'){
   const added=station?.mode==='metro'&&addMetroDirections(metro.linesAt(station));
   renderDetail();if(added)drawRoutes();
  }
  if(failed)note('地铁站点和换乘信息未加载完整，可稍后重试。',true);
 });
 scene=liveScene(A,map,{transfers,onTransfer:jumpMetro,onRoute:highlight,onStop:clickMapStop,onAmbient:openAmbient});
 stopLayer=attachStopLayer(A,map,scene,{city,loadRail:metro.ensure,railStops:metro.stations,
  status:(message,error)=>{$('stopMessage').textContent=message;$('stopRetry').hidden=!error}});
 ambientToggle.hidden=$('stopStatus').hidden=false;
 if(ambientToggle.getAttribute('aria-pressed')==='false')stopLayer.setEnabled(false);
 followDrag(map,{lookup:(p,current)=>cityAt(A,p,current),apply:browseCity,
  token:()=>explorer.active||$('cityPicker').open||$('myLocation').disabled?null:serial+'/'+locationRequest,
  failed:()=>note('暂时无法识别地图中心的城市，仍在'+city()+'搜索。',true)});
 map.on('zoomend',()=>$('liveMap').classList.toggle('nearzoom',map.getZoom()>=15));
 for(const event of ['zoomchange','zoomend'])map.on(event,expMap.resizeTrail);
 map.on('dragstart',()=>{manualMove=true;cancelLocation()});$('liveMap').addEventListener('wheel',()=>{manualMove=true;cancelLocation()},{passive:true});
 for(const event of ['mapmove','zoomchange','zoomend','moveend','resize'])map.on(event,()=>overlay.refresh());
 map.on('click',ev=>{if(explorer.active){if(explorer.picking)explorer.mapPick({name:'地图选点',location:point(ev.lnglat)});return}overlay.closeBubble();if(picking){checkpoint();near(ev.lnglat)}});
 map.on('hotspotclick',ev=>{if(explorer.active){if(explorer.picking&&ev.name)explorer.mapPick({id:ev.id,name:ev.name,location:point(ev.lnglat)});return}if(!picking&&ev.name){
  const mode=String(ev.typecode??ev.typeCode)==='150500'||/[(（]地铁站[)）]$/.test(ev.name)?'metro':undefined;
  clickMapStop({id:ev.id,name:ev.name,location:ev.lnglat,mode});
 }});
 if(city()&&!['北京','北京市'].includes(city()))map.setCity(city());
 connected=true;busy=false;$('settings').textContent='连接设置';$('edition').textContent='高德地图 · 已连接';$('mapTitle').textContent=liveCity()+' · 漫游地图';$('source').textContent='地图及公交数据 © 高德地图';
 $('accessTitle').textContent='高德地图已连接';$('connect').hidden=true;
 const saved=automatic?true:remember?vault.save(pair):false;
 if(!remember&&remembered&&!vault.forget()){$('accessStatus').textContent='当前使用临时连接。旧凭据未能删除，请打开浏览器的网站数据设置。';}
 else{$('accessStatus').textContent=saved?'凭据已保存在此浏览器，下次打开此地址将自动连接。':remember?'已连接。浏览器未允许保存凭据，本次仍可使用。':'仅本次使用。刷新或关闭标签页后需要重新输入凭据。'}
 remembered=saved||(!remember&&!!vault.read());accessActions();
 trail.clear();syncNav();cleanArea();idle();stopLayer.setPaused(document.hidden||$('mapPage').hidden);stopLayer.refresh();if(remember&&!saved)note('高德已连接，但浏览器未允许保存凭据。',true);if(dialog.open)dialog.close();const next=pending;pending=null;if(next)next();else if(reopenExplore)explorer.open();
}
$('connect').onsubmit=e=>{e.preventDefault();connectWith({key:$('key').value.trim(),code:$('security').value.trim()},$('remember').checked,false)};
function connectWith(pair,remember,automatic){
 if(!allowCredentials||busy||connected)return;
 if(!validPair(pair)){$('accessStatus').textContent='请核对两项凭据，均应为 32 位十六进制字符。';return}
 const {key,code}=pair;
 empty();busy=true;accessActions();$('load').disabled=true;$('accessStatus').textContent=automatic?'正在使用此浏览器已保存的凭据连接高德…':'正在加载高德地图与公交查询插件…';
 if(automatic){$('settings').textContent='正在连接';note('正在使用此浏览器已保存的凭据连接高德…')}
 window._AMapSecurityConfig={securityJsCode:code};let ended=false;
 const script=document.createElement('script');
 const done=()=>{ended=true;clearTimeout(timer);delete window.metroAceMapReady;script.remove()};
 const stop=()=>{if(ended)return;done();busy=false;stopLayer?.destroy();stopLayer=null;ambientToggle.hidden=$('stopStatus').hidden=true;map?.destroy?.();map=null;scene=null;delete window._AMapSecurityConfig;$('liveMap').hidden=true;$('mapwrap').hidden=false;$('load').disabled=false;
  $('accessStatus').textContent='未能加载高德。请检查网络、Key 平台及域名白名单后重试。';$('settings').textContent='连接高德';accessActions();note(automatic?'自动连接未完成。打开“连接高德”可重试或忘记保存的凭据。':'高德连接未完成。可在“连接高德”中重试。',true)};
 const timer=setTimeout(stop,24000);
 window.metroAceMapReady=()=>{if(ended)return;try{startMap(pair,remember,automatic);done()}catch{stop()}};
 script.async=true;script.src=sdkUrl(key);script.onerror=stop;document.head.append(script);
};

const expMap=exploreMap(()=>({A,map,scene})),guides=createTrailLabels($('mapStage'),expMap.project,{
 showStations:expMap.showRideStops,onStation:(leg,index)=>explorer.locateRideStop(leg,index)
 }),
 overlay=createExploreOverlay({stage:$('mapStage'),project:expMap.project,decorateAction,paintGuides:guides.paint,hasGuides:()=>guides.active});
const labelPrefKey='metroace.bus-atlas.trail-labels',labelVisibility={lines:true,transfers:true};
try{
 const preferences=JSON.parse(localStorage.getItem(labelPrefKey));
 for(const key of Object.keys(labelVisibility))if(typeof preferences?.[key]==='boolean')labelVisibility[key]=preferences[key];
}catch{}
guides.setVisibility(labelVisibility);
const labelButtons=[...document.querySelectorAll('[data-trail-label]')];
for(const button of labelButtons){
 const key=button.dataset.trailLabel;
 decorateAction(button,key==='lines'?'lineLabels':'transferLabels',key==='lines'?'显示线路信息':'显示换乘信息',true);
 button.setAttribute('aria-pressed',String(labelVisibility[key]));
 button.onclick=()=>{
  labelVisibility[key]=!labelVisibility[key];button.setAttribute('aria-pressed',String(labelVisibility[key]));
  if(guides.setVisibility(labelVisibility))overlay.paint();
  try{localStorage.setItem(labelPrefKey,JSON.stringify(labelVisibility))}catch{}
 };
}
let returnView=null;
function browseSnapshot(){
 if(screen==='loading')return null;
 checkpoint();return trail.pop();
}
function explorationChrome(on){
 if(!on)$('journeyHistoryToggle').setAttribute('aria-pressed','false');
 const btn=$('exploreToggle');btn.setAttribute('aria-pressed',String(on));btn.title=btn.querySelector('span').textContent=on?'退出探索':'探索路径';
 $('mapPage').classList.toggle('is-exploring',on);$('panel').hidden=on;$('explorePanel').hidden=!on;
 labelButtons.forEach(b=>{b.hidden=!on});
 $('panelIndex').textContent=on?'JOURNEY LOG':'STATION INDEX';$('myLocation').hidden=on;
 ambientToggle.hidden=$('stopStatus').hidden=on||!map;
 if(on&&$('detailPanel').hidden)$('detailToggle').click();
 stopLayer?.setPaused(on||document.hidden||$('mapPage').hidden);if(on)mode('探索路径');
}
const services=()=>map?createExploreServices(A,{city,
 lookupCity:async p=>(await cityAt(A,p))?.city,lookupCities:points=>citiesAt(A,points)
}):createDemoServices();
const explorer=createExplorer({
 host:$('explorePanel'),overlay,note,syncNav,transfers,jumpMetro,
 exportMapOptions:()=>({...labelVisibility,mapApi:map?A:null,mapStyle:root.dataset.theme==='dark'?'amap://styles/dark':'amap://styles/normal'}),
 focusStop:expMap.focusStop,stationBubble,
 cameraState:expMap.cameraState,restoreCamera:c=>{expMap.restoreCamera(c);overlay.paint()},
 historyChrome:open=>{$('journeyHistoryToggle').setAttribute('aria-pressed',String(open));mode(open?'历史记录':'探索路径')},
 historyFocus:()=>$('journeyHistoryToggle').focus({preventScroll:true}),fitJourney:()=>{const fit=expMap.fitJourney();if(fit)overlay.paint();return fit},demo:()=>!map,city,example:demoStop,color:routeColor,
 pickStyle:on=>$('mapPage').classList.toggle('exp-pick',on),choices:expMap.choices,
 focusCity:name=>{if(name&&map)map.setCity(name)},
 lines:(stop,ls,...rest)=>{
  if(!stop.cityName||shortCity(stop.cityName)===shortCity(city()))metro?.ensure(ls);
  expMap.lines(stop,ls,...rest);
 },
 trail:(legs,ends)=>{if(legs?.some(l=>l.type==='ride'))metro?.ensure();expMap.trail(legs,ends);if(guides.set(legs))overlay.paint();else overlay.refresh()},center:p=>{expMap.center(p);overlay.refresh()},
 enter(){overlay.closeBubble();returnView=browseSnapshot();cancel();cleanArea();explorationChrome(true);expMap.choices([],()=>{});return services()},
 leave(){$('mapPage').classList.remove('exp-pick');explorationChrome(false);guides.set([]);expMap.clear();scene?.clear();if(returnView)restore(returnView);else if(map)idle();else sample();returnView=null;syncNav()},
 access:openAccess,
 async device(active){
  const r=await locateDevice(A,navigator.geolocation,active);if(!r||!active())return;
  return {name:'我的位置',location:r.location,cityName:r.city};
 }
});
function normalBubble(s){
 const line=activeLine(),known=line&&directionStopIndex(s,line)>=0;
 const mode=s.mode||(known?(railLineBadge(line)?'metro':'bus'):undefined);
 const stop=map?{...s,mode,location:point(s.location)}:demoStop(s.id);
 if(stop?.location)stationBubble(stop);
}
function stationBubble(stop){
 function browse(action){
  overlay.closeBubble();if(explorer.active)explorer.exit();checkpoint();action();
 }
 const actions=[
  {label:'到这里去',icon:'destination',onClick:async e=>{
   const trigger=e.currentTarget,target=map?await services().resolvePlace(stop):stop;
   if(trigger.isConnected)explorer.open(target,true);
  }},
  {label:'查看详情',icon:'info',onClick:()=>browse(()=>{
   if(map){resolveStop(stop);return}
   const id=stop.id||Object.keys(P).find(id=>sameStopPosition(stop,demoStop(id)));
   if(id)sample(id);else note('未找到此坐标对应的示例站台。',true);
  })},
  {label:'搜索周边',icon:'search',onClick:()=>browse(()=>{picking=false;near(stop.location,'pick',stop.name)})}
 ];
 overlay.openBubble({point:stop.location,title:stop.name,actions});
}
$('exploreToggle').onclick=()=>explorer.active?explorer.exit():explorer.open();
$('journeyHistoryToggle').onclick=()=>{if($('detailPanel').hidden)$('detailToggle').click();explorer.toggleHistory()};
drawSampleRoads();sample();syncNav();
initFullscreen(()=>{map?.resize?.();fitSequence();if(explorer.active)explorer.resize();else if(!map&&station)drawRoutes();overlay.refresh();stopLayer?.refresh()});
initSplitLayout(document,()=>{map?.resize?.();fitSequence();explorer.resize()});
$('stopRetry').onclick=()=>stopLayer?.retry();
const ambientToggle=$('ambientToggle');
decorateAction(ambientToggle,'bus','显示公交和地铁站点',true);
ambientToggle.title='隐藏公交和地铁站点';
ambientToggle.onclick=()=>{
 if(!stopLayer)return;
 const enabled=ambientToggle.getAttribute('aria-pressed')==='false';
 stopLayer.setEnabled(enabled);
 ambientToggle.setAttribute('aria-pressed',String(enabled));
 ambientToggle.title=enabled?'隐藏公交和地铁站点':'显示公交和地铁站点';
};
document.addEventListener('visibilitychange',()=>stopLayer?.setPaused(document.hidden||$('mapPage').hidden||explorer.active));
decorateMapControls(document);
if(allowCredentials){const saved=vault.read();remembered=!!saved;accessActions();if(saved)connectWith(saved,true,true)}
