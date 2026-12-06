import test from 'node:test';
import assert from 'node:assert/strict';
import {distanceM,startJourney,commitRide,finishJourney,undoJourney} from '../tools/amap-check/explore-model.mjs';

const place=(id,x,name=id)=>({id,name,location:[x,0]});
const origin=place('A',0),board=place('B',0.0005),other=place('C',0.002),exit=place('D',0.004),goal=place('E',0.005);
const detour=[0.003,0.001];
const line={id:'bus-12',name:'12路',mode:'bus',boardIndex:1,via_stops:[origin,board,other,exit,goal],
 path:[origin.location,board.location,other.location,detour,exit.location,goal.location]};
const choice={boarding:board,walk:{distance:90,path:[origin.location,board.location]},line,index:3};

test('missing provider geometry keeps each locatable station but never archives a guessed route line',()=>{
 const ride=commitRide(startJourney(origin,goal),{...choice,line:{...line,path:[]}}).legs[1];
 assert.deepEqual(ride.stopLocations,[board.location,other.location,exit.location]);assert.deepEqual(ride.path,[]);
});

test('geodesic distances use longitude and latitude in degrees and meters',()=>{
 assert.ok(Math.abs(distanceM([0,60],[0.001,60])-55.6)<0.1);
 assert.ok(Math.abs(distanceM([179.999,0],[-179.999,0])-222.4)<0.1);
 assert.equal(distanceM([0,0],[0,0]),0);
});
test('committing keeps only the travelled part of the route and preserves earlier snapshots',()=>{
 const input={...origin,location:[...origin.location]},walk={distance:90,path:[[...origin.location],[...board.location]]};
 const j=startJourney(input,goal),next=commitRide(j,{...choice,walk});
 input.location[0]=30;walk.path[0][0]=40;
 assert.equal(j.radius,200);
 assert.deepEqual(j.legs,[]);assert.deepEqual(j.anchor.location,[0,0]);
 assert.deepEqual(next.legs.map(l=>[l.type,l.from.name,l.to.name]),[['walk','A','B'],['ride','B','D']]);
 assert.deepEqual(next.legs[1].path,[board.location,other.location,detour,exit.location]);
 assert.equal(next.legs[1].name,'12路');assert.equal(next.legs[1].mode,'bus');
 assert.deepEqual(next.legs[0].path[0],[0,0]);assert.deepEqual(next.anchor.location,exit.location);
 assert.equal(next.turns.length,1);assert.equal(next.complete,false);
});
test('only the confirmed direction, platform and a later occurrence can be committed',()=>{
 const j=startJourney(origin,goal);
 for(const opts of [{index:0},{index:1},{index:5},{index:2.1},{boardIndex:0},{boarding:{...board,location:[0.0009,0]}},{boarding:{...board,name:'别处'}}]){
  assert.throws(()=>commitRide(j,{...choice,...opts}));
 }
 assert.throws(()=>commitRide(j,{...choice,line:{...line,boardable:false}}));
 // A route can carry its matched index or receive it explicitly from the service.
 assert.equal(commitRide(j,{...choice,line:{...line,boardIndex:undefined},boardIndex:1}).anchor.id,'D');
});
test('a walk must have a verified nonnegative length within radius and cannot teleport',()=>{
 const j=startJourney(origin,goal);
 for(const distance of [undefined,NaN,Infinity,-1,201,0]){
  assert.throws(()=>commitRide(j,{...choice,walk:{distance}}));
 }
 assert.throws(()=>startJourney(origin,goal,0));assert.throws(()=>startJourney({name:'A',location:[NaN,3]},goal));
 assert.throws(()=>startJourney({...origin,demo:true},goal));
 assert.throws(()=>finishJourney(j,{distance:100}));
 assert.equal(commitRide(j,{...choice,walk:{distance:200}}).anchor.id,'D');
});
test('straight radius permits an explicitly marked transfer without inventing a walking path',()=>{
 const chord=distanceM(origin.location,board.location),estimate={distance:chord,distanceBasis:'straight',path:[origin.location,board.location]};
 assert.throws(()=>commitRide(startJourney(origin,goal,60),{...choice,walk:estimate}));
 assert.throws(()=>commitRide(startJourney(origin,goal,50,'straight'),{...choice,walk:estimate}));
 assert.throws(()=>commitRide(startJourney(origin,goal,60,'straight'),{...choice,walk:{...estimate,distance:0}}));
 const saved=commitRide(startJourney(origin,goal,60,'straight'),{...choice,walk:estimate});
 assert.equal(saved.legs[0].distanceBasis,'straight');
 assert.equal(saved.legs[0].distance,chord);
 assert.deepEqual(saved.legs[0].path,[]);
});
test('a repeated loop station name is matched at the selected downstream occurrence',()=>{
 const island=place('I',0.001),detour=place('J',0.002),home=place('K',0.003);
 const path=[origin,island,detour,island,home].map(p=>p.location);
 const loop={id:'loop',name:'环线',boardIndex:1,via_stops:[origin,island,detour,island,home],path};
 const j=startJourney(island,goal),r=commitRide(j,{line:loop,boarding:island,walk:{distance:0},index:3});
 assert.deepEqual(r.legs[1].path,path.slice(1,4));assert.equal(r.anchor.id,'I');
 assert.throws(()=>commitRide(r,{line:loop,boarding:island,walk:{distance:0},index:3}));
});
test('finishing and undoing restore the whole preceding turn without changing history',()=>{
 const j=startJourney(origin,goal),ride=commitRide(j,choice);
 assert.throws(()=>commitRide(ride,choice));assert.equal(finishJourney(ride,{distance:250}).legs.at(-1).distanceBasis,'straight');
 const end=finishJourney(ride,{distance:150,path:[exit.location,goal.location]});
 assert.equal(end.complete,true);assert.deepEqual(end.anchor.location,goal.location);assert.equal(end.legs.at(-1).type,'walk');
 assert.equal(ride.complete,false);assert.throws(()=>finishJourney(end,{distance:0}));
 assert.throws(()=>commitRide(end,choice));
 assert.deepEqual(undoJourney(end),ride);assert.deepEqual(undoJourney(ride),j);assert.equal(undoJourney(j),j);
});
