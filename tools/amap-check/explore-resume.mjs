import {distanceM,startJourney} from './explore-model.mjs';
import {isPoint} from './explore-geometry.mjs';
import {rideStopInfo} from './explore-ride-stops.mjs';

const invalid=()=>new Error('历史行程的分段或站点不连贯，无法继续探索。');
const named=p=>typeof p?.name==='string'&&p.name.trim().length>0;
const joins=(a,b)=>a.name===b.name&&(!a.location||!b.location||distanceM(a.location,b.location)<=1);

function deepFreeze(value){
 if(value&&typeof value==='object'){
  Object.freeze(value);
  for(const item of Object.values(value))deepFreeze(item);
 }
 return value;
}

function alighting(ride){
 if(isPoint(ride.to.location))return ride.to;
 const points=ride.stopLocations,names=rideStopInfo(ride).stopNames;
 if(!names||!Array.isArray(points)||points.length!==names.length||
    !points.every(p=>p===null||isPoint(p))||!isPoint(points.at(-1))||
    (ride.from.location&&points[0]&&distanceM(ride.from.location,points[0])>1))return ride.to;
 return Object.freeze({...ride.to,location:points.at(-1)});
}

export function resumeJourney(record){
 if(!Array.isArray(record?.legs)||typeof record.complete!=='boolean'||
    record.legs.length%2!==Number(record.complete))throw invalid();
 if(!Number.isInteger(record.radius)||record.radius<=0)throw new Error('历史行程缺少有效的步行半径。');
 const demo=record.origin?.demo===true;
 function checkPlace(p){
  if(!named(p)||p.location!=null&&!isPoint(p.location))throw invalid();
  if(demo?p.demo!==true:p.demo!=null&&p.demo!==false)throw new Error('历史行程混用了示例和真实地点。');
 }
 checkPlace(record.origin);checkPlace(record.destination);
 const base=startJourney(record.origin,record.destination,record.radius);
 if(!record.legs.length)return base;
 // The archive has already sanitized the saved metadata. Copy the evidence
 // verbatim, including absences. Historical walks can exceed today's radius.
 const legs=deepFreeze(structuredClone(record.legs)),turns=[];
 function checkLeg(leg,type){
  if(leg?.type!==type||!Number.isFinite(leg.distance)||leg.distance<0)throw invalid();
  checkPlace(leg.from);checkPlace(leg.to);
 }
 let anchor=base.origin;
 for(let i=0;i<legs.length;i+=2){
  const foot=legs[i];checkLeg(foot,'walk');
  if(!joins(anchor,foot.from))throw invalid();
  // Never leave an older turn on the stack when its successor cannot be
  // undone. Future rides may build a new reversible suffix above this gap.
  if(isPoint(anchor.location))turns.push(Object.freeze({anchor,count:i}));
  else turns.length=0;
  if(i===legs.length-1){
   if(!joins(foot.to,base.destination))throw invalid();
   anchor=base.destination;
  }else{
   const ride=legs[i+1];checkLeg(ride,'ride');
   if(!named(ride)||!['bus','metro'].includes(ride.mode)||foot.distanceBasis==='straight'||!joins(foot.to,ride.from))throw invalid();
   anchor=alighting(ride);
  }
 }
 if(!isPoint(anchor.location))throw new Error('记录缺少最后下车站的可靠坐标，无法从这里继续探索。');
 return Object.freeze({...base,legs,turns:Object.freeze(turns),anchor,complete:record.complete});
}
