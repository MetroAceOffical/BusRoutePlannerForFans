import {point,esc as E} from './model.mjs';
import {demoLocation,demoXY,demoStop} from './explore-demo.mjs';
import {sampleScene,P} from './sample.mjs';
import {sdkPosition} from './scene.mjs';
import {trailStyles} from './explore-trail.mjs';
import {mapOverlayScale,sampleOverlayScale} from './map-scale.mjs';

export function exploreMap(get){
 const el=id=>document.getElementById(id),svg=el('map'),stage=el('mapStage'),choicesEl=el('expSampleChoices'),trailEl=el('expSampleTrail');
 let trails=[],trailStrokes=[],key='',lastLegs=null,current=[],choiceFn=null,mid=null,rad=0,sampleLines=[],sampleBoard=null,sampleFocus='',scale=1,target=null;
 const xy=(p)=>demoXY(point(p));
 function project(loc){
  const {map}=get();
  if(map){const p=map.lngLatToContainer(sdkPosition(loc));return p?{x:p.x??p.getX?.(),y:p.y??p.getY?.()}:null}
  const m=svg.getScreenCTM();if(!m)return null;
  const [x,y]=xy(loc),p=new DOMPoint(x,y).matrixTransform(m),r=stage.getBoundingClientRect();return {x:p.x-r.left,y:p.y-r.top};
 }
 function picked(e){
  const id=e.target.closest('[data-station]')?.dataset.station;if(id)return demoStop(id);
  const m=svg.getScreenCTM();if(!m)return null;const p=new DOMPoint(e.clientX,e.clientY).matrixTransform(m.inverse());
  if(p.x<0||p.x>840||p.y<0||p.y>485)return null;return {name:'地图选点',location:demoLocation(p.x,p.y),demo:true};
 }
 function camera(){
  const w=840/scale,h=485/scale,[x,y]=target?xy(target):[420,242.5];
  svg.setAttribute('viewBox',[Math.max(0,Math.min(840-w,x-w/2)),Math.max(0,Math.min(485-h,y-h/2)),w,h].join(' '));
 }
 function sample(){
  trailEl.style?.setProperty('--map-overlay-scale',sampleOverlayScale(scale));
  camera();sampleScene(sampleBoard,sampleLines,sampleFocus,null,scale);
  const [cx,cy]=mid?xy(mid.location):[0,0];
  choicesEl.innerHTML=(mid?'<circle cx="'+cx+'" cy="'+cy+'" r="'+(rad/5)+'" fill="var(--ui-accent)" fill-opacity=".11" stroke="var(--ui-accent)" stroke-dasharray="4 3" pointer-events="none"/>':'')+current.map((p,i)=>{
   const [x,y]=xy(p.location);return '<g transform="translate('+x+' '+y+')" data-choice="'+i+'" role="button" tabindex="0" aria-label="'+E('选择 '+p.name)+'"><circle r="11" fill="var(--ui-accent)" stroke="var(--maplabel)" stroke-width="2"/><text y="4" text-anchor="middle" fill="var(--ui-on-accent)" font-size="11">'+(i+1)+'</text></g>';
  }).join('');
 }
 function choose(e){const b=e.target.closest('[data-choice]');if(!b)return;e.preventDefault();e.stopPropagation();choiceFn?.(current[+b.dataset.choice])}
 choicesEl.addEventListener('click',choose);choicesEl.addEventListener('keydown',e=>{if(['Enter',' '].includes(e.key))choose(e)});
 function choices(items,fn,anchor=null,radius=0){
  const {map,scene}=get();if(map){scene.choices(items.map(item=>({item})),i=>fn(items[i]),anchor?.location,radius);return}
  current=items;choiceFn=fn;mid=anchor;rad=radius;sampleLines=[];sampleBoard=null;sampleFocus='';if(anchor){scale=1.65;target=anchor.location}else{scale=1;target=null}sample();
 }
 function lines(stop,ls,focus,fit){
  const {map,scene}=get();if(map){scene.detail(stop,ls,focus,null);if(fit)scene.fit(focus);return}
  current=[];mid=null;sampleBoard=stop;sampleLines=ls;sampleFocus=focus;if(fit){scale=1;target=null}sample();
 }
 function center(p){
  const {map}=get();if(map){map.setZoomAndCenter(Math.max(16,map.getZoom()),sdkPosition(p.location),true);return}
  target=p.location;scale=1.8;sample();
 }
 let focusPin=null;
 function clearFocus(){
  if(focusPin){focusPin.map.remove([focusPin.marker]);focusPin=null}
  el('expSampleFocus')?.replaceChildren();
 }
 function focusStop(p){
  clearFocus();const pos=point(p?.location);if(!pos)return;
  const {map,A}=get();
  if(map){
   const label=document.createElement('span');label.className='journey-stop-focus';label.textContent=p.name;
   const marker=new A.Marker({position:sdkPosition(pos),content:label,anchor:'bottom-center',offset:new A.Pixel(0,-5),bubble:true,zIndex:255,title:p.name});
   map.add(marker);focusPin={map,marker};map.setZoomAndCenter(Math.max(17,map.getZoom()),sdkPosition(pos),true);
  }else{
   target=pos;scale=2.6;sample();const [x,y]=xy(pos);
   el('expSampleFocus').innerHTML='<g transform="translate('+x+' '+y+')"><circle r="5" fill="var(--ui-accent)" stroke="var(--maplabel)" stroke-width="2"/><text y="-9" text-anchor="middle" fill="var(--ui-text)" stroke="var(--ui-surface)" stroke-width="3" paint-order="stroke" font-size="11" font-weight="700">'+E(p.name)+'</text></g>';
  }
 }
 function cameraState(){
  const {map}=get();return map?{zoom:map.getZoom(),position:point(map.getCenter())}:{scale,target};
 }
 function restoreCamera(c){
  if(!c)return;const {map}=get();
  if(map&&c.position)map.setZoomAndCenter(c.zoom,sdkPosition(c.position),true);
  else if(!map&&c.scale){scale=c.scale;target=c.target;sample()}
 }
 function trail(legs,ends){
  const {map,A}=get();const sig=JSON.stringify([!!map,ends.map(p=>p&&[p.name,p.location])]);
  if(sig===key&&legs===lastLegs)return;key=sig;lastLegs=legs;if(map&&trails.length)map.remove(trails);trails=[];trailStrokes=[];trailEl.replaceChildren();
  const path=l=>(l.path||[]).map(point).filter(Boolean);
  const style=l=>trailStyles[l.type==='walk'?'walk':l.mode==='metro'?'metro':'bus'];
  const visible=legs.filter(l=>!l.pathMissing&&(l.type==='ride'||l.type==='walk'&&l.distance!==0&&l.distanceBasis!=='straight'));
  if(map){
   const zoomScale=mapOverlayScale(map.getZoom());
   for(const leg of visible){
    const pts=path(leg),s=style(leg);
    if(pts.length<2)continue;
    const width=Math.round(s.width*zoomScale*10)/10;
    const polyline=new A.Polyline({path:pts,strokeColor:s.color,strokeWeight:width,strokeOpacity:1,strokeStyle:s.dashed?'dashed':'solid',lineJoin:'round',bubble:true,zIndex:65});
    trails.push(polyline);trailStrokes.push({polyline,width,baseWidth:s.width});
   }
   ends.forEach((p,i)=>{if(!p)return;const label=document.createElement('span');label.className='journey-map-end';label.textContent=i?'终':'起';label.title=p.name;
    trails.push(new A.Marker({position:sdkPosition(p.location),content:label,anchor:'bottom-left',offset:new A.Pixel(8,-7),bubble:true,zIndex:98}))});
   if(trails.length)map.add(trails);
  }else{
   trailEl.innerHTML=visible.map(l=>'<polyline points="'+path(l).map(p=>xy(p).join(',')).join(' ')+'" fill="none" stroke="'+style(l).color+'" vector-effect="non-scaling-stroke" style="--trail-stroke:'+style(l).width+'px" '+(style(l).dashed?'stroke-dasharray="6 4"':'')+'/>').join('')+
    ends.map((p,i)=>{if(!p)return '';const [x,y]=xy(p.location);return '<g transform="translate('+(x+9)+' '+(y-23)+')"><rect width="18" height="18" fill="var(--ui-accent)"/><text x="9" y="13" text-anchor="middle" font-size="12" fill="var(--ui-on-accent)">'+(i?'终':'起')+'</text></g>'}).join('');
  }
 }
 function resizeTrail(){
  if(!trailStrokes.length)return;
  const zoomScale=mapOverlayScale(get().map.getZoom());
  for(const stroke of trailStrokes){
   const width=Math.round(stroke.baseWidth*zoomScale*10)/10;
   if(width!==stroke.width){
    stroke.width=width;
    stroke.polyline.setOptions({strokeWeight:width});
   }
  }
 }
 function fitJourney(){
  const {map}=get();
  if(map){if(!trails.length)return false;map.setFitView([...trails],true,[40,45,45,45],17)}
  else{if(!trailEl.childElementCount)return false;scale=1;target=null;sample()}
  return true;
 }
 function clear(){trail([],[]);choicesEl.replaceChildren();current=[];mid=null;sampleLines=[];sampleBoard=null;scale=1;target=null;key=''}
 function zoom(by){scale=Math.max(1,Math.min(3,scale+by*.5));sample()}
 return {project,picked,choices,lines,center,trail,resizeTrail,fitJourney,clear,zoom,focusStop,clearFocus,cameraState,restoreCamera};
}
