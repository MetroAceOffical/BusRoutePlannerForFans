import test from 'node:test';
import assert from 'node:assert/strict';
import {createExploreHistory} from '../tools/amap-check/explore-history.mjs';
import {startJourney,commitRide} from '../tools/amap-check/explore-model.mjs';

const scope={demo:false,city:'南京市'},others={demo:false,city:'上海市'};
const key='metroace.bus-atlas.explore-history.v1.city.南京市';
const a={name:'上车站',location:[118.8,32]},b={name:'下车站',location:[118.81,32.005]};
const turn=[118.801,32.002],platform=[118.802,32.002],platform2=[118.805,32.003];
const names=['上车站','中街','中街','下车站'],coords=[a.location,platform,platform2,b.location];
const ride={type:'ride',from:a,to:b,name:'21路',mode:'bus',distance:1300,end_stop:'大学城',stopNames:names,stopLocations:coords,
 path:[a.location,turn,platform,platform2,b.location]};
const trip={origin:a,destination:b,radius:200,complete:false,legs:[ride]};
const oldLeg={type:'ride',from:{name:a.name},to:{name:b.name},name:ride.name,mode:'bus',distance:ride.distance};
function archive(){
 const db=new Map(),store={getItem:k=>db.get(k)??null,setItem:(k,v)=>db.set(k,v)};
 const history=createExploreHistory(()=>store);
 const legacy={id:'historic',time:12345,...trip,legs:[oldLeg]};
 db.set(key,JSON.stringify({origin:[a],destination:[b],journeys:[legacy]}));
 return {db,history,store,legacy};
}

test('committing a ride freezes an independent position at each selected stop occurrence',()=>{
 const input=coords.map((p,i)=>({name:names[i],location:[...p]}));
 const line={name:'21路',mode:'bus',id:'N',boardIndex:0,via_stops:[...input,{name:'大学城',location:[118.82,32.005]}],path:ride.path};
 const r=commitRide(startJourney(a,b),{boarding:a,line,index:3,walk:{distance:0,path:[a.location]}}).legs[1];
 assert.deepEqual(r.stopLocations,coords);
 input[1].location[0]=999;
 assert.deepEqual(r.stopLocations[1],platform);
 assert.ok(Object.isFrozen(r.stopLocations)&&r.stopLocations.every(p=>Object.isFrozen(p)));
});

test('reopening preserves the travelled curve, station occurrences, direction and straight walking provenance',()=>{
 const {history,store,db}=archive();
 const walk={type:'walk',distance:0,from:{...a,accuracy:'secret'},to:a,distanceBasis:'straight',path:[]};
 assert.equal(history.saveJourney(scope,'new',{...trip,legs:[walk,{...ride,accessKey:'secret',payload:{raw:'secret'}}]}),true);
 const [saved,old]=createExploreHistory(()=>store).journeys(scope);
 assert.deepEqual(saved.legs[0],{type:'walk',distance:0,from:a,to:a,distanceBasis:'straight'});
 assert.deepEqual(saved.legs[1],ride);
 assert.deepEqual(old.legs,[oldLeg]);
 assert.deepEqual(history.journeys(others),[]);
 assert.doesNotMatch(db.get(key),/secret|accessKey|accuracy|payload/);
});

test('invalid optional geometry cannot introduce a shortcut or shift station indexes',()=>{
 const {history}=archive();
 for(const [path,stopLocations] of [
  [[a.location,[999,0],b.location],[a.location,[1,999],platform2,b.location]],
  [[[121.47,31.23],b.location],coords.slice(1)],
  [[a.location,[0,0],b.location],[b.location,platform,platform2,a.location]]
 ]){
  assert.equal(history.saveJourney(scope,'new',{...trip,legs:[{...ride,path,stopLocations}]}),true);
  const saved=history.journeys(scope)[0].legs[0];
  assert.equal(saved.path,undefined);assert.equal(saved.stopLocations,undefined);
  assert.deepEqual(saved.stopNames,names);
 }
});

