import test from 'node:test';
import assert from 'node:assert/strict';
import {groupRoutes, groupLineHits, relatedDirection} from '../tools/amap-check/routes.mjs';
import {sampleStation, sampleScene} from '../tools/amap-check/sample.mjs';

const out = {id:'east', name:'111路(崇文门东--白石桥东)'};
const back = {id:'west', name:'111路', start_stop:'白石桥东', end_stop:'崇文门东'};
const branch = {id:'branch', name:'111路（区间）（白石桥东--崇文门东）'};
const ids = groups => groups.map(g => g.directions.map(d => d.id));

test('opposite directional IDs share a stable card, preserving input order and source objects', () => {
  const groups = groupRoutes([back, branch, out, {...out}]);
  assert.deepEqual(ids(groups), [['west','east'], ['branch']]);
  assert.equal(groups[0].directions[0], back);
  assert.equal(groups[0].name, '111路');
  assert.equal(groups[0].key, groupRoutes([out, back])[0].key);
  assert.equal(groups[0].key, groupRoutes([out])[0].key);
});

test('search keeps unrelated hits in place and displays the first directional record', () => {
  const station = {kind:'station', item:{id:'s', name:'枢纽'}};
  const place = {kind:'place', item:{id:'p', name:'商场'}};
  const hits = groupLineHits([station, {kind:'line',item:out}, place, {kind:'line',item:branch}, {kind:'line',item:back}]);
  assert.deepEqual(hits,[station,{kind:'line',item:out,directions:[out,back]},place,{kind:'line',item:branch,directions:[branch]}]);
});

test('variant, short-turn, same-way, and differently operated services remain separate', () => {
  const base = {...out, company:'甲公司'};
  for (const row of [
    branch, {...back, name:'111路快车'}, {...back, end_stop:'中途站'}, {...back, company:'乙公司'},
    {...out, id:'same-direction'}, {id:'unknown', name:'111路'}
  ]) {
    assert.equal(relatedDirection(base, row), false, JSON.stringify(row));
    assert.equal(groupRoutes([base,row]).length, 2);
  }
  assert.equal(relatedDirection(base,{...back,company:'甲公司'}),true);
  assert.equal(relatedDirection(base,{...base}),false);
});

test('an unlabelled operator cannot join two matching same-name operators arbitrarily', () => {
  const a = {...out, id:'a-company', company:'甲公司'}, b = {...out, id:'b-company', company:'乙公司'};
  const rows = groupRoutes([a, back, b]);
  assert.deepEqual(ids(rows),[['a-company'],['west'],['b-company']]);
  assert.equal(new Set(rows.map(r=>r.key)).size,3);
});

test('inner and outer ring services can start at different depots, keeping special ring variants distinct', () => {
  const inner = {id:'cw', name:'环2路内环(东站--东站)'}, outer = {id:'ccw', name:'环2路（外环）（西站--西站）'};
  const night = {id:'night', name:'环2路夜班外环(东站--东站)'};
  assert.equal(relatedDirection(inner, outer),true);
  assert.deepEqual(ids(groupRoutes([inner,night,outer])),[['cw','ccw'],['night']]);
  assert.equal(groupRoutes([inner,outer])[0].name,'环2路');
});

test('a pair of terminal names containing parentheses still matches the reverse', () => {
  const there={id:'day1',name:'游5路(周末)(东门(入口)--西门)'};
  const back={id:'day2',name:'游5路（周末）（西门--东门（入口））'};
  assert.equal(groupRoutes([there,back]).length,1);
});

// Illustrative itineraries reproduce the terminal-name discrepancy without
// depending on a live provider or asserting actual Beijing stop schedules.
function service(id, names, overrides={}) {
  return {id,name:'3路',company:'城市公交',start_stop:names[0],end_stop:names.at(-1),via_stops:names.map(name=>({name})),...overrides};
}
const westbound=service('3-w',['左家庄','甲站','乙站','北海北门','丙站','丁站','戊站','己站','西枢纽']);
const eastbound=service('3-e',['西枢纽','己站','戊站','丁站','丙站','北海北门','单向站','乙站','甲站','左家庄桥西']);
test('many actual stops in reverse service order confirm asymmetric terminal platforms', () => {
  assert.equal(relatedDirection(westbound,eastbound),true);
  const g=groupRoutes([westbound,eastbound])[0];
  assert.deepEqual(g.directions,[westbound,eastbound]);
  assert.equal(g.key,groupRoutes([eastbound,westbound])[0].key);
  const otherDepots=service('3-e2',['西枢纽东门','己站','戊站','丁站','丙站','北海北门','乙站','甲站','左家庄桥西']);
  assert.equal(relatedDirection(westbound,otherDepots),true);
  const adjacent=service('3-e3',['西枢纽','己站','戊站','丁站','丙站','北海北门','乙站','甲站','左家庄','左家庄桥西']);
  assert.equal(relatedDirection(westbound,adjacent),true);
});

