import test from 'node:test';
import assert from 'node:assert/strict';
import {createExploreServices} from '../tools/amap-check/explore-services.mjs';

const loc=[116.4,39.9], across=[116.40028,39.9], end=[116.41,39.91];
const lnglat=([x,y])=>({getLng:()=>x,getLat:()=>y});
const place=(name,location,id=name)=>({name,id,location});
const begin=place('公园',loc), finish=place('书店',end);
const ok=value=>['complete',value], none=['no_data','ZERO_RESULT'];
// The real SDK has one callback as the last argument of each service method.
function sdk(responses){
 const calls=[], A={};
 for(const key of ['PlaceSearch','StationSearch','LineSearch','Transfer','Walking']){
  A[key]=class{constructor(options){this.options=options}};
  for(const method of ['search','searchNearBy','searchById']){
   A[key].prototype[method]=function(...args){
    const cb=args.pop();calls.push({key,method,opts:this.options,args});
    cb(...(responses[key+'.'+method]?.(args,this.options)??none));
   };
  }
 }
 return {A,calls,service:createExploreServices(A,{city:'北京'})};
}

test('place search prefers the selected city and nearby search uses only the coordinate radius',async()=>{
 const pois=[
  {...place('桥口(公交站)',lnglat(loc),'shared'),type:'交通设施服务;公交车站;普通公交站',address:'7路'},
  {...place('桥口(公交站)',lnglat(across),'shared'),typecode:'150701'},
  {...place('桥口(地铁站)',lnglat(loc),'metro'),type:'交通设施服务;地铁站;地铁站'},
  {...place('桥口地铁站A口',loc),typecode:'150501',type:'交通设施服务;地铁站;地铁出入口'},
  {...place('停车场',loc),typecode:'150900'}, {...place('外地公交站',end),typecode:'150700'}
 ];
 const {service,calls}=sdk({'PlaceSearch.search':()=>ok({poiList:{pois:[{...begin,location:lnglat(loc),secret:'private'}]}}),
  'PlaceSearch.searchNearBy':()=>ok({poiList:{pois}})});
 assert.deepEqual(await service.search(' 公园 '),[begin]);
 const near=await service.near(begin,60);
 assert.deepEqual(near.map(p=>[p.id,p.mode,p.location]).sort(),[['shared','bus',loc],['shared','bus',across],['metro','metro',loc]].sort());
 assert.equal(calls[0].opts.city,'北京');
 assert.equal(calls[1].opts.city,undefined);
 assert.ok(calls.every(c=>c.opts.citylimit===false&&!c.opts.map&&!c.opts.panel));
 assert.deepEqual(calls[0].args,['公园']);
 assert.ok(calls.some(c=>c.method==='searchNearBy'&&c.args[2]===60));
});

test('foreign results retain their city, line lookup follows the actual station, and no cross-city Transfer is sent',async()=>{
 const sh=[121.327,31.198],nj=[118.797,31.969];
 const station={...place('虹桥火车站',sh),cityname:'上海市',typecode:'150500'};
 const destination={...place('南京南站',nj),cityName:'南京市'};
 const {A,calls}=sdk({
  'PlaceSearch.search':()=>ok({poiList:{pois:[station]}}),
  'PlaceSearch.searchNearBy':()=>ok({poiList:{pois:[station]}}),
  'StationSearch.search':()=>ok({stationInfo:[]})
 });
 const service=createExploreServices(A,{city:'南京市',lookupCity:p=>p[0]>120?'上海市':'南京市'});
 const [match]=await service.search('上海虹桥火车站');
 assert.equal(match.cityName,'上海市');
 const [near]=await service.near({name:'地图选点',location:sh},200);
 assert.equal(near.cityName,'上海市');
 assert.equal((await service.resolvePlace({name:'地图选点',location:sh})).cityName,'上海市');
 await service.lines(near);
 assert.equal(calls.find(c=>c.key==='StationSearch').opts.city,'上海市');
 assert.deepEqual(await service.plan(match,destination),{legs:[],crossCity:true});
 assert.ok(!calls.some(c=>c.key==='Transfer'));
});

