import {lineNumber} from './model.mjs';

export const trailStyles={
 walk:{color:'#94501d',width:4,dashed:true},
 metro:{color:'#285bb3',width:6,dashed:false},
 bus:{color:'#087568',width:6,dashed:false}
};

const mode=l=>l.type==='walk'?'walk':l.mode==='metro'?'metro':'bus';
const route=l=>({mode:mode(l),label:lineNumber(l.name)});
const stop=(at,service)=>({name:at.name,location:at.location,route:route(service)});
const hasWalkPath=l=>!l?.pathMissing&&l?.distance>0&&l.distanceBasis!=='straight'&&l.path?.length>=2;
export const isTransferWalk=(legs,i)=>legs[i]?.type==='walk'&&legs[i-1]?.type==='ride'&&legs[i+1]?.type==='ride';

// Only committed legs are supplied. The destination pin and possible next
// moves belong to other layers and must never become part of this trail.
export function trailGuide(legs){
 const paths=[],stops=[];
 let previous=null,transferWalk=null;
 function alight(){
  if(previous)stops.push({role:'alight',...stop(previous.to,previous)});
 }
 for(const [i,l] of legs.entries()){
  if(l.type==='gap'){alight();previous=transferWalk=null;continue}
  if(l.type==='walk'){
   if(hasWalkPath(l)){
    if(isTransferWalk(legs,i))transferWalk=l.path;
    else paths.push({mode:'walk',points:l.path});
   }
   continue;
  }
  if(l.type!=='ride')continue;
  if(!l.pathMissing&&l.path?.length>=2)paths.push({...route(l),points:l.path});
  if(previous)stops.push({role:'transfer',from:stop(previous.to,previous),to:stop(l.from,l),walk:transferWalk});
  else stops.push({role:'board',...stop(l.from,l)});
  previous=l;transferWalk=null;
 }
 alight();
 return {paths,stops};
}
