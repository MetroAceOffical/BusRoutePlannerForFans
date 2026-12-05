import test from 'node:test';
import assert from 'node:assert/strict';
import {createDemoServices,demoStop} from '../tools/amap-check/explore-demo.mjs';

import {resolveReplay as replay} from '../tools/amap-check/explore-replay.mjs';
const origin=demoStop('t'),destination=demoStop('s'),board=demoStop('m');
const label=s=>({name:s.name,demo:true});
const ride={type:'ride',name:'16路',mode:'bus',distance:690,from:label(board),to:label(destination),stopNames:['集市口','滨河广场']};
const walk={type:'walk',distance:150,from:label(origin),to:label(board)};
const old={origin,destination,complete:true,legs:[walk,ride]};

test('legacy journeys reconstruct walking and the ridden subsection without changing recorded distances or labels',async()=>{
 const saved=structuredClone(old),result=await replay(saved,createDemoServices());
 assert.equal(result.partial,false);assert.equal(result.changed,true);
 assert.deepEqual(result.legs.map(l=>[l.type,l.distance,l.from.name,l.to.name,l.geometrySource]),[
  ['walk',150,'梧桐街','集市口','current'],['ride',690,'集市口','滨河广场','current']]);
 assert.deepEqual(result.legs[0].path[0],origin.location);assert.deepEqual(result.legs[0].path.at(-1),board.location);
 assert.deepEqual(result.legs[1].path,[board.location,destination.location]);
 assert.deepEqual(result.legs[1].stopLocations,[board.location,destination.location]);
 assert.deepEqual(result.legs[1].stopNames,ride.stopNames);
 assert.equal(result.legs[1].stopsSource,undefined);
 assert.deepEqual(saved,old);
});
test('a recorded ride and a straight radius arrival replay entirely offline with no invented walking route',async()=>{
 let requests=0;
 const api={historyRide:()=>requests++,walk:()=>requests++};
 const full={...ride,from:board,to:destination,path:[board.location,destination.location],stopLocations:[board.location,destination.location],end_stop:'东岸码头'};
 const straight={...walk,from:destination,to:origin,distanceBasis:'straight'};
 const record={...old,destination:origin,legs:[full,straight]};
 const out=await replay(record,api);
 assert.equal(requests,0);assert.equal(out.changed,false);assert.equal(out.partial,false);assert.deepEqual(out.legs,record.legs);
});
test('a missing line or unfinished draft never guesses walk endpoints from a similarly named place',async()=>{
 let walks=0;
 const api={historyRide:()=>null,walk:()=>walks++};
 const record={...old,destination:board,complete:false,legs:[walk,ride,{...walk,from:ride.to,to:label(board)}]};
 const out=await replay(record,api);
 assert.equal(walks,0);assert.equal(out.partial,true);assert.equal(out.legs.length,3);
 assert.equal(out.legs[0].to.location,undefined);assert.equal(out.legs[2].to.location,undefined);
 assert.ok(out.legs.every(l=>!l.path?.length));
});
test('an invalidated selection discards pending work without starting a walking request',async()=>{
 let current=true,walks=0;
 const api={async historyRide(l){current=false;return createDemoServices().historyRide(l)},walk:()=>walks++};
 const out=await replay(old,api,()=>current);
 assert.equal(walks,0);assert.equal(out.changed,false);assert.deepEqual(out.legs,old.legs);
});
