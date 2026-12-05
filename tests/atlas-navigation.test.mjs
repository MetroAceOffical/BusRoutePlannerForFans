import test from 'node:test';
import assert from 'node:assert/strict';
import {createTrail,chooseDirection} from '../tools/amap-check/navigation.mjs';
test('back restores each view in order from a located stop to an empty search',()=>{
 const h=createTrail();for(const s of ['idle','candidates','nearby','station','route'])h.push({screen:s});
 assert.deepEqual(Array.from({length:5},()=>h.pop().screen),['route','station','nearby','candidates','idle']);
 assert.equal(h.pop(),null);
});
test('reset clears the back path; pending searches never become destinations',()=>{
 const h=createTrail(2);for(const s of ['idle','detail','hits','loading'])h.push({screen:s});
 assert.equal(h.length,2);assert.equal(h.pop().screen,'hits');h.clear();assert.equal(h.length,0);
});
test('overview prefers a boardable direction; a remembered direction persists during detail redraws',()=>{
 const a={id:'a',ready:true,boardable:false},b={id:'b',ready:true},g={directions:[a,b]};
 assert.equal(chooseDirection(g)?.id,'b');assert.equal(chooseDirection(g,'a')?.id,'a');assert.equal(chooseDirection(g,'stale')?.id,'b');
});