test('one radius supplements neighboring cities, deduplicates stations, and drops out-of-circle results',async()=>{
 const anchor=[120.51148,31.84586],other=[120.51104,31.83864];
 const bao={...place('包基(公交站)',anchor,'bao'),cityname:'苏州市',type:'公交车站'};
 const zhong={...place('中科蓝郡(公交站)',other,'zhong'),cityname:'无锡市',type:'公交车站'};
 const physical={...zhong,location:[other[0]+0.0002,other[1]]};
 const far={...zhong,id:'far',location:[120.49,31.80]};
 const {A,calls}=sdk({'PlaceSearch.searchNearBy':(_,options)=>ok({poiList:{
  pois:options.city==='无锡市'?[zhong,physical,far]:[bao,zhong]
 }})});
 const service=createExploreServices(A,{city:'北京市',lookupCities:positions=>{
  assert.deepEqual(positions[0],anchor);
  assert.equal(positions.length,9);
  assert.ok(positions.some(([,lat])=>lat<other[1]));
  return ['苏州市','无锡市','无锡','苏州市','','苏州'];
 }});
 const rows=await service.near(anchor,3000);
 assert.deepEqual(rows.map(x=>[x.name,x.location]),[['包基',anchor],['中科蓝郡',physical.location],['中科蓝郡',other]]);
 assert.deepEqual(calls.map(c=>[c.opts.city,c.opts.citylimit,c.args[1],c.args[2]]),[
  [undefined,false,anchor,3000],['无锡市',true,anchor,3000]
 ]);
});

test('a failed neighboring city leaves successful nearby results available and reports incompleteness',async()=>{
 const poi={...begin,cityname:'北京市',type:'公交车站'};
 const {A}=sdk({'PlaceSearch.searchNearBy':(_,opts)=>opts.city?['error','SERVICE_NOT_AVAILABLE']:ok({poiList:{pois:[poi]}})});
 const service=createExploreServices(A,{city:'北京市',lookupCities:()=>['北京市','廊坊市']});
 let partial=false;
 const rows=await service.near(begin,200,undefined,()=>{partial=true});
 assert.equal(rows.length,1);
 assert.equal(partial,true);
});

test('a transient search limit retries the current page and still checks the neighboring city',async()=>{
 let primaryCalls=0;
 const rows=[{...begin,cityname:'北京市',type:'公交车站'}];
 const {A,calls}=sdk({'PlaceSearch.searchNearBy':(_,opts)=>
  !opts.city&&++primaryCalls===1?['error','CUQPS_HAS_EXCEEDED_THE_LIMIT']:ok({poiList:{pois:opts.city?[]:rows}})});
 const service=createExploreServices(A,{city:'北京市',lookupCities:()=>['北京市','廊坊市']});
 assert.equal((await service.near(begin,200)).length,1);
 assert.deepEqual(calls.map(c=>[c.opts.city,c.opts.pageIndex]),[[undefined,1],[undefined,1],['廊坊市',1]]);
});

const board=place('桥口',loc,'shared'), other=place('桥口',across,'shared');
test('old ride details use the city, exact route variant and unambiguous ordered station names',async()=>{
 const ride={type:'ride',mode:'bus',name:'535路(始--终)',from:{name:'甲'},to:{name:'丙'}};
 let choices=[['535路(始--终)',['始','甲','乙','丙','终']],['535路(终--始)',['终','丙','乙','甲','始']],['535路快线(始--终)',['始','甲','丙','终']]];
 const create=()=>sdk({'LineSearch.search':()=>ok({lineInfo:choices.map(([name,ss],i)=>({id:String(i),name,type:'普通公交线路',start_stop:ss[0],end_stop:ss.at(-1),via_stops:ss.map(name=>({name}))}))})});
 const {service,calls}=create();assert.equal(typeof service.historyStops,'function');
 assert.deepEqual(await service.historyStops(ride),{stopNames:['甲','乙','丙'],end_stop:'终',stopsSource:'current'});
 assert.deepEqual(calls[0].args,['535路']);assert.equal(calls[0].opts.city,'北京');
 choices.push(['535路(始--终)',['始','甲','丁','丙','终']]);assert.equal(await create().service.historyStops(ride),null);
 choices=[['535路(始--终)',['始','甲','乙','甲','丙','终']]];assert.equal(await create().service.historyStops(ride),null);
});
const line=(id,stops,extra={})=>({id,name:'7路',company:'公交公司',type:'普通公交线路',via_stops:stops,
 path:stops.map(s=>lnglat(s.location)),start_stop:stops[0].name,end_stop:stops.at(-1).name,...extra});
