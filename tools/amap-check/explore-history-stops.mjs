import {lineNumber,cleanStation} from './model.mjs';
import {distanceM} from './explore-model.mjs';

export const stopName=s=>cleanStation(s).replace(/\s*[(（]地铁站[）)]\s*$/u,'').trim();
const sameChain=(a,b)=>a.length===b.length&&a.every((s,i)=>stopName(s)===stopName(b[i]));

// A platform may be a few metres off the line. Locate it on the provider's
// polyline, retaining tied positions for a route that visits the same road twice.
function positions(p,path){
 const scale=Math.cos(p[1]*Math.PI/180),found=[];
 let best=Infinity;
 for(let k=1;k<path.length;k++){
  const a=path[k-1],b=path[k],dx=(b[0]-a[0])*scale,dy=b[1]-a[1],len=dx*dx+dy*dy;
  if(!len)continue;
  const t=Math.max(0,Math.min(1,(((p[0]-a[0])*scale)*dx+(p[1]-a[1])*dy)/len));
  const xy=t===0?a:t===1?b:[a[0]+(b[0]-a[0])*t,a[1]+dy*t];
  const d=distanceM(p,xy);
  if(d<=100&&d<=best+0.05){best=Math.min(best,d);found.push({at:k-1+t,xy,d})}
 }
 return found.filter(v=>v.d<=best+0.05);
}
function clippedPath(line,first,last){
 const {path,via_stops}=line;
 if(!path||path.length<2||!via_stops[first].location||!via_stops[last].location)return [];
 const choices=via_stops.map(s=>s.location?positions(s.location,path):null);
 // Earliest and latest ordered assignments must agree on both boundaries.
 // The stops outside the ride can distinguish two visits to the same platform.
 function bounds(forward){
  let cursor=forward?-Infinity:Infinity,start,end;
  for(let n=0;n<choices.length;n++){
   const i=forward?n:choices.length-1-n,opts=choices[i];
   if(!opts)continue;
   const hit=forward?opts.find(p=>p.at>cursor):opts.findLast(p=>p.at<cursor);
   if(!hit)return null;
   cursor=hit.at;if(i===first)start=hit;if(i===last)end=hit;
  }
  return [start,end];
 }
 const a=bounds(true),b=bounds(false);
 if(!a||!b||a[0].at!==b[0].at||a[1].at!==b[1].at)return [];
 const [s,e]=a;
 return [s.xy,...path.slice(Math.floor(s.at)+1,Math.ceil(e.at)),e.xy];
}

// historyStops is also used for very old providers that only returned names.
// For map replay, two otherwise identical lists on different streets must
// remain distinguishable. A saved platform can rule out a conflicting record.
export function matchHistoricRide(ride,lines,geometry=false){
 const base=lineNumber(ride.name),from=stopName(ride.from?.name),to=stopName(ride.to?.name);
 let match=null,signature;
 for(const line of lines){
  if(lineNumber(line.name)!==base||ride.name!==base&&line.name!==ride.name||line.mode!==ride.mode)continue;
  const names=line.via_stops?.map(s=>typeof s?.name==='string'?s.name.trim():'');
  if(!names?.length||names.some(n=>!n))continue;
  const end_stop=line.end_stop||names.at(-1);
  if(ride.end_stop&&end_stop!==ride.end_stop)continue;
  for(let i=0;i<names.length;i++)if(stopName(names[i])===from){
   for(let j=i+1;j<names.length;j++)if(stopName(names[j])===to){
    const stopNames=names.slice(i,j+1);
    if(ride.stopNames&&!sameChain(ride.stopNames,stopNames))continue;
    const info={stopNames,end_stop,stopsSource:'current'};
    if(geometry){
     const locs=line.via_stops.slice(i,j+1).map(s=>s.location||null);
     const disagrees=(a,b)=>a&&b&&distanceM(a,b)>1;
     if(disagrees(ride.from?.location,locs[0])||disagrees(ride.to?.location,locs.at(-1))||
        ride.stopLocations?.some((p,k)=>disagrees(p,locs[k])))continue;
     info.stopLocations=locs;info.path=clippedPath(line,i,j);info.geometrySource='current';
    }
    const key=JSON.stringify(info);
    if(match&&signature!==key)return null;
    signature=key;match=info;
   }
  }
 }
 return match;
}
