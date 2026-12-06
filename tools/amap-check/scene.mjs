import {point,cleanStation,positionKey,stationNameParts,esc,samePlatform as sameMappedPlatform} from './model.mjs';
import {badgeMarkup,railLineBadge,missingRailColor} from './metro-transfers.mjs';
import {layoutLabels} from './label-layout.mjs';
import {mapOverlayScale} from './map-scale.mjs';

export const palette=['#20674c','#aa552f','#356795','#80528b','#93701c','#187a77','#a34563','#526794'];
export const darkPalette=['#91dab0','#f2aa77','#9ac5f1','#d6a5e0','#e0c473','#83cfc9','#eea4b9','#aabdec'];
export function routeColor(i,line){
 const badge=railLineBadge(line);
 if(badge)return badge.color||missingRailColor;
 return (document.documentElement.dataset.theme==='dark'?darkPalette:palette)[i%palette.length];
}

// AMap may write into coordinate arrays. Give it a copy and preserve native LngLat instances.
export const sdkPosition=pos=>Array.isArray(pos)?pos.slice():pos;

const family='DengXian, "PingFang SC", "Noto Sans CJK SC", sans-serif';
const ordinary={size:15,weight:500,height:20};
const major={size:18,weight:700,height:23};
const secondary={size:11,weight:400,height:15};
function font(style,scale=1){return style.weight+' '+style.size*scale+'px/'+style.height*scale+'px '+family}
function paintName(pin,direction=''){
 const {name,subtitle}=pin.name;
 const subline=[subtitle,direction].filter(Boolean).join(' · ');
 if(pin.subline!==subline||pin.shown!==pin.badges){
  pin.subline=subline;pin.shown=pin.badges;
  pin.label.innerHTML='<span class="map-label-main">'+esc(name)+(pin.badges||'')+'</span>'+
   (subline?'<span class="map-label-sub">'+esc(subline)+'</span>':'');
 }
}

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

