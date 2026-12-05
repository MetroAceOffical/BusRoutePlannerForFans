import test from 'node:test';
import assert from 'node:assert/strict';
import { visibleStops, createPlatformLookup, lineHints, platformDirections } from '../tools/amap-check/platforms.mjs';
const bounds=[116,39,117,40], loc=[116.41,39.91], opp=[116.411,39.91];
const poi=(id,location)=>({id,name:'桥口(公交站)',location});
const line=(id,to,location)=>({id,name:'7路',end_stop:to,via_stops:[{id:'shared',name:'桥口',location},{id:'end'+id,name:to,location:[117.1,39.9]}]});
test('known route stops populate details and a shared station ID cannot pull in the opposite platform',()=>{
 const a=line('a','南门',loc),b=line('b','北门',opp);
 const terminal={...a,id:'terminates',via_stops:[...a.via_stops].reverse()};
 const matches=platformDirections(poi('shared',loc),[a,b,terminal,a]);
 assert.deepEqual(matches.map(l=>[l.id,l.boardIndex,l.boardable]),[['a',0,true],['terminates',1,false]]);
 assert.equal(a.boardable,undefined);
});
test('two directions survive shared name and ID, using only returned coordinates at any zoom',()=>{
 const d=[line('a','南门',loc),line('b','北门',opp)];
 const features=visibleStops([poi('shared',loc)],d,bounds);
 assert.equal(features.length,2);
 assert.deepEqual(features.map(p=>p.location),[loc,opp]);assert.deepEqual(features.map(p=>p.directionLabel),['往南门','往北门']);
 assert.deepEqual(features[0].buslines.map(l=>l.id),['a']);
});
test('unresolved or coincident records never become invented opposite-side coordinates',()=>{
 const a=visibleStops([poi('a',loc),poi('b',loc)],[],bounds);
 assert.equal(a.length,1);assert.equal(a[0].coincident.length,2);assert.match(a[0].directionLabel,/同址/);
 assert.equal(visibleStops([poi('a',loc),poi('a',opp)],[],bounds).length,2);
 const both=visibleStops([], [line('a','南门',loc),line('b','北门',loc)],bounds);
 assert.equal(both.length,1);assert.equal(both[0].buslines.length,2);
});
test('address parsing never queries an ordinary street as a bus line',()=>{
 assert.deepEqual(lineHints({address:'111路;夜3路;秀水街13号'}),['111路','夜3路']);
 assert.deepEqual(lineHints({address:'市中心'}),[]);
});
test('confirmed directions retain another unresolved record at the very same coordinates',()=>{
 const [s]=visibleStops([poi('shared',loc),poi('separate',loc)],[line('a','南门',loc)],bounds);
 assert.deepEqual(s.coincident?.map(r=>[r.id,r.feature]),[['shared','platform'],['separate','poi']]);
});
test('a cancelled line request cannot publish or cache its old directional results',async()=>{
 let accept,start;const requested=new Promise(r=>start=r),pending=new Promise(r=>accept=r),updates=[];
 const q=createPlatformLookup({station:async()=>[],lookup:()=>{start();return pending},onChange:()=>updates.push(1)});
 const work=q.enrich({city:'北京',zoom:16,bounds,items:[{...poi('shared',loc),address:'7路'}]});
 await requested;q.cancel();accept([line('a','南门',loc)]);await work;
 assert.deepEqual(q.lines('北京'),[]);assert.deepEqual(updates,[]);
});
test('street enrichment is bounded, cached, and does not publish a stale city',async()=>{
 const calls=[],updates=[];const q=createPlatformLookup({pause:()=>Promise.resolve(),station:async()=>[],lookup:async(city,name)=>{calls.push([city,name]);return [line('a','南门',loc),line('b','北门',opp)]},onChange:()=>updates.push('changed')});
 const v={city:'北京',bounds,zoom:17,items:[{...poi('p',loc),address:'7路;8路'}]};
 await q.enrich({...v,zoom:7});assert.equal(calls.length,0);await q.enrich({...v,zoom:13});assert.equal(calls.length,1);await q.enrich(v);assert.ok(calls.length>=1&&calls.length<=2);
 const n=calls.length;await q.enrich(v);assert.equal(calls.length,n);assert.equal(q.lines('北京').length,2);
 assert.equal(q.lines('上海').length,0);assert.ok(updates.length);
});
