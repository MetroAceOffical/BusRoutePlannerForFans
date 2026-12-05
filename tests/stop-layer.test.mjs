import test from 'node:test';
import assert from 'node:assert/strict';
import {attachStopLayer,busPoi} from '../tools/amap-check/stop-layer.mjs';

test('background searches accept bus platforms and exclude metro and road POIs',()=>{
 const p={name:'桥口',location:[116.4,39.9]};
 assert.equal(busPoi({...p,typecode:'150701'}),true);
 assert.equal(busPoi({...p,type:'交通设施服务;公交车站;普通公交站'}),true);
 assert.equal(busPoi({...p,typecode:'150500',type:'地铁站'}),false);
 assert.equal(busPoi({...p,type:'道路附属设施'}),false);
});
test('the layer fetches on map load, does not move the camera, and ignores a late response while hidden',{timeout:4800},async()=>{
 const handlers=new Map(),frames=[],requests=[],config=[],log=[];
 let resolveStarted;const started=new Promise(r=>resolveStarted=r);
 const map={getBounds:()=>({getSouthWest:()=>[116.401,39.901],getNorthEast:()=>[116.402,39.902]}),getZoom:()=>16,
  on:(k,fn)=>handlers.set(k,fn),off:k=>handlers.delete(k)};
 const A={Polygon:class {constructor(opts){this.path=opts.path}},
  PlaceSearch:class {constructor(opts){config.push(opts)}searchInBounds(q,polygon,cb){requests.push(cb);resolveStarted({q,polygon})}}};
 const layer=attachStopLayer(A,map,{setAmbient:rows=>frames.push(rows)},{city:()=>'北京',status:s=>log.push(s)});
 try{
  handlers.get('complete')();const {q,polygon}=await started;
  assert.equal(q,'');assert.equal(polygon.path.length,4);assert.equal(config[0].city,'北京');assert.equal(config[0].type,'150700');
  layer.setEnabled(false);const n=frames.length;
  requests[0]('complete',{poiList:{count:1,pois:[{id:'p',name:'桥口',typecode:'150701',location:[116.4015,39.9015],address:'7路'}]}});
  await new Promise(r=>setTimeout(r,5));assert.equal(frames.length,n);assert.deepEqual(frames.at(-1),[]);assert.match(log.at(-1),/关闭/);
  layer.setEnabled(true);assert.equal(frames.at(-1)[0].name,'桥口');assert.equal(requests.length,1);
 }finally{layer.destroy()}
 assert.equal(handlers.size,0);
});
