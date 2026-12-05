import test from 'node:test';
import assert from 'node:assert/strict';
import {createExploreHistory} from '../tools/amap-check/explore-history.mjs';

const scope={city:'南京市',demo:false},key='metroace.bus-atlas.explore-history.v1.city.南京市';
const a={name:'甲地',location:[118.8,32]},b={name:'乙地',location:[118.81,32]},c={name:'丙地',location:[118.82,32]};
const ride={type:'ride',name:'21路',mode:'bus',from:a,to:b,distance:1000};
const trip={origin:a,destination:c,radius:200,complete:false,legs:[ride]};
function fixture(first=trip){
 const data=new Map(),store={getItem:k=>data.get(k)??null,setItem:(k,v)=>data.set(k,v),removeItem:k=>data.delete(k)};
 const h=createExploreHistory(()=>store);
 assert.ok(h.saveJourney(scope,'edited',first));
 return {data,store,h,row:()=>h.journeys(scope).find(r=>r.id==='edited')};
}

test('a real edit advances the original record revision, bringing only that record and its places to the front',()=>{
 const {h,row,data}=fixture();
 h.saveJourney(scope,'other',{...trip,origin:c,destination:a});
 const [other]=h.journeys(scope),raw=JSON.parse(data.get(key));
 // Cover a same-tick write and a backwards clock without modifying the system clock.
 raw.journeys[1].time=Date.UTC(2200,0,1);data.set(key,JSON.stringify(raw));
 const before=row(),next={...before,radius:250};
 const saved=h.updateJourney(scope,before,next);
 assert.deepEqual(saved,{status:'saved',record:{...next,time:before.time+1}});
 assert.deepEqual(h.journeys(scope),[saved.record,other]);
 assert.deepEqual(h.places(scope,'origin'),[a,c]);assert.deepEqual(h.places(scope,'destination'),[c,a]);
 assert.deepEqual(h.updateJourney(scope,before,{...next,radius:300}),{status:'conflict'});
 assert.deepEqual(h.updateJourney(scope,saved.record,{...next,radius:300}).record.time,before.time+2);
});

test('opening an enriched legacy replay leaves history ordering, revision, recents and bytes intact',()=>{
 const legacy={...ride,from:{name:a.name},to:{name:b.name}}, {h,row,data}=fixture({...trip,legs:[legacy]});
 h.saveJourney(scope,'latest',{...trip,origin:c});
 const old=row(),enriched={...old,legs:[{...ride,end_stop:'终点站',stopNames:['甲地','乙地'],path:[a.location,b.location]}]};
 const before=data.get(key);
 assert.deepEqual(h.updateJourney(scope,enriched,enriched),{status:'saved',record:old});
 assert.equal(data.get(key),before);
 // A real edit may first persist valid details supplied by the replay.
 assert.deepEqual(h.updateJourney(scope,enriched,{...enriched,radius:300}).record.legs,enriched.legs);
});

test('editing after another reader enriches the retained legs preserves its verified geometry',()=>{
 const {h,row}=fixture(),expected=row();
 const found={...ride,end_stop:'终点站',stopNames:['甲地','乙地'],path:[a.location,b.location]};
 assert.equal(h.completeGeometry(scope,'edited',[found]),true);
 const updated=h.updateJourney(scope,expected,{...expected,legs:[ride,{type:'walk',from:b,to:c,distance:95}]});
 assert.equal(updated.status,'saved');
 assert.deepEqual(row().legs[0],{...found,geometrySource:'current'});
});

test('removed, evicted, and same-timestamp changed itineraries are never overwritten by an old editor',()=>{
 const {h,row,data}=fixture({...trip,legs:[{...ride,end_stop:'东站'}]});
 const expected=row(),change={...expected,radius:300},initial=JSON.parse(data.get(key));
 for(const mutate of [
  r=>r.time++,r=>r.radius++,r=>r.complete=true,r=>r.origin={...a,location:b.location},
  r=>r.destination=a,r=>r.legs.push(ride),r=>r.legs[0].distance++,
  r=>r.legs[0].name='32路',r=>r.legs[0].mode='metro',r=>r.legs[0].to=a,
  r=>r.legs[0].from={...a,location:c.location},r=>r.legs[0].end_stop='西站'
 ]){
  const other=structuredClone(initial);mutate(other.journeys[0]);data.set(key,JSON.stringify(other));
  const bytes=data.get(key);assert.deepEqual(h.updateJourney(scope,expected,change),{status:'conflict'});
  assert.equal(data.get(key),bytes);
 }
 h.clear(scope);assert.deepEqual(h.updateJourney(scope,expected,change),{status:'conflict'});
 assert.equal(data.size,0);
 for(let i=0;i<14;i++)assert.ok(h.saveJourney(scope,'other'+i,trip));
 const before=data.get(key);assert.deepEqual(h.updateJourney(scope,expected,change),{status:'conflict'});
 assert.equal(data.get(key),before);
});

test('invalid edits and blocked storage leave the archive untouched and report unavailable',()=>{
 const {h,data,row,store}=fixture(),expected=row(),before=data.get(key);
 assert.deepEqual(h.updateJourney(scope,expected,{...expected,radius:-1}),{status:'unavailable'});
 assert.equal(data.get(key),before);
 store.setItem=()=>{throw Error('quota')};
 assert.deepEqual(h.updateJourney(scope,expected,{...expected,legs:[]}),{status:'unavailable'});
 assert.equal(data.get(key),before);
 store.getItem=()=>{throw Error('permission denied')};
 assert.deepEqual(h.updateJourney(scope,expected,{...expected,legs:[]}),{status:'unavailable'});
});

test('a different revision arriving while an edit is prepared is detected before writing',()=>{
 const {h,data,row}=fixture(),expected=row();
 const concurrent={...expected,time:expected.time+3,radius:900};
 const next={...expected,get radius(){
  const external=JSON.parse(data.get(key));external.journeys[0]=concurrent;
  data.set(key,JSON.stringify(external));return 300;
 }};
 assert.deepEqual(h.updateJourney(scope,expected,next),{status:'conflict'});
 assert.deepEqual(row(),concurrent);
});
