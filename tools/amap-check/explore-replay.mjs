import {stopName} from './explore-history-stops.mjs';
import {isPoint as valid} from './explore-geometry.mjs';

const same=(a,b)=>valid(a)&&valid(b)&&a[0]===b[0]&&a[1]===b[1];
const pathOK=path=>Array.isArray(path)&&path.length>=2&&path.every(valid);
const located=leg=>valid(leg.from?.location)&&valid(leg.to?.location);
const stationsOK=l=>l.stopNames?.length>=2&&l.stopLocations?.length===l.stopNames.length&&l.stopLocations.every(valid);
const complete=l=>located(l)&&(l.type==='ride'?stationsOK(l)&&pathOK(l.path):
 l.distanceBasis==='straight'||l.distance===0&&same(l.from.location,l.to.location)||pathOK(l.path));
function endpoint(original,location){
 return !valid(original.location)&&valid(location)?{...original,location}:original;
}
function walkEndpoint(original,neighbor){
 return neighbor&&stopName(original.name)===stopName(neighbor.name)&&!!original.demo===!!neighbor.demo?
  endpoint(original,neighbor.location):original;
}
function withEndpoints(leg,from,to){
 return leg.from===from&&leg.to===to?leg:{...leg,from,to,geometrySource:'current'};
}
function addRideDetails(leg,found){
 let next=leg;
 if(found?.stopNames?.length&&!next.stopNames)next={...next,stopNames:found.stopNames,stopsSource:'current'};
 if(found?.end_stop&&!next.end_stop)next={...next,end_stop:found.end_stop};
 if(found?.stopLocations?.length===next.stopNames?.length&&found?.stopLocations?.some((p,i)=>valid(p)&&!valid(next.stopLocations?.[i]))){
  const locations=found.stopLocations.map((p,i)=>valid(next.stopLocations?.[i])?next.stopLocations[i]:p);
  next={...next,stopLocations:locations,geometrySource:'current'};
 }
 if(!pathOK(next.path)&&pathOK(found?.path))next={...next,path:found.path,geometrySource:'current'};
 return withEndpoints(next,endpoint(next.from,next.stopLocations?.[0]),endpoint(next.to,next.stopLocations?.at(-1)));
}

// Keep unlocated legs in place so the itinerary and any storage update keep
// their original indices. One failed SDK call must not hide the other rides.
export async function resolveReplay(record,service,stillCurrent=()=>true){
 const legs=[...record.legs],cancelled=()=>({legs:record.legs,partial:true,changed:false});
 for(const [i,original] of legs.entries()){
  if(!stillCurrent())return cancelled();
  if(original.type!=='ride')continue;
  let leg=addRideDetails(original);
  if(!complete(leg)){
   let found;
   try{found=await service?.historyRide?.(leg)}catch{}
   if(!stillCurrent())return cancelled();
   leg=addRideDetails(leg,found);
  }
  legs[i]=leg;
 }
 for(const [i,original] of legs.entries()){
  if(!stillCurrent())return cancelled();
  if(original.type!=='walk'||complete(original))continue;
  const before=i===0?record.origin:legs[i-1].type==='ride'?legs[i-1].to:null;
  const after=i===legs.length-1&&record.complete?record.destination:legs[i+1]?.type==='ride'?legs[i+1].from:null;
  const from=walkEndpoint(original.from,before),to=walkEndpoint(original.to,after);
  let leg=withEndpoints(original,from,to);
  if(located(leg)&&leg.distance>0&&leg.distanceBasis!=='straight'&&!pathOK(leg.path)&&!same(from.location,to.location)){
   let walk;
   try{walk=await service?.walk?.(from,to)}catch{}
   if(!stillCurrent())return cancelled();
   if(pathOK(walk?.path))leg={...leg,path:walk.path,geometrySource:'current'};
  }
  legs[i]=leg;
 }
 return {legs,partial:legs.some(l=>!complete(l)),changed:legs.some((l,i)=>l!==record.legs[i])};
}
