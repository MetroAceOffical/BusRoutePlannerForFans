import {coordinate,esc,lineNumber} from './model.mjs';
import {badgeMarkup} from './metro-transfers.mjs';
import {recordedRideStation,rideStopInfo} from './explore-ride-stops.mjs';
import {trailStyles} from './explore-trail.mjs';

// A common 24-unit grid keeps these marks legible in the compact map controls.
const shapes={
 edit:'<path d="m14.5 5.5 4 4M4 20l4.7-1 12-12a2.8 2.8 0 0 0-4-4l-12 12L4 20Z"/>',
 walk:'<circle cx="14.5" cy="4" r="2" fill="currentColor" stroke="none"/><path d="m7 13 1.7-4 3.8-1.5 2.4 4.2 3.5 1.6m-6-5.8-1.7 7 3.8 2.7 1.5 4.1m-5.4-6.1-2 3.8-3.1 2"/>',
 bus:'<rect x="4" y="3" width="16" height="16" rx="3"/><path d="M4 7h16M4 13h16M2 8v4m20-4v4M7 19v2m10-2v2"/><circle cx="7.5" cy="16" r="1" fill="currentColor" stroke="none"/><circle cx="16.5" cy="16" r="1" fill="currentColor" stroke="none"/>',
 metro:'<path d="M6 15V7c0-3.2 2.3-5 6-5s6 1.8 6 5v8c0 1.2-.8 2-2 2H8c-1.2 0-2-.8-2-2ZM6 7h12M6 12h12m-9 5-4 5m10-5 4 5M7 20h10"/><path d="M9.5 14.5h.3m4.4 0h.3"/>',
 history:'<path d="M3 4v5h5"/><path d="M3.8 8.5a8.5 8.5 0 1 1-.2 6.4M12 7v5l3.5 2.1"/>',
 origin:'<circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="3" fill="currentColor" stroke="none"/>',
 destination:'<path d="M5 21V3m0 1c4-3 8 3 14 0v9c-6 3-10-3-14 0"/>',
 search:'<circle cx="10.5" cy="10.5" r="6.5"/><path d="m16 16 5 5"/>',
 place:'<path d="M19 10c0 5-7 11-7 11S5 15 5 10a7 7 0 1 1 14 0Z"/><circle cx="12" cy="10" r="2.3"/>',
 device:'<circle cx="12" cy="12" r="6.5"/><circle cx="12" cy="12" r="2.2" fill="currentColor" stroke="none"/><path d="M12 2v3.5m0 13V22M2 12h3.5m13 0H22"/>',
 check:'<path d="m4 12 5 5L20 6"/>',
 delete:'<path d="M4 6h16M9 6V3h6v3m-9 0 1 15h10l1-15M10 10v7m4-7v7"/>',
 back:'<path d="M20 12H4m7-7-7 7 7 7"/>',
 undo:'<path d="m8 3-5 5 5 5M4 8h9a6 6 0 1 1 0 12h-2"/>',
 reset:'<path d="M3 4v6h6M3.8 9.5A8.5 8.5 0 1 1 4 16"/>',
 fit:'<path d="M3 9V3h6m6 0h6v6m0 6v6h-6m-6 0H3v-6"/><circle cx="12" cy="12" r="2.5"/>',
 info:'<circle cx="12" cy="12" r="9"/><path d="M12 11v6"/><circle cx="12" cy="7.5" r="1" fill="currentColor" stroke="none"/>',
 explore:'<circle cx="5" cy="18" r="2.5"/><circle cx="19" cy="6" r="2.5"/><path d="M5 15.5V8a3.5 3.5 0 0 1 7 0v8a3.5 3.5 0 0 0 7 0V8.5"/>',
 close:'<path d="m5 5 14 14M19 5 5 19"/>',
 collapse:'<path d="m5 15 7-7 7 7"/>',
 hint:'<path d="M9 18c0-4-4-4.3-4-9a7 7 0 0 1 14 0c0 4.7-4 5-4 9Zm1 3h4"/>',
 plus:'<path d="M4 12h16m-8-8v16"/>',
 minus:'<path d="M4 12h16"/>',
 direction:'<path d="M4 8h16l-4-4m4 12H4l4 4"/>',
 swapVertical:'<path d="M8 20V4m-4 4 4-4 4 4m4-4v16m-4-4 4 4 4-4"/>',
 crossCity:'<path d="M3 20V10h6v10m6 0V5h6v15M2 20h20M9 14h6m-3-3 3 3-3 3"/>',
 straight:'<path d="M5 18 19 6M4 13v6h6m4-14h6v6"/>',
 lineLabels:'<rect x="3" y="5" width="18" height="14" rx="2"/><path d="M7 10h10M7 14h7"/>',
 transferLabels:'<path d="M3 8h15m-4-4 4 4-4 4M21 16H6m4-4-4 4 4 4"/>',
 download:'<path d="M12 3v12m-4-4 4 4 4-4M5 16v5h14v-5"/>',
 mapImage:'<path d="m3 5 6-2 6 2 6-2v16l-6 2-6-2-6 2V5Zm6-2v16m6-14v16"/>',
 upload:'<path d="M12 15V3m-4 4 4-4 4 4M5 16v5h14v-5"/>',
 platforms:'<path d="M9 15c-3-3-5-5-5-8a5 5 0 0 1 10 0c0 3-2 5-5 8Z"/><circle cx="9" cy="7" r="1.5"/><path d="M17 9a4 4 0 0 1 4 4c0 3-2 5-4 7-2-2-3-4-4-5"/><circle cx="17" cy="13" r="1"/>',
 refresh:'<path d="M20 10a8 8 0 0 0-13-5L4 8m0-5v5h5m-5 6a8 8 0 0 0 13 5l3-3m0 5v-5h-5"/>',
 home:'<path d="m3 10 9-7 9 7M5 9v12h5v-6h4v6h5V9"/>',
 share:'<circle cx="6" cy="12" r="2.5"/><circle cx="18" cy="5" r="2.5"/><circle cx="18" cy="19" r="2.5"/><path d="m8.3 10.7 7.4-4.4m-7.4 7 7.4 4.4"/>',
 copy:'<rect x="8" y="8" width="12" height="12" rx="1"/><path d="M16 4H4v12"/>',
 schedule:'<circle cx="12" cy="12" r="8.5"/><path d="M12 7v5l3 2"/>',
 sequenceList:'<path d="M6 4v16m6-16h8m-8 8h8m-8 8h8"/><path d="M5 4h2m-2 8h2m-2 8h2" stroke-width="3.5"/>',
 sequenceSnake:'<path d="M4 5h13a3 3 0 0 1 0 6H7a3 3 0 0 0 0 6h13"/><circle cx="4" cy="5" r="2" fill="currentColor" stroke="none"/><circle cx="20" cy="17" r="2" fill="currentColor" stroke="none"/>',
};
export function icon(name){
 if(!Object.hasOwn(shapes,name))return '';
 return '<svg class="journey-icon" data-icon="'+name+'" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">'+shapes[name]+'</svg>';
}

