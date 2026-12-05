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

test('paths label each committed segment with its mode, verified walk length or advertised terminal',()=>{
 const {paths}=trailGuide(end.legs);
 assert.deepEqual(paths.map(p=>[p.mode,p.label,p.detail]),[
  ['walk','步行 125 米','至首站'],['bus','535路','往江岸水城东'],
  ['walk','步行 381 米','至广场地铁站'],['metro','地铁2号线','往机场'],['walk','步行 155 米','至博物馆']
 ]);
 assert.deepEqual(paths[1].points,[board.location,off.location]);
 assert.deepEqual(paths[3].points,[rail.location,exit.location]);
});
test('a change between stops combines the previous ride, the actual walk and the next direction in one marker',()=>{
 const {stops}=trailGuide(end.legs);
 assert.deepEqual(stops.map(s=>s.role),['board','transfer','alight']);
 assert.deepEqual(stops.map(s=>s.location),[board.location,off.location,exit.location]);
 assert.deepEqual(stops[1].alternate,rail.location);
 assert.match(stops[0].title,/首站/);
 assert.ok(stops[0].rows.some(r=>r.mode==='bus'&&r.text.includes('535路')&&r.text.includes('江岸水城东')));
 assert.deepEqual(stops[1].rows.map(r=>r.mode),['bus','walk','metro']);
 assert.match(stops[1].rows[0].text,/535路.*下车/);
 for(const word of ['展览馆','广场地铁站','381 米'])assert.ok(stops[1].rows[1].text.includes(word));
 assert.match(stops[1].rows[2].text,/地铁2号线.*往机场/);
 assert.match(stops[2].title,/江滩/);
 assert.ok(stops[2].rows.some(r=>r.mode==='walk'&&r.text.includes('155 米')&&r.text.includes('博物馆')));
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
 assert.deepEqual(stops[1].location,off.location);
 assert.equal(stops[1].alternate,undefined);
 assert.match(stops[1].rows[1].text,/同站换乘/);
 assert.match(stops[1].rows[2].text,/地铁4号线.*往江滩/);
});
test('same-named stops on different sides of the street remain distinguishable in the walking instruction',()=>{
 const from={...off,side:'东侧站台'},to={...rail,name:off.name,side:'西侧站台'};
 const {stops}=trailGuide([{...first.legs[1],to:from},{...walk(from,to,381),type:'walk',from,to},{...second.legs[3],from:to}]);
 const text=stops[1].rows.find(r=>r.mode==='walk').text;
 for(const term of ['展览馆','东侧站台','西侧站台','381 米'])assert.ok(text.includes(term));
});
test('a walk-only journey describes its destination and has no boarding or alighting stops',()=>{
 const end=finishJourney(startJourney(origin,board),walk(origin,board,125));
 const {paths,stops}=trailGuide(end.legs);
 assert.deepEqual(paths.map(p=>[p.label,p.detail]),[['步行 125 米','至首站']]);assert.deepEqual(stops,[]);
 assert.deepEqual(trailGuide([]),{paths:[],stops:[]});
});
test('a gap separates archived rides without inferring a transfer between them',()=>{
 const {stops}=trailGuide([first.legs[1],{type:'gap',from:{},to:{}},second.legs[3]]);
 assert.deepEqual(stops.map(s=>s.role),['board','alight','board','alight']);
});
test('the final alight card distinguishes radius confirmation from verified walking',()=>{
 const leg={...end.legs.at(-1),path:[],distanceBasis:'straight',distance:96};
 const guide=trailGuide([...second.legs,leg]);
 const summary=guide.stops.at(-1).rows.map(r=>r.text).join(' ');
 assert.match(summary,/直线\s*96 米/);assert.doesNotMatch(summary,/步行\s*96 米/);
 assert.deepEqual(guide.paths,trailGuide(second.legs).paths);
});
test('when a ride has no direction on record its label can identify the alight without claiming a terminal',()=>{
 const {paths,stops}=trailGuide([{...first.legs[1],name:'535路',end_stop:undefined}]);
 assert.match(paths[0].detail,/展览馆/);assert.doesNotMatch(paths[0].detail,/往/);
 assert.match(stops[0].rows[0].text,/535路/);
});
test('walking and transit have distinct map strokes for each travel mode',()=>{
 for(const mode of ['walk','bus','metro']){
  assert.match(trailStyles[mode].color,/^#[0-9a-f]{6}$/i);
  assert.ok(trailStyles[mode].width>0);
  assert.equal(trailStyles[mode].dashed,mode==='walk');
 }
 assert.equal(new Set(Object.values(trailStyles).map(s=>s.color)).size,3);
});
