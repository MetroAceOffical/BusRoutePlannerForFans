import {demoXY} from './explore-demo.mjs';
import {createTrailLabels} from './explore-guides.mjs';
import {isPoint} from './explore-geometry.mjs';
import {isTransferWalk,trailStyles} from './explore-trail.mjs';
import {mapOverlayScale,sampleOverlayScale} from './map-scale.mjs';

const svgNS='http://www.w3.org/2000/svg';
const tau=2*Math.PI,rad=Math.PI/180;
const renderScript=new URL('./vendor/html2canvas-1.4.1.min.js',import.meta.url);
let renderer;

function loadRenderer(doc){
 if(doc.defaultView.html2canvas)return Promise.resolve(doc.defaultView.html2canvas);
 renderer??=new Promise((resolve,reject)=>{
  const script=doc.createElement('script');script.src=renderScript.href;
  script.onload=()=>resolve(doc.defaultView.html2canvas);
  script.onerror=()=>{script.remove();reject(Error('图片渲染组件未能载入，请重试。'))};
  doc.head.append(script);
 }).catch(error=>{renderer=null;throw error});
 return renderer;
}

function frame(doc,width,css=''){
 const el=doc.createElement('div');
 el.className='journey-image-frame '+css;
 el.style.width=width+'px';
 doc.body.append(el);
 return el;
}

function svgNode(doc,tag,attrs){
 const el=doc.createElementNS(svgNS,tag);
 for(const [name,value] of Object.entries(attrs))el.setAttribute(name,String(value));
 return el;
}

function inlineSvgPaint(root){
 const styleOf=node=>root.ownerDocument.defaultView.getComputedStyle(node);
 const props=['color','fill','fill-opacity','stroke','stroke-opacity','stroke-width','stroke-dasharray',
  'stroke-linecap','stroke-linejoin','paint-order','font-size','font-weight','font-family','letter-spacing','opacity'];
 for(const node of root.querySelectorAll('svg,svg *')){
  const style=styleOf(node);
  const paint=props.map(prop=>[prop,style.getPropertyValue(prop)]).filter(([,value])=>value);
  for(const [prop,value] of paint)node.style?.setProperty(prop,value);
 }
}

async function capture(el,{scale=1,backgroundColor=null,usePageStyles=false}={}){
 const render=await loadRenderer(el.ownerDocument);
 return render(el,{scale,backgroundColor,logging:false,useCORS:true,imageTimeout:5000,foreignObjectRendering:usePageStyles,
  scrollX:0,scrollY:0,width:el.offsetWidth,height:el.offsetHeight});
}

function png(canvas){
 return new Promise((resolve,reject)=>canvas.toBlob(blob=>{
  if(blob)resolve({blob,extension:'png'});
  else reject(Error('浏览器未能生成 PNG。'));
 },'image/png'));
}

function vectorDetail(el){
 const doc=el.ownerDocument,copy=el.cloneNode(true);
 copy.style.position='static';
 copy.style.zIndex='auto';
 copy.style.fontFamily=doc.defaultView.getComputedStyle(el).fontFamily;
 const styles=doc.createElementNS(svgNS,'style');
 styles.textContent=Array.from(doc.styleSheets).flatMap(sheet=>{
  try{return Array.from(sheet.cssRules,rule=>rule.cssText)}
  catch{return []}
 }).join('\n');
 const pic=svgNode(doc,'svg',{xmlns:svgNS,width:el.offsetWidth,height:el.offsetHeight});
 pic.append(styles);
 if(doc.documentElement.dataset.theme)pic.dataset.theme=doc.documentElement.dataset.theme;
 const object=svgNode(doc,'foreignObject',{width:'100%',height:'100%'});
 object.append(copy);pic.append(object);
 return {blob:new Blob([new XMLSerializer().serializeToString(pic)],{type:'image/svg+xml'}),extension:'svg'};
}

const itineraryStopsPerColumn=20;