function terminalMark(label){
 return '<span class="journey-terminal-mark" aria-hidden="true">'+label[0]+'</span>';
}

export function journeyPair({origin,destination}){
 return '<div class="journey-pair">'+[['起点',origin],['终点',destination]].map(([label,p])=>
  '<div class="journey-pair-row">'+terminalMark(label)+'<strong><span class="sr">'+label+' </span>'+esc(p.name)+'</strong></div>'
 ).join('')+'</div>';
}

function terminalNode(label,p){
 if(!p)return '';
 const detail=p.address||p.side||[p.cityName,coordinate(p.location)].filter(Boolean).join(' · ');
 return '<li class="leg-node leg-terminal">'+terminalMark(label)+'<div class="leg-copy"><strong class="leg-title"><span class="sr">'+label+' </span>'+
  esc(p.name)+'</strong>'+(detail?'<small>'+esc(detail)+'</small>':'')+'</div></li>';
}

export function journeyLegs(legs,locatable=false,transfers,{origin,destination,complete}={}){
 if(!legs.length)return '';
 const rows=legs.map((leg,index)=>{
  const distance=Number.isFinite(leg.distance)&&leg.distance>=0?Math.round(leg.distance)+' 米':'';
  if(leg.type==='walk'){
   const straight=leg.distanceBasis==='straight',arrival=straight&&legs[index+1]?.type!=='ride';
   const label=arrival?'按半径确认到达 · 直线 ':straight?'直线估算 ':'步行 ';
   const glyph=arrival?'destination':straight?'straight':'walk';
   return '<li class="leg-node leg-walk"><span class="leg-symbol">'+icon(glyph)+'</span><div class="leg-copy"><strong class="leg-title">'+
    label+(distance||'距离待核实')+'</strong><span class="sr">从 '+esc(leg.from?.name||'起点')+' 到 '+esc(leg.to?.name||'终点')+'</span></div></li>';
  }
  const mode=leg.mode==='metro'?'metro':'bus';
  const {end_stop,stopNames,stopsSource}=rideStopInfo(leg),line=esc(lineNumber(leg.name));
  function stopLabel(name,i){
    const stop=recordedRideStation(leg,i),pos=stop?.location,canLocate=locatable&&stop;
    const content=canLocate?'<button type="button" class="leg-locate" data-x="locate-leg-'+index+'-stop-'+i+'" title="在地图上定位'+esc(name)+'" aria-label="在地图上定位'+esc(name)+'">'+esc(name)+'</button>':esc(name);
    return content+(stopNames?badgeMarkup(transfers?.({name,location:pos},leg)):'');
  }
  const source=stopsSource==='current'?'<small class="leg-source">按当前线路补全</small>':'';
  const distanceText=distance?'<small class="leg-distance">'+distance+'</small>':'';
  const count=stopNames?'还有 '+(stopNames.length-1)+' 站':'';
  const middle=stopNames?.slice(1,-1)||[];
  const stops=stopNames&&(middle.length||distance||source)?
   '<details class="leg-stops" data-leg-index="'+index+'"><summary>'+count+'<span class="sr">（'+line+'途经站点）</span></summary>'+
   (source||distanceText?'<div class="leg-notes">'+source+distanceText+'</div>':'')+
   (middle.length?'<div class="leg-timeline" role="list" aria-label="途经站点">'+middle.map((name,i)=>
    '<div role="listitem">'+stopLabel(name,i+1)+'</div>').join('')+'</div>':'')+'</details>':
   '<small class="leg-unavailable">'+(count||'途经站序未记录')+'</small>'+distanceText;
  return '<li class="leg-ride" style="--leg-route:'+trailStyles[mode].color+'"><div class="leg-node leg-board"><span class="leg-symbol">'+icon(mode)+
   '</span><div class="leg-copy"><strong class="leg-title"><span class="sr">上车 </span>'+stopLabel(leg.from?.name||'上车站',stopNames?0:undefined)+'</strong>'+
   '<div class="leg-heading"><span class="leg-line-number"><span class="sr">'+(mode==='metro'?'地铁':'公交')+' </span>'+line+
   '</span><span class="leg-direction">'+(end_stop?'往 '+esc(end_stop):'方向未记录')+'</span></div></div></div>'+
   '<div class="leg-ride-body">'+stops+'</div>'+
   '<div class="leg-node leg-alight"><span class="leg-symbol" aria-hidden="true"></span><strong class="leg-title"><span class="sr">下车 </span>'+
   stopLabel(leg.to?.name||'下车站',stopNames?stopNames.length-1:undefined)+'</strong></div></li>';
 });
 return '<ol class="journey-legs" role="list">'+terminalNode('起点',origin)+rows.join('')+(complete?terminalNode('终点',destination):'')+'</ol>';
}

