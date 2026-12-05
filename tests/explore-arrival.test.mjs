import test from 'node:test';
import assert from 'node:assert/strict';
import {createExplorer} from '../tools/amap-check/explore.mjs';
import {startJourney,commitRide,finishJourney,undoJourney} from '../tools/amap-check/explore-model.mjs';
import {journeyLegs} from '../tools/amap-check/explore-icons.mjs';
import {trailGuide} from '../tools/amap-check/explore-trail.mjs';

const station={name:'高家冲',location:[114,30]},goal={name:'地图选点',location:[114,30.001]};
const verified={distance:152,path:[station.location,[114.0002,30.0005],goal.location]};
const tick=()=>new Promise(resolve=>setImmediate(resolve));
function setup(walk,{origin=station,near=async()=>[],lines=async()=>[]}={}){
 const host={ownerDocument:{activeElement:null},querySelectorAll:()=>[],querySelector:()=>null,contains:()=>false};
 const noop=()=>{},api={walk,near,lines,plan:async()=>null};
 let legs,bubble;
 const app=createExplorer({host,enter:()=>api,demo:()=>false,city:()=>'武汉',note:noop,choices:noop,
  syncNav:noop,center:noop,lines:noop,overlay:{openBubble:v=>bubble=v,closeBubble:noop,clearFog:noop,setFog:noop},trail:v=>legs=v});
 const click=x=>host.onclick({target:{closest:()=>({dataset:{x}})}});
 const radius=v=>host.onsubmit({preventDefault:noop,target:{dataset:{form:'radius'},querySelector:()=>({value:v})}});
 app.open();click('pick');app.mapPick(origin);click('pick');app.mapPick(goal);click('start');
 return {host,click,radius,legs:()=>legs,app,bubble:()=>bubble};
}
function expectRadiusArrival(app){
 assert.match(app.host.innerHTML,/data-x="finish"/,'a nearby destination must be confirmable');
 assert.match(app.host.innerHTML,/直线\s*111 米/);
 app.click('finish');
 const legs=app.legs();
 assert.equal(legs.length,1);
 assert.equal(legs[0].distanceBasis,'straight');
 assert.equal(Math.round(legs[0].distance),111);
 assert.deepEqual(legs[0].path,[]);
 assert.match(app.host.innerHTML,/已抵达终点/);
 assert.match(journeyLegs(legs),/直线\s*111 米/);
 assert.doesNotMatch(journeyLegs(legs),/步行\s*111 米/);
 assert.deepEqual(trailGuide(legs).paths,[]);
}
test('a failed walking lookup still allows confirming a map-picked terminal and undoing',async()=>{
 const app=setup(async()=>{throw Error('Walking unavailable')});
 await tick();expectRadiusArrival(app);
 app.click('undo');await tick();
 assert.equal(app.legs().length,0);assert.match(app.host.innerHTML,/data-x="finish"/);
});
test('confirmation is immediately available while Walking is pending and late results cannot replace it',async()=>{
 let resolve;const app=setup(()=>new Promise(r=>resolve=r));
 expectRadiusArrival(app);
 resolve(verified);await tick();
 assert.equal(app.legs()[0].distanceBasis,'straight');
 assert.doesNotMatch(app.host.innerHTML,/步行 152 米/);
});
test('an over-limit walking detour permits the straight-line confirmation only',async()=>{
 const app=setup(async()=>({...verified,distance:490}));
 await tick();expectRadiusArrival(app);
});
test('a verified in-radius walk is preserved with its own distance and path',async()=>{
 const app=setup(async()=>verified);
 await tick();app.click('finish');
 assert.equal(app.legs()[0].distance,152);
 assert.deepEqual(app.legs()[0].path,verified.path);
 assert.match(app.host.innerHTML,/步行 152 米/);
});
test('shrinking and increasing the radius recomputes eligibility and ignores obsolete Walking results',async()=>{
 const pending=[],app=setup(()=>new Promise(r=>pending.push(r)));
 app.radius(75);
 pending[0](verified);await tick();
 assert.doesNotMatch(app.host.innerHTML,/data-x="finish"/);
 app.click('finish');assert.equal(app.legs().length,0);
 app.radius(112);expectRadiusArrival(app);
});
test('straight-line confirmation respects the boundary and leaves boarding walk constraints intact',()=>{
 const j=startJourney(station,goal,112);
 assert.throws(()=>finishJourney(startJourney(station,goal,111)));
 const line={id:'m',name:'地铁',boardIndex:0,via_stops:[goal,station]};
 for(const walk of [null,{distance:490},{distance:111.2,distanceBasis:'straight',path:[]}])
  assert.throws(()=>commitRide(j,{line,index:1,boarding:goal,walk}));
 const end=finishJourney(j);assert.equal(end.complete,true);assert.deepEqual(undoJourney(end),j);
 assert.throws(()=>finishJourney(end));
});
test('alighting at the metro terminal unlocks the map-picked goal and undo keeps the preceding train ride',async()=>{
 const origin={name:'出发站',location:[114.005,30.03]},line={id:'metro-1',mode:'metro',name:'地铁1号线',
  boardIndex:0,via_stops:[origin,station],path:[origin.location,station.location]};
 const app=setup(async(from,to)=>{
  if(from.name===to.name)return {distance:0,path:[from.location]};
  throw Error('Walking unavailable');
 },{origin,near:async p=>p.name===origin.name?[origin]:[],lines:async()=>[line]});
 await tick();assert.doesNotMatch(app.host.innerHTML,/data-x="finish"/);
 app.click('station-0');await tick();assert.ok(app.app.stopClick(station));
 app.bubble().actions.find(a=>a.label==='探索周围').onClick();await tick();
 assert.match(app.host.innerHTML,/data-x="finish"/);app.click('finish');
 assert.deepEqual(app.legs().map(l=>[l.type,l.distanceBasis]),[['walk',undefined],['ride',undefined],['walk','straight']]);
 app.click('undo');assert.equal(app.legs().length,2);assert.equal(app.legs().at(-1).to.name,'高家冲');
});
