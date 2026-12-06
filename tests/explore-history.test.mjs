import test from 'node:test';
import assert from 'node:assert/strict';
import {createExploreHistory} from '../tools/amap-check/explore-history.mjs';
import {createDemoServices,demoStop} from '../tools/amap-check/explore-demo.mjs';
import {startJourney,commitRide,finishJourney,undoJourney} from '../tools/amap-check/explore-model.mjs';

const here={demo:false,city:'北京市'},away={demo:false,city:'上海市'},demo={demo:true};
const a={name:'公园',location:[116.38,39.9]},b={name:'体育馆',location:[116.4,39.91]};
function fixture(){
 const data=new Map(),store={getItem:k=>data.get(k)??null,setItem:(k,v)=>data.set(k,v),removeItem:k=>data.delete(k)};
 return {data,store,h:createExploreHistory(()=>store)};
}
test('deletes only the matching journey revision and leaves endpoint history and other cities intact',()=>{
 const {h}=fixture(),trip=startJourney(a,b,200);
 h.saveJourney(here,'target',trip);
 h.saveJourney(here,'other',startJourney(b,a));
 h.saveJourney(away,'target',trip);
 const [other,old]=h.journeys(here),awayRecords=h.journeys(away);
 const updated=h.updateJourney(here,old,{...trip,radius:300}).record;
 const origin=h.places(here,'origin'),destination=h.places(here,'destination');
 assert.equal(h.removeJourney(here,old),false);
 assert.equal(h.removeJourney(here,updated),true);
 assert.equal(h.removeJourney(here,updated),false);
 assert.deepEqual(h.journeys(here),[other]);
 assert.deepEqual(h.journeys(away),awayRecords);
 assert.deepEqual(h.places(here,'origin'),origin);
 assert.deepEqual(h.places(here,'destination'),destination);
 assert.equal(h.updateJourney(here,updated,trip).status,'conflict');
});
test('remembers only chosen endpoints by role and city, with newest selections first',()=>{
 const {h,store}=fixture();
 for(const item of [a,b,a])assert.equal(h.rememberPlace(here,'origin',item),true);
 assert.equal(h.rememberPlace(away,'destination',b),true);
 const opened=createExploreHistory(()=>store);
 assert.deepEqual(opened.places(here,'origin').map(p=>p.name),['公园','体育馆']);
 assert.deepEqual(opened.places(here,'destination'),[]);
 assert.deepEqual(opened.places(away,'origin'),[]);
 assert.deepEqual(opened.places(away,'destination')[0].location,[116.4,39.91]);
 assert.deepEqual(opened.journeys(here),[]);
});
test('same-name map pins at different coordinates remain separate choices',()=>{
 const {h}=fixture();
 for(const location of [a.location,b.location])h.rememberPlace(here,'origin',{name:'地图选点',location});
 assert.deepEqual(h.places(here,'origin').map(p=>p.location),[[116.4,39.91],[116.38,39.9]]);
});
test('a journey is listed in its two endpoint cities, independently of the selected map city',()=>{
 const {h}=fixture(),origin={...a,cityName:'上海市'},destination={...b,cityName:'南京市'};
 assert.ok(h.saveJourney(here,'cross-city',startJourney(origin,destination,200)));
 const [record]=h.journeys(away);
 assert.equal(record.origin.cityName,'上海市');
 assert.equal(record.destination.cityName,'南京市');
 assert.deepEqual(h.journeys(here),[]);
 assert.deepEqual(h.journeys({demo:false,city:'南京市'}),[record]);
 assert.equal(h.places(away,'origin')[0].cityName,'上海市');
});
test('saved snapshots follow start, ride, finish and undo without duplicating a journey',async()=>{
 const {h,store}=fixture(),s=createDemoServices(),from=demoStop('w'),to=demoStop('s');
 const first=h.journeyId(),second=h.journeyId();
 assert.notEqual(first,second);
 let j=startJourney(from,to,200);
 assert.equal(h.saveJourney(demo,first,j),true);
 h.saveJourney(demo,second,startJourney(to,from,300));
 assert.deepEqual(h.journeys(demo).map(r=>r.id),[second,first]);
 const line=(await s.lines(from)).find(l=>l.id==='16');
 j=commitRide(j,{boarding:from,walk:await s.walk(from,from),line,index:line.via_stops.findIndex(p=>p.id===to.id)});
 j=finishJourney(j,await s.walk(to,to));
 assert.equal(h.saveJourney(demo,first,j),true);
 const loaded=createExploreHistory(()=>store),[r]=loaded.journeys({...demo,city:'北京市'});
 assert.deepEqual(loaded.journeys(demo).map(i=>i.id),[first,second]);
 assert.deepEqual([r.radius,r.complete,r.legs.length,r.origin.demo,r.destination.demo],[200,true,3,true,true]);
 assert.ok(Number.isSafeInteger(r.time)&&r.time>0);
 assert.deepEqual(r.legs.map(l=>[l.type,l.from.name,l.to.name]),[['walk','西桥头','西桥头'],['ride','西桥头','滨河广场'],['walk','滨河广场','滨河广场']]);
 assert.deepEqual([r.legs[1].name,r.legs[1].mode],['16路','bus']);
 assert.ok(r.legs[1].distance>0);
 assert.equal(loaded.places(demo,'origin')[0].name,'西桥头');
 assert.equal(loaded.places(demo,'destination')[0].name,'滨河广场');
 assert.equal(h.saveJourney(demo,first,undoJourney(j)),true);
 assert.deepEqual(h.journeys(demo).map(r=>[r.complete,r.legs.length]),[[false,2],[false,0]]);
});
test('snapshots omit invalid route geometry, credentials and provider data and label saved device positions as historical',()=>{
 const {h,data}=fixture(),device={...a,name:'我的位置',accuracy:9,secret:'xxxSECRET',key:'xxxSECRET'};
 const leg={type:'walk',from:device,to:b,distance:100,path:['xxxPATH']};
 h.saveJourney(here,'trip',{origin:device,destination:b,radius:200,legs:[leg],complete:true,turns:['xxxTURN']});
 const [r]=h.journeys(here);
 assert.equal(r.origin.name,'上次定位点');
 assert.equal(r.legs[0].from.name,'上次定位点');
 assert.equal(h.places(here,'origin')[0].name,'上次定位点');
 assert.doesNotMatch([...data.values()].join(''),/xxx|我的位置|accuracy/);
 assert.equal(device.name,'我的位置');
});
test('invalid places, identifiers, cross-mode records and malformed legs never enter history',()=>{
 const {h}=fixture(),j=startJourney(a,b);
 for(const p of [demoStop('s'),{...a,demo:'yes'},{...a,location:[181,0]},{...a,location:[0,NaN]},{...a,name:''}]){
  assert.equal(h.rememberPlace(here,'origin',p),false);
 }
 assert.equal(h.rememberPlace(demo,'origin',a),false);
 assert.equal(h.rememberPlace({demo:false},'origin',a),false);
 assert.equal(h.rememberPlace(here,'other',a),false);
 assert.equal(h.saveJourney(here,'',j),false);
 assert.equal(h.saveJourney(demo,'trip',j),false);
 assert.equal(h.saveJourney(here,'trip',{...j,destination:demoStop('h')}),false);
 assert.equal(h.saveJourney(here,'trip',{...j,radius:-1}),false);
 assert.equal(h.saveJourney(here,'trip',{...j,legs:[{type:'walk',from:a,to:demoStop('h'),distance:42}]}),false);
 assert.equal(h.saveJourney(here,'trip',{...j,legs:[{type:'walk',from:a,to:b,distance:-1}]}),false);
 assert.deepEqual(h.journeys(here),[]);
});
test('only the most recent records survive when the history fills',()=>{
 const {h}=fixture(),j=startJourney(a,b);
 for(let i=0;i<60;i++){
  h.saveJourney(here,'trip-'+i,j);
  h.rememberPlace(here,'origin',{...a,name:'站'+i});
 }
 const journeys=h.journeys(here),places=h.places(here,'origin');
 assert.equal(journeys[0].id,'trip-59');assert.ok(!journeys.some(r=>r.id==='trip-0'));
 assert.equal(places[0].name,'站59');assert.ok(!places.some(p=>p.name==='站0'));
});
test('clearing the selected scope preserves the other city, demo history and unrelated storage',()=>{
 const {h,data}=fixture(),j=startJourney(a,b);
 h.saveJourney(here,'one',j);h.saveJourney(away,'two',j);
 h.rememberPlace(demo,'destination',demoStop('h'));
 data.set('other-feature','keep');
 assert.equal(h.clear(here),true);
 assert.deepEqual(h.places(here,'origin'),[]);assert.deepEqual(h.journeys(here),[]);
 assert.deepEqual(h.journeys(away).map(r=>r.id),['two']);
 assert.equal(h.places(demo,'destination')[0].demo,true);
 assert.equal(data.get('other-feature'),'keep');
});
test('unreadable storage and quota failures do not interrupt exploration or overwrite a saved draft',()=>{
 const blocked=createExploreHistory(()=>{throw Error('access denied')});
 assert.deepEqual(blocked.places(here,'origin'),[]);
 assert.deepEqual(blocked.journeys(here),[]);
 assert.equal(blocked.clear(here),false);
 assert.equal(blocked.rememberPlace(here,'origin',a),false);
 const {h,store}=fixture(),j=startJourney(a,b);
 assert.equal(h.saveJourney(here,'old',j),true);
 store.setItem=()=>{throw Error('quota')};
 assert.equal(h.saveJourney(here,'new',j),false);
 assert.deepEqual(h.journeys(here).map(r=>r.id),['old']);
});
test('malformed browser data produces an empty list and can be replaced by a new choice',()=>{
 const {h,data}=fixture();
 h.rememberPlace(here,'origin',a);
 const [key]=data.keys();
 for(const broken of ['{','null','42','[]','{"origin":[null,{},false],"journeys":[{}]}']){
  data.set(key,broken);
  assert.deepEqual(h.places(here,'origin'),[]);
  assert.deepEqual(h.journeys(here),[]);
  assert.equal(h.rememberPlace(here,'origin',b),true);
  assert.equal(h.places(here,'origin')[0].name,'体育馆');
 }
});
test('on reload, injected locations from another mode and broken records are skipped alongside valid entries',()=>{
 const {h,data,store}=fixture();
 h.saveJourney(here,'valid',startJourney(a,b));
 const [[key,raw]]=data.entries(),saved=JSON.parse(raw);
 saved.origin.unshift(demoStop('h'));
 saved.journeys.unshift({...saved.journeys[0],id:'bad',radius:'200'});
 data.set(key,JSON.stringify(saved));
 const reopened=createExploreHistory(()=>store);
 assert.deepEqual(reopened.places(here,'origin').map(p=>p.name),['公园']);
 assert.deepEqual(reopened.journeys(here).map(r=>r.id),['valid']);
});
test('a journey too large for a complete snapshot does not silently truncate an itinerary',()=>{
 const {h}=fixture(),j=startJourney(a,b),leg={type:'walk',from:a,to:b,distance:100};
 assert.equal(h.saveJourney(here,'current',{...j,legs:[leg]}),true);
 assert.equal(h.saveJourney(here,'current',{...j,legs:Array(1000).fill(leg),complete:true}),false);
 assert.deepEqual(h.journeys(here).map(r=>[r.legs.length,r.complete]),[[1,false]]);
});