const actions={
 'hist-edit':'edit','edit-history-back':'history',
 device:'device',pick:'place','swap-ends':'swapVertical',start:'explore',finish:'destination',retryfinish:'reset',near:'place','refresh-near':'refresh',return:'back',
 undo:'undo',hint:'hint',answer:'explore',closehelp:'collapse',history:'history',
 'hist-close':'close','hist-list':'back','hist-use':'explore','hist-delete':'delete','hist-clear':'delete','hist-confirm':'delete','hist-cancel':'close',
 'hist-tab-origin':'origin','hist-tab-destination':'destination','hist-tab-journeys':'history',
 'edit-origin':'origin','edit-destination':'destination',delete:'delete',
 share:'share','copy-share':'copy','close-share':'close',
 'cross-city':'crossCity','radius-walk':'walk','radius-straight':'straight','retry-detail':'refresh',
 'hist-export-all':'download','hist-import':'upload',
 'hist-import-close':'close','hist-import-save':'check'
};
const iconOnlyActions=new Set(['device','pick','swap-ends','refresh-near','undo','closehelp','history','hist-close','hist-list','hist-use','hist-delete','delete','share','copy-share','close-share','cross-city','radius-walk','radius-straight','retry-detail','hist-export-all','hist-import','hist-import-close','hist-import-save']);
const buttonBody=(glyph,label,iconOnly)=>glyph+'<span'+(iconOnly?' class="sr"':'')+'>'+esc(label)+'</span>';
export function actionButton(action,label,css='btn',disabled=false,pressed){
 let name=Object.hasOwn(actions,action)?actions[action]:'';
 if(!name&&/^recent-/.test(action))name='history';
 if(!name&&/^place-/.test(action))name='place';
 const glyph=icon(name),iconOnly=iconOnlyActions.has(action);
 return '<button type="button" class="'+esc(css)+(glyph?' journey-action':'')+(iconOnly?' journey-icon-only':'')+
  '" data-x="'+esc(action)+'" title="'+esc(label)+'" aria-label="'+esc(label)+'"'+(disabled?' disabled':'')+
  (pressed===undefined?'':' aria-pressed="'+pressed+'"')+'>'+
  (glyph?buttonBody(glyph,label,iconOnly):esc(label))+'</button>';
}