test('replay uses saved stop order to clip the matching visit on a loop and shares the line search cache',async()=>{
 const p=(name,x,y=39.9)=>place(name,[116+x/1000,y]),stops=[p('甲',1),p('环',2),p('折返',3),p('环',2),p('乙',5),p('终',6)];
 const bend=p('弯道',4,39.904).location;
 const route=line('loop',stops,{path:[...stops.slice(0,4).map(s=>s.location),bend,...stops.slice(4).map(s=>s.location)].map(lnglat)});
 const {service,calls}=sdk({'LineSearch.search':()=>ok({lineInfo:[route]})});
 const ride={name:'7路',mode:'bus',from:{name:'环(公交站)'},to:{name:'乙'},stopNames:['环(公交站)','乙']};
 assert.equal(typeof service.historyRide,'function');
 const detail=await service.historyRide(ride);
 assert.deepEqual(detail.stopLocations,[stops[3].location,stops[4].location]);
 assert.deepEqual(detail.path,[stops[3].location,bend,stops[4].location]);
 assert.equal(detail.geometrySource,'current');
 assert.equal((await service.historyStops(ride)).end_stop,'终');
 assert.equal(calls.length,1);
});
test('same station text on different platforms or roads is insufficient evidence for reconstructing geometry',async()=>{
 const common={name:'7路',mode:'bus',from:{name:'桥口'},to:{name:'书店'}};
 const a=line('one',[board,finish]),b=line('two',[other,finish]);
 const lookup=routes=>sdk({'LineSearch.search':()=>ok({lineInfo:routes})}).service;
 assert.equal(typeof lookup([]).historyRide,'function');
 assert.equal(await lookup([a,b]).historyRide(common),null);
 assert.equal(await lookup([a,{...b,id:a.id}]).historyRide(common),null);
 assert.equal(await lookup([{...a,id:''},{...b,id:''}]).historyRide(common),null);
 assert.deepEqual((await lookup([a,b]).historyRide({...common,from:board})).stopLocations,[loc,end]);
 const differentRoad={...a,id:'variant',path:[lnglat(loc),lnglat([116.403,39.901]),lnglat(end)]};
 assert.equal(await lookup([a,differentRoad]).historyRide(common),null);
});
test('a corrupt provider path keeps the verified stop locations without connecting them by invented lines',async()=>{
 const a=line('one',[board,finish],{path:[lnglat(loc),{lng:'invalid',lat:12},lnglat(end)]});
 const {service}=sdk({'LineSearch.search':()=>ok({lineInfo:[a]})});
 assert.equal(typeof service.historyRide,'function');
 const detail=await service.historyRide({name:'7路',mode:'bus',from:board,to:finish});
 assert.deepEqual(detail.stopLocations,[loc,end]);assert.ok(!detail.path?.length);
});
test('a station with a missing provider coordinate remains a gap and never becomes a pin at longitude zero',async()=>{
 const bad={name:'中街',location:{lng:'',lat:39.9}};
 const route={...line('one',[board,finish]),via_stops:[board,bad,finish]};
 const {service}=sdk({'LineSearch.search':()=>ok({lineInfo:[route]})});
 const detail=await service.historyRide({name:'7路',mode:'bus',from:board,to:finish});
 assert.deepEqual(detail.stopLocations,[loc,null,end]);
});
test('boarding verifies each specific line direction and stop occurrence even when IDs are reused across the road',async()=>{
 const east=line('east',[place('东头',end),other,board,place('西头',end)]);
 const west=line('west',[place('西头',end),other,place('东头',end)]);
 const {service,calls}=sdk({'StationSearch.search':()=>ok({stationInfo:[{...board,buslines:[{id:'east'},{id:'west'}]}]}),
  'LineSearch.searchById':([id])=>ok({lineInfo:[west,east].filter(l=>id===l.id)})});
 const out=await service.lines({...board,mode:'bus'});assert.equal(out.length,1);
 assert.deepEqual([out[0].id,out[0].mode,out[0].company,out[0].boardIndex],['east','bus','公交公司',2]);
 assert.deepEqual(out[0].path,[end,across,loc,end]);assert.deepEqual(out[0].via_stops[2].location,loc);
 assert.ok(calls.filter(c=>c.key==='LineSearch').every(c=>c.opts.extensions==='all'));
});

