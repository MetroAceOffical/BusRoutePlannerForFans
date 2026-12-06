import {cleanStation} from './model.mjs';

const radians=Math.PI/180, earthRadius=6371008.8;
const valid=p=>Array.isArray(p)&&Number.isFinite(p[0])&&Math.abs(p[0])<=180&&Number.isFinite(p[1])&&Math.abs(p[1])<=90;
const freeze=Object.freeze;

export function distanceM(a,b){
 if(!valid(a)||!valid(b))return Infinity;
 const lat=(b[1]-a[1])*radians,lon=(b[0]-a[0])*radians;
 const h=Math.sin(lat/2)**2+Math.cos(a[1]*radians)*Math.cos(b[1]*radians)*Math.sin(lon/2)**2;
 return 2*earthRadius*Math.asin(Math.sqrt(Math.min(1,h)));
}
function place(input){
 if(!valid(input?.location)||!input.name)throw new Error('地点缺少名称或有效坐标。');
 const out={name:input.name,location:freeze(input.location.slice(0,2))};
 for(const k of ['id','demo','mode','address','side','cityName'])if(input[k]!=null)out[k]=input[k];
 return freeze(out);
}
function pathCopy(points){
 return freeze((points||[]).filter(valid).map(p=>freeze(p.slice(0,2))));
}
export function startJourney(origin,destination,radius=200,radiusMode='walk'){
 if(!Number.isFinite(radius)||radius<=0)throw new Error('请输入有效的步行半径。');
 if(!['walk','straight'].includes(radiusMode))throw new Error('请选择有效的距离模式。');
 if(!!origin?.demo!==!!destination?.demo)throw new Error('示例地点不能与真实地点混用。');
 const start=place(origin);
 return freeze({origin:start,destination:place(destination),anchor:start,radius,radiusMode,legs:freeze([]),turns:freeze([]),complete:false});
}
function validWalkDistance(d,chord,radius){
 return Number.isFinite(d)&&d>=0&&d<=radius&&chord<=radius+1&&d+2>=chord;
}
function walkLeg(j,to,walk){
 if(j.complete)throw new Error('行程已经结束。');
 if(!!j.anchor.demo!==!!to.demo)throw new Error('示例地点不能与真实地点混用。');
 const d=walk?.distance,chord=distanceM(j.anchor.location,to.location);
 if(walk?.distanceBasis==='straight'&&j.radiusMode==='straight'&&chord<=j.radius&&Math.abs(d-chord)<=1){
  return freeze({type:'walk',from:j.anchor,to,distance:chord,distanceBasis:'straight',path:freeze([])});
 }
 if(walk?.distanceBasis==='straight'||!validWalkDistance(d,chord,j.radius))
  throw new Error('未能核实半径内的步行路线。');
 return freeze({type:'walk',from:j.anchor,to,distance:d,path:pathCopy(walk.path)});
}
function push(j,legs,anchor,complete){
 const turn=freeze({anchor:j.anchor,count:j.legs.length});
 return freeze({...j,legs:freeze([...j.legs,...legs]),turns:freeze([...j.turns,turn]),anchor,complete});
}
function ridePath(line,start,end){
 const path=line.path;
 if(!Array.isArray(path)||path.length<2)return freeze([]);
 // Match occurrences in travel order so a loop does not choose its first
 // crossing again when the passenger gets off at a later occurrence.
 let cursor=0,first=0,last=0;
 for(let n=0;n<=end;n++){
  let best=Infinity,idx=cursor;
  for(let k=cursor;k<path.length;k++){
   const d=distanceM(line.via_stops[n].location,path[k]);
   if(d<best){best=d;idx=k;if(d<0.05)break}
  }
  if(best>150)return freeze([]);
  if(n===start)first=idx;
  last=cursor=idx;
 }
 return pathCopy(last>first?path.slice(first,last+1):[]);
}
const platformName=name=>cleanStation(name).replace(/\s*[（(]地铁站[）)]\s*$/u,'').trim();
export function commitRide(j,{boarding,walk,line,index,boardIndex=line?.boardIndex}){
 const stops=line?.via_stops;
 if(line?.boardable===false||!Array.isArray(stops)||!Number.isInteger(boardIndex)||boardIndex<0||
    (line.boardIndex!=null&&line.boardIndex!==boardIndex)||!Number.isInteger(index)||index<=boardIndex||index>=stops.length)
  throw new Error('请选择当前行车方向的后续站。');
 const from=place(boarding),platform=stops[boardIndex],to=place(stops[index]);
 if(platformName(from.name)!==platformName(platform?.name)||distanceM(from.location,platform?.location)>1||
    !!from.demo!==!!platform?.demo||!!from.demo!==!!to.demo)throw new Error('所选站台与线路方向不符。');
 const foot=walkLeg(j,from,walk);
 const previous=j.legs.at(-1);
 if(previous?.type==='ride'&&previous.lineId===line.id&&previous.boardIndex===boardIndex&&previous.index===index)
  throw new Error('已经添加这段乘车行程。');
 const path=ridePath(line,boardIndex,index);
 const measure=path.length?path:stops.slice(boardIndex,index+1).map(s=>s.location);
 const distance=measure.slice(1).reduce((n,p,i)=>n+distanceM(measure[i],p),0);
 const end_stop=(typeof line.end_stop==='string'&&line.end_stop.trim())||stops.at(-1)?.name;
 const travelled=stops.slice(boardIndex,index+1),stopNames=freeze(travelled.map(s=>s.name));
 const stopLocations=freeze(travelled.map(s=>valid(s.location)?freeze(s.location.slice(0,2)):null));
 const ride=freeze({type:'ride',mode:line.mode||'bus',name:line.name,lineId:line.id,end_stop,stopNames,stopLocations,from,to,boardIndex,index,path,distance});
 return push(j,[foot,ride],to,false);
}
export function arrivalLeg(j,walk){
 if(!j||j.complete)return null;
 const from=j.anchor,to=j.destination,chord=distanceM(from.location,to.location);
 if(chord>j.radius)return null;
 if(walk?.distanceBasis!=='straight'&&validWalkDistance(walk?.distance,chord,j.radius)&&
    Array.isArray(walk.path)&&walk.path.length>=(walk.distance===0?1:2)&&walk.path.every(valid))
  return walkLeg(j,to,walk);
 return freeze({type:'walk',from,to,distance:chord,distanceBasis:'straight',path:freeze([])});
}
export function finishJourney(j,walk){
 const arrival=arrivalLeg(j,walk);
 if(!arrival)throw new Error(j.complete?'行程已经结束。':'终点不在当前半径内。');
 return push(j,[arrival],j.destination,true);
}
export function undoJourney(j){
 const turn=j.turns.at(-1);
 return turn?freeze({...j,anchor:turn.anchor,legs:freeze(j.legs.slice(0,turn.count)),turns:freeze(j.turns.slice(0,-1)),complete:false}):j;
}