export function liveScene(A,map,{onRoute,onStop,onAmbient=onStop,onTransfer,transfers=()=>[]}){
 let layers=[],routes=[],pins=[],choicePins=[],bounds=[],selected='',frame=0,located=null,contextStation=null,contextLine='',picking=false;
 const ambient=new Map(),byId=new Map();
 const container=map.getContainer(),ctx=document.createElement('canvas').getContext?.('2d'),widths=new Map();
 function add(layer){layers.push(layer);map.add(layer);return layer}
 function resetLayers(){
  byId.clear();if(layers.length)map.remove(layers);
  layers=[];bounds=[];routes=[];pins=[];choicePins=[];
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
    label.className='map-label';label.hidden=true;el.append(label);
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
   const stationType=s.mode==='metro'?'地铁站':'公交站台';
   a.el.className='atlas-pin ambient'+(s.mode==='metro'?' metro-station':'');
   const caption=[s.name||stationType,s.mode==='metro'?stationType:'',s.directionLabel].filter(Boolean).join(' · ');
   if(a.caption!==caption){
    a.caption=caption;a.name=stationNameParts(s.name||'公交站台');a.subline=undefined;
    paintName(a,s.directionLabel);
    a.el.title=caption;a.el.setAttribute('aria-label',caption);a.m.setTitle?.(caption);
   }
  }
  scheduleLabels();
 }
 function fit(id){
  const focused=id&&routes.find(r=>r.id===id),set=focused?[focused.path]:bounds;
  if(set.length)map.setFitView(set,true,[45,50,50,50],17);scheduleLabels();
 }
 function scheduleLabels(){if(!frame)frame=requestAnimationFrame(()=>{frame=0;placeLabels()})}
 for(const event of ['zoomchange','zoomend','moveend','resize'])map.on(event,scheduleLabels);
 function project(pos){
  const p=map.lngLatToContainer(sdkPosition(pos));
  if(!p)return null;
  const x=p.x??p.getX?.(),y=p.y??p.getY?.();return Number.isFinite(x)&&Number.isFinite(y)?{x,y}:null;
 }
 function measure(text,style,scale){
  const size=style.size*scale,key=style.weight+' '+size+' '+text;
  if(!widths.has(key)){
   let w;
   if(ctx){
    ctx.font=style.weight+' '+size+'px '+family;
    const m=ctx.measureText(text);w=Math.max(m.width,(m.actualBoundingBoxLeft||0)+(m.actualBoundingBoxRight||0));
   }else w=Array.from(text).length*size;
   if(widths.size>=2048)widths.clear();
   widths.set(key,Math.ceil(w));
  }
  return widths.get(key);
 }
 function placeLabels(){
  const zoom=map.getZoom(),scale=mapOverlayScale(zoom);
  container.style?.setProperty('--map-overlay-scale',scale);
  for(const route of routes){
   const width=strokeWidth(route.id,scale);
   if(width!==route.width){route.width=width;route.path.setOptions({strokeWeight:width})}
  }
  if(!pins.length&&!choicePins.length&&!ambient.size)return;
  const w=container.clientWidth,h=container.clientHeight;
  if(!w||!h)return;
  const diameter=Math.max(6,Math.min(13,Math.round(zoom-4)));
  container.style?.setProperty('--atlas-dot',diameter+'px');
  const labels=[],markers=[],segments=[],occupied=new Set();
  function candidate(el,pos,width,height,gap,priority){
   if(!pos||pos.x<0||pos.x>w||pos.y<0||pos.y>h)return;
   labels.push({id:el,...pos,width,height,gap,priority});
  }
  function stationCandidate(p,pos,style,gap,priority){
   const count=p.transfers?.length||0,sub=p.subline;
   const labelFont=font(style,scale);
   if(p.label.style.font!==labelFont)p.label.style.font=labelFont;
   const width=Math.max(measure(p.name.name,style,scale)+count*24*scale,sub?measure(sub,secondary,scale):0);
   const height=(Math.max(style.height,count?22:0)+(sub?secondary.height:0))*scale;
   candidate(p.label,pos,width+4,height+4,gap,priority);
  }
  for(const p of pins){
   if(p.active||p.current||p.isLocated)occupied.add(p.key);
   p.label.hidden=true;
   const pos=project(p.m.getPosition());if(!pos)continue;
   const radius=(diameter+p.grow)/2+(p.current||p.isLocated?3:1);markers.push({...pos,radius});
   if(p.current||p.isLocated||p.active&&(p.end||p.transfers.length||zoom>=15||selected&&zoom>=12)){
    const background=ambient.get(p.key)?.s;
    const direction=p.s.directionLabel||(background&&!background.coincident&&cleanStation(p.s.name)===cleanStation(background.name)?background.directionLabel:'');
    paintName(p,zoom>=16?direction:'');
    stationCandidate(p,pos,p.font,radius+3,p.isLocated?0:p.current?1:p.end?2:p.transfers.length?3:4);
   }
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
   if(zoom>=16)stationCandidate(a,pos,ordinary,radius+3,5);
  }
  if(!labels.length)return;
  for(const r of routes)for(const c of r.chunks){
   if(visible&&(c.right<visible.left||c.left>visible.right||c.top<visible.bottom||c.bottom>visible.top))continue;
   let prev=null;
   for(const pt of c.points){
    const p=project(pt);
    if(prev&&p)segments.push([prev.x,prev.y,p.x,p.y,r.width/2+2]);
    prev=p;
   }
  }
  const placed=layoutLabels({width:w,height:h,segments,markers,labels});
  for(const item of labels){
   const box=placed.get(item.id);if(!box)continue;
   item.id.style.setProperty('--label-x',(box.x-item.x)+'px');
   item.id.style.setProperty('--label-y',(box.y-item.y)+'px');
   const alignment=box.x+box.width<=item.x?'end':box.x>=item.x?'start':'center';
   item.id.style.setProperty('--label-align',alignment);
   item.id.hidden=false;
  }
 }
 function choices(items,act,center,radius){
  clear();
  if(center){bounds.push(add(new A.Circle({center:sdkPosition(center),radius,strokeColor:'#286348',strokeWeight:2,fillColor:'#40845f',fillOpacity:.12,bubble:true})));
   const m=mark(center,dot('current','选点中心'),null,95);if(m)choicePins.push({m,radius:12})}
  items.forEach((h,i)=>{const p=h.item.location||h.item.path?.[0];if(!point(p))return;
   const activate=()=>act(i),el=dot('number',h.item.name);
   el.textContent=String(i+1);
   const label=['选择 '+h.item.name,'第 '+(i+1)+' 项',h.item.directionLabel].filter(Boolean).join(' · ');
   el.tabIndex=0;el.setAttribute('role','button');el.setAttribute('aria-label',label);el.title=label;
   el.addEventListener('keydown',ev=>{
    if(ev.key!=='Enter'&&ev.key!==' ')return;
    ev.preventDefault();ev.stopPropagation();if(!ev.repeat)activate();
   });
   const m=mark(p,el,activate,150);
   bounds.push(m);choicePins.push({m,radius:14});
  });fit();
 }
 function addPin(s,ids,ends,current=false,temporary=false){
  if(!point(s.location))return;
  const el=dot('',s.name),label=document.createElement('span');label.className='map-label';label.hidden=true;el.append(label);
  if(onTransfer)label.addEventListener('click',event=>{
   const badge=event.target.closest('[data-metro-line]');if(!badge)return;
   event.stopPropagation();onTransfer(badge.dataset);
  });
  const m=mark(s.location,el,()=>onStop(s),current?180:ends.length?115:100);
  pins.push({m,el,label,s,name:stationNameParts(s.name||'站台'),key:positionKey(s.location),ids,ends,current,temporary});
  if(!temporary&&(!routes.length||current))bounds.push(m);
 }
 function detail(station,lines,focus,locatedStop){
  const sameContext=station?sameMappedPlatform(station,contextStation):!contextStation&&contextLine===lines[0]?.id;
  if(locatedStop!==undefined)located=locatedStop;
  else if(!sameContext)located=null;
  resetLayers();contextStation=station;contextLine=lines[0]?.id;
  const stops=new Map();
  lines.forEach((l,i)=>{
   const ci=l.colorIndex??i,color=routeColor(ci,l);
   byId.set(l.id,{line:l,color});
   if(l.path?.length>1){
    const path=add(new A.Polyline({path:l.path.map(sdkPosition),strokeColor:color,strokeWeight:5,showDir:true,lineJoin:'round',lineCap:'round',bubble:false,zIndex:55}));
    path.on('click',()=>onRoute(l.id));routes.push({id:l.id,path,chunks:routeChunks(l.path)});bounds.push(path);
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
   const id=p.ids.has(selected)?selected:p.ids.size===1?p.ids.values().next().value:'';
   p.transfers=transfers(s,byId.get(id)?.line);
   p.badges=badgeMarkup(p.transfers,Boolean(onTransfer));
   el.title=[s.name,...p.transfers.map(b=>b.title)].join(' · ');p.m.setTitle?.(el.title);
   p.end=ends.find(([id])=>!selected||id===selected);
   const type=current?'current':p.end?'end':'ordinary';
   el.className='atlas-pin '+type+(s.one?' one':'')+(p.isLocated?' located':'');
   p.grow=p.isLocated?8:current?6:p.end?3:0;el.style.setProperty('--pin-grow',p.grow+'px');
   p.font=p.end||p.transfers.length?major:ordinary;
   if(current||p.isLocated){
    const route=byId.get(selected)||byId.get(p.ids.values().next().value)||byId.values().next().value;
    label.style.color=route?.color||'var(--ui-accent)';
   }else label.style.color='';
   el.style.opacity=p.active||current||p.isLocated?'1':'.18';
   p.m.setzIndex?.(p.isLocated?190:current?180:p.end?115:p.active?100:75);
  }
 }
 function strokeWidth(id,scale){
  return Math.round((id===selected?7:5)*scale*10)/10;
 }
 function highlight(focus){
  selected=focus;
  const scale=mapOverlayScale(map.getZoom());
  for(const route of routes){
   const active=!focus||focus===route.id;
   route.width=strokeWidth(route.id,scale);
   route.path.setOptions({strokeOpacity:active?.94:.18,strokeWeight:route.width,zIndex:active?60:54});
  }
  updatePins();scheduleLabels();
 }
 function locate(stop){
  if(!point(stop?.location))return false;
  const extra=pins.find(p=>p.temporary&&!sameMappedPlatform(stop,p.s));
  if(extra){map.remove([extra.m]);pins=pins.filter(p=>p!==extra);layers=layers.filter(l=>l!==extra.m)}
  located=stop;if(!pins.some(p=>sameMappedPlatform(stop,p.s)))addPin(stop,new Set(),[],false,true);
  updatePins();map.setZoomAndCenter(Math.max(17,map.getZoom()),sdkPosition(stop.location),true);scheduleLabels();return true;
 }
 return {refreshTransfers(){updatePins();scheduleLabels()},clear,fit,choices,detail,highlight,locate,setAmbient,setPicking:flag=>{picking=Boolean(flag)}};
}