test('subway line names in a station POI address resolve even when StationSearch returns no records',async()=>{
 const s=place('桥口(地铁站)',loc,'poi'), stops=[place('桥口',loc,'platform'),place('西桥',end)];
 const {service,calls}=sdk({'LineSearch.search':()=>ok({lineInfo:[line('sub',stops,{type:'地铁线路',name:'地铁2号线(桥口--西桥)'})]})});
 const [l]=await service.lines({...s,mode:'metro',address:'地铁2号线;人民路9号'});
 assert.equal(l?.mode,'metro');assert.equal(l.boardIndex,0);
 assert.deepEqual(calls.filter(c=>c.key==='LineSearch').map(c=>c.args[0]),['地铁2号线']);
});

test('a bus serving a metro terminus keeps its bus mode',async()=>{
 const l=line('B7',[board,finish],{name:'7路(桥口--地铁西站)'});
 const {service}=sdk({'LineSearch.searchById':()=>ok({lineInfo:[l]})});
 assert.equal((await service.lines({...board,mode:'bus',buslines:[{id:'B7'}]}))[0]?.mode,'bus');
});

test('a verified rail POI can resolve a line with a numeric subway label and missing type',async()=>{
 const l=line('M2',[board,finish],{name:'2号线(桥口--西桥)',type:''});
 const {service}=sdk({'LineSearch.searchById':()=>ok({lineInfo:[l]})});
 assert.equal((await service.lines({...board,mode:'metro',buslines:[{id:'M2'}]}))[0]?.mode,'metro');
});

const walkSeg=(a,b,distance)=>({transit_mode:'WALK',distance,transit:{origin:lnglat(a),destination:lnglat(b),path:[lnglat(a),lnglat(b)]}});
const rideSeg=(mode,name,a,b)=>({transit_mode:mode,distance:800,transit:{lines:[{name}],on_station:a,off_station:b,path:[lnglat(a.location),lnglat(b.location)]}});
test('walking joins the real step geometry and preserves road instructions without drawing',async()=>{
 const {service,calls}=sdk({'Walking.search':()=>ok({routes:[{distance:1670,steps:[
  {instruction:'沿公园北门步行',distance:90,path:[lnglat(loc),lnglat(across)]},
  {instruction:'过天桥',distance:1580,path:[lnglat(across),lnglat(end)]}]}]})});
 const w=await service.walk(begin,finish);
 assert.deepEqual([w.distance,w.path],[1670,[loc,across,end]]);assert.equal(w.steps[1].instruction,'过天桥');
 assert.deepEqual(calls[0].args,[loc,end]);assert.ok(!calls[0].opts?.map&&!calls[0].opts?.panel);
});
test('walking never draws a straight shortcut across a gap between two provider steps',async()=>{
 const {service}=sdk({'Walking.search':()=>ok({routes:[{distance:1500,steps:[
  {distance:500,path:[lnglat(loc),lnglat(across)]},{distance:1000,path:[lnglat([116.408,39.907]),lnglat(end)]}]}]})});
 await assert.rejects(service.walk(begin,finish));
});

test('walking accounts for nearby snapped endpoints when checking a short station transfer',async()=>{
 const from=place('西旸客运站',[119.382949,31.830863]);
 const to=place('西旸客运站',[119.383069,31.830911]);
 const snapped=[[119.382969,31.830933],[119.383069,31.830916]];
 const result=(path,distance)=>({distance,steps:[{distance,path:path.map(lnglat)}]});
 const service=routes=>sdk({'Walking.search':()=>ok({routes})}).service;
 const walk=await service([result(snapped,10)]).walk(from,to);
 assert.equal(Math.round(walk.distance),19);
 assert.deepEqual(walk.path,snapped);
 await assert.rejects(service([result(snapped,1)]).walk(from,to));
 await assert.rejects(service([result(snapped.map(([x,y])=>[x,y+0.0003]),10)]).walk(from,to));
});

