import test from 'node:test';
import assert from 'node:assert/strict';
import {sampleScene,sampleStation} from '../tools/amap-check/sample.mjs';

function setup(t,width=840) {
 const layers={'#lines':{},'#pins':{}};
 layers['#map']={getBoundingClientRect:()=>({width,height:width*485/840})};
 globalThis.document={querySelector:id=>layers[id]};
 t.after(()=>delete globalThis.document);
 return (stationId,focus,zoom)=>{
  const {station,lines}=sampleStation(stationId);
  sampleScene(station,lines.filter(l=>l.boardable),focus,null,zoom);
  const pins=layers['#pins'].innerHTML.split(/(?=<g class="stop )/).filter(Boolean);
  return new Map(pins.map(pin=>[pin.match(/data-station="([^"]+)"/)[1],pin]));
 };
}
const captions=pin=>[...pin.matchAll(/<text\b[^>]*>([^<]+)<\/text>/g)].map(m=>m[1]).join(' ');

test('every sample stop is independently selectable even away from the highlighted line',t=>{
 const render=setup(t);
 for(const zoom of [1,1.5,3]){
  const pins=render('j','42',zoom);
  assert.equal(pins.size,16);
  for(const pin of pins.values()){
   assert.match(pin,/role="button"/);
   assert.match(pin,/tabindex="0"/);
  }
  assert.match(pins.get('s'),/translate\(391 210\)/);
  assert.match(pins.get('o'),/translate\(409 235\)/);
 }
});

test('overview hides ambient names and zoom reveals them independently of route selection',t=>{
 const render=setup(t);
 assert.equal(captions(render('s','',1).get('v')),'');
 assert.equal(captions(render('j','42',1).get('v')),'');
 assert.match(captions(render('j','42',1.5).get('v')),/榆树里/);
});

test('nearby same-name platforms show their respective route directions only at detail zoom',t=>{
 const render=setup(t),near=render('s','',1.5);
 assert.match(captions(near.get('s')),/滨河广场.*往东岸码头/);
 assert.match(captions(near.get('o')),/滨河广场.*往西桥头/);
 assert.match(captions(near.get('l')),/市图书馆.*往东岸码头/);
 // Serving only one recorded itinerary does not establish one-way status.
 assert.doesNotMatch(near.get('v'),/单向/);
 assert.doesNotMatch(captions(render('s','',1).get('s')),/往东岸码头/);
});

test('a narrow viewport keeps platform text readable when zoomed in',t=>{
 for(const width of [320,375]){
  const render=setup(t,width);
  for(const zoom of [1.5,2,3]){
   const pins=render('s','',zoom),pin=pins.get('s'),svgScale=Number(pin.match(/scale\(([^)]+)\)/)[1]);
   assert.match(captions(pin),/往东岸码头/);
   assert.match(captions(pins.get('o')),/往西桥头/);
   assert.ok(13*svgScale*zoom*width/840>=12,'a 13 px station name should remain legible on a phone');
  }
 }
});
