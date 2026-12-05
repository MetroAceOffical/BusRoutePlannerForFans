import test from 'node:test';
import assert from 'node:assert/strict';
import {undoJourney,commitRide} from '../tools/amap-check/explore-model.mjs';
import {createDemoServices,demoStop} from '../tools/amap-check/explore-demo.mjs';

import {resumeJourney} from '../tools/amap-check/explore-resume.mjs';
const place=(name,x)=>({name,location:[x,31]});
const origin=place('出发处',120),a=place('甲站',120.005),b=place('乙站',120.02),c=place('丙站',120.04),d=place('丁站',120.06),destination=place('终点',120.061);
const record=(legs,extra={})=>({origin,destination,radius:150,legs,complete:false,...extra});
const walk=(from,to,distance=0)=>({type:'walk',from,to,distance});
const ride=(from,to)=>({type:'ride',from,to,distance:2000,name:'16路',mode:'bus'});

test('an empty archive starts at its saved origin and radius with nothing to undo',()=>{
 const j=resumeJourney(record([]));
 assert.deepEqual(j.anchor,origin);assert.equal(j.radius,150);
 assert.equal(j.complete,false);assert.equal(undoJourney(j),j);
});

test('reopening retains the travelled curves, provenance and walks taken before the radius shrank',()=>{
 const rec=structuredClone(record([
  {...walk(origin,a,525),path:[origin.location,[120.002,31.0001],a.location]},
  {...ride(a,b),stopNames:[a.name,'中站',b.name],stopLocations:[a.location,null,b.location],
   path:[a.location,[120.013,31.004],b.location],geometrySource:'current',stopsSource:'current'},
  walk(b,b),ride(b,c)
 ]));
 const j=resumeJourney(rec);
 assert.deepEqual(j.legs,rec.legs);assert.equal(j.radius,150);assert.deepEqual(j.anchor,c);
 const first=undoJourney(j);
 assert.deepEqual(first.legs,rec.legs.slice(0,2));assert.deepEqual(first.anchor,b);
 const empty=undoJourney(first);
 assert.deepEqual(empty.legs,[]);assert.deepEqual(empty.anchor,origin);
 rec.legs[1].path[1][0]=0;
 assert.deepEqual(j.legs[1].path[1],[120.013,31.004]);assert.ok(Object.isFrozen(j.legs[1].path[1]));
 assert.ok(Object.isFrozen(j)&&Object.isFrozen(j.turns)&&Object.isFrozen(j.turns[1]));
});

test('completed history keeps the final walk, then undoes that walk before its last ride',()=>{
 const legs=[walk(origin,a,525),ride(a,d),{...walk(d,destination,96),distanceBasis:'straight',confirmedFromHistory:true}];
 const j=resumeJourney(record(legs,{complete:true}));
 assert.ok(j.complete);assert.deepEqual(j.anchor,destination);assert.deepEqual(j.legs,legs);
 const undone=undoJourney(j);
 assert.equal(undone.complete,false);assert.deepEqual(undone.legs,legs.slice(0,2));assert.deepEqual(undone.anchor,d);
 assert.deepEqual(undoJourney(undone).anchor,origin);
});

test('a legacy arrival with only endpoint names is reversible all the way to the origin',()=>{
 const last=walk({name:origin.name},{name:destination.name},96);
 const j=resumeJourney(record([last],{origin:place(origin.name,120.060),complete:true}));
 assert.deepEqual(j.legs,[last]);assert.equal(j.complete,true);
 const old=undoJourney(j);assert.deepEqual(old.legs,[]);assert.deepEqual(old.anchor.location,[120.060,31]);
});

test('a missing shape is harmless and an exactly aligned final stop supplies a usable demo anchor',async()=>{
 const end=demoStop('s'),start=demoStop('m'),goal=demoStop('h'),service=createDemoServices();
 const slim=p=>({name:p.name,demo:true});
 const archivedRide={...ride(slim(start),slim(end)),stopNames:[start.name,end.name],stopLocations:[null,end.location]};
 const rec=record([walk(slim(start),slim(start)),archivedRide],{origin:start,destination:goal});
 const before=JSON.stringify(rec),j=resumeJourney(rec);
 assert.equal(JSON.stringify(rec),before);assert.equal(j.legs[1].path,undefined);
 assert.equal(j.anchor.demo,true);assert.deepEqual(j.anchor.location,end.location);
 const near=await service.near(j.anchor,j.radius),board=near.find(p=>p.id==='s');
 assert.ok(board);const line=(await service.lines(board)).find(l=>l.boardable);
 const next=commitRide(j,{boarding:board,line,walk:await service.walk(j.anchor,board),index:line.boardIndex+1});
 assert.equal(next.legs.length,4);assert.deepEqual(undoJourney(next),j);
});

test('a missing prior anchor limits undo to its verified suffix without dropping older legs',()=>{
 const missing={name:b.name};
 const legs=[walk(origin,a,525),ride(a,missing),walk(missing,missing),ride(missing,c),walk(c,c),ride(c,d)];
 const j=resumeJourney(record(legs));
 assert.deepEqual(j.legs,legs);assert.deepEqual(j.anchor,d);
 const limit=undoJourney(j);assert.equal(limit.legs.length,4);assert.deepEqual(limit.anchor,c);
 assert.equal(limit.turns.length,0);assert.equal(undoJourney(limit),limit);
});

test('an unverifiable final alighting stop never falls back to the ride shape or a similarly named stop',()=>{
 const basic=ride(a,{name:b.name});basic.path=[a.location,b.location];
 for(const extras of [{},{stopNames:[a.name,b.name],stopLocations:[b.location]},
  {stopNames:[a.name,'其他站'],stopLocations:[a.location,b.location]},
  {stopNames:['其他站',b.name],stopLocations:[a.location,b.location]},
  {stopNames:[a.name,b.name],stopLocations:[b.location,null]}]){
  assert.throws(()=>resumeJourney(record([walk(origin,a,525),{...basic,...extras}])),/下车站.*坐标/);
 }
});

test('a completed journey with an unlocated final alighting stop stays complete and cannot undo across it',()=>{
 const missing={name:b.name},legs=[walk(origin,a,525),ride(a,missing),walk(missing,destination,35)];
 const j=resumeJourney(record(legs,{complete:true}));
 assert.deepEqual(j.legs,legs);assert.deepEqual(j.anchor,destination);assert.equal(j.complete,true);
 assert.equal(j.turns.length,0);assert.equal(undoJourney(j),j);
});

test('invalid history cannot be opened as a shorter journey or a different trip',()=>{
 for(const rec of [record([], {complete:true}),record([walk(origin,a)]),record([ride(origin,a)]),
  record([walk(origin,a),ride(a,b)],{complete:true}),record([walk(origin,a)],{complete:true}),
  record([walk(origin,a),ride(b,c)]),record([walk(origin,a),ride({...a,location:b.location},b)]),
  record([walk(origin,a),ride(a,{...b,demo:true})]),record([walk(origin,a),ride(a,b),walk(c,c),ride(c,d)]),
  record([walk(origin,a,525),{...ride(a,b),distance:NaN}]),record([],{radius:undefined})]){
  assert.throws(()=>resumeJourney(rec),/[\u4e00-\u9fff]/);
 }
});