export function journeyExportMenu(label='导出当前行程'){
 return '<details class="journey-export"><summary class="btn journey-action journey-icon-only" title="'+esc(label)+'" aria-label="'+esc(label)+'">'+
  icon('download')+'</summary><div class="journey-export-options">'+
  [['export-text','行程文字','copy'],['export-map','线路图','mapImage'],['export-detail','行程长图','sequenceList'],['export-json','行程文件','download']]
   .map(([action,name,glyph])=>'<button type="button" class="btn journey-action" data-x="'+action+'">'+icon(glyph)+name+'</button>').join('')+
  '<small class="journey-export-status" role="status"></small></div></details>';
}

const compactIcons=new Set(['info','device','close','search','undo','back','home','reset','fit','plus','minus','collapse']);
export function decorateAction(button,name,label,iconOnly=compactIcons.has(name)){
 const glyph=icon(name);
 button.setAttribute('aria-label',label);
 button.setAttribute('title',label);
 button.classList.toggle('journey-action',!!glyph);
 button.classList.toggle('journey-icon-only',!!glyph&&iconOnly);
 if(glyph)button.innerHTML=buttonBody(glyph,label,iconOnly);
 else button.textContent=label;
}

export function decorateMapControls(doc){
 // Fullscreen and exploration toggles already own an SVG and update their
 // child labels at runtime. Other dynamic text controls retain that ownership.
 for(const [selector,name] of [
  ['#navBack','back'],['#navReset','home'],['#resetZoom','fit'],['#zoomIn','plus'],['#zoomOut','minus'],
  ['#stopRetry','reset'],['#searchForm > .primary','search'],['#closeAccess','close']
 ]){
  const button=doc.querySelector(selector);
  if(!button)continue;
  const label=button.getAttribute('aria-label')||button.textContent.trim(),hint=button.getAttribute('title');
  decorateAction(button,name,label);
  if(hint)button.setAttribute('title',hint);
 }
}
