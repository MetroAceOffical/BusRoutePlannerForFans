import test from 'node:test';
import assert from 'node:assert/strict';
import {createDemoServices,demoStop,demoLocation,demoXY} from '../tools/amap-check/explore-demo.mjs';
import {startJourney,commitRide,finishJourney,distanceM} from '../tools/amap-check/explore-model.mjs';
import {P} from '../tools/amap-check/sample.mjs';

test('the fictional map round-trips its original drawing coordinates',()=>{
 for(const [id,[x,y]] of Object.entries(P)){
  const fromSample=demoStop(id);
  assert.equal(fromSample.demo,true);
  assert.deepEqual(fromSample.location,demoLocation(x,y));
  const [px,py]=demoXY(fromSample.location);
  assert.ok(Math.abs(px-x)<1e-6&&Math.abs(py-y)<1e-6);
 }
});
test('demo discovery keeps the two riverside platforms and their directions distinct',async()=>{
 const services=createDemoServices(),found=await services.search('滨河广场');
 assert.deepEqual(found.map(x=>x.id).sort(),['o','s']);
 assert.notEqual(found[0].address,found[1].address);
 const stops=await services.near(demoStop('s'),200);
 assert.deepEqual(stops.map(s=>s.id),['s','o']);
 assert.ok((await services.lines(demoStop('s'))).every(l=>l.via_stops[l.boardIndex].id==='s'&&l.id!=='16r'));
 assert.deepEqual((await services.lines(demoStop('o'))).map(l=>l.id),['16r']);
});
test('walking follows connected sample streets and refuses an unmarked device location',async()=>{
 const s=createDemoServices(),a=demoStop('a'),b=demoStop('j'),w=await s.walk(a,b);
 assert.ok(w.distance>distanceM(a.location,b.location)+10);
 assert.deepEqual(w.path[0],a.location);assert.deepEqual(w.path.at(-1),b.location);
 assert.ok(w.path.some(p=>distanceM(p,demoStop('s').location)<1));
 const foreign={name:'设备定位',location:a.location};
 for(const f of [()=>s.walk(foreign,b),()=>s.near(foreign,200),()=>s.plan(a,foreign)]){
  await assert.rejects(f());
 }
});
test('a terminal-only arrival is visible with its sample timetable and cannot start a ride',async()=>{
 const s=createDemoServices(),end=demoStop('h'),[arrival]=await s.lines(end);
 assert.equal(arrival?.id,'42');
 assert.deepEqual([arrival.stime,arrival.etime],['05:45','21:50']);
 assert.equal(arrival.boardIndex,arrival.via_stops.length-1);assert.equal(arrival.boardable,false);
 assert.equal(await s.plan(end,demoStop('n'),200),null);
 const [outbound]=await s.lines(demoStop('n'));
 assert.equal(outbound.boardable,true);
});
test('sample supports discovery, two selected rides, and a final walk at the destination',async()=>{
 const s=createDemoServices(),[from]=await s.search('西桥头'),[to]=await s.search('南湖公园');
 let j=startJourney(from,to);
 for(const [board,lineId,exit] of [['w','16','s'],['s','42','h']]){
  const stop=(await s.near(j.anchor,200)).find(x=>x.id===board);
  const line=(await s.lines(stop)).find(l=>l.id===lineId);
  j=commitRide(j,{boarding:stop,walk:await s.walk(j.anchor,stop),line,index:line.via_stops.findIndex(p=>p.id===exit)});
 }
 assert.equal(finishJourney(j,await s.walk(j.anchor,to)).complete,true);
 const plan=await s.plan(from,to,200);
 assert.deepEqual(plan.legs.filter(l=>l.type==='ride').map(l=>[l.name,l.from.name,l.to.name]),[
  ['16路','西桥头','滨河广场'],['42路','滨河广场','南湖公园']]);
 assert.equal(await s.plan(to,from,200),null);
});
test('map-picked places use the nearby sample street and walking limit',async()=>{
 const s=createDemoServices(),picked={name:'地图选点',demo:true,location:demoLocation(66,279)};
 const plan=await s.plan(picked,demoStop('h'),200);
 assert.deepEqual(plan.legs[0].from.location,picked.location);
 assert.ok(plan.legs[0].distance>0&&plan.legs[0].distance<50);
 assert.equal(await s.plan(picked,demoStop('h'),5),null);
});