test('journey planning preserves ordered walking, bus and subway legs and chooses an alternative within the walk limit',async()=>{
 const b=place('桥口站',across),m=place('中心站',[116.403,39.905]),z=place('西口站',end);
 const segments=[walkSeg(loc,across,80),rideSeg('BUS','7路',b,m),rideSeg('SUBWAY','地铁2号线',m,z)];
 const {service,calls}=sdk({'Transfer.search':()=>ok({plans:[{segments:[walkSeg(loc,end,950)]},{segments}]})});
 const {legs}=await service.plan(begin,finish,100);
 assert.deepEqual(legs.map(l=>[l.type,l.mode,l.name,l.from.name,l.to.name]),[
  ['walk',undefined,undefined,'公园','桥口站'],['ride','bus','7路','桥口站','中心站'],['ride','metro','地铁2号线','中心站','西口站']]);
 assert.deepEqual(legs[0].path,[loc,across]);assert.equal(legs[0].distance,80);
 assert.equal(calls[0].opts.city,'北京');assert.ok(!calls[0].opts.map&&!calls[0].opts.panel);
});

test('unverified walking distance never becomes zero or proof that a route fits',async()=>{
 const {service}=sdk({'Transfer.search':()=>ok({plans:[{segments:[walkSeg(loc,end,'')]},{segments:[walkSeg(loc,end,80)]}]})});
 assert.equal((await service.plan(begin,finish,100)).legs[0].distance,80);
 const unknown=sdk({'Transfer.search':()=>ok({plans:[{segments:[walkSeg(loc,end,null)]}]})});
 assert.equal((await unknown.service.plan(begin,finish,100)).legs[0].distance,undefined);
 assert.equal((await service.plan(begin,finish,20))?.legs.length,1);
});

test('without a walking limit, return the highest ranked readable provider itinerary',async()=>{
 const {service}=sdk({'Transfer.search':()=>ok({plans:[{segments:[walkSeg(loc,end,80)]},{segments:[rideSeg('BUS','7路',begin,finish)]}]})});
 assert.equal((await service.plan(begin,finish)).legs[0].type,'walk');
});

test('only an explicit Transfer no_data permits an empty return; errors and unreadable plans stay distinct',async()=>{
 assert.equal(await sdk({}).service.plan(begin,finish),null);
 for(const result of [ok({plans:[]}),ok(null),ok({plans:[{segments:[{transit_mode:'TAXI'}]}]}),
  ['error',{info:'response included private location 116.4,39.9'}]]){
  await assert.rejects(sdk({'Transfer.search':()=>result}).service.plan(begin,finish),e=>!e.message.includes('116.4'));
 }
 await assert.rejects(sdk({'Transfer.search':()=>['error','INVALID_USER_KEY']}).service.plan(begin,finish),/INVALID_USER_KEY/);
 await assert.rejects(sdk({}).service.walk(begin,finish));
 await assert.rejects(sdk({'Walking.search':()=>ok({routes:[{distance:142}]})}).service.walk(begin,finish));
});

test('routing plugins can be loaded on demand with the current SDK URL',async()=>{
 const {A,service}=sdk({}),Walking=A.Walking;delete A.Walking;
 let requested;A.plugin=(plugins,done)=>{requested=[plugins].flat();A.Walking=Walking;done()};
 await assert.rejects(service.walk(begin,finish));
 assert.deepEqual(requested,['AMap.Walking']);
});

test('identical points need no walking query and demo endpoints never reach the live SDK',async()=>{
 const {service,calls}=sdk({});
 assert.deepEqual(await service.walk({...begin,location:lnglat(loc)},loc),{distance:0,path:[loc],steps:[]});
 await assert.rejects(service.walk({...begin,demo:true},finish));
 await assert.rejects(service.plan(begin,{...finish,demo:true}));
 await assert.rejects(service.near({...begin,demo:true},100));
 assert.equal(calls.length,0);
});

test('place keyword suggestions retain a provider address to distinguish two places of the same name',async()=>{
 const {service}=sdk({'PlaceSearch.search':()=>ok({poiList:{pois:[{...begin,address:'东街'}, {...finish,name:begin.name,address:'西街'}]}})});
 assert.deepEqual((await service.search('公园')).map(p=>p.address),['东街','西街']);
});

