import {lineNumber} from './model.mjs';
import {rideStopInfo} from './explore-ride-stops.mjs';

const plain=value=>String(value??'').replace(/\s+/g,' ').trim();

export function journeyShareText(journey,city){
 const steps=[];
 for(const [index,leg] of journey.legs.entries()){
  const from=plain(leg.from.name),to=plain(leg.to.name);
  if(leg.type==='ride'){
   const {end_stop,stopNames}=rideStopInfo(leg);
   const mode=leg.mode==='metro'?'地铁':'公交',name=plain(lineNumber(leg.name));
   const heading=end_stop?'（往'+plain(end_stop)+'）':'';
   const count=stopNames?'，乘坐 '+(stopNames.length-1)+' 站':'';
   steps.push('在'+from+'上车，乘'+(name.startsWith(mode)?name:mode+' '+name)+heading+count+'，在'+to+'下车。');
  }else if(leg.distanceBasis==='straight'){
   const distance=Math.round(leg.distance)+' 米';
   steps.push(index===journey.legs.length-1&&journey.complete?
    from+'距终点'+to+'直线 '+distance+'，已按半径确认到达。':from+'至'+to+'，直线估算 '+distance+'。');
  }else if(leg.distance>0){
   steps.push('从'+from+'步行 '+Math.round(leg.distance)+' 米至'+to+'。');
  }
 }
 if(!steps.length&&journey.complete)steps.push('起点与终点在同一位置。');
 const heading=['公交漫游地图',plain(city),journey.complete?'已抵达':'探索中'].filter(Boolean).join(' · ');
 return [heading,
  plain(journey.origin.name)+' → '+plain(journey.destination.name),
  '',...steps.map((step,i)=>(i+1)+'. '+step)].join('\n');
}
