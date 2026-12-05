import test from 'node:test';
import assert from 'node:assert/strict';
import {runQuery, stationLines, timeLabel, sdkUrl} from '../tools/amap-check/query.mjs';

test('SDK requests only the browser plugins and never takes a security code in its URL',()=>{
  const u=new URL(sdkUrl('a'.repeat(32)));
  assert.equal(u.origin,'https://webapi.amap.com');
  assert.equal(u.searchParams.get('v'),'2.0');
  assert.deepEqual(u.searchParams.get('plugin').split(','),['AMap.StationSearch','AMap.LineSearch','AMap.PlaceSearch']);
  assert.equal(u.searchParams.has('jscode'),false);
});
test('station lines keep both directional IDs, dropping duplicates and missing IDs',()=>{
  assert.deepEqual(stationLines({buslines:[{id:'A',name:'16路'},{id:'A'},{id:'B',name:'16路'},{}]}).map(x=>x.id),['A','B']);
});
test('no results and service errors are distinct, errors never echo input text',async()=>{
  const q=(s,r)=>runQuery(cb=>cb(s,r));
  assert.deepEqual(await q('complete',{stationInfo:[]}),{stationInfo:[]});
  assert.equal(await q('no_data',null),null);
  await assert.rejects(q('error',{info:'INSUFFICIENT_PRIVILEGES'}),/INSUFFICIENT_PRIVILEGES/);
  await assert.rejects(q('error','https://example.invalid/?key=secret'),e=>e.message==='查询失败');
});
test('a line timetable can have an unknown first or last service',()=>{
  assert.equal(timeLabel('0615'),'06:15');assert.equal(timeLabel('22:35'),'22:35');assert.equal(timeLabel(''),'暂无');
});
