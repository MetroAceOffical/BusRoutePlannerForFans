import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';

const html=await readFile(new URL('../tools/amap-check/index.html',import.meta.url),'utf8');
function fixture(){
 const doc=new EventTarget(), win=new EventTarget();
 function element(){
  const el=new EventTarget(), classes=new Set(), attrs=new Map();
  el.classList={contains:c=>classes.has(c),toggle:(c,on)=>on?classes.add(c):classes.delete(c)};
  el.setAttribute=(k,v)=>attrs.set(k,String(v));el.getAttribute=k=>attrs.get(k);
  el.focus=()=>{doc.activeElement=el};el.click=()=>el.dispatchEvent(new Event('click'));
  return el;
 }
 const nodes=Object.fromEntries([...html.matchAll(/\bid="([^"]+)"/g)].map(m=>[m[1],element()]));
 doc.getElementById=id=>nodes[id];doc.documentElement=element();doc.fullscreenElement=null;
 win.requestAnimationFrame=fn=>{fn();return 1};win.scrollTo=()=>{};
 const key=()=>doc.dispatchEvent(Object.assign(new Event('keydown',{cancelable:true}),{key:'Escape'}));
 return {doc,win,nodes,key};
}

test('the map view has one fullscreen entry, independent from a map click',()=>{
 const {nodes}=fixture();
 for(const id of ['fullscreenToggle','detailToggle','detailPanel','navBack','navReset'])assert.ok(nodes[id],id);
});
async function setup(native){
 const view=fixture();let sizeUpdates=0;
 Object.assign(globalThis,{document:view.doc,window:view.win});
 native?.(view.doc);
 const {initFullscreen}=await import('../tools/amap-check/fullscreen.mjs');
 initFullscreen(()=>sizeUpdates++);
 return {...view,resizes:()=>sizeUpdates};
}
test('in-page fullscreen preserves a usable map, collapses details and closes on Escape',async()=>{
 const {nodes,key,resizes}=await setup();
 nodes.mapwrap.click();
 assert.equal(nodes.fullscreenToggle.getAttribute('aria-pressed'),'false');
 nodes.fullscreenToggle.click();assert.equal(nodes.fullscreenToggle.getAttribute('aria-pressed'),'true');
 assert.equal(nodes.detailToggle.hidden,false);
 nodes.detailToggle.click();assert.equal(nodes.detailPanel.hidden,true);assert.equal(nodes.detailToggle.getAttribute('aria-expanded'),'false');
 nodes.detailToggle.click();assert.equal(nodes.detailPanel.hidden,false);
 nodes.access.open=true;key();assert.equal(nodes.fullscreenToggle.getAttribute('aria-pressed'),'true');
 nodes.access.open=false;key();assert.equal(nodes.fullscreenToggle.getAttribute('aria-pressed'),'false');
 assert.equal(nodes.detailToggle.hidden,true);assert.equal(nodes.detailPanel.hidden,false);assert.ok(resizes()>0);
});
test('a native browser exit restores normal controls and resets the drawer',async()=>{
 const {nodes,doc}=await setup(d=>{
  d.documentElement.requestFullscreen=async()=>{d.fullscreenElement=d.documentElement;d.dispatchEvent(new Event('fullscreenchange'))};
  d.exitFullscreen=async()=>{d.fullscreenElement=null;d.dispatchEvent(new Event('fullscreenchange'))};
 });
 nodes.fullscreenToggle.click();assert.equal(doc.fullscreenElement,doc.documentElement);
 nodes.detailToggle.click();await doc.exitFullscreen();
 assert.equal(nodes.fullscreenToggle.getAttribute('aria-pressed'),'false');assert.equal(nodes.detailPanel.hidden,false);
 nodes.fullscreenToggle.click();nodes.fullscreenToggle.click();assert.equal(doc.fullscreenElement,null);
});
test('when the browser rejects fullscreen the exit button still works',async()=>{
 const {nodes}=await setup(d=>{d.documentElement.requestFullscreen=async()=>{throw new Error('denied')}});
 nodes.fullscreenToggle.click();await Promise.resolve();assert.equal(nodes.fullscreenToggle.getAttribute('aria-pressed'),'true');
 nodes.fullscreenToggle.click();assert.equal(nodes.fullscreenToggle.getAttribute('aria-pressed'),'false');
});
