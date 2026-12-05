import test from 'node:test';
import assert from 'node:assert/strict';
import {regions} from '../tools/amap-check/regions.mjs';
import {findCity,shortCity,initCities} from '../tools/amap-check/city-picker.mjs';
import {locateDevice,addressCity} from '../tools/amap-check/my-location.mjs';
import {splitSize} from '../tools/amap-check/split-layout.mjs';
test('the offline picker resolves provinces, municipalities and directly administered cities',()=>{
 assert.equal(regions.length,34);assert.ok(regions.every(([,cities])=>cities.length));
 assert.deepEqual(findCity('南京'),{province:'江苏省',city:'南京市'});
 for(const [p,c] of [['湖北省','仙桃市'],['重庆市','重庆市'],['香港特别行政区','香港特别行政区'],['台湾省','台北市']])assert.ok(findCity(c,p));
 assert.equal(shortCity('五指山市'),'五指山');assert.equal(findCity('南京','河北省'),null);
});
test('municipalities handle a missing city without mistaking a province for a city',()=>{
 assert.deepEqual(addressCity({province:'北京市',city:[]}),{province:'北京市',city:'北京市'});
 assert.deepEqual(addressCity({province:'湖北省',city:[],district:'仙桃市'}),{province:'湖北省',city:'仙桃市'});
 assert.throws(()=>addressCity({province:'江苏省',city:[],district:'鼓楼区'}),/识别所在城市/);
});
test('queued native toggle does not discard an immediately chosen province',()=>{
 class El extends EventTarget{value='';children=[];setAttribute(){}focus(){} add(){}replaceChildren(){this.children=[]}append(b){this.children.push(b)}}
 const doc=new El(),nodes=new Map();doc.getElementById=k=>{if(!nodes.has(k))nodes.set(k,new El());return nodes.get(k)};
 doc.createElement=()=>new El();doc.getElementById('city').value='北京';const opt=globalThis.Option;
 try{globalThis.Option=class{};initCities(doc,()=>{});
  const box=nodes.get('cityPicker'),sel=nodes.get('cityProvince');
  nodes.get('cityTrigger').dispatchEvent(new Event('click'));box.open=true;sel.value='江苏省';sel.onchange();box.dispatchEvent(new Event('toggle'));
  assert.equal(sel.value,'江苏省');assert.ok(nodes.get('cityChoices').children.some(b=>b.textContent==='南京市'));
 }finally{if(opt===undefined)delete globalThis.Option;else globalThis.Option=opt}
});
function services(){
 const calls=[];const pos=[118.804,32.065];
 return {calls,pos,A:{convertFrom(x,k,cb){calls.push([k,x]);cb('complete',{locations:[pos]})},plugin(k,ok){calls.push(k);ok()},
 Geocoder:class{getAddress(p,cb){calls.push(p);cb('complete',{regeocode:{addressComponent:{province:'江苏省',city:'南京市'}}})}}}};
}
const geo={getCurrentPosition(ok){ok({coords:{longitude:118.8,latitude:32.06,accuracy:30}})}};
test('a Nanjing location converts GPS first and identifies the city at the converted point',async()=>{
 const {A,calls,pos}=services();
 assert.deepEqual(await locateDevice(A,geo),{province:'江苏省',city:'南京市',location:pos,accuracy:30});
 assert.deepEqual(calls,[['gps',[118.8,32.06]],'AMap.Geocoder',pos]);
});
test('denial, timeout, unavailable service and obsolete requests never pick another city',async()=>{
 const {A,calls}=services();
 for(const [code,pattern] of [[1,/权限/],[2,/无法定位/],[3,/超时/]])await assert.rejects(locateDevice(A,{getCurrentPosition(ok,fail){fail({code})}}),pattern);
 assert.equal(await locateDevice(A,geo,()=>false),null);assert.deepEqual(calls,[]);
 await assert.rejects(locateDevice(A,null),/不支持/);
 A.Geocoder=class{getAddress(p,done){done('no_data',null)}};
 await assert.rejects(locateDevice(A,geo),/识别所在城市/);
});
test('dragging adjusts the intended panel and leaves a usable map at both extremes',()=>{
 assert.equal(splitSize('col',1000,600),40);assert.equal(splitSize('row',600,450),25);assert.equal(splitSize('bar',800,160),20);
 assert.equal(splitSize('col',1000,0),62);assert.equal(splitSize('row',800,800),16);assert.equal(splitSize('bar',800,799),40);
});
