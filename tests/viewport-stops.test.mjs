import test from 'node:test';
import assert from 'node:assert/strict';
import {createViewportStops} from '../tools/amap-check/viewport-stops.mjs';

const street={city:'北京', bounds:[116.401,39.901,116.405,39.905], zoom:17};
const overview={city:'北京', bounds:[116.23,39.82,116.58,40.02], zoom:12};
const stop=(id,location,name='春江路')=>({id,location,name});
const center=([w,s,e,n])=>[(w+e)/2,(s+n)/2];
function fixture(fetchPage,options={}) {
  const updates=[],calls=[];
  const layer=createViewportStops({fetchPage:q=>{calls.push(q);return fetchPage(q)},onUpdate:u=>updates.push(u),debounceMs:0,minIntervalMs:0,...options});
  return {layer,updates,calls,last:()=>updates.at(-1)};
}

test('street view keeps opposite platforms, excludes offscreen results and exhausts pagination',async()=>{
  const a=stop('S','116.402,39.902'), b=stop('S',[116.403,39.903]), c=stop('C',{lng:116.404,lat:39.904});
  const {layer,last,calls}=fixture(({page})=>({items:page===1?[a,b,a]:[c,stop('outside',[115,39])],total:5}),{pageSize:3});
  await layer.show(street);
  assert.deepEqual(last().items,[a,b,c]);
  assert.equal(last().partial,false);
  assert.equal(last().loading,false);
  assert.equal(last().error,null);
  const count=calls.length;
  await layer.show({...street,bounds:[...street.bounds]});
  assert.equal(calls.length,count);
});

test('city overview makes a bounded, spatially distributed sample and far zoom uses available points',async()=>{
  const {layer,last,calls}=fixture(({bounds})=>({items:[stop(String(bounds),center(bounds))],total:400}));
  await layer.show(overview);
  assert.ok(calls.length>=4 && calls.length<=9);
  assert.ok(calls.every(q=>q.page===1));
  const points=last().items.map(p=>p.location);
  assert.ok(Math.max(...points.map(p=>p[0]))-Math.min(...points.map(p=>p[0]))>.13);
  assert.ok(Math.max(...points.map(p=>p[1]))-Math.min(...points.map(p=>p[1]))>.06);
  assert.equal(last().partial,true);
  const count=calls.length;
  const previousIds=last().items.map(p=>p.id).sort();
  await layer.show({...overview,bounds:[-170,-70,170,70],zoom:3});
  assert.equal(calls.length,count);
  assert.deepEqual(last().items.map(p=>p.id).sort(),previousIds);
  assert.equal(last().partial,true);
});

test('a superseding city clears old markers immediately and a pending query cannot publish the old city',async()=>{
  let release,start;
  const started=new Promise(r=>{start=r});
  const {layer,last,updates}=fixture(async({city})=>{
    if(city==='北京'){start();await new Promise(r=>{release=r})}
    return {items:[stop(city,[116.403,39.903])],total:1};
  });
  const a=layer.show(street);
  await started;
  const b=layer.show({...street,city:'上海'});
  assert.deepEqual(last().items,[]);
  const split=updates.length;
  release();
  await Promise.all([a,b]);
  assert.ok(updates.slice(split).every(u=>u.city==='上海'));
  assert.deepEqual(last().items.map(p=>p.id),['上海']);
  layer.clear();
  assert.deepEqual(last().items,[]);
  assert.equal(last().loading,false);
});

test('overlapping views share a pending request and preserve cached visible items',async()=>{
  let release,start;
  const started=new Promise(r=>{start=r});
  const {layer,calls,last}=fixture(async()=>{
    start();
    if(!release) await new Promise(r=>{release=r});
    return {items:[stop('A',[116.403,39.903])],total:1};
  });
  const a=layer.show(street);
  await started;
  const b=layer.show({...street,bounds:[116.402,39.902,116.404,39.904]});
  release();await Promise.all([a,b]);
  assert.equal(calls.length,1);
  assert.deepEqual(last().items.map(p=>p.id),['A']);
  const c=layer.show(overview);
  assert.ok(last().items.some(p=>p.id==='A'));
  await c;
  assert.ok(last().items.some(p=>p.id==='A'));
});

