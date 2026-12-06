import {actionButton as button,journeyLegs as listLegs,journeyPair,journeyExportMenu,icon} from './explore-icons.mjs';
import {createExploreHistory} from './explore-history.mjs';
import {historyContent,recentFields} from './explore-history-view.mjs';
import {resolveReplay} from './explore-replay.mjs';
import {resumeJourney} from './explore-resume.mjs';
import {recordedRideStation} from './explore-ride-stops.mjs';
import {ridesToStop,sameStopPosition} from './explore-stop.mjs';
import {platformChoice} from './explore-platform.mjs';
import {esc as E,lineNumber,point,samePlatform} from './model.mjs';
import {groupRoutes} from './routes.mjs';
import {chooseDirection} from './navigation.mjs';
import {renderPanel,fitSequence,toggleSequence} from './detail.mjs';
import {startJourney,commitRide,undoJourney,arrivalLeg,finishJourney,distanceM} from './explore-model.mjs';
import {journeyShareText} from './explore-share.mjs';
import {encodeJourneyFile,decodeJourneyFile,MAX_JOURNEY_FILE_BYTES} from './explore-file.mjs';
import {cityOptions,findCity,shortCity} from './city-picker.mjs';

const roles={origin:'起点',destination:'终点'};
const numbered=(i)=>String(i+1).padStart(2,'0');
const dist=(n)=>Math.round(n)+' 米';
const validRadius=n=>Number.isInteger(n)&&n>=1&&n<=50000;
const endpoint=(p,k)=>p?.name||('选择'+roles[k]);
const canonicalCity=value=>findCity(value)?.city||String(value||'').trim();
const distanceLabel=w=>(w.distanceBasis==='straight'?'直线估算 ':'步行 ')+dist(w.distance)+
 (Number.isFinite(w.walkingDistance)?' · 步行路线 '+dist(w.walkingDistance):'');
