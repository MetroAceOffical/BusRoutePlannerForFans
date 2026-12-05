import {P,R} from './sample.mjs';
import {distanceM} from './explore-model.mjs';
import {matchHistoricRide} from './explore-history-stops.mjs';

// In this fictional drawing one SVG unit is five metres. Its local origin is
// in the Atlantic, far from a real city's coordinates. A tagged demo endpoint
// is still required for every routing operation.
const degree=5*180/(Math.PI*6371008.8);
export const demoLocation=(x,y)=>[x*degree,-y*degree];
export const demoXY=([lng,lat])=>[lng/degree,-lat/degree];
export function demoStop(id){
 const p=P[id];if(!p)return null;
 return {id,name:p[2],location:demoLocation(p[0],p[1]),address:'江城示例 · '+(p[4]||p[2]+'站台'),side:p[4]||'',demo:true,mode:'bus'};
}
function checked(p){
 if(!p?.demo||!Array.isArray(p.location)||!p.location.every(Number.isFinite))
  throw new Error('请选择江城示例地图上的地点。');
 const [x,y]=demoXY(p.location);
 if(!(x>=-1&&x<=841&&y>=-1&&y<=486))throw new Error('地点超出示例街区范围。');
 return p;
}
const stopIds=Object.keys(P);
const meters=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1])*5;
const lengthOf=path=>path.slice(1).reduce((sum,p,i)=>sum+distanceM(path[i],p),0);
function directions(id){
 return Object.entries(R).flatMap(([lineId,r])=>{
  const boardIndex=r.st.indexOf(id);
  if(boardIndex<0)return [];
  const stops=r.st.map(demoStop);
  return [{id:lineId,name:r.num+'路',mode:'bus',start_stop:stops[0].name,end_stop:stops.at(-1).name,
    via_stops:stops,boardIndex,boardable:boardIndex<stops.length-1,stime:r.times.slice(0,5),etime:r.times.slice(-5),path:stops.map(s=>s.location)}];
 });
}
function sampleStreets(){
 // Walking is bidirectional on the drawn transit streets. The two platforms
 // also share a short, walkable crossing on the fictional riverside square.
 const edges=new Map(),paths=new Map(stopIds.map(k=>[k,new Map([[k,{keys:[k],cost:0}]])]));
 function connect(a,b){
  const key=[a,b].sort().join('/');if(edges.has(key))return;
  edges.set(key,[a,b]);const cost=meters(P[a],P[b]);
  paths.get(a).set(b,{keys:[a,b],cost});paths.get(b).set(a,{keys:[b,a],cost});
 }
 for(const r of Object.values(R))r.st.slice(1).forEach((b,i)=>connect(r.st[i],b));
 connect('s','o');
 // All pairs on a sixteen-stop diagram. An arbitrary map click joins the
 // nearest street segment; it does not create shortcuts between other stops.
 for(const k of stopIds)for(const a of stopIds)for(const b of stopIds){
  const row=paths.get(a),left=row.get(k),right=paths.get(k).get(b);
  if(left&&right&&left.cost+right.cost<(row.get(b)?.cost??Infinity))
   row.set(b,{keys:[...left.keys,...right.keys.slice(1)],cost:left.cost+right.cost});
 }
 function snap(p){
  let snap=null;
  for(const edge of edges.values()){
   const [a,b]=edge.map(k=>P[k]),dx=b[0]-a[0],dy=b[1]-a[1];
   const t=Math.max(0,Math.min(1,((p[0]-a[0])*dx+(p[1]-a[1])*dy)/(dx*dx+dy*dy)));
   const xy=[a[0]+t*dx,a[1]+t*dy],offset=meters(p,xy);
   if(!snap||offset<snap.offset)snap={xy,edge,offset};
  }
  return snap;
 }
 return function walk(from,to){
  const p=checked(from).location,q=checked(to).location;
  if(distanceM(p,q)<0.001)return {distance:0,path:[p.slice(),q.slice()]};
  const a=snap(demoXY(p)),b=snap(demoXY(q));
  let keys=[],cost=a.edge===b.edge?meters(a.xy,b.xy):Infinity;
  for(const u of a.edge)for(const v of b.edge){
   const way=paths.get(u).get(v);if(!way)continue;
   const via=meters(a.xy,P[u])+way.cost+meters(P[v],b.xy);
   if(via<cost){keys=way.keys;cost=via}
  }
  const street=[a.xy,...keys.map(k=>P[k]),b.xy].map(([x,y])=>demoLocation(x,y));
  const full=[p.slice(),...street,q.slice()],path=full.filter((v,i)=>!i||distanceM(v,full[i-1])>0.0001);
  return {distance:Math.round(lengthOf(path)),path};
 };
}

export function createDemoServices(){
 const walk=sampleStreets();
 async function search(text){
  const query=String(text??'').trim();
  return query?stopIds.map(demoStop).filter(s=>(s.name+s.side).includes(query)):[];
 }
 function near(anchor,radius=200){
  checked(anchor);
  return stopIds.map(demoStop).map(s=>({...s,distance:distanceM(anchor.location,s.location)}))
   .filter(s=>s.distance<=radius).sort((a,b)=>a.distance-b.distance);
 }
 async function lines(stop){
  checked(stop);const known=demoStop(stop.id);
  return known&&distanceM(known.location,stop.location)<1?directions(stop.id):[];
 }
 // A search state is the origin or an alighting platform. Each outgoing
 // choice includes at most one radius-limited walk followed by one ride.
 async function plan(from,to,radius=200){
  checked(from);checked(to);
  if(!Number.isFinite(radius)||radius<=0)throw new Error('请输入有效的步行半径。');
  const queue=[{key:'start',anchor:from,cost:0,legs:[]}],best=new Map([['start',0]]);
  function offer(key,anchor,cost,legs){
   if(cost>=(best.get(key)??Infinity))return;
   best.set(key,cost);queue.push({key,anchor,cost,legs});
  }
  while(queue.length){
   queue.sort((a,b)=>a.cost-b.cost);
   const {key,anchor,cost,legs}=queue.shift();if(cost!==best.get(key))continue;
   if(key==='goal')return {legs};
   if(distanceM(anchor.location,to.location)<=radius){
    const foot=walk(anchor,to);
    if(foot.distance<=radius)offer('goal',to,cost+foot.distance,[...legs,{type:'walk',from:anchor,to,...foot}]);
   }
   for(const board of near(anchor,radius)){
    const foot=walk(anchor,board);if(foot.distance>radius)continue;
    const access={type:'walk',from:anchor,to:board,...foot};
    for(const line of directions(board.id))for(let i=line.boardIndex+1;i<line.via_stops.length;i++){
     const exit=line.via_stops[i],path=line.path.slice(line.boardIndex,i+1),distance=lengthOf(path);
     const ride={type:'ride',name:line.name,mode:line.mode,lineId:line.id,from:board,to:exit,path,distance:Math.round(distance)};
     // Illustrative generalized travel cost: faster travel aboard a bus,
     // plus a fixed wait for every boarding. No real timetables are implied.
     offer(exit.id,exit,cost+foot.distance+200+distance/4,[...legs,access,ride]);
    }
   }
  }
  return null;
 }
 const historicLines=Object.entries(R).map(([id,r])=>directions(r.st[0]).find(l=>l.id===id));
 const historyStops=ride=>matchHistoricRide(ride,historicLines);
 const historyRide=ride=>matchHistoricRide(ride,historicLines,true);
 return {search,lines,plan,historyStops,historyRide,async near(anchor,radius){return near(anchor,radius)},async walk(from,to){return walk(from,to)}};
}
