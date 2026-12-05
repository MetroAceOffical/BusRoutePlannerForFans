import {layoutLabels} from './label-layout.mjs';

// Original fictional neighbourhood from the motion study.
export const P={
 w:[63,277,'西桥头'],t:[174,252,'梧桐街'],m:[280,229,'集市口'],s:[391,210,'滨河广场','地铁 2 号线','西侧站台'],o:[409,235,'滨河广场','','东侧站台'],
 l:[477,174,'市图书馆'],b:[610,145,'书院路'],e:[759,114,'东岸码头'],
 n:[266,57,'北门'],a:[302,138,'学宫街'],j:[456,311,'青石巷'],h:[522,428,'南湖公园'],
 p:[142,383,'青柳园'],v:[278,330,'榆树里'],f:[519,242,'渡口路'],k:[716,329,'鹭洲'],
};
export const R={
 '16':{num:'16',st:'w t m s l b e'.split(' '),times:'06:00 – 22:30',badge:[232,239]},
 '42':{num:'42',st:'n a s j h'.split(' '),times:'05:45 – 21:50',badge:[318,150]},
 '73':{num:'73',st:'p v s f k'.split(' '),times:'06:15 – 22:00',badge:[551,255]},
 '16r':{num:'16',st:'e b o m t w'.split(' '),times:'06:10 – 22:40',badge:[510,190]}
};
// Explicit facts for this fictional neighbourhood. An absent return trip is not evidence.
export const oneWayTo={l:'东岸码头',j:'南湖公园'};
const col=r=>'var(--r'+r+')';
const name=k=>P[k][2], xy=k=>P[k].slice(0,2), outline=r=>R[r].st.map(k=>xy(k).join(',')).join(' ');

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
 const [left,top]=sampleViewBox(locatedStop?.id||station?.id,sampleZoom);
 const project=([x,y])=>[(x-left)*scale,(y-top)*scale];
 const segments=[],markers=[],labels=[],pins=[];
 const focused=R[focus];
 for(const l of lines){
  const r=R[l.id];
  for(let i=1;i<r.st.length;i++)segments.push([...project(xy(r.st[i-1])),...project(xy(r.st[i])),5]);
  const [x,y]=project(r.badge);
  labels.push({id:'line/'+l.id,x,y,width:28,height:20,gap:9,priority:focus===l.id?1:3});
 }
 for(const [k,[wx,wy,n,metro]] of Object.entries(P)){
  const [x,y]=project([wx,wy]),current=k===station?.id,located=k===locatedStop?.id;
  const end=lines.some(l=>{const stops=R[l.id].st;return stops[0]===k||stops.at(-1)===k});
  const onFocus=focused?.st.includes(k), dim=!!focused&&!onFocus&&!current&&!located;
  const label=n+(compact?'':located?' · 已定位':current?' · 当前站':'');
  const hint=detail?directionHint(k):'';
  pins.push({k,x,y,wx,wy,n,metro,current,located,end,dim,label,hint});
  markers.push({x,y,radius:located||current?12:7});
  if(!detail&&!current&&!located&&!onFocus)continue;
  if(x<0||x>mapWidth||y<0||y>mapHeight)continue;
  const font=(compact?13:16)+(end?2:0);
  const width=Math.ceil([...label].reduce((sum,c)=>sum+(c===' '||c==='·'?0.45:1)*font,0))+(metro?20:0);
  const hintWidth=[...hint].reduce((sum,c)=>sum+(/[\x20-\x7e]/.test(c)?7:13),0);
  labels.push({id:k,x,y,width:Math.max(width,hintWidth)+5,height:font+7+(hint?16:0),gap:located||current?16:10,priority:located?-1:current?0:platformRoute[k]?2:onFocus?3:end?4:5});
 }
 const options={width:mapWidth,height:mapHeight,segments,markers,labels};
 let positions=layoutLabels(options);
 // Junctions can need short leaders for the selected stop and its opposite platform.
 for(let retry=0;retry<(compact?90:8);retry++){
  const missing=labels.filter(l=>(l.priority<=0||platformRoute[l.id])&&!positions.has(l.id));
  if(!missing.length)break;
  for(const l of missing){
   if(!compact){l.gap+=14;continue}
   // Try off-axis positions too. Several roads converge around the two central platforms.
   const [x,y]=project(xy(l.id)),angle=retry*2.399963,radius=9*Math.sqrt(retry+1);
   l.x=Math.max(0,Math.min(mapWidth,x+Math.cos(angle)*radius));l.y=Math.max(0,Math.min(mapHeight,y+Math.sin(angle)*radius));
  }
  positions=layoutLabels(options);
 }
 document.querySelector('#lines').innerHTML=lines.map(l=>{
  const r=R[l.id],path=outline(l.id),b=positions.get('line/'+l.id);
  const arrows=r.st.slice(1).map((k,i)=>{const [a,b]=xy(r.st[i]),[c,d]=xy(k);return '<path d="m-3 -2 3 2 -3 2" fill="none" stroke="white" stroke-width="1.5" transform="translate('+(a+.64*(c-a))+' '+(b+.64*(d-b))+') scale('+iconScale+') rotate('+Math.atan2(d-b,c-a)*180/Math.PI+')"/>'}).join('');
  const badge=b?'<g class="linebadge" role="button" tabindex="0" data-route="'+l.id+'" aria-label="突出'+r.num+'路" transform="translate('+(left+(b.x+14)/scale)+' '+(top+(b.y+10)/scale)+') scale('+iconScale+')"><rect x="-13" y="-9" width="26" height="17" fill="'+col(l.id)+'"/><text y="5">'+r.num+'</text></g>':'';
  return '<g class="rgroup" opacity="'+(focus&&focus!==l.id?.18:1)+'"><polyline class="routepath" points="'+path+'" stroke="var(--maplabel)" stroke-width="'+8*iconScale+'"/><polyline class="routepath sample-hit" data-route="'+l.id+'" points="'+path+'" stroke="'+col(l.id)+'" stroke-width="'+5*iconScale+'"/>'+arrows+badge+'</g>'
 }).join('');
 document.querySelector('#pins').innerHTML=pins.map(({k,x,y,wx,wy,n,metro,current,located,end,dim,label,hint})=>{
  const b=positions.get(k),one=oneWayTo[k];
  const title=[n,P[k][4],directionHint(k),current?'当前站':'',located?'已定位':''].filter(Boolean).join('，');
  let caption='';
  if(b){
   const dx=b.x-x+2,dy=b.y-y+b.height-6-(hint?16:0);
   caption='<text class="name" x="'+(dx+(metro?19:0))+'" y="'+dy+'">'+label+'</text>';
   if(hint)caption+='<text class="name" style="font-size:12px" x="'+dx+'" y="'+(dy+16)+'">'+hint+'</text>';
   if(metro)caption+='<g transform="translate('+dx+' '+(dy-12)+')"><rect width="15" height="14" rx="3" fill="var(--maptext)"/><text x="7" y="10" text-anchor="middle" font-size="10" fill="var(--maplabel)">M</text></g>';
   const ex=Math.max(b.x,Math.min(x,b.x+b.width))-x,ey=Math.max(b.y,Math.min(y,b.y+b.height))-y,len=Math.hypot(ex,ey);
   if(len>26)caption='<line x1="'+ex*12/len+'" y1="'+ey*12/len+'" x2="'+ex+'" y2="'+ey+'" stroke="var(--maptext)" stroke-width="1" pointer-events="none"/>'+caption;
  }
  return '<g class="stop '+(end?'end':'ordinary')+(current?' current':'')+(located?' located':'')+'" role="button" tabindex="0" data-station="'+k+'" aria-label="'+title+'" transform="translate('+wx+' '+wy+') scale('+iconScale+')" opacity="'+(dim?.7:1)+'"><title>'+title+'</title><circle r="13" fill="transparent"/>'+
   (located?'<circle r="13" fill="none" stroke="var(--maptext)" stroke-width="2" stroke-dasharray="3 2"/>':'')+(current?'<circle class="halo" r="10"/>':'')+
   (one?'<path class="dot" d="M0 -7 7 0 0 7 -7 0Z"':'<circle class="dot" r="5"')+' fill="'+(current||located?'var(--ui-accent)':'var(--maplabel)')+'" stroke="var(--ui-accent)" stroke-width="2"/>'+caption+'</g>';
 }).join('');
}