function itineraryEndpoint(row,atEnd){
 const marker=row.querySelector(atEnd?'.leg-alight .leg-symbol':'.leg-symbol');
 const box=(marker||row).getBoundingClientRect();
 if(marker)return [box.left+box.width/2,box.top+box.height/2];
 const axis=parseFloat(row.ownerDocument.defaultView.getComputedStyle(row).getPropertyValue('--leg-marker'))/2;
 const reverse=row.parentElement.classList.contains('journey-export-up');
 return [box.left+axis,atEnd!==reverse?box.bottom:box.top];
}

function positionItineraryColumns(el,columns,width){
 el.style.width=width*columns.length+'px';
 const tallest=Math.max(...columns.map(column=>column.offsetHeight));
 let perRow=columns.length,bestAspect=width*perRow/tallest;
 if(bestAspect>1.5){
  const rowGap=parseFloat(el.ownerDocument.defaultView.getComputedStyle(columns[0].parentElement).rowGap);
  // Odd rows end at the bottom, next to the start of the row below.
  for(let size=3;size<columns.length;size+=2){
   const rows=Math.ceil(columns.length/size);
   const ratio=width*size/(tallest*rows+rowGap*(rows-1));
   const aspect=Math.max(ratio,1/ratio);
   if(aspect<bestAspect){bestAspect=aspect;perRow=size}
  }
 }
 el.style.width=width*perRow+'px';
 columns.forEach((column,index)=>{
  const row=Math.floor(index/perRow),slot=index%perRow;
  column.style.gridRow=String(row+1);
  column.style.gridColumn=String(row%2?perRow-slot:slot+1);
  column.classList.toggle('journey-export-up',slot%2===1);
 });
 for(let start=0;start<columns.length;start+=perRow){
  const band=columns.slice(start,start+perRow);
  const heights=band.map(column=>column.getBoundingClientRect().height),height=Math.max(...heights);
  band.forEach((column,index)=>{
   const count=column.querySelectorAll('.leg-timeline [role=listitem],.leg-alight').length;
   column.style.height=height+'px';
   // Keep the last few stops near their incoming turn if the final column is partial.
   if(count<itineraryStopsPerColumn&&column===columns.at(-1))return;
   const spacing=Math.max(0,height-heights[index]-1)/count;
   column.style.setProperty('--export-stop-space',spacing+'px');
  });
 }
}

function addItineraryTurns(layout,columns){
 const bounds=layout.getBoundingClientRect();
 const turns=svgNode(layout.ownerDocument,'svg',{class:'journey-export-turns',
  viewBox:`0 0 ${bounds.width} ${bounds.height}`,'aria-hidden':'true'});
 function point(row,atEnd){
  const [x,y]=itineraryEndpoint(row,atEnd);
  return [x-bounds.left,y-bounds.top];
 }
 for(let i=1;i<columns.length;i++){
  const column=columns[i],previous=columns[i-1],first=column.firstElementChild;
  const [x1,y1]=point(previous.lastElementChild,true),[x2,y2]=point(first,false);
  const paint=first.matches('.leg-ride:not(:has(.leg-board))')?{stroke:first.style.getPropertyValue('--leg-route')}:{};
  let d,arrow;
  if(previous.style.gridRow!==column.style.gridRow){
   const mid=(y1+y2)/2;
   d=`M ${x1} ${y1} L ${x2} ${y2}`;
   arrow=`${x2-4},${mid-4} ${x2},${mid} ${x2+4},${mid-4}`;
  }else{
   const bottom=column.classList.contains('journey-export-up'),box=column.getBoundingClientRect();
   const y=(bottom?box.bottom+12:box.top-12)-bounds.top;
   const cornerY=y+(bottom?-7:7),mid=(x1+x2)/2,direction=Math.sign(x2-x1);
   d=`M ${x1} ${y1} V ${cornerY} Q ${x1} ${y} ${x1+direction*7} ${y} `+
    `H ${x2-direction*7} Q ${x2} ${y} ${x2} ${cornerY} V ${y2}`;
   arrow=`${mid-direction*4},${y-4} ${mid},${y} ${mid-direction*4},${y+4}`;
  }
  turns.append(svgNode(layout.ownerDocument,'path',{d,...paint}),
   svgNode(layout.ownerDocument,'polyline',{points:arrow,...paint}));
 }
 layout.prepend(turns);
}

