import test from 'node:test';
import assert from 'node:assert/strict';
import {ridesToStop} from '../tools/amap-check/explore-stop.mjs';
const a={id:'a',name:'广场',location:[116,39]},b={id:'b',name:'剧院',location:[116.005,39]},c={id:'c',name:'体育馆',location:[116.01,39]};
const row=(id,stops,boardIndex=0)=>({id,name:id+'路',via_stops:stops,boardIndex,boardable:true});
const one=row('1',[a,b,c]),two=row('2',[a,b]);
const keys=opts=>opts.map(({line,index})=>[line.id,index]);
test('overview uses real shared routes and respects a highlighted ride',()=>{
 assert.deepEqual(keys(ridesToStop([one,two],b)),[['1',1],['2',1]]);
 assert.deepEqual(keys(ridesToStop([one,two],b,{lineId:'2'})),[['2',1]]);
 assert.deepEqual(keys(ridesToStop([one,two],c)),[['1',2]]);
});
test('a map pin can represent different provider IDs at the same named physical stop',()=>{
 assert.equal(ridesToStop([one],{...b,id:'poi',location:[116.0050001,39]}).length,1);
 assert.equal(ridesToStop([one],{...b,id:'b',location:[116.0052,39]}).length,0);
 assert.equal(ridesToStop([one],{...b,id:'else',name:'剧场'}).length,0);
});
test('valid occurrences on a loop survive an earlier occurrence; an explicit index is respected',()=>{
 const loop=row('环',[c,a,b,c],1);
 assert.deepEqual(keys(ridesToStop([loop],c)),[['环',3]]);
 assert.deepEqual(keys(ridesToStop([loop],c,{lineId:'环',index:0})),[]);
 assert.deepEqual(keys(ridesToStop([loop],c,{lineId:'环',index:3})),[['环',3]]);
});
test('arrival only, upstream and unknown boarding positions never form a ride',()=>{
 assert.deepEqual(keys(ridesToStop([{...one,boardable:false},{...one,boardIndex:null},row('3',[b,a],1)],b)),[]);
 assert.deepEqual(keys(ridesToStop([one],a)),[]);
});
