import {cleanStation} from './model.mjs';

const stationKey=s=>cleanStation(s).replace(/\s*[(（]地铁站[）)]\s*$/u,'').trim();
const validName=s=>typeof s==='string'&&s.trim().length>0&&s.trim().length<=100;

// A chain includes both endpoints. Reject partial or malformed lists as a
// whole: trimming a long list or dropping a bad entry would change the count.
export function rideStopInfo(ride){
 const out={},names=ride?.stopNames;
 if(validName(ride?.end_stop))out.end_stop=ride.end_stop.trim();
 if(!Array.isArray(names)||names.length<2||names.length>1000)return out;
 const clean=[];
 for(const name of names){
  if(!validName(name))return out;
  clean.push(name.trim());
 }
 if(stationKey(clean[0])!==stationKey(ride.from?.name)||stationKey(clean.at(-1))!==stationKey(ride.to?.name))return out;
 out.stopNames=clean;
 if(ride.stopsSource==='current')out.stopsSource='current';
 return out;
}