const oldRide={type:'ride',name:'21路',mode:'bus',from:a,to:b,distance:1000};
const trip=legs=>({...startJourney(a,b),legs});
const detailed={...oldRide,end_stop:'大学城',stopNames:['公园','中街','中街','体育馆']};
test('ride stop snapshots store only validated station names and retain old journeys when optional details are malformed',()=>{
 const {h,data,store}=fixture();
 h.saveJourney(here,'old',trip([oldRide]));
 h.saveJourney(here,'full',trip([{...detailed,path:['xxxPATH'],duration:100,stopsSource:'xxxSOURCE'}]));
 assert.deepEqual([...data.keys()],['metroace.bus-atlas.explore-history.v1.city.北京市']);
 const reopened=createExploreHistory(()=>store),[full,old]=reopened.journeys(here);
 assert.equal(full.legs[0].end_stop,'大学城');
 assert.deepEqual(full.legs[0].stopNames,['公园','中街','中街','体育馆']);
 assert.deepEqual(full.legs[0].from,a);
 assert.equal(old.legs[0].stopNames,undefined);
 for(const names of [['公园',{name:'暴露坐标',location:[97,63]},'体育馆'],['别处','体育馆'],['公园',' ','体育馆'],
   ['公园','x'.repeat(1800),'体育馆'],['公园',...Array(5000).fill('中街'),'体育馆']]){
  h.saveJourney(here,'partial',trip([{...detailed,stopNames:names}]));
  assert.equal(h.journeys(here)[0].legs[0].stopNames,undefined);
 }
 assert.doesNotMatch([...data.values()].join(''),/xxx|暴露坐标|duration/);
});

