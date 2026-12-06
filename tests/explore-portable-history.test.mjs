import test from 'node:test';
import assert from 'node:assert/strict';
import {createExploreHistory} from '../tools/amap-check/explore-history.mjs';
import {encodeJourneyFile,decodeJourneyFile} from '../tools/amap-check/explore-file.mjs';

const scope=city=>({city,demo:false});
const nj=scope('南京市'),sh=scope('上海'),bj=scope('北京市');
const origin={name:'南京站',cityName:'南京市',location:[118.8,32.06]};
const destination={name:'上海站',cityName:'上海市',location:[121.47,31.23]};
const demoOrigin={name:'西桥头',demo:true,location:[118.8,32.06]};
const cityKey='metroace.bus-atlas.explore-history.v1.city.';
const foot={type:'walk',distance:0,distanceBasis:'straight',from:origin,to:origin};
const ride={type:'ride',mode:'bus',name:'01路',distance:320_000,from:origin,to:destination,
 stopNames:['南京站','上海站'],path:[origin.location,destination.location]};
const trip={origin,destination,radius:200,radiusMode:'straight',legs:[foot,ride],complete:false};
const record={...trip,id:'shared',time:1_700_000_000_000};

function fixture(){
 const data=new Map();
 const store={
  get length(){return data.size},key:i=>[...data.keys()][i],
  getItem:k=>data.get(k)??null,setItem:(k,v)=>data.set(k,v),removeItem:k=>data.delete(k)
 };
 return {data,store,h:createExploreHistory(()=>store)};
}

test('a cross-city trip is stored once and can be edited and removed from either city',()=>{
 const {data,h}=fixture();
 assert.ok(h.saveJourney(nj,'shared',trip));
 const [saved]=h.journeys(sh);
 assert.equal(saved.radiusMode,'straight');
 assert.equal(saved.legs[0].distanceBasis,'straight');
 assert.deepEqual(h.journeys(nj),[saved]);
 assert.deepEqual(h.journeys(bj),[]);
 assert.equal(h.places(nj,'origin')[0].name,'南京站');
 assert.equal(h.places(sh,'destination')[0].name,'上海站');
 assert.equal([...data.values()].filter(v=>JSON.parse(v).journeys?.some(r=>r.id==='shared')).length,1);
 const edit=h.updateJourney(sh,saved,{...trip,radius:400});
 assert.equal(edit.status,'saved');
 assert.deepEqual(h.journeys(nj),[edit.record]);
 assert.equal(h.removeJourney(nj,edit.record),true);
 assert.deepEqual(h.journeys(sh),[]);
});

test('a legacy trip remains readable through both endpoint cities and the same original record',()=>{
 const {data,h}=fixture();
 data.set(cityKey+'北京市',JSON.stringify({origin:[],destination:[],journeys:[record]}));
 assert.deepEqual(h.journeys(sh),h.journeys(nj));
 assert.equal(h.journeys(sh)[0].id,'shared');
 assert.deepEqual(h.journeys(bj),[]);
 assert.equal(h.removeJourney(sh,h.journeys(sh)[0]),true);
 assert.deepEqual(h.allJourneys({demo:false}),[]);
});

test('recent endpoints use their confirmed city even from a different planning view',()=>{
 const {h}=fixture();
 assert.equal(h.rememberPlace(nj,'destination',destination),true);
 assert.deepEqual(h.places(nj,'destination'),[]);
 assert.deepEqual(h.places(scope('上海市'),'destination'),[destination]);
});

test('versioned route files round-trip known details and reject invalid data',()=>{
 const original={...record,privateToken:'hidden',origin:{...origin,email:'hidden'}};
 const raw=encodeJourneyFile([original]);
 assert.doesNotMatch(raw,/privateToken|email|hidden/);
 const [parsed]=decodeJourneyFile(raw);
 assert.equal(parsed.radiusMode,'straight');
 assert.equal(parsed.legs[0].distanceBasis,'straight');
 assert.deepEqual(parsed.legs[1].path,ride.path);
 assert.deepEqual(parsed.legs[1].stopNames,ride.stopNames);
 const file=JSON.parse(raw);
 assert.throws(()=>decodeJourneyFile('{'));
 assert.throws(()=>decodeJourneyFile(JSON.stringify({...file,version:999})));
 file.journeys[0].legs[1].from.location=[500,10];
 assert.throws(()=>decodeJourneyFile(JSON.stringify(file)));
});

test('older replay-only routes can still be exported and archived without inventing missing coordinates',()=>{
 const legacy={...record,legs:[{...ride,from:{name:'南京站'},to:{name:'上海站'},path:undefined}]};
 const data=decodeJourneyFile(encodeJourneyFile([legacy]));
 assert.deepEqual(data[0].legs[0].from,{name:'南京站'});
 assert.equal(data[0].legs[0].path,undefined);
 const {h}=fixture();
 assert.deepEqual(h.importJourneys(nj,data),{added:1,duplicates:0});
 assert.deepEqual(h.journeys(sh),data);
});

test('imports are atomic, skip duplicates, and keep real and demo histories separate',()=>{
 const {data,store,h}=fixture();
 const demo={...record,id:'demo',origin:demoOrigin,destination:demoOrigin,legs:[]};
 assert.deepEqual(h.importJourneys({demo:true},[record,demo]),{added:2,duplicates:0});
 assert.deepEqual(h.importJourneys(nj,[record,demo]),{added:0,duplicates:2});
 assert.deepEqual(h.allJourneys({demo:false}).map(r=>r.id),['shared']);
 assert.deepEqual(h.journeys(sh).map(r=>r.id),['shared']);
 assert.deepEqual(h.journeys({demo:true}).map(r=>r.id),['demo']);
 const before=[...data.entries()];
 store.setItem=()=>{throw new Error('quota')};
 assert.equal(h.importJourneys(nj,[{...record,id:'extra'}]),null);
 assert.deepEqual([...data.entries()],before);
});
