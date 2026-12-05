import test from 'node:test';
import assert from 'node:assert/strict';
import {visibleSegments} from '../tools/amap-check/explore-guides.mjs';
const xy=p=>p&&({x:p[0],y:p[1]});
test('a clipped westbound ride has the same direction and keeps its visible distance',()=>{
 const s=visibleSegments([[900,10],[300,10],[100,10],[-100,10]],xy,400,20);
 assert.equal(s.len,400);assert.ok(s.parts.every(s=>s.ux===-1&&s.uy===0));assert.equal(s.parts[0].x,400);
});
test('gaps and fully offscreen geometry create no false on-screen arrows',()=>{
 const s=visibleSegments([[-100,40],[200,40],null,[120,4],[150,4]],xy,400,20);
 assert.equal(s.len,30);assert.equal(s.parts.length,1);
});