test('a zero-metre single vertex cannot represent travel between two distinct places',()=>{
 const {history}=archive(),to={name:'对面',location:[118.801,32]};
 const leg={type:'walk',from:a,to,distance:0,path:[a.location]};
 history.saveJourney(scope,'single',{...trip,legs:[leg]});
 assert.equal(history.journeys(scope)[0].legs[0].path,undefined);
});

test('an explicitly foreign city cannot populate an endpoint or enrich a matching line name',()=>{
 const {db,history}=archive(),before=db.get(key),foreign={...ride,from:{...a,city:'上海市'}};
 assert.equal(history.rememberPlace(scope,'origin',foreign.from),false);
 assert.equal(history.saveJourney(scope,'wrong',{...trip,legs:[foreign]}),false);
 assert.equal(history.completeGeometry(scope,'historic',[foreign]),false);
 assert.equal(history.completeStops(scope,'historic',[foreign]),false);
 assert.equal(db.get(key),before);
});

test('legacy enrichment adds verified fields in place and can fill missing stops without replacing earlier coordinates',()=>{
 const {history,store,legacy,db}=archive();
 history.saveJourney(scope,'other',trip);
 const [other]=history.journeys(scope),incoming={...ride,geometrySource:'current',stopsSource:'current',stopLocations:[a.location,null,platform2,b.location],sdkKey:'secret'};
 assert.equal(history.completeGeometry(scope,'historic',[incoming]),true);
 const [same,first]=createExploreHistory(()=>store).journeys(scope);
 assert.deepEqual(same,other);
 assert.deepEqual(first,{...legacy,legs:[{...ride,geometrySource:'current',stopsSource:'current',stopLocations:incoming.stopLocations}]});
 assert.deepEqual(history.places(scope,'origin'),[a]);
 assert.equal(history.completeGeometry(scope,'historic',[{...incoming,stopLocations:coords}]),true);
 const before=db.get(key);
 assert.deepEqual(history.journeys(scope)[1].legs[0].stopLocations,coords);
 assert.equal(history.completeGeometry(scope,'historic',[incoming]),false);
 assert.equal(db.get(key),before);
 assert.doesNotMatch(before,/secret|sdkKey/);
});

test('stale, conflicting, mismatched-scope, and unwritable enrichments preserve the original bytes',()=>{
 const {history,store,db}=archive();
 const known={...oldLeg,end_stop:ride.end_stop,stopNames:names};
 const data=JSON.parse(db.get(key));data.journeys[0].legs=[known,known];db.set(key,JSON.stringify(data));
 const before=db.get(key);
 for(const bad of [{...ride,name:'错线'},{...ride,end_stop:'别处'},{...ride,distance:1},
   {...ride,stopNames:['上车站','错站','下车站']},{...ride,to:{...b,demo:true}}]){
  assert.equal(history.completeGeometry(scope,'historic',[ride,bad]),false);
  assert.equal(db.get(key),before);
 }
 assert.equal(history.completeGeometry(others,'historic',[ride,ride]),false);
 store.setItem=()=>{throw Error('quota')};
 assert.equal(history.completeGeometry(scope,'historic',[ride,ride]),false);assert.equal(db.get(key),before);
});

test('dense curves remain bounded while keeping their endpoints, station vertices and a sharp bend',()=>{
 const {history,db}=archive();
 const path=[];
 for(const [i,p] of ride.path.slice(0,-1).entries()){
  const q=ride.path[i+1];path.push(p);
  for(let j=1;j<2048;j++)path.push(p.map((x,k)=>x+(q[k]-x)*j/2048));
 }
 path.push(b.location);
 for(let i=0;i<12;i++)assert.equal(history.saveJourney(scope,'trip'+i,{...trip,legs:[{...ride,path}]}),true);
 const rows=history.journeys(scope);assert.equal(rows.length,12);
 assert.ok(db.get(key).length<1_200_000);
 for(const {legs:[l]} of rows){
  assert.deepEqual(l.stopLocations,coords);assert.ok(l.path.length<path.length/2);
  assert.deepEqual(l.path[0],a.location);assert.deepEqual(l.path.at(-1),b.location);
  for(const p of [platform,platform2,turn])assert.ok(l.path.some(q=>q[0]===p[0]&&q[1]===p[1]));
 }
});
