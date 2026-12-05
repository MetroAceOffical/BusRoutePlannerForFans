import {distanceM} from './explore-model.mjs';

export const isPoint=p=>Array.isArray(p)&&p.length===2&&Number.isFinite(p[0])&&Math.abs(p[0])<=180&&Number.isFinite(p[1])&&Math.abs(p[1])<=90;
const copy=p=>[p[0],p[1]];

// A very detailed SDK shape can contain thousands of vertices. Keep actual
// vertices (including matching station occurrences) and the largest bend in
// each window. Short paths pass through without any change in precision.
function compact(path,stops){
 if(path.length<=512+(stops?.length||0))return path.map(copy);
 const keep=new Set([0,path.length-1]),counts=new Map();
 for(const p of stops||[])if(p){const k=p.join(',');counts.set(k,(counts.get(k)||0)+1)}
 for(let i=0;counts.size&&i<path.length;i++){
  const k=path[i].join(','),n=counts.get(k);
  if(n){keep.add(i);if(n===1)counts.delete(k);else counts.set(k,n-1)}
 }
 const width=Math.ceil((path.length-1)/192),scale=Math.cos(path[0][1]*Math.PI/180);
 for(let i=0;i<path.length-1;i+=width){
  const j=Math.min(path.length-1,i+width),a=path[i],b=path[j],dx=(b[0]-a[0])*scale,dy=b[1]-a[1],l2=dx*dx+dy*dy;
  keep.add(j);
  let best=-1,error=1e-11; // squared degrees, approximately 35 cm
  for(let k=i+1;k<j;k++){
   const x=(path[k][0]-a[0])*scale,y=path[k][1]-a[1],t=l2?Math.max(0,Math.min(1,(x*dx+y*dy)/l2)):0;
   const d=(x-t*dx)**2+(y-t*dy)**2;
   if(d>error){error=d;best=k}
  }
  if(best>=0)keep.add(best);
 }
 return [...keep].sort((a,b)=>a-b).map(i=>copy(path[i]));
}

function routePath(path,from,to,leg,budget,stops){
 if(leg.distanceBasis==='straight'||!from||!to||!Array.isArray(path)||!path.length||path.length>100_000||
    !isPoint(path[0])||!isPoint(path.at(-1))||distanceM(from,path[0])>200||distanceM(to,path.at(-1))>200)return;
 if(path.length===1)return leg.distance===0&&distanceM(from,to)<=1&&distanceM(from,path[0])<=1?path.map(copy):undefined;
 let length=0;
 for(let i=1;i<path.length;i++){
  if(!isPoint(path[i]))return;
  length+=distanceM(path[i-1],path[i]);
  if(length>budget)return;
 }
 return compact(path,stops);
}
export function legGeometry(row,leg){
 const from=leg.from.location,to=leg.to.location,points=row.stopLocations,out={};
 // Allow the current road layout to differ from a historic distance, while
 // rejecting a stray point hundreds of kilometres from a local leg.
 const budget=Math.max(row.distance,from&&to?distanceM(from,to):0,500)*5+1000;
 if(leg.stopNames&&Array.isArray(points)&&points.length===leg.stopNames.length&&points.some(isPoint)&&
    Array.from(points).every(p=>p===null||isPoint(p)&&(!from||distanceM(from,p)<=budget)&&(!to||distanceM(to,p)<=budget))&&
    (!from||!points[0]||distanceM(from,points[0])<=1)&&(!to||!points.at(-1)||distanceM(to,points.at(-1))<=1))
  out.stopLocations=points.map(p=>p&&copy(p));
 const path=routePath(row.path,from,to,leg,budget,out.stopLocations);
 if(path)out.path=path;
 if(row.geometrySource==='current'&&(out.path||out.stopLocations||from||to))out.geometrySource='current';
 return out;
}
