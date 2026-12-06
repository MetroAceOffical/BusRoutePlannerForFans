import test from 'node:test';
import assert from 'node:assert/strict';
import {exploreMap} from '../tools/amap-check/explore-map.mjs';
import {liveScene} from '../tools/amap-check/scene.mjs';
import {startJourney,finishJourney} from '../tools/amap-check/explore-model.mjs';

const a=[116.40,39.90],bend=[116.4001,39.9001],b=[116.4002,39.9001];
function arrived(){
 const j=startJourney({name:'起',location:a},{name:'终',location:b});
 return finishJourney(j,{distance:50,path:[a,bend,b]});
}
function live(t){
 const layers=[],frames=[],camera=[],selected=[],fits=[];
 const el=()=>({style:{setProperty(){}},append(){},setAttribute(){},addEventListener(){},replaceChildren(){}});
 globalThis.requestAnimationFrame=cb=>frames.push(cb);
 globalThis.document={documentElement:{dataset:{}},getElementById:el,createElement:el};
 t.after(()=>{delete globalThis.requestAnimationFrame;delete globalThis.document});
 const normalize=p=>{
  if(!Array.isArray(p))return [p.getLng(),p.getLat()];
  p[0]=Number(p[0]);return [...p]; // Some SDK calls normalize their input in place.
 };
 class Marker{
  constructor({position,content}){this.position=normalize(position);this.content=content}
  getPosition(){return this.position}
  on(_,f){this.click=f}
 }
 class Polyline{
  constructor({path}){for(let i=0;i<path.length;i++)path[i]=normalize(path[i]);this.path=path}
  on(){} setOptions(){}
 }
 class Circle{constructor({center}){this.center=normalize(center)}}
 const A={Marker,Polyline,Circle,Pixel:class{}},map={
  getContainer:()=>({...el(),clientWidth:800,clientHeight:500}),getZoom:()=>16,on(){},setFitView:set=>fits.push([...set]),
  lngLatToContainer:p=>{const [x,y]=normalize(p);return {x,y}},
  setZoomAndCenter:(_,p)=>camera.push(normalize(p)),add:l=>layers.push(...[l].flat()),
  remove:ls=>{for(const l of ls)layers.splice(layers.indexOf(l),1)}
 };
 const scene=liveScene(A,map,{onRoute(){},onStop:s=>selected.push(s)});
 return {adapter:exploreMap(()=>({A,map,scene})),layers,camera,selected,A,scene,fits,flush:()=>{while(frames.length)frames.shift()()}};
}

test('arrival renders the final path and both markers from an immutable journey',t=>{
 const {adapter,layers,A}=live(t),j=arrived();
 adapter.trail(j.legs,[j.origin,j.destination]);
 assert.deepEqual(layers.find(l=>l instanceof A.Polyline).path,[a,bend,b]);
 assert.deepEqual(layers.filter(l=>l instanceof A.Marker).map(l=>[l.content.textContent,l.position]),[['起',a],['终',b]]);
 assert.deepEqual(j.legs[0].path,[a,bend,b]);
 assert.ok([j,j.origin.location,j.destination.location,j.legs[0].path,...j.legs[0].path].every(Object.isFrozen));
});

test('the camera can center on a frozen destination',t=>{
 const {adapter,camera}=live(t),j=arrived();adapter.center(j.destination);
 assert.deepEqual(camera,[b]);assert.deepEqual(j.destination.location,b);
});

test('replay stop focus moves the live map to the selected occurrence without adding a second label',t=>{
 const {adapter,layers,camera}=live(t),j=arrived();
 adapter.trail(j.legs,[j.origin,j.destination]);const routeLayers=[...layers];
 adapter.focusStop({name:'同名站',location:Object.freeze(a.slice())});
 adapter.focusStop({name:'同名站',location:Object.freeze(b.slice())});
 assert.deepEqual(camera,[a,b]);
 assert.deepEqual(layers,routeLayers);
});