export function createExplorer(h){
 const {host,overlay}=h;
 const archive=createExploreHistory(()=>window.localStorage),scope=()=>({demo:h.demo(),city:entryCity});
 const historyScope=()=>historyView?.city?{demo:historyView.city==='demo',city:historyView.city}:scope();
 let entryCity='';
 let historyView=null,historyData=null,journeyId=null,journeyScope=null,recent=[],storageWarning='',paintedTrip='';
 let replaying=false,beforeReplay=null,replaySeq=0,focusedKey='',editBase=null,savedBase=null;
 let share=null,imageFile=null;
 let crossCities=false,endCities={},radiusMode='walk',detailLookup=null;
 const walkingDistances=new Map();
 const choices=(...args)=>{if(!replaying)h.choices(...args)};
 const resetFocus=()=>{if(focusedKey)overlay.closeBubble();focusedKey=''};
 function writeStatus(ok){storageWarning=ok?'':'浏览器未能保存历史记录，本次仍可正常探索。'}
 function remember(k,p){if(p)writeStatus(archive.rememberPlace({...scope(),city:canonicalCity(p.cityName)||entryCity},k,p))}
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
 function readHistory(){const sc=historyScope();return {journeys:archive.journeys(sc),origin:archive.places(sc,'origin'),destination:archive.places(sc,'destination')}}
 function openHistory(tab='journeys'){
  const fromBrowse=!active;if(fromBrowse)open();
  overlay.closeBubble();historyView={tab,city:h.demo()?'demo':entryCity,record:null,confirm:false,fromBrowse,message:''};historyData=readHistory();
  paint();host.scrollTop=0;host.querySelector('#trip-history-title')?.focus({preventScroll:true});
 }
 function closeHistory(){const exitOnClose=historyView?.fromBrowse;historyView=historyData=null;
  if(exitOnClose)exit();else{leaveReplay();paint()}h.historyFocus?.()}
 function restartSetup(){
  fresh();choices([],()=>{});overlay.clearFog();h.trail([],[]);
 }
 function restoreSetup(record){
  ({origin,destination,radius}=record);
  radiusMode=record.radiusMode||'walk';
  endCities={origin:canonicalCity(origin.cityName)||entryCity,destination:canonicalCity(destination.cityName)||entryCity};
  crossCities=shortCity(endCities.origin)!==shortCity(endCities.destination);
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
  if(!r||v.loading||!!r.origin.demo!==h.demo())return;
  let restored;
  try{restored=resumeJourney(r)}catch(e){v.resumeError=e.message;h.note(e.message);paint();host.scrollTop=0;return}
  if(storageWarning&&j&&!editBase){v.resumeError='当前探索尚未保存。请先返回并确认浏览器能保存行程。';paint();return}
  const sc=historyScope();restartSetup();editBase=r;journeyId=r.id;journeyScope=sc;
  j=restored;restoreSetup(j);
  if(j.complete){phase='complete';fog();h.fitJourney?.();showNotice('行程已抵达。需要改线时，可以先撤回到达。');paint()}
  else{h.center(j.anchor);preplan();nearby()}
  host.scrollTop=0;host.querySelector('[data-x="edit-history-back"]')?.focus({preventScroll:true});
 }
 function backToRecord(){
  if(!editBase)return;
  const id=journeyId,sc=journeyScope;restartSetup();openHistory();historyView.fromBrowse=true;
  if(sc?.city)setHistoryCity(sc.demo?'demo':sc.city);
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
  if(!!record.origin.demo!==h.demo()){
   leaveReplay();view.message='连接对应的地图后即可回放；下方可查看已保存的行程。';paint();return;
  }
  const seq=++replaySeq,sc=historyScope(),current=()=>active&&replaySeq===seq&&historyView===view&&view.record===id;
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
 function setHistoryCity(city){
  if(!historyView||!city||historyView.city===city)return;
  leaveReplay();Object.assign(historyView,{city,record:null,confirm:false,loading:false,partial:false,message:''});historyData=readHistory();paint();
 }
 function downloadBlob(blob,filename){
  const url=URL.createObjectURL(blob);
  const link=host.ownerDocument.createElement('a');link.href=url;link.download=filename;
  host.ownerDocument.body.append(link);link.click();link.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);
 }
 function exportTrips(records,report){
  if(!records.length){report('没有可以导出的行程。');return;}
  try{
   downloadBlob(new Blob([encodeJourneyFile(records)],{type:'application/json'}),records.length===1?'metroace-journey.json':'metroace-journeys.json');
   report('已生成 '+records.length+' 条行程的文件。');
  }catch(e){report(e.message||'未能导出行程文件。')}
 }
 const tripKey=()=>historyView?'history/'+(historyView.record||''):'journey/'+(journeyId||'');
 function showImageDownload(){
  if(imageFile?.trip!==tripKey())return null;
  const status=host.querySelector('.journey-export-status');if(!status)return null;
  const link=host.ownerDocument.createElement('a');
  link.href=imageFile.url;link.download=imageFile.filename;link.textContent=imageFile.label;
  status.replaceChildren(link);return link;
 }
 async function exportJourney(control){
  const record=historyView?historyData?.journeys.find(r=>r.id===historyView.record):
   j&&{...j,id:journeyId||archive.journeyId(),time:editBase?.time||savedBase?.time||Date.now()};
  if(!record)return;
  const status=control.parentElement.querySelector('.journey-export-status');
  const report=message=>{status.textContent=message;h.note(message)};
  const type=control.dataset.x;
  if(type==='export-json'){exportTrips([record],report);return}
  if(type==='export-text'){
   const cities=[...new Set([record.origin.cityName,record.destination.cityName].filter(Boolean))];
   const text=journeyShareText(record,record.origin.demo?'江城示例':cities.join(' → ')||entryCity);
   downloadBlob(new Blob([text],{type:'text/plain;charset=utf-8'}),'metroace-journey.txt');
   report('已生成行程文字。');return;
  }
  const isMap=type==='export-map',label=isMap?'线路图':'行程长图';
  const trip=tripKey();
  if(isMap&&historyView?.loading){report('正在补全历史路线。');return}
  const source=isMap?null:host.querySelector('.journey-record')?.cloneNode(true);
  const detailWidth=Math.max(300,Math.round(host.getBoundingClientRect().width));
  if(!isMap&&!source){report('没有可导出的行程详情。');return}
  control.disabled=true;
  report('正在生成'+label+'…');
  try{
   const options=h.exportMapOptions?.()||{};
   const {journeyMapImage,journeyDetailImage}=await import('./explore-image.mjs');
   const doc=host.ownerDocument;
   const {blob,extension}=await (isMap?journeyMapImage(doc,record,options):journeyDetailImage(doc,source,detailWidth));
   report('已生成'+label+'。');
   const filename='metroace-'+(isMap?'route':'itinerary')+'.'+extension;
   if(imageFile)URL.revokeObjectURL(imageFile.url);
   imageFile={trip,url:URL.createObjectURL(blob),filename,label:'下载'+label};
   const link=showImageDownload();
   if(link)link.click();else downloadBlob(blob,filename);
  }catch(e){report(e.message||'暂时无法生成'+label+'。')}
  finally{control.disabled=false}
 }
 async function readTripFile(file){
  const view=historyView;if(!view||!file)return;
  const request=view.fileRequest=(view.fileRequest||0)+1;
  const current=()=>historyView===view&&view.fileRequest===request;
  try{
   if(file.size>MAX_JOURNEY_FILE_BYTES)throw Error('行程文件过大，请拆分后再导入。');
   const records=decodeJourneyFile(await file.text());if(!current())return;
   leaveReplay();Object.assign(view,{tab:'journeys',record:null,confirm:false,loading:false,importFile:{records,index:0},message:''});
  }catch(e){if(!current())return;view.message=e.message||'无法读取行程文件。'}
  paint();host.scrollTop=0;
 }
 function historyAction(id){
  if(id.startsWith('hist-tab-')){
   const tab=id.slice(9);if(!['journeys','origin','destination'].includes(tab))return;
   if(!historyView){openHistory(tab);return}
   historyView={...historyView,tab,record:null,confirm:false,loading:false,partial:false,message:''};leaveReplay();paint();host.scrollTop=0;return;
  }
  if(!historyView)return;
  if(id==='hist-import'){host.querySelector('#trip-file')?.click();return}
  if(id==='hist-import-close'){historyView.importFile=null;paint();return}
  if(id.startsWith('hist-preview-')&&historyView.importFile){
   historyView.importFile.index=Number(id.slice(13));paint();return;
  }
  if(id==='hist-import-save'&&historyView.importFile){
   const v=historyView,file=v.importFile;if(file.saved)return;
   const result=archive.importJourneys(historyScope(),file.records);
   v.message=result?'已导入 '+result.added+' 条行程'+(result.duplicates?'，跳过 '+result.duplicates+' 条重复记录':'')+'。':'未能保存行程。请检查浏览器存储空间后重试。';
   if(result){
    const first=file.records[file.index];file.saved=true;
    v.city=first.origin.demo?'demo':canonicalCity(first.origin.cityName)||canonicalCity(first.destination.cityName)||entryCity;
    historyData=readHistory();
   }
   paint();return;
  }
  if(id==='hist-export-all'){
   const records=[...archive.allJourneys({demo:false}),...archive.allJourneys({demo:true})];
   exportTrips(records,message=>{historyView.message=message;paint()});return;
  }
  if(id==='hist-edit'){editHistory();return}
  if(id==='hist-close'){closeHistory();return}
  if(id==='hist-list'){historyView={...historyView,record:null,confirm:false,loading:false,partial:false,message:''};leaveReplay()}
  if(id.startsWith('hist-record-')){historyView={...historyView,record:id.slice(12),confirm:false,loading:false,partial:false,message:''};showReplay();return}
  if(id==='hist-retry-stops'){showReplay();return}
  if(id==='hist-confirm'&&historyView.confirm&&historyView.record){
   const v=historyView,sc=historyScope(),record=historyData.journeys.find(r=>r.id===v.record);
   v.confirm=false;
   if(!archive.removeJourney(sc,record)){
    v.message='未能删除行程。请重新打开记录后再试。';
    paint();return;
   }
   if(journeyId===record.id&&journeyScope?.demo===sc.demo){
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
   const sc=historyScope(),currentRemoved=journeyScope?.demo===sc.demo&&historyData.journeys.some(r=>r.id===journeyId);
   const ok=archive.clear(sc);historyView.confirm=false;historyView.record=null;historyData=readHistory();
   historyView.message=ok?'已清除本城市的历史记录。':'未能清除浏览器记录，请检查网站存储权限。';
   leaveReplay();if(ok&&currentRemoved){journeyId=journeyScope=editBase=savedBase=null;recent=[];storageWarning=''}
  }
  if(id==='hist-use'){
   const r=historyData.journeys.find(r=>r.id===historyView.record);if(!r||!!r.origin.demo!==h.demo())return;
   restartSetup();restoreSetup(r);role=null;
   fog();h.center(origin);showNotice('已填入历史起终点。点击开始探索会新建一份行程。');paint();host.scrollTop=0;return;
  }
  if(id.startsWith('hist-place-')&&['origin','destination'].includes(historyView.tab)){
   const k=historyView.tab,p=historyData[k][Number(id.slice(11))];if(!p||!!p.demo!==h.demo())return;
   if(j){restartSetup()}else{historyView=historyData=null}
   role=k;setEndpoint(p);host.scrollTop=0;return;
  }
  paint();
 }
 let active=false,service,j,origin,destination,role,phase,rows,boarding,walk,boardingProblem,lines,selected,detail,query,notice,radius,busy,epoch=0,helpSeq=0,proof,firstProof,hintLevel,answer,finishWalk,endCheck=0,finishError,visits;
 function fresh(){
  share=detailLookup=null;crossCities=false;endCities={};radiusMode='walk';walkingDistances.clear();
  if(imageFile){URL.revokeObjectURL(imageFile.url);imageFile=null}
  replaySeq++;replaying=false;beforeReplay=null;resetFocus();
  historyView=historyData=journeyId=journeyScope=editBase=savedBase=null;recent=[];storageWarning='';epoch++;helpSeq++;endCheck++;origin=destination=role=j=boarding=walk=selected=detail=proof=firstProof=answer=finishWalk=null;
  phase='setup';rows=[];lines=[];notice=query=boardingProblem='';busy=false;radius=200;hintLevel=0;visits=[];finishError='';
 }
 function showNotice(s){notice=s;if(!replaying)h.note(s)}
 function newTask(){epoch++;busy=true;overlay.closeBubble();return epoch}
 function open(target=null,locate=false){
  if(active)exit();fresh();active=true;entryCity=canonicalCity(h.city());service=h.enter();destination=target;role='origin';
  endCities={origin:entryCity,destination:canonicalCity(target?.cityName)||entryCity};
  crossCities=shortCity(endCities.origin)!==shortCity(endCities.destination);
  if(target){remember('destination',target);fog()}
  showNotice(h.demo()?'当前为江城示例。可选择示例站点，或连接高德探索真实城市。':'先选起点和终点。参考路线会保留到你主动查看时。');
  paint();if(target&&locate&&!h.demo())device();else if(target&&locate)showNotice('江城示例不使用设备位置。请搜索示例起点，或在图上选择。'),paint();
 }
 function exit(){if(!active)return;active=false;fresh();overlay.closeBubble();overlay.clearFog();h.leave()}
 function endpointField(key,value){
  const label=[roles[key],value?.cityName].filter(Boolean).join(' · '),name=endpoint(value,key);
  return '<button type="button" class="journey-end" data-x="edit-'+key+'" aria-pressed="'+(role===key)+'" aria-label="'+E('更改'+label+'，'+name)+'">'+
   '<i aria-hidden="true">'+icon(key)+'</i><span><small>'+E(label)+'</small><b>'+E(name)+'</b></span><em aria-hidden="true">'+icon('edit')+'</em></button>';
 }
 function setupFields(){
  const selectOnMap=phase==='pick';
  const cityFields=crossCities?'<div class="journey-cities">'+Object.entries(roles).map(([key,label])=>
   '<label>'+label+'城市<select id="exp-city-'+key+'" data-end-city="'+key+'">'+cityOptions(endCities[key]||entryCity)+'</select></label>').join('')+'</div>':'';
  return cityFields+'<div class="journey-ends">'+endpointField('origin',origin)+button('swap-ends','互换起点和终点','btn journey-swap',!origin&&!destination)+endpointField('destination',destination)+'</div>'+
  (role?'<form data-form="search" class="journey-search"><label for="exp-word">查找'+roles[role]+'</label><div><input id="exp-word" type="search" value="'+E(query)+'" autocomplete="off" placeholder="'+(h.demo()?'输入江城示例站名':'输入地点或站名')+'" required maxlength="90"><button class="btn trip-icon-submit" type="submit" aria-label="查找" title="查找">'+icon('search')+'</button>'+
   button('pick',selectOnMap?'取消地图选点':'地图选点','btn',false,selectOnMap)+button('device','我的位置','btn',h.demo())+'</div></form>':'')+
  (phase==='search'?rowList('place'):'' )+recentFields(role,recent)+button('start','开始探索 →','btn primary',!origin||!destination||busy)+'<p class="trip-privacy">起终点和行程保存在此浏览器，可在历史记录中清除。</p>'+
  (h.demo()?'<div class="journey-example"><small>江城 · 虚构街区</small>'+button('preset','试走 西桥头 → 南湖公园','back')+button('access','连接真实地图','back')+'</div>':'');
 }
 function radiusForm(){
  return '<div class="journey-radius-row"><form class="journey-radius" data-form="radius"><label for="exp-radius">'+(radiusMode==='straight'?'直线半径':'步行半径')+'</label>'+
   '<input id="exp-radius" aria-label="探索半径（米）" type="number" min="1" max="50000" step="1" value="'+radius+'" required><span>米</span>'+
   '<button class="btn trip-icon-submit" aria-label="应用半径" title="应用半径" type="submit">'+icon('check')+'</button></form>'+
   '<div class="journey-control-group">'+(radiusMode==='straight'?button('radius-walk','切换为步行距离'):
   button('radius-straight','切换为直线距离'))+button('refresh-near','重新查找附近站台','btn')+'</div></div>';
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
   journeyPair(j)+listLegs(j.legs,true,h.transfers,j)+
   (hint?'<small>'+hint+'</small>':'')+
   '<div class="journey-actions journey-record-actions">'+undoButton+shareButton+journeyExportMenu()+'</div>'+sharePanel()+'</section>';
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
 function helpBox(){return !answer?'':'<section class="journey-answer" aria-label="按需查看的提示"><div class="journey-section"><h3>'+E(answer.title)+'</h3>'+button('closehelp','收起','back')+'</div><p>'+E(answer.text)+'</p>'+
  (answer.legs?listLegs(answer.legs,false,null,{origin:answer.origin,destination:j.destination,complete:true}):'')+'</section>'}
 function actions(){
  const surrounding=phase==='near'||phase==='platform';
  return (j.complete?'<h2>已抵达终点</h2><p>这条路径由你亲自选出。</p>':(
   (finishWalk?'<div class="journey-arrival"><strong>'+(finishWalk.distanceBasis==='straight'?'终点在当前半径内':'终点已可步行抵达')+'</strong>'+
    button('finish',(finishWalk.distanceBasis==='straight'?'按半径确认到达 · 直线 ':'到达终点 · 步行 ')+dist(finishWalk.distance),'btn primary')+'</div>':'')+
   (finishError?'<div class="journey-actions">'+E(finishError)+button('retryfinish','重查末段步行','back')+'</div>':'')+
   (surrounding?'<div class="journey-section"><h3>'+(phase==='platform'?'选择具体站位':'从附近站台出发')+'</h3><small>公交 / 地铁</small></div><p>以「'+E(j.anchor.name)+'」为中心。'+(radiusMode==='straight'?'按直线距离选择站位。':'选站后核对步行路线。')+'</p>'+radiusForm()+rowList('station'):
    '<div class="journey-actions">'+button('near','← 附近站台','back')+(detail?button('return','返回上车线路','back'):'')+
    (detailLookup?.reason?button('retry-detail','重新查询站台详情'):'')+'</div><div id="exp-lines"></div>'+(detailLookup?.reason?'<p class="sourcehint" role="status">'+E(detailLookup.reason)+'</p>':''))
  )) + (!j.complete?'<div class="journey-help">'+button('hint',hintLevel?'再给一点提示':'给我提示','btn')+button('answer','查看答案','btn')+'</div>'+helpBox():'');
 }
 function paint(){
  if(!active)return;
  if(share&&share.journey!==j)share=null;
  const trip=tripKey();
  const expanded=trip===paintedTrip?new Set([...host.querySelectorAll('.journey-record .leg-stops[open]')].map(el=>el.dataset.legIndex)) : new Set();
  const summary=trip===paintedTrip&&host.ownerDocument.activeElement?.closest('.journey-record .leg-stops>summary');
  const focusIndex=summary?.parentElement?.dataset.legIndex;
  const exportOpen=trip===paintedTrip&&host.querySelector('.journey-export[open]');
  const restoreExport=()=>{
   const menu=exportOpen&&host.querySelector('.journey-export');
   if(menu){menu.open=true;showImageDownload()}
  };
  const restoreStops=()=>host.querySelectorAll('.journey-record .leg-stops').forEach(el=>{
   if(expanded.has(el.dataset.legIndex))el.open=true;
   if(focusIndex===el.dataset.legIndex)el.querySelector('summary')?.focus({preventScroll:true});
  });
  paintedTrip=trip;
  const focused=host.ownerDocument.activeElement,had=host.contains(focused),key=had?(focused.dataset.x||focused.id||''):'',scroll=host.scrollTop;
  h.historyChrome?.(!!historyView);
  if(historyView){
   h.pickStyle?.(false);host.innerHTML=historyContent({...historyView,transfers:h.transfers,hasJourney:!!j,demo:h.demo(),
    cityField:'<select id="hist-city" aria-label="历史记录城市">'+cityOptions(historyView.city||entryCity,{demo:true})+'</select>'
   },historyData,historyView.city==='demo'?'江城示例':historyView.city||entryCity);
   restoreExport();
   if(key)Array.from(host.querySelectorAll('[data-x],select')).find(b=>(b.dataset.x||b.id)===key)?.focus({preventScroll:true});
   if(focusedKey)host.querySelector('[data-x="'+focusedKey+'"]')?.setAttribute('aria-current','true');
   restoreStops();host.scrollTop=scroll;h.syncNav();return;
  }
  if(!j&&role)recent=archive.places({...scope(),city:crossCities?endCities[role]:entryCity},role);
  const editor=editBase?'<div class="trip-editor"><div><strong>正在编辑历史行程</strong><small>修改会自动保存到原记录</small></div>'+button('edit-history-back','返回历史详情','back')+'</div>':'';
  h.pickStyle?.(phase==='pick');host.innerHTML='<div class="eyeline">TRANSIT / EXPLORE</div>'+editor+(j?itinerary():'<div class="trip-heading"><h2>探索路径</h2>'+
   (h.demo()?'':button('cross-city','跨城搜索','btn',false,crossCities))+'</div><p>定下终点，从身边的一座站台开始，逐段找出自己的走法。</p>')+
   '<p class="journey-status" role="status">'+E(notice)+'</p>'+(storageWarning?'<p class="trip-privacy">'+E(storageWarning)+'</p>':'')+(j?actions():setupFields());
  const box=host.querySelector('#exp-lines');
  if(box){
   const view=detail||{stop:boarding,lines,selected},ls=view.lines||[],l=ls.find(l=>l.id===view.selected);
   const boardingNote=!detail&&l?.boardingStop!==undefined
    ?boardingProblem||(l.boardable&&walk?'上车 · '+boarding.name+' · '+distanceLabel(walk):''):'';
   renderPanel(box,{transfers:h.transfers,gs:groupRoutes(ls),station:view.stop,lines:ls,focus:l?.id||'',live:true,city:h.demo()?'江城示例':view.stop?.cityName||h.city(),located:null,locatedIndex:view.locatedIndex??-1,canLocate:s=>!!point(s.location),color:h.color,directionStatus:'本站可用方向',boardingNote});
   box.querySelectorAll('[data-action="allPositions"]').forEach(b=>b.remove());
  }
  restoreExport();
  if(key){const target=[...host.querySelectorAll('[data-x],input,select')].find(b=>b.dataset.x===key||b.id===key);target?.focus({preventScroll:true})}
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
 function resetEndpointSearch(key){
  role=key;epoch++;busy=false;phase='setup';rows=[];query='';choices([],()=>{});overlay.closeBubble();
 }
 function setEndCity(key,value){
  if(j||!crossCities||!Object.hasOwn(roles,key))return;
  const city=canonicalCity(value),previous=key==='origin'?origin:destination;
  if(!city||city===endCities[key])return;
  if(previous&&shortCity(previous.cityName||endCities[key])!==shortCity(city)){
   if(key==='origin')origin=null;else destination=null;
  }
  endCities[key]=city;resetEndpointSearch(key);h.focusCity?.(city);fog();showNotice('在'+city+'选择'+roles[key]+'。');paint();
 }
 async function setEndpoint(p){
  if(!role||!point(p?.location))return;
  const chosenRole=role;
  const t=++epoch;
  if(service.resolvePlace&&!p.cityName){
   busy=true;showNotice('正在确认'+roles[role]+'所在城市…');paint();
   p=await service.resolvePlace(p);if(t!==epoch)return;
  }
  busy=false;
  if(!h.demo()){
   const actual=canonicalCity(p.cityName),expected=endCities[role];
   if(crossCities&&(!actual||shortCity(actual)!==shortCity(expected))){
    showNotice(actual?'此地点位于'+actual+'，请先更改'+roles[role]+'城市。':'暂未确认此地点所在城市，可以改用搜索选点。');paint();return;
   }
   if(actual){p={...p,cityName:actual};endCities[role]=actual;}
  }
  remember(role,p);if(role==='origin')origin=p;else destination=p;
  if(origin&&destination&&origin.cityName&&destination.cityName&&shortCity(origin.cityName)!==shortCity(destination.cityName))crossCities=true;
  role=!origin?'origin':!destination?'destination':null;rows=[];phase='setup';query='';
  showNotice(role?'接下来选择'+roles[role]+'。':'起终点已选好，可以开始探索。');choices([],()=>{});
  if(crossCities&&role&&shortCity(endCities[role])!==shortCity(endCities[chosenRole]))h.focusCity?.(endCities[role]);
  else h.center(p);
  fog();paint();
 }
 function swapEndpoints(){
  if(j||!origin&&!destination)return;
  [origin,destination]=[destination,origin];
  [endCities.origin,endCities.destination]=[endCities.destination,endCities.origin];
  epoch++;busy=false;phase='setup';rows=[];query='';
  role=!origin?'origin':!destination?'destination':null;
  remember('origin',origin);remember('destination',destination);
  overlay.closeBubble();choices([],()=>{});fog();
  showNotice(role?'已互换，请选择'+roles[role]+'。':'已互换起点和终点。');paint();
 }
 async function search(text){
  query=text.trim();if(!role||!query)return;const t=newTask();showNotice('正在查找'+roles[role]+'…');paint();
  const city=crossCities?endCities[role]:entryCity,options=h.demo()?undefined:{city,limit:true};
  try{
   const found=await service.search(query,options);if(t!==epoch)return;
   rows=options&&city?found.map(p=>p.cityName?p:{...p,cityName:city}):found;
   phase='search';choices(rows,setEndpoint);showNotice(rows.length?'请对照位置，选择一个结果。':'没有找到地点，请换一个名称或在地图上选点。');
  }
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
  j=startJourney(origin,destination,radius,radiusMode);journeyId=archive.journeyId();
  journeyScope={...scope(),city:canonicalCity(origin.cityName)||entryCity};save();role=null;visits=[];preplan();nearby();
 }
 async function checkFinish(){
  const t=++endCheck,journey=j;finishWalk=arrivalLeg(j);finishError='';paint();
  if(!finishWalk||j.radiusMode==='straight')return;
  try{const w=await service.walk(j.anchor,j.destination);if(t!==endCheck||j!==journey)return;
   finishWalk=arrivalLeg(j,w);
   if(finishWalk.distanceBasis==='straight')finishError=Number.isFinite(w?.distance)&&w.distance>j.radius?
    '步行路线长 '+dist(w.distance)+'，超过当前半径。':'实际步行距离尚未核实。';
  }catch{if(t===endCheck&&j===journey)finishError='实际步行距离尚未核实。'}
  if(t===endCheck)paint();
 }
 async function nearby(){
  if(!j||j.complete)return;
  const t=newTask();boarding=selected=detail=walk=detailLookup=null;boardingProblem='';lines=[];rows=[];phase='near';showNotice('正在查找 '+radius+' 米内的公交站和地铁站…');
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
   let problem='';
   const w=await walkToBoarding(stop).catch(error=>{problem=error.message;return null});if(t!==epoch)return;
   const found=await (service.boardingLines||service.lines)(stop);if(t!==epoch)return;
   boarding=stop;walk=w;boardingProblem=problem;lines=found.map(l=>({...l,ready:true}));selected=null;detail=null;phase='lines';
   showNotice(problem||(lines.length?'点地图上的下车站即可探索周围，也可以先选线路查看站序。':'本站没有可核实方向的线路。可以返回选择其他站台。'));drawLines(true);
  }catch(e){if(t===epoch)showNotice('上车站查询未完成。'+e.message)}
  finally{if(t===epoch){busy=false;fog();paint()}}
 }
 async function walkToBoarding(stop){
  const {anchor,radius}=j,straight=distanceM(anchor.location,stop.location);
  if(straight>radius)throw Error('上车点直线距离 '+dist(straight)+'，超过当前半径。');
  const key=JSON.stringify([anchor.location,stop.location]);
  if(j.radiusMode==='straight')return straight===0?{distance:0,path:[anchor.location]}:
   {distance:straight,distanceBasis:'straight',path:[],walkingDistance:walkingDistances.get(key)};
  const w=await service.walk(anchor,stop);
  if(!Number.isFinite(w?.distance)||w.distance<0||w.distance+2<straight)throw Error('步行距离尚未核实，请重试或选择其他站台。');
  if(j?.anchor===anchor)walkingDistances.set(key,w.distance);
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
   walk=verified;showNotice('已切换到开往 '+line.end_stop+' 的上车点，'+distanceLabel(walk)+'。');
  }catch(e){
   if(t!==epoch)return;
   boardingProblem=e.message;showNotice(boardingProblem);
  }finally{if(t===epoch){busy=false;paint()}}
 }
 function previewTransfer(line,index){
  if(historyView||phase!=='lines'||!j||j.complete||busy)return;
  const stop=line.via_stops[index];
  overlay.closeBubble();detailLookup=null;detail={stop:{...stop,mode:'metro'},lines:[{...line,mode:'metro',ready:true}],selected:line.id,locatedIndex:index};
  drawLines(false);h.center(stop);showNotice('正在查看 '+lineNumber(line.name)+' · '+stop.name+'。');paint();
  host.querySelector('[data-stop-index="'+index+'"]')?.scrollIntoView({block:'nearest'});
 }
 async function inspect(stop,retry=false){
  const t=newTask();detailLookup=null;showNotice('正在查看「'+stop.name+'」经停的线路…');paint();
  const known=[...lines,...(detail?.lines||[])];
  const current=()=>t===epoch;
  const render=verified=>{
   if(!current()||!verified.length)return;
   const selected=detail?.selected;
   detail={stop,lines:verified.map(l=>({...l,ready:true})),selected:verified.some(l=>l.id===selected)?selected:null};
   drawLines(false);h.center(stop);paint();
  };
  try{
   const result=service.stationDetails?await service.stationDetails(stop,{known,current,retry,onKnown:render}):{lines:await service.lines(stop)};
   if(!current())return;
   if(result.cityName&&!stop.cityName)stop={...stop,cityName:result.cityName};
   render(result.lines);
   detailLookup=result.partial||!result.lines.length?{stop,reason:result.reason||'暂无可核对的线路。'}:null;
   showNotice(result.lines.length?'正在查看经停线路。':'可重新查询此站详情。');
  }
  catch(e){if(current()){detailLookup={stop,reason:e.message};showNotice('站台详情查询未完成，可重试。')}}
  finally{if(current()){busy=false;paint()}}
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
   answer=full?{title:fallback?'原起点的参考答案':'参考答案',text:prefix+'这是一种可行走法。你的行程仍保留在上方。',origin:fallback?j.origin:j.anchor,legs}:
    {title:'提示 '+Math.min(2,hintLevel),text:prefix+(ride?(hintLevel===1?'先看看「'+ride.from.name+'」附近有哪些线路可乘。':'可以在「'+ride.from.name+'」乘 '+lineNumber(ride.name)+'，在「'+ride.to.name+'」下车。'):'可以尝试从当前位置步行抵达终点。')};
  }
  showNotice('已按需展开。');paint();
 }
 function undo(){
  if(!j?.turns.length)return;const wasComplete=j.complete;
  if(!applyChange(undoJourney(j)))return;if(!wasComplete)visits.pop();radius=j.radius;preplan();nearby();
 }
 function back(){
  if(!active)return;if(historyView){if(historyView.importFile)historyAction('hist-import-close');else if(historyView.confirm)historyAction('hist-cancel');else if(historyView.record)historyAction('hist-list');else closeHistory();return}if(detail){epoch++;busy=false;detail=detailLookup=null;drawLines(true);showNotice('已返回上车线路。');paint()}
  else if(j&&['lines','platform'].includes(phase))nearby();else if(editBase&&!j.turns.length)backToRecord();else if(j?.complete||j?.legs.length)undo();
  else if(j){const current=j;fresh();restoreSetup(current);choices([],()=>{});fog();paint()}
  else if(['pick','search'].includes(phase)){epoch++;busy=false;phase='setup';rows=[];choices([],()=>{});showNotice('已返回起终点设置。');paint()}else exit();
 }
 function locateRideStop(legIndex,stopIndex){
  if(!active)return;
  const source=historyView?.record?historyData?.journeys.find(r=>r.id===historyView.record):j;
  const stop=recordedRideStation(source?.legs[legIndex],stopIndex);if(!stop)return;
  focusedKey='locate-leg-'+legIndex+'-stop-'+stopIndex;
  host.querySelectorAll('.leg-locate').forEach(b=>b.setAttribute('aria-current',String(b.dataset.x===focusedKey)));
  h.focusStop?.(stop);h.stationBubble?.(stop);h.note('已定位到「'+stop.name+'」。点全图可返回行程总览。');
 }
 function act(id){
  if(id.startsWith('locate-leg-')){
   const match=/^locate-leg-(\d+)-stop-(\d+)$/.exec(id);if(match)locateRideStop(+match[1],+match[2]);return;
  }
  if(id.startsWith('hist-')){historyAction(id);return}
  if(id==='edit-history-back'){backToRecord();return}
  if(id.startsWith('recent-')&&role){setEndpoint(recent[Number(id.slice(7))]);return}
  if(id==='preset'){origin=h.example('w');destination=h.example('h');remember('origin',origin);remember('destination',destination);role=null;showNotice('示例已选好。点击开始探索，从西桥头附近找车。');fog();paint();return}
  if(id.startsWith('edit-')){resetEndpointSearch(id.slice(5));if(crossCities)h.focusCity?.(endCities[role]);showNotice('请选择'+roles[role]+'。');paint();host.querySelector('#exp-word')?.focus();return}
  if(id.startsWith('place-')){setEndpoint(rows[+id.slice(6)]);return}
  if(id.startsWith('station-')){board(rows[+id.slice(8)]);return}
  switch(id){
  case 'access':h.access();break;
  case 'cross-city':
   if(h.demo()||j)break;
   crossCities=!crossCities;resetEndpointSearch(role);showNotice(crossCities?'请分别选择起点和终点的城市。':'搜索范围已切换到'+entryCity+'。');paint();break;
  case 'pick':epoch++;busy=false;phase=phase==='pick'?'setup':'pick';rows=[];choices([],()=>{});showNotice(phase==='pick'?'请点击地图，选定'+roles[role]+'。':'已取消地图选点。');paint();break;
  case 'device':device();break;
  case 'swap-ends':swapEndpoints();break;
  case 'start':begin();break;
  case 'near':case 'refresh-near':nearby();break;
  case 'radius-walk':case 'radius-straight':{
   const next=id.slice(7);
   if(!j||next===radiusMode||!applyChange({...j,radiusMode:next}))break;
   radiusMode=next;preplan();nearby();break;
  }
  case 'retry-detail':if(detailLookup)inspect(detailLookup.stop,true);break;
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
  if(b.dataset.x?.startsWith('export-')){exportJourney(b);return}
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
 host.onchange=e=>{
  const field=e.target;
  if(field.id==='hist-city'){setHistoryCity(field.value);return}
  if(field.id==='trip-file'){readTripFile(field.files?.[0]);field.value='';return}
  if(field.dataset.endCity)setEndCity(field.dataset.endCity,field.value);
 };
 return {get active(){return active},get picking(){return active&&!historyView&&!j&&phase==='pick'},get hasJourney(){return !!j},open,openHistory,toggleHistory:()=>historyView?closeHistory():openHistory(),exit,back,mapPick,chooseLine,stopClick,previewTransfer,locateRideStop,
  mapStop(p){if(historyView)return true;if(!active)return false;if(mapPick(p))return true;if(j&&['near','platform'].includes(phase)){const match=rows.find(s=>samePlatform(s,p));if(match)board(match);return true}return stopClick(p)},
  fit(){resetFocus();host.querySelectorAll('.leg-locate[aria-current]').forEach(b=>b.removeAttribute('aria-current'));if(replaying){h.fitJourney?.();return}if(!j){if(origin||destination)h.center(destination||origin);return}if(phase==='lines')drawLines(true);else if(j.legs.length&&h.fitJourney?.())overlay.refresh();else if(['near','platform'].includes(phase))choices(rows,board,j.anchor,radius);else {fog();if(!h.fitJourney?.())h.center(j.destination)}},
  resize(){const box=host.querySelector('#exp-lines');if(box)fitSequence(box);overlay.refresh()},
  refreshTransfers(){if(active&&(historyView?.record||!historyView&&j))paint()},
  cityChanged(value){
   entryCity=canonicalCity(value)||entryCity;
   if(historyView){setHistoryCity(entryCity);return}
   if(!j&&!crossCities){resetEndpointSearch(role);fog();paint()}
  },
  repaint(){if(active){if(phase==='lines')drawLines(false);paint()}},
  device,refreshNear:nearby};
}