test('quota errors stop all tiles, cities and repeated viewport events until cooldown',async()=>{
  let time=1000,denied=true;
  const {layer,last,calls}=fixture(()=>{if(denied)throw new Error('ACCESS_TOO_FREQUENT');return {items:[],total:0}},{now:()=>time});
  await layer.show(overview);
  assert.equal(calls.length,1);
  assert.match(last().error.message,/TOO_FREQUENT/);
  assert.equal(last().partial,true);
  await layer.show({...overview,city:'上海'});
  await layer.retry();
  assert.equal(calls.length,1);
  time+=3600000;
  await layer.show({...overview,city:'上海'});
  assert.equal(calls.length,1);
  denied=false;await layer.retry();
  assert.ok(calls.length>1);
  assert.equal(last().error,null);
});

test('a full SDK page with filtered POIs can still have a later usable page',async()=>{
  const {layer,last}=fixture(({page})=>({items:page===1?[]:[stop('bus',[116.403,39.903])],total:26,rawCount:page===1?25:1}));
  await layer.show(street);
  assert.deepEqual(last().items.map(p=>p.id),['bus']);
  assert.equal(last().partial,false);
});

test('a provider repeating a full page cannot falsely mark the visible area complete',async()=>{
  const a=stop('A',[116.403,39.903]);
  const {layer,calls,last}=fixture(()=>({items:[a],total:2}),{pageSize:1});
  await layer.show(street);
  assert.equal(calls.length,2);
  assert.deepEqual(last().items,[a]);
  assert.equal(last().partial,true);
});

test('rapid movement and destruction cancel scheduled queries',async()=>{
  const {layer,calls,updates}=fixture(()=>({items:[]}),{debounceMs:5});
  const a=layer.show(overview), b=layer.show({...overview,city:'杭州'}),c=layer.show(street);
  await Promise.all([a,b,c]);
  assert.ok(calls.length && calls.every(q=>q.city==='北京' && q.bounds[2]-q.bounds[0]<.1));
  const before=calls.length;
  const wait=layer.show({...street,city:'上海'});
  layer.destroy();const end=updates.length;
  await wait;await layer.show(overview);
  assert.equal(calls.length,before);
  assert.equal(updates.length,end);
});

test('a dense street map visits each tile before paging, with finite work and honest coverage',async()=>{
  const view={...street,bounds:[116.401,39.901,116.447,39.947]};
  const {layer,calls,last}=fixture(({bounds,page})=>({items:[stop(String(bounds)+page,center(bounds))],total:1000}));
  await layer.show(view);
  assert.ok(calls.length<=20);
  const first=calls.filter(q=>q.page===1);
  assert.ok(new Set(first.map(q=>String(q.bounds))).size>=9);
  assert.ok(calls.slice(0,first.length).every(q=>q.page===1));
  assert.equal(last().partial,true);
  assert.equal(last().loading,false);
});

test('tile cache has time and space limits and revisited fresh tiles stay available',async()=>{
  let time=2000;
  const {layer,calls,last}=fixture(({bounds})=>({items:[stop('S',center(bounds))],total:1}),
    {now:()=>time,ttlMs:1000,maxCacheTiles:2});
  const visit=x=>layer.show({...street,bounds:[x+.001,39.901,x+.009,39.91]});
  await visit(116.4);await visit(116.5);await visit(116.4);await visit(116.6);
  assert.equal(calls.length,3);
  await visit(116.4);
  assert.equal(calls.length,3);
  await visit(116.5);
  assert.equal(calls.length,4);
  time+=1001;await visit(116.5);
  assert.equal(calls.length,5);
  assert.equal(last().items.length,1);
});

test('a later failed page retains all usable points and no stale entry reappears after clearing',async()=>{
  const a=stop('A',[116.403,39.903]);
  const {layer,calls,last}=fixture(({page})=>{
    if(page===2)throw new Error('查询超时');
    return {items:[a],total:50};
  });
  await layer.show(street);
  assert.deepEqual(last().items,[a]);
  assert.ok(last().partial&&last().error&&!last().loading);
  await layer.show(street);
  assert.equal(calls.length,2);
  layer.clear();
  await layer.show({...street,city:'广州'});
  assert.deepEqual(last().items,[]);
});
