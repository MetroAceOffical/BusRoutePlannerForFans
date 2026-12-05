import {cleanStation,point} from './model.mjs';
import {distanceM} from './explore-model.mjs';

const nameOf=p=>cleanStation(p?.name).replace(/\s*[(（]地铁站[）)]\s*$/u,'').trim();
export function sameStopPosition(a,b){
 const name=nameOf(a);
 return !!name&&name===nameOf(b)&&distanceM(point(a?.location),point(b?.location))<=1;
}
// A pin can belong to several directional itineraries and can occur more than once on a loop.
export function ridesToStop(lines,stop,{lineId,index}={}){
 const rides=[];
 for(const line of lines){
  const start=line.boardIndex,stops=line.via_stops;
  if(lineId!=null&&line.id!==lineId||line.boardable===false||!Array.isArray(stops)||!Number.isInteger(start)||start<0)continue;
  for(let i=start+1;i<stops.length;i++)if((index==null||i===index)&&sameStopPosition(stops[i],stop))rides.push({line,index:i});
 }
 return rides;
}