function continueRide(row,timeline,via,room,groups){
 const alight=row.querySelector('.leg-alight'),body=row.querySelector('.leg-ride-body');
 alight.remove();
 timeline.replaceChildren(...via.slice(0,room));
 for(let offset=room;offset<=via.length;offset+=itineraryStopsPerColumn){
  const fragment=row.cloneNode(false),end=offset+itineraryStopsPerColumn;
  if(offset<via.length){
   const nextBody=body.cloneNode(false),nextStops=timeline.cloneNode(false);
   nextStops.append(...via.slice(offset,end));
   nextBody.append(nextStops);
   fragment.append(nextBody);
  }
  if(end>via.length)fragment.append(alight);
  groups.push([fragment]);
 }
 return (via.length-room)%itineraryStopsPerColumn+1;
}

function arrangeItinerary(el,list,width){
 if(!list)return;
 const rows=[...list.children],lastRide=rows.findLast(row=>row.classList.contains('leg-ride'));
 const groups=[[]];
 let stops=0;
 for(const row of rows){
  groups.at(-1).push(row);
  if(!row.classList.contains('leg-ride'))continue;
  // Count the intermediate stops and the alighting stop, as in the ride summary.
  const timeline=row.querySelector('.leg-timeline'),via=timeline?[...timeline.children]:[];
  const room=itineraryStopsPerColumn-stops;
  stops=via.length+1>room?continueRide(row,timeline,via,room,groups):stops+via.length+1;
  if(stops===itineraryStopsPerColumn&&row!==lastRide){groups.push([]);stops=0}
 }
 if(groups.length===1)return;
 const layout=el.ownerDocument.createElement('div');
 layout.className='journey-export-columns';
 const columns=groups.map(group=>{
  const column=list.cloneNode(false);
  column.append(...group);
  return column;
 });
 layout.append(...columns);
 list.replaceWith(layout);
 positionItineraryColumns(el,columns,width);
 addItineraryTurns(layout,columns);
}

export async function journeyDetailImage(doc,source,width){
 const el=frame(doc,width,'panelbody journey-export-detail');
 try{
  source.querySelectorAll('.journey-record-actions,.journey-share,[data-x="hist-edit"],[role="status"]').forEach(node=>node.remove());
  for(const detail of source.querySelectorAll('.leg-stops'))detail.open=true;
  el.append(source);
  arrangeItinerary(el,source.querySelector('.journey-legs'),width);
  inlineSvgPaint(el);
  const longestSide=Math.max(el.offsetWidth,el.offsetHeight);
  if(longestSide>16000)return vectorDetail(el);
  const scale=Math.min(2,16000/longestSide);
  return await png(await capture(el,{scale,usePageStyles:true}));
 }finally{el.remove()}
}

const mercator=([lng,lat])=>[lng/360,-Math.asinh(Math.tan(Math.max(-85,Math.min(85,lat))*rad))/tau];
function extent(points,transform=p=>p){
 const low=[Infinity,Infinity],high=[-Infinity,-Infinity];
 for(const p of points){
  const [x,y]=transform(p);
  low[0]=Math.min(low[0],x);low[1]=Math.min(low[1],y);
  high[0]=Math.max(high[0],x);high[1]=Math.max(high[1],y);
 }
 return {low,high};
}

function fit(points,width,height,transform,maxScale){
 const {low,high}=extent(points,transform),center=low.map((n,i)=>(n+high[i])/2);
 const scale=Math.min((width-160)/(high[0]-low[0]),(height-144)/(high[1]-low[1]),maxScale);
 const left=center[0]-width/2/scale,top=center[1]-height/2/scale;
 return {center,scale,viewBox:[left,top,width/scale,height/scale],
  project(p){const [x,y]=transform(p);return {x:(x-left)*scale,y:(y-top)*scale}}};
}

