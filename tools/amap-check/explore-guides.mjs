import {trailGuide,trailStyles} from './explore-trail.mjs';
import {icon} from './explore-icons.mjs';
import {esc} from './model.mjs';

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
export function createTrailLabels(stage,project){
 const doc=stage.ownerDocument,layer=doc.createElement('div'),ink=doc.createElementNS(ns,'svg');
 layer.className='trail-guide';layer.setAttribute('aria-hidden','true');stage.append(layer);layer.append(ink);
 let previous=null,cards=[],paths=[];
 function addCard(role,head,rows,feature){
  const el=doc.createElement('div');el.className='trail-card';el.dataset.role=role;el.hidden=true;
  el.innerHTML=(head?'<strong>'+esc(head)+'</strong>':'')+rows.map(row=>'<span>'+icon(row.mode)+'<b>'+esc(row.text)+'</b></span>').join('');
  const mode=feature.mode||rows.at(-1)?.mode||'bus';el.style.setProperty('--trail-color',trailStyles[mode].color);
  layer.append(el);cards.push({el,feature,role});
 }
 function set(legs){
  if(!legs?.length)legs=empty;if(previous===legs)return false;previous=legs;
  for(const {el} of cards)el.remove();cards=[];ink.replaceChildren();layer.hidden=!legs.length;
  const guide=trailGuide(legs);paths=guide.paths;
  // Transfers get first choice of screen space, followed by alighting and boarding.
  for(const role of ['transfer','alight','board'])for(const s of guide.stops)if(s.role===role)addCard(role,s.title,s.rows,s);
  for(const p of paths)addCard('path','',[{mode:p.mode,text:p.label}].concat(p.detail?[{mode:'',text:p.detail}]:[]),p);
  return true;
 }
 function paint(w,h,reserved){
  if(!cards.length||!w||!h)return;
  const clip=new Map(paths.map(p=>[p,visibleSegments(p.points,project,w,h)]));
  const marks=[],boxes=[...reserved],bounds=stage.getBoundingClientRect();
  // Keep selectable platform numbers and endpoints visible next to the labels.
  for(const pin of stage.querySelectorAll('.atlas-pin.number,.journey-map-end,.journey-stop-focus,#expSampleFocus g,#expSampleChoices [data-choice],.explore-bubble:not([hidden])')){
   const b=pin.getBoundingClientRect();if(b.width&&b.height)boxes.push({left:b.left-bounds.left-2,top:b.top-bounds.top-2,width:b.width+4,height:b.height+4});
  }
  for(const c of cards){
   const {el,role,feature:f}=c;let p;
   if(role==='path'){const seg=clip.get(f);p=seg.len>=32?along(seg,seg.len/2):null}
   else{p=project(f.location);if(!within(p,w,h)&&f.alternate)p=project(f.alternate)}
   if(!within(p,w,h)){el.hidden=true;continue}
   if(role!=='path')marks.push('<circle class="trail-stop" cx="'+p.x+'" cy="'+p.y+'" r="'+(role==='transfer'?6:4)+'"/>');
   el.hidden=false;const width=el.offsetWidth,height=el.offsetHeight;
   const gap=role==='path'?9:17;
   const offsets=[[gap,-gap-height],[-gap-width,-gap-height],[gap,gap],[-gap-width,gap],[-width/2,-gap-height],[-width/2,gap],[gap,-height/2],[-gap-width,-height/2],
    [gap*2,-height-34],[-width-gap*2,34],[gap*2,34],[-width-gap*2,-height-34]];
   let placed=false;
   for(const [dx,dy] of offsets){
    const left=Math.max(4,Math.min(w-width-4,p.x+dx)),top=Math.max(4,Math.min(h-height-4,p.y+dy));
    const box={left:left-2,top:top-2,width:width+4,height:height+4};
    if(width>w-8||height>h-8||boxes.some(b=>overlaps(b,box))||p.x>box.left&&p.x<box.left+box.width&&p.y>box.top&&p.y<box.top+box.height)continue;
    boxes.push(box);el.style.transform='translate('+Math.round(left)+'px,'+Math.round(top)+'px)';
    const x=Math.max(left,Math.min(left+width,p.x)),y=Math.max(top,Math.min(top+height,p.y));
    marks.push('<path class="trail-leader" d="M'+p.x+' '+p.y+'L'+x+' '+y+'"/>');placed=true;break;
   }
   el.hidden=!placed;
  }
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
  ink.innerHTML=arrows.join('')+marks.join('');
 }
 set(empty);return {set,paint,get active(){return cards.length>0}};
}