test('arrival by radius and gaps in an archive never draw an invented line between endpoints',t=>{
 const {adapter,layers,A}=live(t),j=arrived(),ends=[j.origin,j.destination];
 adapter.trail(j.legs,ends);
 adapter.trail([{...j.legs[0],path:[],distanceBasis:'straight'},{type:'gap',from:{},to:{}}],ends);
 assert.equal(layers.filter(l=>l instanceof A.Polyline).length,0);
 assert.equal(layers.filter(l=>l instanceof A.Marker).length,2);
 adapter.trail([{...j.legs[0],path:[a,b]}],ends);
 assert.deepEqual(layers.find(l=>l instanceof A.Polyline).path,[a,b]);
 adapter.trail(j.legs,ends);
 assert.deepEqual(layers.find(l=>l instanceof A.Polyline).path,[a,bend,b]);
});

test('the live base trail leaves the transfer path for the scale-dependent overlay',t=>{
 const {adapter,layers,A}=live(t),j=arrived();
 const first={type:'ride',mode:'bus',path:[[116.399,39.9],a]};
 const second={type:'ride',mode:'metro',path:[b,[116.401,39.9]]};
 adapter.trail([first,j.legs[0],second],[j.origin,j.destination]);
 assert.deepEqual(layers.filter(l=>l instanceof A.Polyline).map(l=>l.path),[first.path,second.path]);
});

test('fog can project a frozen path vertex',t=>{
 const {adapter}=live(t),j=arrived();
 assert.deepEqual(adapter.project(j.legs[0].path[1]),{x:bend[0],y:bend[1]});
});

test('nearby choices render around the frozen anchor and select the original item',t=>{
 const {adapter,layers,A}=live(t),j=arrived();let picked=null;
 adapter.choices([j.destination],p=>{picked=p},j.origin,200);
 assert.deepEqual(layers.find(l=>l instanceof A.Circle).center,a);
 const marker=layers.find(l=>l.content?.className==='atlas-pin number');
 assert.deepEqual(marker.position,b);marker.click();assert.equal(picked,j.destination);
});

test('line shapes, labels and stop clicks work with immutable route geometry',t=>{
 const {adapter,layers,selected,A,flush}=live(t),j=arrived();
 adapter.lines(j.origin,[{id:'7',name:'7路',path:j.legs[0].path,via_stops:[j.origin,j.destination]}],'7',true);
 flush();
 assert.deepEqual(layers.find(l=>l instanceof A.Polyline).path,[a,bend,b]);
 layers.find(l=>l.content?.className.includes('current')).click();
 assert.equal(selected[0],j.origin);
 assert.deepEqual(j.legs[0].path,[a,bend,b]);
});

test('locating a frozen stop also centers the shared map',t=>{
 const {scene,camera}=live(t),j=arrived();
 assert.equal(scene.locate(j.destination),true);assert.deepEqual(camera,[b]);
});

test('the camera and projection continue to accept SDK LngLat instances',t=>{
 const {adapter,camera}=live(t);
 const position={getLng:()=>b[0],getLat:()=>b[1]};
 adapter.center({location:position});assert.deepEqual(camera,[b]);
 assert.deepEqual(adapter.project(position),{x:b[0],y:b[1]});
});

test('whole journey view fits the trail and both ends, excluding unrelated markers',t=>{
 const {adapter,layers,fits}=live(t),j=arrived();
 adapter.choices([j.origin],()=>{});
 assert.equal(adapter.fitJourney(),false);
 const unrelated=layers[0];
 adapter.trail(j.legs,[j.origin,j.destination]);
 assert.equal(adapter.fitJourney(),true);
 assert.deepEqual(fits.at(-1),layers.filter(l=>l!==unrelated));
 adapter.clear();assert.equal(adapter.fitJourney(),false);
});

test('whole journey view restores the full sample map',t=>{
 const elements={};
 const get=id=>elements[id]??={addEventListener(){},replaceChildren(){this.innerHTML=''},
  setAttribute(k,v){this[k]=v},get childElementCount(){return this.innerHTML?1:0}};
 globalThis.document={getElementById:get,querySelector:s=>get(s.slice(1))};
 t.after(()=>delete globalThis.document);
 const adapter=exploreMap(()=>({})),j=arrived();
 assert.equal(adapter.fitJourney(),false);
 adapter.trail(j.legs,[j.origin,j.destination]);adapter.zoom(1);
 assert.notEqual(get('map').viewBox,'0 0 840 485');assert.equal(adapter.fitJourney(),true);
 assert.equal(get('map').viewBox,'0 0 840 485');
});