function mapReady(map,move){
 return new Promise((resolve,reject)=>{
  let timer;
  function end(error){
   clearTimeout(timer);map.off('complete',ready);
   if(error)reject(error);else resolve();
  }
  const ready=()=>end();
  timer=setTimeout(()=>end(Error('高德底图还未加载完成，请稍后重试。')),9000);
  map.on('complete',ready);
  try{move?.()}catch(error){end(error)}
 });
}

function basemapVisible(canvas){
 const ctx=canvas.getContext('2d'),colors=new Set(),w=canvas.width,h=canvas.height;
 for(let x=1;x<8;x++)for(let y=1;y<6;y++){
  const rgba=ctx.getImageData(Math.round(x*w/8),Math.round(y*h/6),1,1).data;
  if(rgba[3])colors.add(rgba.join(','));
 }
 return colors.size>1;
}

function readMapPixels(base,w,h){
 const raw=base.ownerDocument.createElement('canvas');raw.width=w;raw.height=h;
 const ctx=raw.getContext('2d'),box=base.getBoundingClientRect();
 for(const layer of base.querySelectorAll('canvas')){
  const r=layer.getBoundingClientRect();
  if(layer.width&&layer.height&&r.width&&r.height)ctx.drawImage(layer,r.left-box.left,r.top-box.top,r.width,r.height);
 }
 return basemapVisible(raw)?raw:null;
}

async function liveBasemap(stage,A,mapStyle,points,w,h){
 const base=stage.ownerDocument.createElement('div');base.className='journey-image-base';stage.append(base);
 const initial=fit(points,w,h,mercator,256*2**17);
 const center=[initial.center[0]*360,Math.atan(Math.sinh(-initial.center[1]*tau))/rad];
 const map=new A.Map(base,{center,zoom:Math.max(2,Math.log2(initial.scale/256)),viewMode:'2D',mapStyle,
  animateEnable:false,resizeEnable:false,WebGLParams:{preserveDrawingBuffer:true}});
 const project=p=>{
  if(!isPoint(p))return null;
  const pixel=map.lngLatToContainer([...p]);
  return {x:pixel.x??pixel.getX(),y:pixel.y??pixel.getY()};
 };
 const inFrame=()=>points.every(point=>{
  const {x,y}=project(point);return x>=28&&x<=w-28&&y>=28&&y<=h-28;
 });
 try{
  await mapReady(map);
  if(!inFrame()){
   const {low,high}=extent(points);
   await mapReady(map,()=>map.setBounds(new A.Bounds(low,high),true,[72,72,80,80]));
   if(!inFrame())throw Error('地图未能容纳全程，请稍后重试。');
  }
  await new Promise(resolve=>setTimeout(resolve,300));
  const rendered=await capture(base);
  let image=basemapVisible(rendered)?rendered:null;
  if(!image){
   // The SDK can finish loading tiles before its WebGL canvas presents a frame.
   // Read the original canvas directly if the DOM snapshot loses that layer.
   for(let attempt=0;attempt<8&&!image;attempt++){
    await new Promise(resolve=>setTimeout(resolve,100));
    image=readMapPixels(base,w,h);
   }
  }
  if(!image)throw Error('浏览器没有捕获到高德底图，请刷新后重试。');
  const positions=new Map(points.map(p=>[p.join(','),project(p)]));
  const pixels=stage.ownerDocument.createElement('img');
  pixels.className='journey-image-base';pixels.alt='';pixels.src=image.toDataURL('image/png');
  stage.append(pixels);
  const zoom=map.getZoom();
  return {project:p=>isPoint(p)?positions.get(p.join(',')):null,detail:zoom>=16,strokeScale:mapOverlayScale(zoom)};
 }finally{
  try{map.destroy()}finally{base.remove()}
 }
}

