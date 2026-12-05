import {point,cleanStation,lineNumber,positionKey,samePlatform as sameMappedPlatform} from './model.mjs';
import {layoutLabels} from './label-layout.mjs';

export const palette=['#20674c','#aa552f','#356795','#80528b','#93701c','#187a77','#a34563','#526794'];
export const darkPalette=['#91dab0','#f2aa77','#9ac5f1','#d6a5e0','#e0c473','#83cfc9','#eea4b9','#aabdec'];
export function routeColor(i){return (document.documentElement.dataset.theme==='dark'?darkPalette:palette)[i%palette.length]}

// AMap may write into coordinate arrays. Give it a copy and preserve native LngLat instances.
export const sdkPosition=pos=>Array.isArray(pos)?pos.slice():pos;

const family='"Microsoft YaHei", sans-serif';
const small={size:13,weight:600,height:18},major={size:15,weight:700,height:21},shield={size:13,weight:700,height:18};
function font(style){return style.weight+' '+style.size+'px/'+style.height+'px '+family}

// At street zoom most of a city's network is outside the viewport. Group adjacent
// vertices once so distant sections need no calls to the SDK's screen projection.
function routeChunks(path){
 const chunks=[];
 for(let i=0;i<path.length-1;i+=40){
  const points=path.slice(i,i+41),coords=points.map(point).filter(Boolean);
  if(coords.length<2)continue;
  chunks.push({points,left:Math.min(...coords.map(p=>p[0])),right:Math.max(...coords.map(p=>p[0])),
   bottom:Math.min(...coords.map(p=>p[1])),top:Math.max(...coords.map(p=>p[1]))});
 }
 return chunks;
}
function viewBounds(map,w,h){
 const bounds=map.getBounds?.(),sw=point(bounds?.getSouthWest?.()),ne=point(bounds?.getNorthEast?.());
 if(!sw||!ne||sw[0]>ne[0])return null;
 const dx=(ne[0]-sw[0])*12/w,dy=(ne[1]-sw[1])*12/h;
 return {left:sw[0]-dx,right:ne[0]+dx,bottom:sw[1]-dy,top:ne[1]+dy};
}

