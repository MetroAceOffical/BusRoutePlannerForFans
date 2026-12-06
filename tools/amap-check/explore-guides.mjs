import {trailGuide,trailStyles} from './explore-trail.mjs';
import {icon} from './explore-icons.mjs';
import {esc} from './model.mjs';
import {recordedRideStation,rideStopInfo} from './explore-ride-stops.mjs';

const within=(p,w,h)=>p&&p.x>=0&&p.y>=0&&p.x<=w&&p.y<=h;
const overlaps=(a,b)=>a.left<b.left+b.width&&a.left+a.width>b.left&&a.top<b.top+b.height&&a.top+a.height>b.top;

// Clip in screen space so a route crossing the viewport still has a label
// and a travel direction when both endpoints are off screen.
export function visibleSegments(points,project,w,h){
 const parts=[];let prev=null,len=0;
 for(const point of points){
  const p=project(point);
  if(prev&&p){
   const dx=p.x-prev.x,dy=p.y-prev.y;let lo=0,hi=1;
   for(const [v,d] of [[-dx,prev.x],[dx,w-prev.x],[-dy,prev.y],[dy,h-prev.y]]){
    if(!v){if(d<0){hi=-1;break}}else if(v<0)lo=Math.max(lo,d/v);else hi=Math.min(hi,d/v);
   }
   if(hi>lo){const size=Math.hypot(dx,dy),length=(hi-lo)*size;if(length>.01){
    parts.push({x:prev.x+dx*lo,y:prev.y+dy*lo,ux:dx/size,uy:dy/size,start:len,length});len+=length;
   }}
  }
  prev=p;
 }
 return {parts,len};
}
function along({parts},n){
 const s=parts.find(s=>n<=s.start+s.length)||parts.at(-1);if(!s)return null;
 const d=Math.max(0,Math.min(s.length,n-s.start));return {x:s.x+s.ux*d,y:s.y+s.uy*d,angle:Math.atan2(s.uy,s.ux)*180/Math.PI};
}
const ns='http://www.w3.org/2000/svg';
const empty=[];
const circularArrows='M-5 0a5 5 0 0 1 8-4m0-3v3H0m5 4a5 5 0 0 1-8 4m0 3V4h3';
const coordinate=(x,y)=>Math.round(x*10)/10+' '+Math.round(y*10)/10;
function walkStroke(points,project,w,h){
 const {parts}=visibleSegments(points,project,w,h);
 let end='',d='';
 for(const s of parts){
  const start=coordinate(s.x,s.y);
  if(start!==end)d+='M'+start;
  end=coordinate(s.x+s.ux*s.length,s.y+s.uy*s.length);
  d+='L'+end;
 }
 return d?'<path class="trail-transfer-walk" stroke="'+trailStyles.walk.color+'" d="'+d+'"/>':'';
}
export function createTrailLabels(stage,project,{showStations=()=>false,onStation}={}){
 const doc=stage.ownerDocument,layer=doc.createElement('div'),ink=doc.createElementNS(ns,'svg');
 const stationLayer=doc.createElement('div');stationLayer.className='trail-stations';
 layer.className='trail-guide';layer.setAttribute('aria-hidden','true');stage.append(layer);layer.append(ink);
 stage.append(stationLayer);
 let previous=null,cards=[],pathLabels=[],stops=[],paths=[],stations=[],lineLabels=true,transferLabels=true;
 function setVisibility({lines=true,transfers=true}={}){
  const changed=lines!==lineLabels||transfers!==transferLabels;
  lineLabels=lines;transferLabels=transfers;
  return changed;
 }
 function addCard(role,name,route){
  const el=doc.createElement('div');el.className='trail-card';el.dataset.role=role;el.hidden=true;
  const badge=route?.label?'<span class="trail-line-badge">'+icon(route.mode)+'<b>'+esc(route.label)+'</b></span>':'';
  if(route)el.style.setProperty('--trail-color',trailStyles[route.mode].color);
  const card={el,name:null,badge};
  setName(card,name);layer.append(el);cards.push(card);return card;
 }
 function setName(card,name){
  if(card.name===name)return;
  card.name=name;card.el.innerHTML=(name?'<strong>'+esc(name)+'</strong>':'')+card.badge;
 }
 function set(legs){
  if(!legs?.length)legs=empty;if(previous===legs)return false;previous=legs;
  for(const {el} of cards)el.remove();cards=[];ink.replaceChildren();layer.hidden=!legs.length;
  stationLayer.replaceChildren();stations=[];
  const seen=new Set();
  for(const [legIndex,leg] of legs.entries()){
   if(leg.type!=='ride')continue;
   const {stopNames}=rideStopInfo(leg);
   if(!stopNames)continue;
   for(let index=1;index<stopNames.length-1;index++){
    const stop=recordedRideStation(leg,index);if(!stop)continue;
    const key=JSON.stringify([stop.name,stop.location]);if(seen.has(key))continue;
    seen.add(key);stations.push({stop,legIndex,index});
   }
  }
  const guide=trailGuide(legs);paths=guide.paths;
  const transfers=guide.stops.filter(s=>s.role==='transfer');
  stops=transfers.map(s=>({...s,expanded:false,
   summary:addCard('transfer',s.from.name,s.to.route),
   alight:addCard('transfer-alight',s.from.name,s.from.route),
   board:addCard('transfer-board',s.to.name,s.to.route)}));
  for(const s of guide.stops)if(s.role!=='transfer'){
   stops.push({...s,card:addCard(s.role,s.name,s.role==='board'?s.route:null)});
  }
  pathLabels=paths.filter(p=>p.label).map(p=>({path:p,card:addCard('path','',p)}));
  return true;
 }
 function stationElements(s){
  const activate=()=>onStation?.(s.legIndex,s.index);
  const button=doc.createElement('button');button.className='trail-station';button.type='button';
  button.dataset.rideStop=s.legIndex+'-'+s.index;
  button.title=s.stop.name;button.setAttribute('aria-label',s.stop.name);
  button.style.setProperty('--trail-color',trailStyles[s.stop.mode].color);
  button.onclick=activate;stationLayer.append(button);
  s.button=button;s.card=addCard('station',s.stop.name);s.card.el.onclick=activate;
 }
 function placeCard({el},p,w,h,boxes,gap){
  el.hidden=false;const width=el.offsetWidth,height=el.offsetHeight;
  const offsets=[[gap,-height/2],[-gap-width,-height/2],[gap,-gap-height],[-gap-width,-gap-height],
   [gap,gap],[-gap-width,gap],[-width/2,-gap-height],[-width/2,gap],
   [gap*2,-height-34],[-width-gap*2,34],[gap*2,34],[-width-gap*2,-height-34]];
  for(const [dx,dy] of offsets){
   const left=Math.max(4,Math.min(w-width-4,p.x+dx)),top=Math.max(4,Math.min(h-height-4,p.y+dy));
   const box={left:left-2,top:top-2,width:width+4,height:height+4};
   if(width>w-8||height>h-8||boxes.some(b=>overlaps(b,box)))continue;
   boxes.push(box);el.style.transform='translate('+Math.round(left)+'px,'+Math.round(top)+'px)';
   el.style.textAlign=left+width/2<p.x?'right':'left';
   return;
  }
  el.hidden=true;
 }
 function paint(w,h,reserved,bubblePoint){
  if((!cards.length&&!paths.length)||!w||!h)return;
  const clip=new Map(paths.map(p=>[p,visibleSegments(p.points,project,w,h)]));
  const marks=[],walks=[],labels=[],boxes=[...reserved],bounds=stage.getBoundingClientRect();
  const bubble=bubblePoint?project(bubblePoint):null;
  const showName=p=>!bubble||Math.hypot(p.x-bubble.x,p.y-bubble.y)>.5;
  // Keep selectable platform numbers and endpoints visible next to the labels.
  for(const pin of stage.querySelectorAll('.atlas-pin.number,.journey-map-end,#expSampleChoices [data-choice],.explore-bubble:not([hidden])')){
   const b=pin.getBoundingClientRect();if(b.width&&b.height)boxes.push({left:b.left-bounds.left-2,top:b.top-bounds.top-2,width:b.width+4,height:b.height+4});
  }
  for(const {el} of cards)el.hidden=true;
  const show=showStations(),stationLabels=[];
  for(const s of stations){
   const p=show?project(s.stop.location):null;
   if(!within(p,w,h)){if(s.button)s.button.hidden=true;continue}
   if(!s.button)stationElements(s);
   s.button.hidden=false;s.button.style.left=p.x+'px';s.button.style.top=p.y+'px';
   boxes.push({left:p.x-6,top:p.y-6,width:12,height:12});
   if(showName(p))stationLabels.push({card:s.card,p});
  }
  function addStop(p,glyph,card){
   if(!within(p,w,h))return;
   const radius=glyph==='transfer'?10:glyph?9:4;
   boxes.push({left:p.x-radius,top:p.y-radius,width:radius*2,height:radius*2});
   const circle='<circle class="trail-stop" r="'+radius+'"/>';
   const sign=glyph==='transfer'?'<path class="trail-transfer-glyph" d="'+circularArrows+'"/>':
    glyph?'<text class="trail-stop-glyph" text-anchor="middle" dy=".35em">'+glyph+'</text>':'';
   marks.push('<g transform="translate('+coordinate(p.x,p.y)+')">'+circle+sign+'</g>');
   if(card&&showName(p))labels.push({card,p,gap:radius+5});
  }
  for(const s of stops){
   if(s.role!=='transfer'){
    addStop(project(s.location),transferLabels?(s.role==='board'?'上':'下'):'',transferLabels?s.card:null);
    continue;
   }
   const a=project(s.from.location),b=project(s.to.location);
   // Compare projected pixels so the same geometry works on both the live map and the sample.
   s.expanded=!!a&&!!b&&Math.hypot(a.x-b.x,a.y-b.y)>=(s.expanded?40:50);
   if(transferLabels&&s.expanded){
    if(s.walk)walks.push(walkStroke(s.walk,project,w,h));
    addStop(a,'下',s.alight);addStop(b,'上',s.board);
   }else{
    const useAlight=within(a,w,h);
    setName(s.summary,useAlight?s.from.name:s.to.name);
    addStop(useAlight?a:b,transferLabels?'transfer':'',transferLabels?s.summary:null);
   }
  }
  if(lineLabels)for(const {path,card} of pathLabels){
   const seg=clip.get(path);
   if(seg.len>=32)labels.push({card,p:along(seg,seg.len/2),gap:9});
  }
  for(const {card,p,gap} of labels)placeCard(card,p,w,h,boxes,gap);
  for(const {card,p} of stationLabels)placeCard(card,p,w,h,boxes,10);
  const arrows=[];
  for(const [path,seg] of clip){
   if(seg.len<22)continue;
   const count=Math.min(45,Math.max(1,Math.floor(seg.len/94)));
   for(let i=0;i<count;i++){
    const p=along(seg,(i+.5)*seg.len/count);
    if(boxes.some(b=>overlaps(b,{left:p.x-5,top:p.y-5,width:10,height:10})))continue;
    arrows.push('<path class="trail-arrow" transform="translate('+p.x+' '+p.y+') rotate('+p.angle+')" fill="'+trailStyles[path.mode].color+'" d="M-6 -5L5 0L-6 5L-3 0Z"/>');
   }
  }
  ink.innerHTML=walks.join('')+arrows.join('')+marks.join('');
 }
 set(empty);return {set,setVisibility,paint,get active(){return stops.length>0||paths.length>0||stations.length>0}};
}
