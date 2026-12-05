import test from 'node:test';
import assert from 'node:assert/strict';
import {layout, samePlatform, point, pageItems, lineNumber, stationNameParts} from '../tools/amap-check/model.mjs';
import {timeLabel} from '../tools/amap-check/query.mjs';

test('schedule formatting preserves valid times and recognizes empty AMap fields',()=>{
 assert.deepEqual([[],undefined,'06:00',' 530 ','24:00','24:07'].map(timeLabel),['暂无','暂无','06:00','05:30','24:00','暂无']);
});

test('station display separates bracketed subtitles without losing ordinary or incomplete names',()=>{
 assert.deepEqual(stationNameParts('新华公寓场站(福英路)'),{name:'新华公寓场站',subtitle:'福英路'});
 assert.deepEqual(stationNameParts('广场（东门(临时)）(北侧)'),{name:'广场',subtitle:'东门(临时) · 北侧'});
 assert.deepEqual(stationNameParts('公园(东门'),{name:'公园(东门',subtitle:''});
 assert.deepEqual(stationNameParts('（临时站）'),{name:'（临时站）',subtitle:''});
});

test('station order remains readable on alternating rows and fits one row when wide',()=>{
 const g=layout(12,240); assert.equal(g.cols,4);assert.deepEqual(g.cells.map(c=>c.col),[1,2,3,4,4,3,2,1,1,2,3,4]);assert.equal(g.cells[3].link,'turnR');assert.equal(g.cells[7].link,'turnL');assert.equal(g.cells.at(-1).link,'');
 assert.equal(layout(3,240).rows,1);
});
test('station identity keeps opposite and ambiguous platforms separate',()=>{
 const p={name:'车站',location:[116,39]}, other={...p,location:[116.001,39]};
 assert.equal(samePlatform(p,other),false);assert.equal(samePlatform({...p,id:'A'},{...p,id:'B'}),false);
 assert.equal(samePlatform(p,{...p}),true);assert.equal(samePlatform({id:'A'},{id:'A'}),true);
 assert.equal(point({lng:0,lat:0})[0],0);assert.equal(point(null),null);
});
test('all pages of stations are merged by ID and repeated service pages terminate',async()=>{
 const r=await pageItems(async n=>n===1?[{id:'A'},{id:'B'}]:[{id:'B'},{id:'C'}],()=>true,2);
 assert.deepEqual(r.map(x=>x.id),['A','B','C']);
});
test('a shared station ID retains each distinct position in searches and station lists',async()=>{
 const a={id:'shared',name:'桥口',location:[116.4,39.9]},b={...a,location:[116.400001,39.9]};
 assert.equal(samePlatform(a,b),false);
 const rows=await pageItems(async n=>n===1?[a,b]:[b,a],()=>true,2);
 assert.deepEqual(rows,[a,b]);
});
test('route badges preserve branches while removing direction suffixes',()=>{
 assert.equal(lineNumber('16路(西站--东站)'),'16路');assert.equal(lineNumber('夜12路（区间）'),'夜12路（区间）');
});
test('route badges retain route variants when a terminal name also has parentheses',()=>{
 assert.equal(lineNumber('前门故宫环线(夜班)(前门--前门(交通银行旧址))'),'前门故宫环线(夜班)');
});
