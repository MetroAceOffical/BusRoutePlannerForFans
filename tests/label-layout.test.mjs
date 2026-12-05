import test from 'node:test';
import assert from 'node:assert/strict';
import {layoutLabels,segmentTouchesBox} from '../tools/amap-check/label-layout.mjs';

test('a diagonal passing through a label counts even when both vertices are outside',()=>{
 const box={x:10,y:10,width:20,height:10};
 assert.equal(segmentTouchesBox([0,0,40,28,0],box),true);
 assert.equal(segmentTouchesBox([0,0,40,8,0],box),false);
 assert.equal(segmentTouchesBox([0,0,40,8,5],box),true);
 assert.equal(segmentTouchesBox([0,28,40,68,0],box),false);
 assert.equal(segmentTouchesBox([0,9,100,9,1],box),true);
 assert.equal(segmentTouchesBox([20,15,20,15,0],box),true);
});

const name=(id,x,y,width,height,priority=3)=>({id,x,y,width,height,priority,gap:8});
test('placement uses free sides, reserves dots, and avoids the entire route stroke',()=>{
 const segments=[[0,55,140,55,4],[85,0,85,130,4]];
 const placed=layoutLabels({width:140,height:130,segments,markers:[{x:45,y:35,radius:9}],
  labels:[name('stop',62,55,46,18)]});
 const b=placed.get('stop');assert.ok(b,'a collision-free side exists');
 assert.ok(b.y+b.height<51||b.y>59);
 assert.ok(b.x+b.width<81||b.x>89);
 assert.ok(b.y>44||b.x+b.width<36||b.x>54||b.y+b.height<26);
});

test('the priority station keeps the last slot; lower-priority and cropped labels are omitted',()=>{
 const placed=layoutLabels({width:96,height:42,segments:[],markers:[],
  labels:[name('minor',5,21,67,28,6),name('located',5,21,67,28,0),name('long',91,20,150,18)]});
 assert.deepEqual([...placed.keys()],['located']);
 const b=placed.get('located');assert.ok(b.x>=0&&b.x+b.width<=96);
});

test('long routes crossing the viewport from offscreen still block text',()=>{
 const labels=[name('near',5,20,67,28)];
 assert.equal(layoutLabels({width:96,height:42,segments:[[-1e7,20,1e7,20,3]],markers:[],labels}).size,0);
});