test('explicit endpoint city limits keyword search and scopes results with missing city metadata',async()=>{
 const {service,calls}=sdk({'PlaceSearch.search':()=>ok({poiList:{pois:[begin,{...finish,cityname:'南京市'}]}})});
 assert.deepEqual(await service.search('公园',{city:'上海市',limit:true}),[{...begin,cityName:'上海市'}]);
 assert.equal(calls[0].opts.city,'上海市');assert.equal(calls[0].opts.citylimit,true);
});

test('station details start with verified route evidence and keep it when provider lookups are incomplete',async()=>{
 const onPlatform=line('known',[board,finish]),acrossRoad=line('across',[other,finish]);
 const added=line('new',[finish,board]),seed=[];
 const {service,calls}=sdk({
  'StationSearch.search':()=>ok({stationInfo:[{...board,buslines:[{id:'limited'},{id:'new'},{id:'across'}]}]}),
  'LineSearch.searchById':([id])=>id==='limited'?['error','ACCESS_TOO_FREQUENT']:ok({lineInfo:[added,acrossRoad].filter(l=>l.id===id)})
 });
 const result=await service.stationDetails({...board,mode:'bus',cityName:'常州市',feature:'platform'},{known:[onPlatform],onKnown:lines=>seed.push(lines.map(l=>l.id))});
 assert.deepEqual(seed,[['known']]);assert.deepEqual(result.lines.map(l=>l.id),['known','new']);
 assert.equal(result.partial,true);assert.match(result.reason,/ACCESS_TOO_FREQUENT/);
 assert.ok(calls.every(c=>c.opts.city==='常州市'));
 assert.ok(!calls.some(c=>c.method==='searchById'&&c.args[0]==='known'));
});

test('station details keep an exact loaded direction on a missing index and can supplement from nearby POI line names',async()=>{
 const seeded=line('seed',[board,finish],{name:'8路'}),supplement=line('poi',[board,finish],{name:'9路'});
 const {service}=sdk({
  'PlaceSearch.searchNearBy':()=>ok({poiList:{pois:[{...board,type:'公交车站',address:'9路'}]}}),
  'LineSearch.search':([name])=>ok({lineInfo:name==='9路'?[supplement]:[]})
 });
 const result=await service.stationDetails({...board,mode:'bus'},{known:[seeded]});
 assert.deepEqual(result.lines.map(l=>l.id),['seed','poi']);assert.equal(result.partial,true);
});

test('a station detail retry rechecks misses, and an ambiguous same-name POI cannot choose an opposite side',async()=>{
 const east=line('east',[board,finish]),west=line('west',[other,finish]);
 let requests=0;
 const {service}=sdk({
  'StationSearch.search':()=>++requests===1?none:ok({stationInfo:[{...board,buslines:[{id:'east'},{id:'west'}]}]}),
  'LineSearch.searchById':([id])=>ok({lineInfo:[east,west].filter(l=>l.id===id)})
 });
 const uncertain={...board,location:[116.40014,39.9],mode:'bus'};
 assert.equal((await service.stationDetails(uncertain)).lines.length,0);
 assert.equal((await service.stationDetails(uncertain,{retry:true})).lines.length,0);
 assert.equal(requests,2);
 assert.deepEqual((await service.stationDetails(board)).lines.map(l=>l.id),['east']);
});

test('an aggregate POI resolves to separately boardable physical platforms in radius; specific line records are reused per city',async()=>{
 let city='北京';
 const a=place('桥口',[116.40001,39.9],'shared'),b=place('桥口',across,'shared');
 const terminal=line('terminus',[finish,a]),east=line('east',[a,finish]),west=line('west',[b,finish]);
 const {A,calls}=sdk({'StationSearch.search':()=>ok({stationInfo:[{...board,buslines:[{id:'east'},{id:'west'},{id:'terminus'}]}]}),
  'LineSearch.searchById':([id])=>ok({lineInfo:[east,west,terminal].filter(l=>l.id===id)})});
 const service=createExploreServices(A,{city:()=>city}),poi={...board,mode:'bus',location:[116.4001,39.9]};
 const options=await service.platforms(poi,begin,60);
 assert.deepEqual(options.map(s=>s.location),[a.location,b.location]);
 assert.deepEqual(options[0].buslines.map(l=>l.id).sort(),['east','terminus']);assert.ok(options[0].directionLabel);
 assert.deepEqual((await service.lines(options[0])).map(l=>[l.id,l.boardIndex,l.boardable]),[['east',0,true],['terminus',1,false]]);
 assert.deepEqual((await service.platforms(poi,begin,5)).map(s=>s.location),[a.location]);
 assert.equal(calls.filter(c=>c.method==='searchById').length,3);
 city='上海';await service.platforms(poi,begin,60);
 assert.equal(calls.filter(c=>c.method==='searchById').length,6);
});

