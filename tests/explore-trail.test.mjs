import test from 'node:test';
import assert from 'node:assert/strict';
import {trailGuide,trailStyles} from '../tools/amap-check/explore-trail.mjs';
import {startJourney,commitRide,finishJourney,undoJourney} from '../tools/amap-check/explore-model.mjs';

const place=(name,x,side)=>({name,location:[x,30],...(side?{side}:{})});
const origin=place('起点',114),board=place('首站',114.001),off=place('展览馆',114.011),
 rail=place('广场地铁站',114.014),exit=place('江滩',114.031),goal=place('博物馆',114.032);
const walk=(from,to,distance)=>({distance,path:[from.location,to.location]});
const line=(id,name,mode,stops,end_stop)=>({
 id,name,mode,boardIndex:0,via_stops:stops,path:stops.map(p=>p.location),end_stop
});
const bus=line('535','535路(首站--江岸水城东)','bus',[board,off,place('江岸水城东站台',114.03)],'江岸水城东');
const metro=line('M2','地铁2号线','metro',[rail,exit,place('机场',114.05)]);
const start=startJourney(origin,goal,500);
const first=commitRide(start,{boarding:board,walk:walk(origin,board,125),line:bus,index:1});

test('commit keeps the advertised terminal even when alighting midway, and falls back to the last stop if needed',()=>{
 assert.equal(first.legs[1].end_stop,'江岸水城东');
 const second=commitRide(first,{boarding:rail,walk:walk(off,rail,381),line:metro,index:1});
 assert.equal(second.legs[3].end_stop,'机场');
});

test('committed station names cover only the boarded section, including repeated stops in order',()=>{
 const loop=line('环','环线','bus',[origin,board,off,board,rail]);
 const chosen=commitRide(start,{boarding:board,walk:walk(origin,board,125),line:{...loop,boardIndex:1},index:3});
 assert.deepEqual(chosen.legs[1].stopNames,['首站','展览馆','首站']);
 assert.ok(Object.isFrozen(chosen.legs[1].stopNames));
});


const second=commitRide(first,{boarding:rail,walk:walk(off,rail,381),line:metro,index:1});
const end=finishJourney(second,walk(exit,goal,155));

test('base paths keep the first and last walks and compact labels for the rides',()=>{
 const {paths}=trailGuide(end.legs);
 assert.deepEqual(paths,[
  {mode:'walk',points:[origin.location,board.location]},
  {mode:'bus',label:'535路',points:[board.location,off.location]},
  {mode:'metro',label:'地铁2号线',points:[rail.location,exit.location]},
  {mode:'walk',points:[exit.location,goal.location]}
 ]);
});
test('the transfer model contains both actual platforms, their lines and the walking geometry',()=>{
 const {stops}=trailGuide(end.legs);
 assert.deepEqual(stops.map(s=>s.role),['board','transfer','alight']);
 assert.equal(stops[0].name,board.name);
 assert.equal(stops[2].name,exit.name);
 assert.deepEqual(stops[1],{
  role:'transfer',
  from:{name:off.name,location:off.location,route:{mode:'bus',label:'535路'}},
  to:{name:rail.name,location:rail.location,route:{mode:'metro',label:'地铁2号线'}},
  walk:[off.location,rail.location]
 });
});
test('undo restores the current alight marker without leaking a later choice or any walk to the unvisited destination',()=>{
 const {paths,stops}=trailGuide(undoJourney(second).legs);
 assert.deepEqual(stops.map(s=>s.role),['board','alight']);
 assert.deepEqual(stops[1].location,off.location);
 assert.equal(paths.length,2);
 assert.doesNotMatch(JSON.stringify({paths,stops}),/广场地铁站|机场|博物馆|381/);
});
test('a same-platform change retains both rides without painting a zero-metre walk',()=>{
 const firstAtBoard=commitRide(startJourney(board,goal,500),{boarding:board,walk:walk(board,board,0),line:bus,index:1});
 const same=commitRide(firstAtBoard,{boarding:off,walk:walk(off,off,0),line:line('M','地铁4号线','metro',[off,rail,exit]),index:1});
 const {paths,stops}=trailGuide(same.legs);
 assert.deepEqual(paths.map(p=>p.mode),['bus','metro']);
 assert.deepEqual(stops.map(s=>s.role),['board','transfer','alight']);
 assert.deepEqual(stops[1].from.location,off.location);
 assert.deepEqual(stops[1].to.location,off.location);
 assert.equal(stops[1].walk,null);
 assert.equal(stops[1].to.route.label,'地铁4号线');
});
test('same-named stops on different sides of the street keep their own coordinates',()=>{
 const from={...off,side:'东侧站台'},to={...rail,name:off.name,side:'西侧站台'};
 const {stops}=trailGuide([{...first.legs[1],to:from},{...walk(from,to,381),type:'walk',from,to},{...second.legs[3],from:to}]);
 assert.equal(stops[1].from.name,stops[1].to.name);
 assert.deepEqual(stops[1].from.location,off.location);
 assert.deepEqual(stops[1].to.location,rail.location);
});
test('a walk-only journey keeps its walking geometry and has no boarding or alighting stops',()=>{
 const end=finishJourney(startJourney(origin,board),walk(origin,board,125));
 const {paths,stops}=trailGuide(end.legs);
 assert.deepEqual(paths,[{mode:'walk',points:[origin.location,board.location]}]);
 assert.deepEqual(stops,[]);
 assert.deepEqual(trailGuide([]),{paths:[],stops:[]});
});
test('a gap separates archived rides without inferring a transfer between them',()=>{
 const {stops}=trailGuide([first.legs[1],{type:'gap',from:{},to:{}},second.legs[3]]);
 assert.deepEqual(stops.map(s=>s.role),['board','alight','board','alight']);
});
test('radius confirmation preserves the final alight and adds no walking geometry',()=>{
 const leg={...end.legs.at(-1),path:[],distanceBasis:'straight',distance:96};
 assert.deepEqual(trailGuide([...second.legs,leg]),trailGuide(second.legs));
});
test('estimates and missing walking paths still retain the two transfer platforms',()=>{
 const direct={...second.legs[2],distance:289,distanceBasis:'straight'};
 for(const leg of [direct,{...second.legs[2],pathMissing:true}]){
  const {paths,stops}=trailGuide([first.legs[1],leg,second.legs[3]]);
  assert.equal(stops[1].walk,null);
  assert.equal(stops[1].from.name,off.name);
  assert.equal(stops[1].to.name,rail.name);
  assert.deepEqual(paths.map(p=>p.mode),['bus','metro']);
 }
});
test('a route without a direction still shows its route number and the actual alight',()=>{
 const {paths,stops}=trailGuide([{...first.legs[1],name:'535路',end_stop:undefined}]);
 assert.equal(paths[0].label,'535路');
 assert.equal(stops[1].name,off.name);
});
test('walking and transit have distinct map strokes for each travel mode',()=>{
 for(const mode of ['walk','bus','metro']){
  assert.match(trailStyles[mode].color,/^#[0-9a-f]{6}$/i);
  assert.ok(trailStyles[mode].width>0);
  assert.equal(trailStyles[mode].dashed,mode==='walk');
 }
 assert.equal(new Set(Object.values(trailStyles).map(s=>s.color)).size,3);
});