test('shared corridors do not join a short turn, distant branch, same-way route, or another operator', () => {
  for(const candidate of [
    service('short',['西枢纽','己站','戊站','丁站','丙站','北海北门','乙站','甲站']),
    service('branch',['西枢纽','己站','戊站','丁站','丙站','北海北门','乙站','甲站','长途汽车站']),
    service('truncated',['西枢纽','己站','戊站','左家庄桥西']),
    service('same-way',['左家庄桥西','甲站','乙站','北海北门','丙站','丁站','戊站','己站','西枢纽东门']),
    {...eastbound,company:'其他公司'}, {...eastbound,name:'3路支线'}
  ])assert.equal(relatedDirection(westbound,candidate),false,candidate.id+' '+candidate.name);
});

test('two unlabelled loops sharing a depot need a reversed itinerary', () => {
  const clockwise=service('cw',['车场','一站','二站','三站','四站','五站','六站','车场']);
  const counter=service('ccw',['车场','六站','五站','四站','三站','二站','一站','车场']);
  assert.equal(relatedDirection(clockwise,counter),true);
  assert.equal(relatedDirection(clockwise,{...clockwise,id:'cw2'}),false);
});

test('sample station keeps the boardable 16 direction first and supplies the actual other itinerary', () => {
  const west = groupRoutes(sampleStation('s').lines), east = groupRoutes(sampleStation('o').lines);
  assert.deepEqual(west.map(g=>g.name),['16路','42路','73路']);
  assert.deepEqual(west[0].directions.map(d=>[d.id,d.boardable]),[['16',true],['16r',false]]);
  assert.deepEqual(east[0].directions.map(d=>[d.id,d.boardable]),[['16r',true],['16',false]]);
  assert.equal(west[0].directions[1].via_stops.some(s=>s.id==='l'),false);
  assert.deepEqual(groupRoutes(sampleStation('j').lines).map(g=>g.directions.length),[1]);
});

test('locating a sequence stop highlights that point independently of the original platform', t => {
  const nodes = {'#lines':{}, '#pins':{}};
  globalThis.document = {querySelector:key=>nodes[key]};
  t.after(()=>{delete globalThis.document});
  const {station,lines} = sampleStation('s');
  sampleScene(station, groupRoutes(lines).map(g=>g.directions[0]), '16', {id:'b'});
  const pins = nodes['#pins'].innerHTML;
  assert.match(pins, /<g class="[^"]*\blocated\b[^"]*"[^>]*data-station="b"/);
  assert.match(pins, /<g class="[^"]*\bcurrent\b[^"]*"[^>]*data-station="s"/);
  assert.equal((nodes['#lines'].innerHTML.match(/class="rgroup"/g)||[]).length,3);
});

test('the default map keeps a visible name for the selected stop at a three-line junction', t => {
  const nodes={'#lines':{},'#pins':{}};
  globalThis.document={querySelector:key=>nodes[key]};
  t.after(()=>{delete globalThis.document});
  const {station,lines}=sampleStation('s');
  sampleScene(station,groupRoutes(lines).map(g=>g.directions[0]),'');
  assert.match(nodes['#pins'].innerHTML, /fill:var\(--r16\)[^>]+>滨河广场<\/text>/);
  sampleScene(station,groupRoutes(lines).map(g=>g.directions[0]),'16',{id:'l'});
  assert.match(nodes['#pins'].innerHTML, />市图书馆<\/text>/);
  assert.match(nodes['#pins'].innerHTML, />滨河广场<\/text>/);
  assert.doesNotMatch(nodes['#pins'].innerHTML, / · (当前站|已定位)<\/text>/);
});
test('corroborated reversed service can pair a parent operator with its regional branch',()=>{
 const make=(id,names,company)=>({id,name:'夜3路',company,start_stop:names[0],end_stop:names.at(-1),via_stops:names.map(name=>({name}))});
 const stops=['青年路小区','甲站','乙站','丙站','丁站','戊站','地铁海淀五路居站'];
 const a=make('A',stops,'北京公交集团第四客运分公司'),b=make('B',[...stops].reverse(),'北京公共交通控股集团有限公司');
 assert.equal(groupRoutes([a,b]).length,1);
 assert.equal(groupRoutes([a,{...b,company:'其他公交集团有限公司'}]).length,2);
 assert.equal(groupRoutes([a,{...b,via_stops:[]}]).length,2);
});
