import test from 'node:test';
import assert from 'node:assert/strict';
import {metroIndex,badgeMarkup,metroCatalog,metroStopIndex} from '../tools/amap-check/metro-transfers.mjs';
import {followDrag} from '../tools/amap-check/my-location.mjs';

const stop=(name,x,y)=>({name,location:[x,y]});
const s=stop('三山街',118.78158,32.02302),p=stop('中国药科大学',118.91413,31.89768);
const rail=(name,uicolor,...via_stops)=>({type:'地铁',name,uicolor,via_stops,status:'1'});
test('same named rail platforms transfer even at different coordinates, excluding self and duplicate directions',()=>{
 const index=metroIndex(),one=rail('地铁1号线(甲--乙)','01A2E2',s,p);
 const five=rail('地铁5号线','FCD600',stop('三山街',118.78266,32.02371));
 index.add([one,five,{...five,name:'地铁5号线(乙--甲)'},{...five,name:'地铁9号线',status:'3'},rail('地铁6号线','FFF',{...s,name:'另一站'})]);
 const rows=index.match(s,one);
 assert.deepEqual(rows.map(b=>b.number),['5']);
 assert.match(badgeMarkup(rows),/#FCD600/);
 const bus=index.match(stop('中国药科大学(公交站)',118.91393,31.89788));
 assert.deepEqual(bus.map(b=>b.number),['1']);
 assert.match(bus[0].title,/直线.*29/);
 assert.deepEqual(index.match(stop(p.name,118.92,31.89)),[]);
});
test('an interchange overview keeps each serving direction and locates that line’s own platform',()=>{
 const current=stop('卡子门(地铁站)',118.79688,31.99482);
 const other=stop('卡子门',118.79622,31.99512),near=stop('另一站',118.79614,31.9952);
 const far=stop('卡子门',118.805,31.995),index=metroIndex();
 const one={id:'10-out',...rail('地铁10号线','#D9B96E',near,current)};
 const two={id:'3-out',...rail('地铁3号线','#008543',near,far,other)};
 const back={id:'3-return',...rail('地铁3号线','#008543',other,near)};
 const unrelated={id:'11-out',...rail('地铁11号线','',near,far)};
 index.add([one,two,back,unrelated]);
 assert.deepEqual(index.linesAt(current).map(line=>line.id),['10-out','3-out','3-return']);
 assert.equal(metroStopIndex(current,two),2);
 assert.equal(metroStopIndex(current,back),0);
 assert.equal(metroStopIndex(current,unrelated),-1);
});
test('suburban line hints are checked against stops and requests are shared only within the same city',async()=>{
 let city='南京市',ready;
 const done=new Promise(resolve=>ready=resolve),calls=[];
 const A={
  LineSearch:class {search(word,cb){
   calls.push(word);
   cb('complete',{lineInfo:[word==='号线'?rail('地铁1号线','01A2E2',s):rail('地铁S1号线(机场线)','00AD8E',s)]});
  }},
  PlaceSearch:class {search(word,cb){cb('complete',{poiList:{pois:[{address:'1号线;S1号线'}]}})}}
 };
 const api=metroCatalog(A,()=>city,()=>{if(calls.length===2)ready()},1);
 api.ensure();api.ensure();await done;api.ensure();
 assert.deepEqual(calls,['号线','S1号线']);
 assert.deepEqual(api.match(s,{mode:'metro',name:'S1号线'}).map(m=>m.number),['1']);
 city='北京市';assert.deepEqual(api.match(s),[]);
});
test('map drag uses only the latest center and ignores programmatic moves or canceled requests',async()=>{
 let center=[116,40],serial=0;
 const events={},calls=[],changes=[],tick=()=>new Promise(r=>setTimeout(r,20));
 followDrag({on:(e,f)=>events[e]=f,getCenter:()=>center},{
  lookup:p=>new Promise(done=>calls.push({p,done})),token:()=>serial,apply:r=>changes.push(r),delay:1
 });
 events.moveend?.();await tick();assert.equal(calls.length,0);
 const drag=()=>{events.dragstart();events.dragend()};
 drag();drag();await tick();assert.equal(calls.length,1);
 center=[116.7,39.53];drag();await tick();
 calls[1].done('廊坊');calls[0].done('北京');await tick();
 assert.deepEqual(changes,['廊坊']);assert.deepEqual(calls[1].p,center);
 drag();await tick();serial++;calls[2].done('过期');await tick();
 assert.deepEqual(changes,['廊坊']);
});
