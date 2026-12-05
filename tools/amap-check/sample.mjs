import {layoutLabels} from './label-layout.mjs';
import {esc,stationNameParts} from './model.mjs';
import {sampleOverlayScale} from './map-scale.mjs';

// Original fictional neighbourhood from the motion study.
export const P={
 w:[63,277,'西桥头'],t:[174,252,'梧桐街'],m:[280,229,'集市口'],s:[391,210,'滨河广场','地铁 2 号线','西侧站台'],o:[409,235,'滨河广场','','东侧站台'],
 l:[477,174,'市图书馆'],b:[610,145,'书院路'],e:[759,114,'东岸码头'],
 n:[266,57,'北门'],a:[302,138,'学宫街'],j:[456,311,'青石巷'],h:[522,428,'南湖公园'],
 p:[142,383,'青柳园'],v:[278,330,'榆树里'],f:[519,242,'渡口路'],k:[716,329,'鹭洲'],
};
export const R={
 '16':{num:'16',st:'w t m s l b e'.split(' '),times:'06:00 – 22:30'},
 '42':{num:'42',st:'n a s j h'.split(' '),times:'05:45 – 21:50'},
 '73':{num:'73',st:'p v s f k'.split(' '),times:'06:15 – 22:00'},
 '16r':{num:'16',st:'e b o m t w'.split(' '),times:'06:10 – 22:40'}
};
// Explicit facts for this fictional neighbourhood. An absent return trip is not evidence.
export const oneWayTo={l:'东岸码头',j:'南湖公园'};
const col=r=>'var(--r'+r+')';
const name=k=>P[k][2], xy=k=>P[k].slice(0,2), outline=r=>R[r].st.map(k=>xy(k).join(',')).join(' ');
const textWidth=(text,size)=>[...text].reduce((sum,c)=>sum+(c===' '||c==='·'?0.45:1)*size,0);

export function drawSampleRoads(){const $=q=>document.querySelector(q);
const routes=Object.values(R).map(r=>r.st.map(k=>xy(k).join(',')).join(' '));
const otherRoads=['-15,176 186,128 302,138 444,101 602,64 820,26','29,465 112,375 174,252 156,117 119,-12','221,495 278,330 280,229 261,163 210,-6','370,-20 401,77 477,174 519,242 548,305 715,329 875,405','-10,320 142,383 295,418 522,428 620,465 870,506','726,-20 759,114 794,184 875,206','-10,43 103,105 279,181 391,210 533,158','-10,385 97,334 226,300 409,235 509,221','320,501 365,428 456,311 533,290 611,286','645,490 671,393 716,329 769,263 850,229'];
$('#roads').innerHTML=[...otherRoads,...routes].map((p,i)=>{const w=i<otherRoads.length?8:14;return '<polyline points="'+p+'" fill="none" stroke="var(--roadedge)" stroke-width="'+(w+2)+'" stroke-linejoin="round"/><polyline points="'+p+'" fill="none" stroke="var(--road)" stroke-width="'+w+'" stroke-linejoin="round"/>'}).join('');
}
const stopFor=k=>({id:k,name:P[k][2],one:oneWayTo[k],metro:P[k][3],side:P[k][4]});
export function sampleStation(k){
 const entries=Object.entries(R), serving=entries.filter(([,r])=>r.st.includes(k));
 const services=new Set(serving.map(([,r])=>r.num));
 const peers=entries.filter(([,r])=>!r.st.includes(k)&&services.has(r.num));
 return {station:stopFor(k),lines:[...serving,...peers].map(([id,r])=>({
  id,name:r.num+'路',start_stop:name(r.st[0]),end_stop:name(r.st.at(-1)),stime:r.times.slice(0,5),etime:r.times.slice(-5),via_stops:r.st.map(stopFor),ready:true,boardable:r.st.includes(k)
 }))};
}