function demoBasemap(stage,source,points,w,h){
 const view=fit(points,w,h,demoXY,2.5),copy=source.cloneNode(true);
 copy.removeAttribute('id');
 copy.querySelectorAll('#rangeLayer,#lines,#pins,#expSampleTrail,#expSampleChoices').forEach(node=>node.remove());
 copy.setAttribute('viewBox',view.viewBox.join(' '));copy.setAttribute('width',w);copy.setAttribute('height',h);
 copy.classList.add('journey-image-base');stage.append(copy);
 return {detail:view.scale>=1.5,strokeScale:sampleOverlayScale(view.scale),project:p=>isPoint(p)?view.project(p):null};
}

function replayGeometry(trip){
 return trip.legs.map(leg=>{
  if(!isPoint(leg.from?.location)||!isPoint(leg.to?.location))return {type:'gap'};
  const path=Array.isArray(leg.path)&&leg.path.every(isPoint)?leg.path:[];
  return {...leg,path};
 });
}

export async function journeyMapImage(doc,trip,{lines=true,transfers=true,mapApi,mapStyle}={}){
 if(!trip.origin.demo&&!mapApi)throw Error('请先连接高德地图，再导出带底图的线路图。');
 const legs=replayGeometry(trip),rides=legs.filter(l=>l.type==='ride').length;
 const width=rides>=12?1800:1280,height=rides>=12?1060:760;
 const points=[trip.origin.location,trip.destination.location];
 for(const leg of legs)points.push(leg.from?.location,leg.to?.location,...(leg.path||[]),...(leg.stopLocations||[]));
 const known=points.filter(isPoint);
 if(!known.length)throw Error('这条行程没有可导出的地图坐标。');
 const el=frame(doc,width,'is-exploring'),stage=doc.createElement('div');
 stage.className='mapstage journey-image-map';stage.style.height=height+'px';el.append(stage);
 try{
  const {project,detail,strokeScale}=trip.origin.demo?demoBasemap(stage,doc.getElementById('map'),known,width,height):
   await liveBasemap(stage,mapApi,mapStyle,known,width,height);
  const route=svgNode(doc,'svg',{width,height,class:'journey-image-route','aria-hidden':true});
  stage.append(route);
  for(const [i,leg] of legs.entries()){
   if(leg.pathMissing||leg.path?.length<2||!leg.path||leg.distanceBasis==='straight'||isTransferWalk(legs,i))continue;
   const mode=leg.type==='walk'?'walk':leg.mode==='metro'?'metro':'bus',style=trailStyles[mode];
   route.append(svgNode(doc,'polyline',{points:leg.path.map(p=>{const q=project(p);return q.x+','+q.y}).join(' '),
    fill:'none',stroke:style.color,'stroke-width':style.width*strokeScale,'stroke-linejoin':'round',
    ...(style.dashed?{'stroke-dasharray':'6 4'}:{})}));
  }
  for(const [mark,place] of [['起',trip.origin],['终',trip.destination]]){
   const p=project(place.location);if(!p)continue;
   const badge=doc.createElement('span');badge.className='journey-map-end';badge.textContent=mark;
   badge.style.left=p.x+8+'px';badge.style.top=p.y-26+'px';stage.append(badge);
  }
  const guide=createTrailLabels(stage,project,{showStations:()=>detail});
  guide.setVisibility({lines,transfers});guide.set(legs);
  guide.paint(width,height,[{left:0,top:height-34,width:175,height:34}]);
  const legend=doc.querySelector('.mapfoot:has(.trail-legend)').cloneNode(true);
  const regular=legend.querySelector('.legend:not(.trail-legend)');regular?.remove();
  if(!trip.origin.demo){
   const source=doc.createElement('small');source.textContent='地图及公交数据 © 高德地图';legend.append(source);
  }
  el.append(legend);
  inlineSvgPaint(el);
  return await png(await capture(el,{usePageStyles:true}));
 }finally{el.remove()}
}