test('a line-name search can discover the opposite platform and its full record is reused when selected',async()=>{
 const east=line('E',[board,finish]),west=line('W',[other,finish]);
 const {service,calls}=sdk({'StationSearch.search':()=>ok({stationInfo:[{...board,buslines:[{id:'E',name:'7路(东--西)'}]}]}),
  'LineSearch.searchById':([id])=>id==='E'?ok({lineInfo:[east]}):none,
  'LineSearch.search':()=>ok({lineInfo:[east,west]})});
 const resolved=await service.platforms({...board,mode:'bus'},begin,50);
 assert.deepEqual(resolved.map(p=>p.location),[loc,across]);
 assert.equal((await service.lines(resolved[1]))[0]?.id,'W');
 assert.deepEqual(calls.filter(c=>c.method==='searchById').map(c=>c.args[0]),['E']);
});

test('boarding details pair the same route across physical platforms while keeping unverified directions read-only',async()=>{
 const east=line('east',[board,finish],{name:'江阴201路/K201路',start_stop:'顾山客运站',end_stop:'江阴汽车客运站'});
 const westPlatform={...other,location:[116.4,39.903]};
 const west=line('west',[finish,westPlatform,place('顾山客运站',[116.39,39.9])],{name:east.name,start_stop:east.end_stop,end_stop:east.start_stop});
 const unrelated=line('short',[other,finish],{name:east.name,start_stop:'支线首站',end_stop:east.end_stop});
 const fixture=opposite=>sdk({
  'StationSearch.search':()=>ok({stationInfo:[{...board,buslines:[{id:'east'},{id:'west'}]}]}),
  'LineSearch.searchById':([id])=>ok({lineInfo:[east,opposite].filter(l=>l.id===id)}),
  'LineSearch.search':()=>ok({lineInfo:[east,opposite,unrelated]})
 }).service;
 const picked={...board,cityName:'无锡市',mode:'bus',feature:'platform',buslines:[{id:'east',name:east.name}]};
 const rows=await fixture(west).boardingLines(picked);
 assert.deepEqual(rows.map(l=>[l.id,l.boardingStop?.location,l.boardIndex,l.boardable]),[
  ['east',loc,0,true],['west',westPlatform.location,1,true]
 ]);
 assert.equal(rows[1].boardingStop.cityName,'无锡市');
 const [physical]=await fixture(west).platforms(picked,picked,3000);
 assert.equal(physical.cityName,'无锡市');
 const unverified={...west,via_stops:[finish,place('另一处站',[116.39,39.9])]};
 const ambiguous={...west,via_stops:[finish,westPlatform,other,west.via_stops.at(-1)]};
 for(const missing of [unverified,ambiguous]){
  assert.deepEqual((await fixture(missing).boardingLines(picked)).map(l=>[l.id,l.boardIndex,l.boardable]),[
   ['east',0,true],['west',-1,false]
  ]);
 }
});

test('platform records distinguish boarding from arrivals at the exact position, including a loop terminus',async()=>{
 const loop=line('loop',[board,finish,board],{name:'环线'}),arrives=line('end',[finish,board],{name:'18路'}),
  departs=line('east',[board,finish]),acrossRoad=line('west',[other,finish]),
  finalOnly=line('final-only',[finish,place('桥口',[116.4006,39.9])],{name:'32路'});
 const records=[loop,arrives,departs,acrossRoad,finalOnly];
 const {service,calls}=sdk({'LineSearch.searchById':([id])=>ok({lineInfo:records.filter(l=>l.id===id)})});
 const rows=await service.platforms({...board,mode:'bus',buslines:records.map(l=>({id:l.id}))},begin,100);
 assert.deepEqual(rows.map(row=>[row.location,row.buslines.map(l=>[l.id,l.boardable])]),[
  [loc,[['loop',true],['end',false],['east',true]]],[across,[['west',true]]]
 ]);
 assert.equal(calls.length,records.length,'platform details use the records already fetched');
});
