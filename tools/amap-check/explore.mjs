import {actionButton as button,journeyLegs as listLegs,icon} from './explore-icons.mjs';
import {createExploreHistory} from './explore-history.mjs';
import {historyContent,recentFields} from './explore-history-view.mjs';
import {resolveReplay} from './explore-replay.mjs';
import {resumeJourney} from './explore-resume.mjs';
import {ridesToStop,sameStopPosition} from './explore-stop.mjs';
import {platformChoice} from './explore-platform.mjs';
import {esc as E,lineNumber,point,samePlatform} from './model.mjs';
import {groupRoutes} from './routes.mjs';
import {chooseDirection} from './navigation.mjs';
import {renderPanel,fitSequence,toggleSequence} from './detail.mjs';
import {startJourney,commitRide,undoJourney,arrivalLeg,finishJourney,distanceM} from './explore-model.mjs';
import {journeyShareText} from './explore-share.mjs';

const roles={origin:'起点',destination:'终点'};
const numbered=(i)=>String(i+1).padStart(2,'0');
const dist=(n)=>Math.round(n)+' 米';
const validRadius=n=>Number.isInteger(n)&&n>=1&&n<=50000;
const endpoint=(p,k)=>p?.name||('选择'+roles[k]);
export function createExplorer(h){
 const {host,overlay}=h;
 const archive=createExploreHistory(()=>window.localStorage),scope=()=>({demo:h.demo(),city:entryCity});
 let entryCity='';
 let historyView=null,historyData=null,journeyId=null,journeyScope=null,recent=[],storageWarning='',paintedTrip='';
 let replaying=false,beforeReplay=null,replaySeq=0,focusedKey='',editBase=null,savedBase=null;
 let share=null;
 const choices=(...args)=>{if(!replaying)h.choices(...args)};
 const resetFocus=()=>{focusedKey='';h.clearFocus?.()};
 function writeStatus(ok){storageWarning=ok?'':'浏览器未能保存历史记录，本次仍可正常探索。'}
 function remember(k,p){if(p)writeStatus(archive.rememberPlace(scope(),k,p))}
 function save(){
  if(!journeyId||!j)return;
  const ok=archive.saveJourney(journeyScope,journeyId,j);
  if(ok)savedBase=archive.journeys(journeyScope).find(r=>r.id===journeyId);
  writeStatus(ok);
 }
 function applyChange(next){
  const base=editBase||savedBase;
  if(!base){j=next;save();return true}
  const result=archive.updateJourney(journeyScope,base,next);
  if(result.status!=='saved'){
   if(!editBase&&result.status==='unavailable'){j=next;writeStatus(false);return true}
   storageWarning=result.status==='conflict'?'原记录已更新或删除。请返回历史详情重新打开。':'未能保存到此浏览器，请检查存储空间和权限后重试。';
   showNotice('这次修改没有保存，行程仍保留在上一步。');paint();return false;
  }
  if(editBase)editBase=result.record;else savedBase=result.record;
  j=next;writeStatus(true);return true;
 }
 function readHistory(){const sc=scope();return {journeys:archive.journeys(sc),origin:archive.places(sc,'origin'),destination:archive.places(sc,'destination')}}
 function openHistory(tab='journeys'){
  const fromBrowse=!active;if(fromBrowse)open();
  overlay.closeBubble();historyData=readHistory();historyView={tab,record:null,confirm:false,fromBrowse,message:''};
  paint();host.scrollTop=0;host.querySelector('#trip-history-title')?.focus({preventScroll:true});
 }
 function closeHistory(){const exitOnClose=historyView?.fromBrowse;historyView=historyData=null;
  if(exitOnClose)exit();else{leaveReplay();paint()}h.historyFocus?.()}
 function restartSetup(){
  fresh();choices([],()=>{});overlay.clearFog();h.trail([],[]);
 }
 const mapCache=new WeakMap();
 function mapLegs(input){
  // A missing historical segment is a gap. Do not connect its neighbours.
  if(mapCache.has(input))return mapCache.get(input);
  const legs=input.map(l=>!point(l.from.location)||!point(l.to.location)?{type:'gap',from:{},to:{}}:
   l.path?.length>=2?l:{...l,pathMissing:true});
  mapCache.set(input,legs);return legs;
 }
 function drawReplay(r,fit=true){
  const legs=mapLegs(r.legs);
  const ends=[r.origin,r.destination];
  if(r.complete)overlay.clearFog();
  else overlay.setFog({paths:legs.map(l=>l.path||[]),points:[...ends.map(e=>e.location),...legs.flatMap(l=>[l.from.location,l.to.location].filter(Boolean))]});
  h.trail(legs,ends);if(fit)h.fitJourney?.();
 }
 function editHistory(){
  const v=historyView,r=historyData?.journeys.find(it=>it.id===v?.record);
  if(!r||v.loading)return;
  let restored;
  try{restored=resumeJourney(r)}catch(e){v.resumeError=e.message;h.note(e.message);paint();host.scrollTop=0;return}
  if(storageWarning&&j&&!editBase){v.resumeError='当前探索尚未保存。请先返回并确认浏览器能保存行程。';paint();return}
  const sc=scope();restartSetup();editBase=r;journeyId=r.id;journeyScope=sc;
  j=restored;origin=j.origin;destination=j.destination;radius=j.radius;
  if(j.complete){phase='complete';fog();h.fitJourney?.();showNotice('行程已抵达。需要改线时，可以先撤回到达。');paint()}
  else{h.center(j.anchor);preplan();nearby()}
  host.scrollTop=0;host.querySelector('[data-x="edit-history-back"]')?.focus({preventScroll:true});
 }
 function backToRecord(){
  if(!editBase)return;
  const id=journeyId;restartSetup();openHistory();historyView.fromBrowse=true;
  if(historyData.journeys.some(r=>r.id===id))historyAction('hist-record-'+id);
 }
 function leaveReplay(){
  replaySeq++;if(!replaying)return;replaying=false;resetFocus();
  const c=beforeReplay;beforeReplay=null;
  if(j&&phase==='lines')drawLines(false);
  else{
   if(j&&['near','platform'].includes(phase))choices(rows,board,j.anchor,radius);
   else if(!j&&phase==='search')choices(rows,setEndpoint);
   else choices([],()=>{});
   fog();
  }
  h.restoreCamera?.(c);h.note(notice);
 }
 async function showReplay(){
  const view=historyView,id=view?.record,record=historyData?.journeys.find(r=>r.id===id);
  if(!record||view.loading)return;
  const seq=++replaySeq,sc=scope(),current=()=>active&&replaySeq===seq&&historyView===view&&view.record===id;
  if(!replaying)beforeReplay=h.cameraState?.();
  replaying=true;resetFocus();overlay.closeBubble();h.choices([],()=>{});
  view.loading=true;view.partial=false;view.resumeError='';view.message='正在载入历史路线…';h.note(view.message);
  drawReplay(record);paint();
  try{
   const {legs,partial,changed}=await resolveReplay(record,service,current);if(!current())return;
   view.partial=partial;
   if(changed){record.legs=legs;drawReplay(record,!focusedKey);archive.completeGeometry(sc,id,legs)}
   view.message=partial?'部分旧路段或站点坐标无法核实，地图仅显示已确认的部分。':
    legs.some(l=>l.geometrySource==='current')?'这份旧行程的地图按当前线路和步行数据补全。':'';
  }catch{if(!current())return;view.partial=true;view.message='部分历史路线暂未能载入，可重试。'}
  if(current()){view.loading=false;h.note(view.message||'正在回看历史行程。展开途经站点，点站名可在地图上定位。');paint()}
 }
 function historyAction(id){
  if(id.startsWith('hist-tab-')){
   const tab=id.slice(9);if(!['journeys','origin','destination'].includes(tab))return;
   if(!historyView){openHistory(tab);return}
   historyView={...historyView,tab,record:null,confirm:false,loading:false,partial:false,message:''};leaveReplay();paint();host.scrollTop=0;return;
  }
  if(!historyView)return;
  if(id==='hist-edit'){editHistory();return}
  if(id==='hist-close'){closeHistory();return}
  if(id==='hist-list'){historyView={...historyView,record:null,confirm:false,loading:false,partial:false,message:''};leaveReplay()}
  if(id.startsWith('hist-record-')){historyView={...historyView,record:id.slice(12),confirm:false,loading:false,partial:false,message:''};showReplay();return}
  if(id==='hist-retry-stops'){showReplay();return}
  if(id==='hist-confirm'&&historyView.confirm&&historyView.record){
   const v=historyView,sc=scope(),record=historyData.journeys.find(r=>r.id===v.record);
   v.confirm=false;
   if(!archive.removeJourney(sc,record)){
    v.message='未能删除行程。请重新打开记录后再试。';
    paint();return;
   }
   if(journeyId===record.id&&journeyScope?.demo===sc.demo&&(sc.demo||journeyScope.city===sc.city)){
    journeyId=journeyScope=editBase=savedBase=null;
   }
   historyData=readHistory();
   Object.assign(v,{record:null,loading:false,partial:false,message:'已删除本条记录。'});
   leaveReplay();paint();host.scrollTop=0;
   host.querySelector('#trip-history-title')?.focus({preventScroll:true});
   return;
  }
  if((id==='hist-clear'&&!historyView.record)||(id==='hist-delete'&&historyView.record))historyView.confirm=true;
  if(id==='hist-cancel')historyView.confirm=false;
  if(id==='hist-confirm'&&historyView.confirm){
   const ok=archive.clear(scope());historyView.confirm=false;historyView.record=null;historyData=readHistory();
   historyView.message=ok?'已清除本城市的历史记录。':'未能清除浏览器记录，请检查网站存储权限。';
   leaveReplay();if(ok){journeyId=editBase=savedBase=null;recent=[];storageWarning=''}
  }
  if(id==='hist-use'){
   const r=historyData.journeys.find(r=>r.id===historyView.record);if(!r)return;
   restartSetup();origin=r.origin;destination=r.destination;radius=r.radius;role=null;
   fog();h.center(origin);showNotice('已填入历史起终点。点击开始探索会新建一份行程。');paint();host.scrollTop=0;return;
  }
  if(id.startsWith('hist-place-')&&['origin','destination'].includes(historyView.tab)){
   const k=historyView.tab,p=historyData[k][Number(id.slice(11))];if(!p)return;
   if(j){restartSetup()}else{historyView=historyData=null}
   role=k;setEndpoint(p);host.scrollTop=0;return;
  }
  paint();
 }
 let active=false,service,j,origin,destination,role,phase,rows,boarding,walk,boardingProblem,lines,selected,detail,query,notice,radius,busy,epoch=0,helpSeq=0,proof,firstProof,hintLevel,answer,finishWalk,endCheck=0,finishError,visits;
 function fresh(){
  share=null;
  replaySeq++;replaying=false;beforeReplay=null;resetFocus();
  historyView=historyData=journeyId=journeyScope=editBase=savedBase=null;recent=[];storageWarning='';epoch++;helpSeq++;endCheck++;origin=destination=role=j=boarding=walk=selected=detail=proof=firstProof=answer=finishWalk=null;
  phase='setup';rows=[];lines=[];notice=query=boardingProblem='';busy=false;radius=200;hintLevel=0;visits=[];finishError='';
 }
 function showNotice(s){notice=s;if(!replaying)h.note(s)}
 function newTask(){epoch++;busy=true;overlay.closeBubble();return epoch}
 function open(target=null,locate=false){
  if(active)exit();fresh();active=true;entryCity=h.city();service=h.enter();destination=target;role='origin';if(target){remember('destination',target);fog()}
  showNotice(h.demo()?'当前为江城示例。可选择示例站点，或连接高德探索真实城市。':'先选起点和终点。参考路线会保留到你主动查看时。');
  paint();if(target&&locate&&!h.demo())device();else if(target&&locate)showNotice('江城示例不使用设备位置。请搜索示例起点，或在图上选择。'),paint();
 }
 function exit(){if(!active)return;active=false;fresh();overlay.closeBubble();overlay.clearFog();h.leave()}
 function endpointField(key,value){
  const label=[roles[key],value?.cityName].filter(Boolean).join(' · '),name=endpoint(value,key);
  return '<button type="button" class="journey-end" data-x="edit-'+key+'" aria-pressed="'+(role===key)+'" aria-label="'+E('更改'+label+'，'+name)+'">'+
   '<i aria-hidden="true">'+icon(key)+'</i><span><small>'+label+'</small><b>'+E(name)+'</b></span><em aria-hidden="true">'+icon('edit')+'</em></button>';
 }
 function setupFields(){
  const selectOnMap=phase==='pick';
  return '<div class="journey-ends">'+endpointField('origin',origin)+button('swap-ends','互换起点和终点','btn journey-swap',!origin&&!destination)+endpointField('destination',destination)+'</div>'+
  (role?'<form data-form="search" class="journey-search"><label for="exp-word">查找'+roles[role]+'</label><div><input id="exp-word" type="search" value="'+E(query)+'" autocomplete="off" placeholder="'+(h.demo()?'输入江城示例站名':'输入地点或站名')+'" required maxlength="90"><button class="btn trip-icon-submit" type="submit" aria-label="查找" title="查找">'+icon('search')+'</button>'+
   button('pick',selectOnMap?'取消地图选点':'地图选点','btn',false,selectOnMap)+button('device','我的位置','btn',h.demo())+'</div></form>':'')+
  (phase==='search'?rowList('place'):'' )+recentFields(role,recent)+button('start','开始探索 →','btn primary',!origin||!destination||busy)+'<p class="trip-privacy">起终点和行程保存在此浏览器，可在历史记录中清除。</p>'+
  (h.demo()?'<div class="journey-example"><small>江城 · 虚构街区</small>'+button('preset','试走 西桥头 → 南湖公园','back')+button('access','连接真实地图','back')+'</div>':'');
 }
 function radiusForm(){
  return '<div class="journey-radius-row"><form class="journey-radius" data-form="radius"><label for="exp-radius">步行半径</label>'+
   '<input id="exp-radius" aria-label="探索步行半径（米）" type="number" min="1" max="50000" step="1" value="'+radius+'" required><span>米</span>'+
   '<button class="chip trip-icon-submit" aria-label="应用步行半径" title="应用步行半径" type="submit">'+icon('check')+'</button></form>'+
   button('refresh-near','重新查找附近站台','btn')+'</div>';
 }
 function rowList(kind){
  if(kind==='station'&&phase==='platform')return '<div class="rows journey-rows">'+rows.map((p,i)=>platformChoice(p,i,dist(distanceM(j.anchor.location,p.location)))).join('')+'</div>';
  return '<div class="rows journey-rows">'+rows.map((p,i)=>'<button class="rowbtn" data-x="'+kind+'-'+i+'"><span class="keynum">'+numbered(i)+'</span><span>'+E(p.name)+'<br><small>'+E(kind==='place'?[p.cityName,p.address].filter(Boolean).join(' · '):[p.cityName,p.mode==='metro'?'地铁站':'公交站',p.directionLabel||p.side].filter(Boolean).join(' · '))+'</small></span>'+(kind==='station'?'<small>直线 '+dist(distanceM(j.anchor.location,p.location))+'</small>':'')+'</button>').join('')+'</div>';
 }
 function sharePanel(){
  if(share?.journey!==j)return '';
  return '<div class="journey-share"><div class="journey-section"><strong>行程文字</strong><div class="journey-share-tools">'+
   button('copy-share','复制行程文字')+button('close-share','关闭行程分享')+'</div></div>'+
   '<textarea id="journey-share-text" aria-label="行程分享文本" rows="5" readonly>'+E(share.text)+'</textarea>'+
   '<small class="journey-share-status" role="status">'+E(share.feedback)+'</small></div>';
 }
 function itinerary(){
  const status=j.complete?'已抵达':j.legs.length?'已记录 '+j.legs.length+' 段':'等待出发';
  const undoButton=j.turns.length?button('undo',j.complete?'撤回到达':'撤回上一段','back'):'';
  const shareButton=j.legs.length?button('share','分享行程','btn',false,share?.journey===j):'';
  const hint=j.turns.length?'':j.legs.length?'更早的换乘位置未能核实，无法继续撤回。':'选好下车站，点「探索周围」就会记下第一段。';
  return '<section class="journey-record" aria-label="已探索行程"><div class="journey-section"><h3 class="journey-title">我的行程</h3><small>'+status+'</small></div>'+
   '<p class="journey-pair">'+E(j.origin.name)+' <span>→</span> '+E(j.destination.name)+'</p>'+listLegs(j.legs,true,h.transfers)+
   (hint?'<small>'+hint+'</small>':'')+
   (undoButton||shareButton?'<div class="journey-actions journey-record-actions">'+undoButton+shareButton+'</div>':'')+sharePanel()+'</section>';
 }
 function toggleShare(){
  if(!j?.legs.length)return;
  const cities=[...new Set([j.origin.cityName,j.destination.cityName].filter(Boolean))];
  share=share?.journey===j?null:{journey:j,text:journeyShareText(j,h.demo()?'江城示例':cities.join(' → ')||entryCity),feedback:''};
  paint();
  if(share)host.querySelector('#journey-share-text')?.focus();
  else host.querySelector('[data-x="share"]')?.focus();
 }
 async function copyShare(){
  const current=share;
  if(!current||current.journey!==j)return;
  let copied=false;
  try{await navigator.clipboard.writeText(current.text);copied=true}catch{}
  if(share!==current||current.journey!==j)return;
  current.feedback=copied?'已复制行程文字。':'已选中行程文字，可手动复制。';
  const status=host.querySelector('.journey-share-status');
  if(status)status.textContent=current.feedback;
  if(!copied){
   const area=host.querySelector('#journey-share-text');
   area?.focus();area?.select();
  }
 }
 function helpBox(){return !answer?'':'<section class="journey-answer" aria-label="按需查看的提示"><div class="journey-section"><h3>'+E(answer.title)+'</h3>'+button('closehelp','收起','back')+'</div><p>'+E(answer.text)+'</p>'+(answer.legs?listLegs(answer.legs):'')+'</section>'}
 function actions(){
  const surrounding=phase==='near'||phase==='platform';
  return (j.complete?'<h2>已抵达终点</h2><p>这条路径由你亲自选出。</p>':(
   (finishWalk?'<div class="journey-arrival"><strong>'+(finishWalk.distanceBasis==='straight'?'终点在当前半径内':'终点已可步行抵达')+'</strong>'+
    button('finish',(finishWalk.distanceBasis==='straight'?'按半径确认到达 · 直线 ':'到达终点 · 步行 ')+dist(finishWalk.distance),'btn primary')+'</div>':'')+
   (finishError?'<div class="journey-actions">'+E(finishError)+button('retryfinish','重查末段步行','back')+'</div>':'')+
   (surrounding?'<div class="journey-section"><h3>'+(phase==='platform'?'选择具体站位':'从附近站台出发')+'</h3><small>公交 / 地铁</small></div><p>以「'+E(j.anchor.name)+'」为中心。选站后会核对实际步行距离。</p>'+radiusForm()+rowList('station'):
    '<div class="journey-actions">'+button('near','← 附近站台','back')+(detail?button('return','返回上车线路','back'):'')+'</div><div id="exp-lines"></div>')
  )) + (!j.complete?'<div class="journey-help">'+button('hint',hintLevel?'再给一点提示':'给我提示','btn')+button('answer','查看答案','btn')+'</div>'+helpBox():'');
 }
 function paint(){
  if(!active)return;
  if(share&&share.journey!==j)share=null;
  const trip=historyView?'history/'+(historyView.record||''):'journey/'+(journeyId||'');
  const expanded=trip===paintedTrip?new Set([...host.querySelectorAll('.journey-record .leg-stops[open]')].map(el=>el.dataset.legIndex)) : new Set();
  const summary=trip===paintedTrip&&host.ownerDocument.activeElement?.closest('.journey-record .leg-stops>summary');
  const focusIndex=summary?.parentElement?.dataset.legIndex;
  const restoreStops=()=>host.querySelectorAll('.journey-record .leg-stops').forEach(el=>{
   if(expanded.has(el.dataset.legIndex))el.open=true;
   if(focusIndex===el.dataset.legIndex)el.querySelector('summary')?.focus({preventScroll:true});
  });
  paintedTrip=trip;
  const focused=host.ownerDocument.activeElement,had=host.contains(focused),key=had?(focused.dataset.x||focused.id||''):'',scroll=host.scrollTop;
  h.historyChrome?.(!!historyView);
  if(historyView){
   h.pickStyle?.(false);host.innerHTML=historyContent({...historyView,transfers:h.transfers,hasJourney:!!j},historyData,h.demo()?'江城示例':entryCity);
   if(key)Array.from(host.querySelectorAll('[data-x]')).find(b=>b.dataset.x===key)?.focus({preventScroll:true});
   if(focusedKey)host.querySelector('[data-x="'+focusedKey+'"]')?.setAttribute('aria-current','true');
   restoreStops();host.scrollTop=scroll;h.syncNav();return;
  }
  if(!j&&role)recent=archive.places(scope(),role);
  const editor=editBase?'<div class="trip-editor"><div><strong>正在编辑历史行程</strong><small>修改会自动保存到原记录</small></div>'+button('edit-history-back','返回历史详情','back')+'</div>':'';
  h.pickStyle?.(phase==='pick');host.innerHTML='<div class="eyeline">TRANSIT / EXPLORE</div>'+editor+(j?itinerary():'<h2>探索路径</h2><p>定下终点，从身边的一座站台开始，逐段找出自己的走法。</p>')+
   '<p class="journey-status" role="status">'+E(notice)+'</p>'+(storageWarning?'<p class="trip-privacy">'+E(storageWarning)+'</p>':'')+(j?actions():setupFields());
  const box=host.querySelector('#exp-lines');
  if(box){
   const view=detail||{stop:boarding,lines,selected},ls=view.lines||[],l=ls.find(l=>l.id===view.selected);
   const boardingNote=!detail&&l?.boardingStop!==undefined
    ?boardingProblem||(l.boardable&&walk?'上车 · '+boarding.name+' · 步行 '+dist(walk.distance):''):'';
   renderPanel(box,{transfers:h.transfers,gs:groupRoutes(ls),station:view.stop,lines:ls,focus:l?.id||'',live:true,city:h.demo()?'江城示例':view.stop?.cityName||h.city(),located:null,locatedIndex:view.locatedIndex??-1,canLocate:s=>!!point(s.location),color:h.color,directionStatus:'本站可用方向',boardingNote});
   box.querySelectorAll('[data-action="allPositions"]').forEach(b=>b.remove());
  }
  if(key){const target=[...host.querySelectorAll('[data-x],input')].find(b=>b.dataset.x===key||b.id===key);target?.focus({preventScroll:true})}
  restoreStops();host.scrollTop=scroll;h.syncNav();
 }
 function fog(){
  if(replaying)return;
  if(!j){overlay.clearFog();h.trail([], [origin,destination]);return}
  const legs=editBase?mapLegs(j.legs):j.legs;
  if(j.complete){overlay.clearFog();h.trail(legs,[j.origin,j.destination]);return}
  const openLines=phase==='lines'?(detail?.lines||lines):[];
  const paths=[...visits.flat(),...openLines.map(l=>l.path||l.via_stops?.map(s=>s.location)||[]),...legs.map(l=>l.path||[])];
  overlay.setFog({paths,points:[j.origin.location,j.anchor.location,...(['near','platform'].includes(phase)?rows.map(p=>p.location):[])]});h.trail(legs,[j.origin,j.destination]);
 }
 async function setEndpoint(p){
  if(!role||!point(p?.location))return;
  const t=++epoch;
  if(service.resolvePlace&&!p.cityName){
   busy=true;showNotice('正在确认'+roles[role]+'所在城市…');paint();
   p=await service.resolvePlace(p);if(t!==epoch)return;
  }
  busy=false;remember(role,p);if(role==='origin')origin=p;else destination=p;
  role=!origin?'origin':!destination?'destination':null;rows=[];phase='setup';query='';
  showNotice(role?'接下来选择'+roles[role]+'。':'起终点已选好，可以开始探索。');choices([],()=>{});h.center(p);fog();paint();
 }
 function swapEndpoints(){
  if(j||!origin&&!destination)return;
  [origin,destination]=[destination,origin];
  epoch++;busy=false;phase='setup';rows=[];query='';
  role=!origin?'origin':!destination?'destination':null;
  remember('origin',origin);remember('destination',destination);
  overlay.closeBubble();choices([],()=>{});fog();
  showNotice(role?'已互换，请选择'+roles[role]+'。':'已互换起点和终点。');paint();
 }
 async function search(text){
  query=text.trim();if(!role||!query)return;const t=newTask();showNotice('正在查找'+roles[role]+'…');paint();
  try{const found=await service.search(query);if(t!==epoch)return;rows=found;phase='search';choices(rows,setEndpoint);showNotice(found.length?'请对照位置，选择一个结果。':'没有找到地点，请换一个名称或在地图上选点。')}
  catch(e){if(t!==epoch)return;showNotice('地点查询未完成。'+e.message)}
  finally{if(t===epoch){busy=false;paint()}}
 }
 async function device(){
  if(h.demo()||!role||j)return;const t=newTask();showNotice('正在获取设备位置…');paint();
  try{const p=await h.device(()=>t===epoch);if(p&&t===epoch)setEndpoint(p)}
  catch(e){if(t===epoch){showNotice(e.message+' 也可以搜索或在地图上选择。');paint()}}
  finally{if(t===epoch){busy=false;paint()}}
 }
 function mapPick(p){if(!active||historyView||j||phase!=='pick'||!role)return false;setEndpoint(p);return true}
 function preplan(){
  const current=j,api=service;reread();
  const task=Promise.resolve().then(()=>api.plan(current.anchor,current.destination,current.radius))
   .then(plan=>({plan}),()=>({error:true}));
  proof=task;if(!j.legs.length)firstProof=task;
  function reread(){helpSeq++;answer=null;hintLevel=0}
 }
 function begin(){
  if(!origin||!destination||busy)return;
  j=startJourney(origin,destination,radius);journeyId=archive.journeyId();journeyScope=scope();save();role=null;visits=[];preplan();nearby();
 }
 async function checkFinish(){
  const t=++endCheck,journey=j;finishWalk=arrivalLeg(j);finishError='';paint();
  if(!finishWalk)return;
  try{const w=await service.walk(j.anchor,j.destination);if(t!==endCheck||j!==journey)return;
   finishWalk=arrivalLeg(j,w);
   if(finishWalk.distanceBasis==='straight')finishError=Number.isFinite(w?.distance)&&w.distance>j.radius?
    '步行路线长 '+dist(w.distance)+'，超过当前半径。':'实际步行距离尚未核实。';
  }catch{if(t===endCheck&&j===journey)finishError='实际步行距离尚未核实。'}
  if(t===endCheck)paint();
 }
 async function nearby(){
  if(!j||j.complete)return;
  const t=newTask();boarding=selected=detail=walk=null;boardingProblem='';lines=[];rows=[];phase='near';showNotice('正在查找 '+radius+' 米内的公交站和地铁站…');
  choices([],()=>{},j.anchor,radius);fog();checkFinish();
  try{
   let partial=false;
   const found=await service.near(j.anchor,radius,()=>t===epoch,()=>{partial=true});if(t!==epoch)return;
   rows=found.filter(p=>point(p.location)&&distanceM(j.anchor.location,p.location)<=radius+0.01).sort((a,b)=>distanceM(j.anchor.location,a.location)-distanceM(j.anchor.location,b.location));
   choices(rows,board,j.anchor,radius);
   const summary=rows.length?'找到 '+rows.length+' 个候选站台。':'没有查到站台。可以调整步行半径或撤回上一段。';
   showNotice(summary+(partial?'部分城市的站点查询未完成，可重新查找。':''));
  }catch(e){if(t===epoch)showNotice('附近站台查询未完成。'+e.message)}
  finally{if(t===epoch){busy=false;fog();paint()}}
 }
 async function board(stop){
  if(!j||j.complete||!rows.includes(stop)||!['near','platform'].includes(phase))return;
  const t=newTask();showNotice('正在核对步行路径与上车方向…');paint();
  try{
   if(service.platforms&&phase==='near'){
    const physical=await service.platforms(stop,j.anchor,j.radius);if(t!==epoch)return;
    if(physical.length>1){rows=physical;phase='platform';choices(rows,board,j.anchor,radius);showNotice('同名站台有多个站位，请对照线路和行车方向选择上车点。');return}
    if(physical.length===1)stop=physical[0];
   }
   if(service.resolvePlace){stop=await service.resolvePlace(stop);if(t!==epoch)return}
   const w=await walkToBoarding(stop);if(t!==epoch)return;
   const found=await (service.boardingLines||service.lines)(stop);if(t!==epoch)return;
   boarding=stop;walk=w;boardingProblem='';lines=found.map(l=>({...l,ready:true}));selected=null;detail=null;phase='lines';
   showNotice(lines.length?'点地图上的下车站即可探索周围，也可以先选线路查看站序。':'本站没有可核实方向的线路。可以返回选择其他站台。');drawLines(true);
  }catch(e){if(t===epoch)showNotice('上车站查询未完成。'+e.message)}
  finally{if(t===epoch){busy=false;fog();paint()}}
 }
 async function walkToBoarding(stop){
  const {anchor,radius}=j,straight=distanceM(anchor.location,stop.location);
  if(straight>radius)throw Error('上车点直线距离 '+dist(straight)+'，超过当前步行半径。');
  const w=await service.walk(anchor,stop);
  if(!Number.isFinite(w?.distance)||w.distance<0||w.distance+2<straight)throw Error('步行距离尚未核实，请重试或选择其他站台。');
  if(w.distance>radius)throw Error('实际需步行 '+dist(w.distance)+'，超过当前半径。可改选站台或调整半径。');
  return w;
 }
 function drawLines(fit){
  if(replaying)return;
  const v=detail||{stop:boarding,lines,selected};h.lines(v.stop,v.lines,v.selected,fit);fog();
 }
 function chooseLine(id){
  if(historyView||phase!=='lines'||!j||j.complete)return;
  const line=(detail?.lines||lines).find(l=>l.id===id);if(!line)return;
  overlay.closeBubble();
  if(detail)detail.selected=id;
  else{
   selected=id;
   if(line.boardingStop!==undefined&&(!walk||!sameStopPosition(line.boardingStop,boarding))){
    switchBoarding(line);return;
   }
  }
  drawLines(true);paint();
 }
 async function switchBoarding(line){
  const t=newTask(),stop=line.boardingStop;
  walk=null;boardingProblem='';
  if(!stop){
   busy=false;boardingProblem='未核实这个方向的上车站位，可查看沿线站序。';
   showNotice(boardingProblem);drawLines(true);paint();return;
  }
  boarding=stop;drawLines(false);h.center(stop);
  if(!line.boardable){
   busy=false;showNotice('这一方向在此站终到，可查看沿线站序。');paint();return;
  }
  showNotice('正在核对前往这个方向上车点的步行路线…');paint();
  try{
   const verified=await walkToBoarding(stop);if(t!==epoch)return;
   walk=verified;showNotice('已切换到开往 '+line.end_stop+' 的上车点，步行 '+dist(walk.distance)+'。');
  }catch(e){
   if(t!==epoch)return;
   boardingProblem=e.message;showNotice(boardingProblem);
  }finally{if(t===epoch){busy=false;paint()}}
 }
 function previewTransfer(line,index){
  if(historyView||phase!=='lines'||!j||j.complete||busy)return;
  const stop=line.via_stops[index];
  overlay.closeBubble();detail={stop:{...stop,mode:'metro'},lines:[{...line,mode:'metro',ready:true}],selected:line.id,locatedIndex:index};
  drawLines(false);h.center(stop);showNotice('正在查看 '+lineNumber(line.name)+' · '+stop.name+'。');paint();
  host.querySelector('[data-stop-index="'+index+'"]')?.scrollIntoView({block:'nearest'});
 }
 async function inspect(stop){
  const t=newTask();showNotice('正在查看「'+stop.name+'」经停的线路…');paint();
  try{
   if(service.resolvePlace){stop=await service.resolvePlace(stop);if(t!==epoch)return}
   const ls=await service.lines(stop);if(t!==epoch)return;
   detail={stop,lines:ls.map(l=>({...l,ready:true})),selected:null};phase='lines';drawLines(true);showNotice('正在查看经停线路。选好下车或换乘站后，可继续探索。')
  }
  catch(e){if(t===epoch)showNotice('站台详情未载入。'+e.message)}
  finally{if(t===epoch){busy=false;paint()}}
 }
 function stopClick(stop,explicitIndex){
  if(historyView||!j||phase!=='lines'||j.complete||!point(stop?.location))return false;
  const lineId=detail?detail.selected:selected;
  const local=lines.find(l=>l.id===lineId);
  const available=walk?lines.filter(l=>!l.boardingStop||sameStopPosition(l.boardingStop,boarding)):[];
  const exact=local&&Number.isInteger(explicitIndex);
  const preferred=local?ridesToStop(available,stop,{lineId,index:exact?explicitIndex:undefined}):[];
  // A sequence click names one specific trip and occurrence. A map pin may serve several.
  const options=preferred.length||exact?preferred:ridesToStop(available,stop);
  const here=distanceM(point(j.anchor.location),point(stop.location))<=1;
  const via=detail&&!sameStopPosition(stop,detail.stop)?ridesToStop(available,detail.stop):[];
  const revision=epoch,journey=j;
  const current=()=>active&&phase==='lines'&&epoch===revision&&j===journey&&!busy;
  const rideLabel=({line,index})=>lineNumber(line.name)+' · 往'+(line.end_stop||line.via_stops.at(-1).name)+' · 第 '+(index+1)+' 站';
  function use(choices,target){
   if(!current())return;
   if(choices.length===1){commit(choices[0]);return}
   h.center(target);overlay.openBubble({point:point(target.location),title:'到「'+target.name+'」乘哪一班？',description:'选择线路和行车方向后，这段乘车才会记入行程。',
    actions:choices.map(option=>({label:rideLabel(option),icon:option.line.mode==='metro'?'metro':'bus',onClick:()=>{if(current())commit(option)}}))});
  }
  let description;
  if(busy)description='正在核对站台，请稍后再选。';
  else if(options.length===1)description='从「'+boarding.name+'」乘 '+rideLabel(options[0])+' 下车。';
  else if(options.length)description='从「'+boarding.name+'」有多种乘法，点击后可选择线路和方向。';
  else if(here)description='你已在这里，可以重新查看附近的公交站和地铁站。';
  else if(!walk&&boardingProblem)description=boardingProblem;
  else if(sameStopPosition(stop,boarding))description='这是上车站，请点行车方向上的下一站或更远的站。';
  else if(via.length)description='需要先乘车到「'+detail.stop.name+'」，再从附近站台换乘。';
  else if(local?.boardable===false)description='该方向在当前上车站终到，请换一个有后续站点的方向。';
  else if(local?.via_stops.slice(0,local.boardIndex).some(s=>sameStopPosition(s,stop)))description='所选站在上车站之前。请换方向或点上车站之后的站。';
  else description='从「'+boarding.name+'」没有查到直达这个站位的方向，请先选一个沿线换乘站。';
  const actions=[{label:'探索周围',icon:'explore',disabled:busy||(!options.length&&!here),onClick:()=>{if(current()){if(options.length)use(options,stop);else if(here)nearby()}}}];
  if(!busy&&!options.length&&!here&&via.length)actions.push({label:'先到'+detail.stop.name+'换乘',onClick:()=>use(via,detail.stop)});
  actions.push({label:'查看详情',icon:'info',disabled:busy,onClick:()=>inspect(stop)});
  h.center(stop);overlay.openBubble({point:point(stop.location),title:stop.name,description,actions});showNotice(description);paint();return true;
 }
 function commit({line,index}){
  if(busy||!j||j.complete||phase!=='lines'||!walk||!lines.includes(line)||
     line.boardingStop&&!sameStopPosition(line.boardingStop,boarding))return;
  try{if(!applyChange(commitRide(j,{boarding,walk,line,index,boardIndex:line.boardIndex})))return;visits.push(lines.map(l=>l.path||l.via_stops.map(s=>s.location)));preplan();nearby()}
  catch(e){showNotice(e.message);paint()}
 }
 async function hint(full){
  if(!j||j.complete)return;
  const t=++helpSeq,ptr=j,original=firstProof;
  const promise=proof;showNotice('正在核对参考路线…');paint();
  let result=await promise;if(j!==ptr||t!==helpSeq)return;
  let fallback=false;
  if(!result.error&&!result.plan&&j.legs.length&&original){const other=await original;if(j!==ptr||t!==helpSeq)return;if(other.plan?.legs?.length){result=other;fallback=true}}
  const plan=result.plan,legs=plan?.legs||[],ride=legs.find(l=>l.type==='ride');
  if(result.error){proof=null;answer={title:'参考查询暂未完成',text:'可稍后重试。仍可继续自行选站探索。'}}
  else if(plan?.crossCity){answer={title:'跨城行程',text:'可以继续选站、选线路，逐段探索。'}}
  else if(!legs.length){answer={title:'未查到参考路线',text:'在当前范围内未查到公共交通方案。可以调整半径或撤回上一段继续探索。'}}
  else if(legs.some(l=>l.type==='walk'&&(!Number.isFinite(l.distance)||l.distance>radius))){
   answer={title:'参考方案超出步行条件',text:'返回的路线包含超出当前半径或距离未核实的步行段。可以调整半径，或继续自己寻找换乘。'};
  }else{
   if(!full)hintLevel++;
   const prefix=fallback?'从当前位置未查到参考方案。以下从原起点出发，可撤回后再尝试。':'';
   answer=full?{title:fallback?'原起点的参考答案':'参考答案',text:prefix+'这是一种可行走法。你的行程仍保留在上方。',legs}:
    {title:'提示 '+Math.min(2,hintLevel),text:prefix+(ride?(hintLevel===1?'先看看「'+ride.from.name+'」附近有哪些线路可乘。':'可以在「'+ride.from.name+'」乘 '+lineNumber(ride.name)+'，在「'+ride.to.name+'」下车。'):'可以尝试从当前位置步行抵达终点。')};
  }
  showNotice('已按需展开。');paint();
 }
 function undo(){
  if(!j?.turns.length)return;const wasComplete=j.complete;
  if(!applyChange(undoJourney(j)))return;if(!wasComplete)visits.pop();radius=j.radius;preplan();nearby();
 }
 function back(){
  if(!active)return;if(historyView){if(historyView.confirm)historyAction('hist-cancel');else if(historyView.record)historyAction('hist-list');else closeHistory();return}if(detail){epoch++;busy=false;detail=null;drawLines(true);showNotice('已返回上车线路。');paint()}
  else if(j&&['lines','platform'].includes(phase))nearby();else if(editBase&&!j.turns.length)backToRecord();else if(j?.complete||j?.legs.length)undo();
  else if(j){const start=j.origin,end=j.destination,r=j.radius;fresh();origin=start;destination=end;radius=r;choices([],()=>{});fog();paint()}
  else if(['pick','search'].includes(phase)){epoch++;busy=false;phase='setup';rows=[];choices([],()=>{});showNotice('已返回起终点设置。');paint()}else exit();
 }
 function act(id){
  if(id.startsWith('locate-leg-')){
   const match=/^locate-leg-(\d+)-stop-(\d+)$/.exec(id);if(!match)return;
   const source=historyView?historyData?.journeys.find(r=>r.id===historyView.record):j;
   const leg=source?.legs[+match[1]],i=+match[2],loc=leg?.stopLocations?.[i],name=leg?.stopNames?.[i];
   if(!name||!point(loc))return;
   focusedKey=id;host.querySelectorAll('.leg-locate').forEach(b=>b.setAttribute('aria-current',String(b.dataset.x===id)));
   h.focusStop?.({name,location:loc});h.note('已定位到「'+name+'」。点全图可返回行程总览。');return;
  }
  if(id.startsWith('hist-')){historyAction(id);return}
  if(id==='edit-history-back'){backToRecord();return}
  if(id.startsWith('recent-')&&role){setEndpoint(recent[Number(id.slice(7))]);return}
  if(id==='preset'){origin=h.example('w');destination=h.example('h');remember('origin',origin);remember('destination',destination);role=null;showNotice('示例已选好。点击开始探索，从西桥头附近找车。');fog();paint();return}
  if(id.startsWith('edit-')){epoch++;busy=false;role=id.slice(5);query='';phase='setup';rows=[];choices([],()=>{});showNotice('请选择'+roles[role]+'。');paint();host.querySelector('#exp-word')?.focus();return}
  if(id.startsWith('place-')){setEndpoint(rows[+id.slice(6)]);return}
  if(id.startsWith('station-')){board(rows[+id.slice(8)]);return}
  switch(id){
  case 'access':h.access();break;
  case 'pick':epoch++;busy=false;phase=phase==='pick'?'setup':'pick';rows=[];choices([],()=>{});showNotice(phase==='pick'?'请点击地图，选定'+roles[role]+'。':'已取消地图选点。');paint();break;
  case 'device':device();break;
  case 'swap-ends':swapEndpoints();break;
  case 'start':begin();break;
  case 'near':case 'refresh-near':nearby();break;
  case 'return':back();break;
  case 'undo':undo();break;
  case 'share':case 'close-share':toggleShare();break;
  case 'copy-share':copyShare();break;
  case 'finish':
   if(!j||j.complete||!finishWalk)break;
   try{if(!applyChange(finishJourney(j,finishWalk)))break}catch(e){showNotice(e.message);paint();break}
   epoch++;endCheck++;helpSeq++;overlay.closeBubble();rows=[];lines=[];detail=null;phase='complete';
   try{choices([],()=>{});fog();if(!h.fitJourney?.())h.center(j.destination);showNotice('已记录到达终点。')}
   catch{showNotice('已抵达终点，地图未能更新。可点全图重试。')}
   paint();break;
  case 'retryfinish':checkFinish();break;
  case 'hint':case 'answer':if(!proof)preplan();hint(id==='answer');break;
  case 'closehelp':helpSeq++;answer=null;paint();break;
  }
 }
 host.onclick=e=>{const b=e.target.closest('button');if(!b||b.disabled)return;
  if(b.dataset.x){act(b.dataset.x);return}
  if(phase!=='lines')return;
  if(b.dataset.metroLine!==undefined){h.jumpMetro?.(b.dataset);return}
  if(b.dataset.action==='sequenceLayout'){toggleSequence(host);return}
  const v=detail||{lines,selected},groups=groupRoutes(v.lines),line=v.lines.find(l=>l.id===v.selected);
  if(b.dataset.line!=null){chooseLine(chooseDirection(groups[+b.dataset.line],v.selected).id);return}
  if(b.dataset.stopIndex!=null&&line){const i=+b.dataset.stopIndex;stopClick(line.via_stops[i],i);return}
  if(b.dataset.action==='direction'&&line){const g=groups.find(g=>g.directions.includes(line));chooseLine(g.directions[(g.directions.indexOf(line)+1)%g.directions.length].id)}
 };
 host.onsubmit=e=>{e.preventDefault();const form=e.target;if(form.dataset.form==='search'){search(form.querySelector('input').value);return}
  if(form.dataset.form==='radius'){const v=+form.querySelector('input').value;if(!j||!validRadius(v)||!applyChange({...j,radius:v}))return;radius=v;preplan();nearby()}};
 host.oninput=e=>{if(e.target.id==='exp-word')query=e.target.value};
 return {get active(){return active},get picking(){return active&&!historyView&&!j&&phase==='pick'},get hasJourney(){return !!j},open,openHistory,toggleHistory:()=>historyView?closeHistory():openHistory(),exit,back,mapPick,chooseLine,stopClick,previewTransfer,
  mapStop(p){if(historyView)return true;if(!active)return false;if(mapPick(p))return true;if(j&&['near','platform'].includes(phase)){const match=rows.find(s=>samePlatform(s,p));if(match)board(match);return true}return stopClick(p)},
  fit(){resetFocus();host.querySelectorAll('.leg-locate[aria-current]').forEach(b=>b.removeAttribute('aria-current'));if(replaying){h.fitJourney?.();return}if(!j){if(origin||destination)h.center(destination||origin);return}if(phase==='lines')drawLines(true);else if(j.legs.length&&h.fitJourney?.())overlay.refresh();else if(['near','platform'].includes(phase))choices(rows,board,j.anchor,radius);else {fog();if(!h.fitJourney?.())h.center(j.destination)}},
  resize(){const box=host.querySelector('#exp-lines');if(box)fitSequence(box);overlay.refresh()},
  refreshTransfers(){if(active&&(historyView?.record||!historyView&&j))paint()},
  repaint(){if(active){if(phase==='lines')drawLines(false);paint()}},
  device,refreshNear:nearby};
}