export function liveScene(A,map,{onRoute,onStop,onAmbient=onStop}){
 let layers=[],routes=[],pins=[],badges=[],choicePins=[],bounds=[],selected='',frame=0,located=null,contextStation=null,contextLine='',picking=false;
 const ambient=new Map();
 const container=map.getContainer(),ctx=document.createElement('canvas').getContext?.('2d'),widths=new Map();
 function add(layer){layers.push(layer);map.add(layer);return layer}
 function resetLayers(){
  if(layers.length)map.remove(layers);
  layers=[];bounds=[];routes=[];pins=[];badges=[];choicePins=[];
 }
 function clear(){resetLayers();located=contextStation=null;contextLine=selected='';widths.clear();scheduleLabels()}
 function marker(pos,el,fn,z){
  // A fixed geographic origin keeps variable-size dots and offset text aligned.
  const m=new A.Marker({position:sdkPosition(pos),content:el,anchor:'top-left',offset:new A.Pixel(0,0),zIndex:z,bubble:false,title:el.title});
  if(fn)m.on('click',fn);return m;
 }
 function mark(pos,el,fn,z=100){if(point(pos))return add(marker(pos,el,fn,z))}
 function dot(type,name){
  const el=document.createElement('div');el.className='atlas-pin '+type;el.title=name||'站台';return el;
 }
 function setAmbient(items){
  const next=new Map();
  for(const s of items){
   const key=positionKey(s.location);if(!key)continue;
   const first=next.get(key);
   next.set(key,first?{...first,coincident:[...(first.coincident||[first]),...(s.coincident||[s])]}:s);
  }
  const removed=[];
  for(const [key,a] of ambient)if(!next.has(key)){if(a.visible)removed.push(a.m);ambient.delete(key)}
  if(removed.length)map.remove(removed);
  for(const [key,s] of next){
   let a=ambient.get(key);
   if(!a){
    const el=dot('ambient',s.name),label=document.createElement('span');
    label.className='map-label';label.hidden=true;label.style.font=font(small);el.append(label);
    a={el,label,pos:point(s.location),visible:false};
    const activate=()=>onAmbient(a.s,picking);
    el.tabIndex=0;el.setAttribute('role','button');
    el.addEventListener('keydown',ev=>{
     if(ev.key!=='Enter'&&ev.key!==' ')return;
     ev.preventDefault();ev.stopPropagation();if(!ev.repeat)activate();
    });
    a.m=marker(a.pos,el,activate,80);ambient.set(key,a);
   }
   a.s=s;
   const caption=[s.name||'公交站台',s.directionLabel].filter(Boolean).join(' · ');
   if(a.label.textContent!==caption){
    a.label.textContent=a.el.title=caption;a.el.setAttribute('aria-label',caption);a.m.setTitle?.(caption);
   }
  }
  scheduleLabels();
 }
 function fit(id){
  const focused=id&&routes.find(r=>r.id===id),set=focused?[focused.path]:bounds;
  if(set.length)map.setFitView(set,true,[45,50,50,50],17);scheduleLabels();
 }
 function scheduleLabels(){if(!frame)frame=requestAnimationFrame(()=>{frame=0;placeLabels()})}
 map.on('zoomstart',()=>container.classList?.add('atlas-zooming'));
 map.on('zoomend',()=>{container.classList?.remove('atlas-zooming');scheduleLabels()});
 map.on('moveend',scheduleLabels);map.on('resize',scheduleLabels);
 function project(pos){
  const p=map.lngLatToContainer(sdkPosition(pos));
  if(!p)return null;
  const x=p.x??p.getX?.(),y=p.y??p.getY?.();return Number.isFinite(x)&&Number.isFinite(y)?{x,y}:null;
 }
 function measure(text,style){
  const key=style.weight+' '+style.size+' '+text;
  if(!widths.has(key)){
   let w;
   if(ctx){
    ctx.font=style.weight+' '+style.size+'px '+family;
    const m=ctx.measureText(text);w=Math.max(m.width,(m.actualBoundingBoxLeft||0)+(m.actualBoundingBoxRight||0));
   }else w=Array.from(text).length*style.size;
   if(widths.size>=2048)widths.clear();
   widths.set(key,Math.ceil(w));
  }
  return widths.get(key);
 }
 function placeLabels(){
  if(!pins.length&&!badges.length&&!ambient.size)return;
  const w=container.clientWidth,h=container.clientHeight,zoom=map.getZoom();
  if(!w||!h)return;
  const diameter=Math.max(6,Math.min(13,Math.round(zoom-4)));
  container.style?.setProperty('--atlas-dot',diameter+'px');
  const labels=[],markers=[],segments=[],occupied=new Set();
  function candidate(el,pos,style,gap,priority,isBadge=false){
   if(!pos||pos.x<0||pos.x>w||pos.y<0||pos.y>h)return;
   const size=measure(el.textContent,style);
   labels.push({id:el,...pos,width:size+(isBadge?12:2),height:style.height+(isBadge?4:2),gap,priority});
  }
  for(const p of pins){
   if(p.active||p.current||p.isLocated)occupied.add(p.key);
   p.label.hidden=true;
   const pos=project(p.m.getPosition());if(!pos)continue;
   const radius=(diameter+p.grow)/2+(p.current||p.isLocated?3:1);markers.push({...pos,radius});
   if(p.current||p.isLocated||p.active&&(p.end||zoom>=15||selected&&zoom>=12)){
    const background=ambient.get(p.key)?.s;
    const direction=p.s.directionLabel||(background&&!background.coincident&&cleanStation(p.s.name)===cleanStation(background.name)?background.directionLabel:'');
    const caption=p.name+(zoom>=16&&direction?' · '+direction:'');
    if(p.label.textContent!==caption)p.label.textContent=caption;
    candidate(p.label,pos,p.font,radius+3,p.isLocated?0:p.current?1:p.end?2:4);
   }
  }
  for(const b of badges){
   b.el.hidden=true;if(!selected||b.id===selected)candidate(b.el,project(b.m.getPosition()),shield,8,3,true);
  }
  for(const p of choicePins){
   const location=p.m.getPosition();occupied.add(positionKey(location));
   const pos=project(location);if(pos)markers.push({...pos,radius:p.radius});
  }
  const visible=viewBounds(map,w,h);
  const ambientObstacles=zoom>=16||labels.length>0;
  for(const [key,a] of ambient){
   const show=!occupied.has(key);
   if(a.visible!==show){if(show)map.add(a.m);else map.remove([a.m]);a.visible=show}
   a.label.hidden=true;
   if(!show||!ambientObstacles)continue;
   const [x,y]=a.pos;
   if(visible&&(x<visible.left||x>visible.right||y<visible.bottom||y>visible.top))continue;
   const pos=project(a.pos);if(!pos)continue;
   const radius=diameter/2+2;markers.push({...pos,radius});
   if(zoom>=16)candidate(a.label,pos,small,radius+3,5);
  }
  if(!labels.length)return;
  for(const r of routes)for(const c of r.chunks){
   if(visible&&(c.right<visible.left||c.left>visible.right||c.top<visible.bottom||c.bottom>visible.top))continue;
   let prev=null;
   for(const pt of c.points){
    const p=project(pt);
    if(prev&&p)segments.push([prev.x,prev.y,p.x,p.y,(r.id===selected?7:5)/2+2]);
    prev=p;
   }
  }
  const placed=layoutLabels({width:w,height:h,segments,markers,labels});
  for(const item of labels){
   const box=placed.get(item.id);if(!box)continue;
   item.id.style.setProperty('--label-x',(box.x-item.x)+'px');
   item.id.style.setProperty('--label-y',(box.y-item.y)+'px');item.id.hidden=false;
  }
 }
 function choices(items,act,center,radius){
  clear();
  if(center){bounds.push(add(new A.Circle({center:sdkPosition(center),radius,strokeColor:'#286348',strokeWeight:2,fillColor:'#40845f',fillOpacity:.12,bubble:true})));
   const m=mark(center,dot('current','选点中心'),null,95);if(m)choicePins.push({m,radius:12})}
  items.forEach((h,i)=>{const p=h.item.location||h.item.path?.[0];if(!point(p))return;
   const el=dot('number',h.item.name);el.textContent=i+1;const m=mark(p,el,()=>act(i),150);bounds.push(m);choicePins.push({m,radius:14})
  });fit();
 }
 function addPin(s,ids,ends,current=false,temporary=false){
  if(!point(s.location))return;
  const el=dot('',s.name),label=document.createElement('span');label.className='map-label';label.hidden=true;el.append(label);
  const m=mark(s.location,el,()=>onStop(s),current?180:ends.length?115:100);
  pins.push({m,el,label,s,key:positionKey(s.location),ids,ends,current,temporary});
  if(!temporary&&(!routes.length||current))bounds.push(m);
 }
 function detail(station,lines,focus,locatedStop){
  const sameContext=station?sameMappedPlatform(station,contextStation):!contextStation&&contextLine===lines[0]?.id;
  if(locatedStop!==undefined)located=locatedStop;
  else if(!sameContext)located=null;
  resetLayers();contextStation=station;contextLine=lines[0]?.id;
  const stops=new Map();
  lines.forEach((l,i)=>{
   const ci=l.colorIndex??i,color=routeColor(ci);
   if(l.path?.length>1){
    const path=add(new A.Polyline({path:l.path.map(sdkPosition),strokeColor:color,strokeWeight:5,showDir:true,lineJoin:'round',lineCap:'round',bubble:false,zIndex:55}));
    path.on('click',()=>onRoute(l.id));routes.push({id:l.id,path,chunks:routeChunks(l.path)});bounds.push(path);
    const el=document.createElement('div');el.className='atlas-badge';el.textContent=lineNumber(l.name);el.style.font=font(shield);
    el.style.setProperty('--ink',palette[ci%palette.length]);el.title=l.name;el.hidden=true;
    const badge=mark(l.path[Math.floor((.38+(i%5)*.07)*l.path.length)],el,()=>onRoute(l.id),140);
    if(badge)badges.push({id:l.id,m:badge,el});
   }
   (l.via_stops||[]).forEach((s,j)=>{
    if(!point(s.location))return;
    const key=JSON.stringify([s.id||s.name,positionKey(s.location)]),v=stops.get(key)||{s,ids:new Set(),ends:[]};
    v.ids.add(l.id);if(j===0||j===l.via_stops.length-1)v.ends.push([l.id,j===0?'首':'末']);stops.set(key,v);
   });
  });
  if(station?.location&&!Array.from(stops.values()).some(v=>sameMappedPlatform(v.s,station)))stops.set('selected',{s:station,ids:new Set(),ends:[]});
  for(const {s,ids,ends} of stops.values())addPin(s,ids,ends,sameMappedPlatform(s,station));
  if(located&&!pins.some(p=>sameMappedPlatform(p.s,located)))addPin(located,new Set(),[],false,true);
  highlight(focus);
 }
 function updatePins(){
  for(const p of pins){
   const {el,label,s,current,ends}=p;
   p.isLocated=sameMappedPlatform(s,located);p.active=!selected||p.ids.has(selected);
   p.end=ends.find(([id])=>!selected||id===selected);
   const type=current?'current':p.end?'end':'ordinary';
   el.className='atlas-pin '+type+(p.isLocated?' located':'');
   p.grow=p.isLocated?8:current?6:p.end?3:0;el.style.setProperty('--pin-grow',p.grow+'px');
   p.font=current||p.isLocated||p.end?major:small;label.style.font=font(p.font);
   p.name=(p.isLocated?'定位 · ':current?'当前站 · ':p.end?p.end[1]+' · ':'')+(s.name||'站台');
   el.style.opacity=p.active||current||p.isLocated?'1':'.18';
   p.m.setzIndex?.(p.isLocated?190:current?180:p.end?115:p.active?100:75);
  }
 }
 function highlight(focus){
  selected=focus;
  for(const {id,path} of routes){const active=!focus||focus===id;path.setOptions({strokeOpacity:active?.94:.18,strokeWeight:focus===id?7:5,zIndex:active?60:54})}
  for(const {id,m} of badges)m.setzIndex?.(id===focus?155:140);
  updatePins();scheduleLabels();
 }
 function locate(stop){
  if(!point(stop?.location))return false;
  const extra=pins.find(p=>p.temporary&&!sameMappedPlatform(stop,p.s));
  if(extra){map.remove([extra.m]);pins=pins.filter(p=>p!==extra);layers=layers.filter(l=>l!==extra.m)}
  located=stop;if(!pins.some(p=>sameMappedPlatform(stop,p.s)))addPin(stop,new Set(),[],false,true);
  updatePins();map.setZoomAndCenter(Math.max(17,map.getZoom()),sdkPosition(stop.location),true);scheduleLabels();return true;
 }
 return {clear,fit,choices,detail,highlight,locate,setAmbient,setPicking:flag=>{picking=Boolean(flag)}};
}