test('completing an old ride saves only its newly verified timetable fields in place and survives a reload',()=>{
 const {h,store}=fixture();
 h.saveJourney(here,'old',trip([oldRide]));h.saveJourney(here,'other',trip([detailed]));
 const old=h.journeys(here),places=h.places(here,'origin');
 const supplied={...old[1].legs[0],end_stop:'大学城',stopNames:['公园','广场','体育馆'],path:['secret'],stopsSource:'current'};
 assert.equal(h.completeStops(here,'old',[supplied]),true);
 const [other,updated]=createExploreHistory(()=>store).journeys(here);
 assert.deepEqual(other,old[0]);
 assert.deepEqual(updated,{...old[1],legs:[{...old[1].legs[0],end_stop:'大学城',stopNames:['公园','广场','体育馆'],stopsSource:'current'}]});
 assert.deepEqual(h.places(here,'origin'),places);
 assert.equal(h.completeStops(here,'old',[{...supplied,stopNames:['公园','错站','体育馆']}]),false);
 assert.deepEqual(h.journeys(here)[1],updated);
});

test('stale, malformed and deleted stop lookup targets leave storage untouched',()=>{
 const {h,data}=fixture();
 h.saveJourney(here,'old',trip([oldRide]));
 const before=[...data.entries()];
 for(const legs of [[],[{...detailed,name:'12路'}],[{...detailed,from:b}],[{...detailed,stopNames:['公园','另一站']}]]){
  assert.equal(h.completeStops(here,'old',legs),false);
  assert.deepEqual([...data.entries()],before);
 }
 assert.equal(h.completeStops(away,'old',[detailed]),false);
 h.clear(here);
 assert.equal(h.completeStops(here,'old',[detailed]),false);
 assert.equal(data.size,0);
});

test('looking up one ride cannot evict other journeys or contradict a previously saved direction',()=>{
 const {h,data}=fixture();
 const names=['公园',...Array(900).fill('旧街'.repeat(50)),'体育馆'];
 h.saveJourney(here,'known',trip([{...oldRide,end_stop:'东站'}]));
 assert.equal(h.completeStops(here,'known',[detailed]),false);
 assert.equal(h.journeys(here)[0].legs[0].end_stop,'东站');
 h.saveJourney(here,'one',trip([{...detailed,stopNames:names}]));
 h.saveJourney(here,'two',trip([{...detailed,stopNames:names}]));
 const before=[...data.entries()];
 assert.equal(h.completeStops(here,'known',[{...oldRide,end_stop:'东站',stopNames:names,stopsSource:'current'}]),false);
 assert.deepEqual([...data.entries()],before);
});