// The two riverside platforms serve opposite directions of the same sample line.
const platformRoute={s:R['16'],o:R['16r']};
function directionHint(k){
 const route=platformRoute[k];
 if(route)return route.num+'路往'+name(route.st.at(-1));
 return oneWayTo[k]?'单向 · 往'+oneWayTo[k]:'';
}
export function sampleViewBox(target,zoom=1){
 const [x,y]=P[target]||P.s,w=840/zoom,h=485/zoom;
 return [Math.max(0,Math.min(840-w,x-w/2)),Math.max(0,Math.min(485-h,y-h/2)),w,h];
}
export function sampleScene(station,lines,focus,locatedStop=null,sampleZoom=1){
 const detail=sampleZoom>=1.5;
 const rect=document.querySelector('#map')?.getBoundingClientRect?.();
 // In the street view use CSS pixels for text and hit targets, even on a phone.
 const fit=detail&&rect?.width&&rect.height?Math.min(rect.width/840,rect.height/485):1;
 const mapWidth=840*fit,mapHeight=485*fit,scale=sampleZoom*fit,iconScale=1/scale;
 const compact=detail&&mapWidth<500;
 const zoomSize=sampleOverlayScale(sampleZoom);
 // The two platform labels need room to remain visible together on a phone.
 const overlayScale=compact?1+(zoomSize-1)*0.18:zoomSize;
 const strokeScale=iconScale*overlayScale,hintHeight=16*overlayScale;
 const [left,top]=sampleViewBox(locatedStop?.id||station?.id,sampleZoom);
 const project=([x,y])=>[(x-left)*scale,(y-top)*scale];
 const segments=[],markers=[],labels=[],pins=[];
 const focused=R[focus];
 for(const l of lines){
  const r=R[l.id];
  for(let i=1;i<r.st.length;i++)segments.push([...project(xy(r.st[i-1])),...project(xy(r.st[i])),4*overlayScale+1]);
 }
 for(const [k,[wx,wy,n,metro]] of Object.entries(P)){
  const [x,y]=project([wx,wy]),current=k===station?.id,located=k===locatedStop?.id;
  const end=lines.some(l=>{const stops=R[l.id].st;return stops[0]===k||stops.at(-1)===k});
  const onFocus=focused?.st.includes(k), dim=!!focused&&!onFocus&&!current&&!located;
  const {name:label,subtitle}=stationNameParts(n);
  const hint=[subtitle,detail?directionHint(k):''].filter(Boolean).join(' · ');
  const major=Boolean(metro)||end;
  const font=(major?(compact?16:18):(compact?14:15))*overlayScale;
  pins.push({k,x,y,wx,wy,n,metro,current,located,end,dim,label,hint,font,major});
  markers.push({x,y,radius:located||current?12:7});
  if(!detail&&!current&&!located&&!onFocus)continue;
  if(x<0||x>mapWidth||y<0||y>mapHeight)continue;
  const width=Math.ceil(textWidth(label,font))+(metro?20*overlayScale:0);
  const hintWidth=[...hint].reduce((sum,c)=>sum+(/[\x20-\x7e]/.test(c)?7:11.5),0)*overlayScale;
  labels.push({id:k,x,y,width:Math.max(width,hintWidth)+5,height:font+7+(hint?hintHeight:0),gap:located||current?16:10,priority:located?-1:current?0:platformRoute[k]?2:onFocus?3:end?4:5});
 }
 const options={width:mapWidth,height:mapHeight,segments,markers,labels};
 let positions=layoutLabels(options);
 // Junctions can need short leaders for the selected stop and its opposite platform.
 for(let retry=0;retry<(compact?160:8);retry++){
  const missing=labels.filter(l=>(l.priority<=0||platformRoute[l.id])&&!positions.has(l.id));
  if(!missing.length)break;
  for(const l of missing){
   if(!compact){l.gap+=14;continue}
   // Try off-axis positions too. Several roads converge around the two central platforms.
   const [x,y]=project(xy(l.id)),angle=retry*2.399963,radius=10*Math.sqrt(retry+1);
   l.x=Math.max(0,Math.min(mapWidth,x+Math.cos(angle)*radius));l.y=Math.max(0,Math.min(mapHeight,y+Math.sin(angle)*radius));
  }
  positions=layoutLabels(options);
 }
 document.querySelector('#lines').innerHTML=lines.map(l=>{
  const r=R[l.id],path=outline(l.id);
  const arrows=r.st.slice(1).map((k,i)=>{const [a,b]=xy(r.st[i]),[c,d]=xy(k);return '<path d="m-3 -2 3 2 -3 2" pointer-events="none" fill="none" stroke="white" stroke-width="1.5" transform="translate('+(a+.64*(c-a))+' '+(b+.64*(d-b))+') scale('+iconScale+') rotate('+Math.atan2(d-b,c-a)*180/Math.PI+')"/>'}).join('');
  return '<g class="rgroup" opacity="'+(focus&&focus!==l.id?.18:1)+'"><polyline class="routepath" points="'+path+'" stroke="var(--maplabel)" stroke-width="'+8*strokeScale+'"/><polyline class="routepath sample-hit" role="button" tabindex="0" aria-label="突出'+r.num+'路" data-route="'+l.id+'" points="'+path+'" stroke="'+col(l.id)+'" stroke-width="'+5*strokeScale+'"/>'+arrows+'</g>'
 }).join('');
 document.querySelector('#pins').innerHTML=pins.map(({k,x,y,wx,wy,n,metro,current,located,end,dim,label,hint,font,major})=>{
  const b=positions.get(k),one=oneWayTo[k];
  const title=[n,P[k][4],directionHint(k),current?'当前站':'',located?'已定位':''].filter(Boolean).join('，');
  let caption='';
  if(b){
   const dx=b.x-x+2,dy=b.y-y+b.height-6-(hint?hintHeight:0);
   const onLeft=b.x+b.width<=x;
   const edge=onLeft?b.x+b.width-x-2:dx;
   const badgeX=onLeft?edge-textWidth(label,font)-19*overlayScale:dx;
   const mainX=edge+(!onLeft&&metro?19*overlayScale:0);
   const anchor=onLeft?' text-anchor="end"':'';
   const route=focus||lines.find(l=>R[l.id].st.includes(k))?.id;
   const color=(current||located)&&route?'fill:'+col(route)+';':'';
   caption='<text class="name" style="'+color+'font-weight:'+(major?700:500)+';font-size:'+font+'px" x="'+mainX+'" y="'+dy+'"'+anchor+'>'+esc(label)+'</text>';
   if(hint)caption+='<text class="name sample-subname" style="'+color+'font-size:'+11*overlayScale+'px" x="'+edge+'" y="'+(dy+hintHeight)+'"'+anchor+'>'+esc(hint)+'</text>';
   if(metro)caption+='<g transform="translate('+badgeX+' '+(dy-12*overlayScale)+') scale('+overlayScale+')"><circle cx="8" cy="7" r="8" fill="#C5003E"/><text x="8" y="11" text-anchor="middle" font-size="11" fill="#fff">2</text></g>';
   const ex=Math.max(b.x,Math.min(x,b.x+b.width))-x,ey=Math.max(b.y,Math.min(y,b.y+b.height))-y,len=Math.hypot(ex,ey);
   if(len>26)caption='<line x1="'+ex*12/len+'" y1="'+ey*12/len+'" x2="'+ex+'" y2="'+ey+'" stroke="var(--maptext)" stroke-width="1" pointer-events="none"/>'+caption;
  }
  return '<g class="stop '+(end?'end':'ordinary')+(current?' current':'')+(located?' located':'')+(one?' one':'')+'" role="button" tabindex="0" data-station="'+k+'" aria-label="'+esc(title)+'" transform="translate('+wx+' '+wy+') scale('+iconScale+')" opacity="'+(dim?.7:1)+'"><title>'+esc(title)+'</title><circle r="13" fill="transparent"/>'+
   (located?'<circle r="13" fill="none" stroke="var(--maptext)" stroke-width="2" stroke-dasharray="3 2"/>':'')+(current?'<circle class="halo" r="10"/>':'')+
   (one?'<path class="dot" d="M0 -7 7 0 0 7 -7 0Z"':'<circle class="dot" r="5"')+' fill="'+(current||located?'var(--ui-accent)':'var(--maplabel)')+'" stroke="var(--ui-accent)" stroke-width="2"/>'+caption+'</g>';
 }).join('');
}
