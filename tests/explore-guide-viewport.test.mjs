import test from 'node:test';
import assert from 'node:assert/strict';
import {createTrailLabels,visibleSegments} from '../tools/amap-check/explore-guides.mjs';
const xy=p=>p&&({x:p[0],y:p[1]});
test('a clipped westbound ride has the same direction and keeps its visible distance',()=>{
 const s=visibleSegments([[900,10],[300,10],[100,10],[-100,10]],xy,400,20);
 assert.equal(s.len,400);assert.ok(s.parts.every(s=>s.ux===-1&&s.uy===0));assert.equal(s.parts[0].x,400);
});
test('gaps and fully offscreen geometry create no false on-screen arrows',()=>{
 const s=visibleSegments([[-100,40],[200,40],null,[120,4],[150,4]],xy,400,20);
 assert.equal(s.len,30);assert.equal(s.parts.length,1);
});

function labelFixture(project=xy,options){
 const node=()=>({children:[],dataset:{},style:{setProperty(){}},setAttribute(){},
  append(e){this.children.push(e)},replaceChildren(){this.children=[];this.innerHTML=''},
  querySelectorAll:()=>[],getBoundingClientRect:()=>({left:0,top:0}),offsetWidth:90,offsetHeight:25});
 const stage=node();
 stage.ownerDocument={createElement:node,createElementNS:node};
 const guides=createTrailLabels(stage,project,options),[layer,stations]=stage.children,ink=layer.children[0];
 const shown=role=>layer.children.find(el=>el.dataset.role===role&&!el.hidden);
 return {guides,ink,shown,stations};
}

const ride=(from,to,name)=>({type:'ride',mode:'bus',name,from,to,path:[from.location,to.location]});
test('street zoom exposes only recorded station positions and preserves their ride occurrence',()=>{
 let close=false,clicked;
 const {guides,stations,shown}=labelFixture(xy,{showStations:()=>close,onStation:(leg,index)=>{clicked=[leg,index]}});
 const a={name:'起点',location:[100,100]},b={name:'终点',location:[750,420]};
 guides.set([{...ride(a,b,'7路'),stopNames:['起点','中街','旧站','终点'],
  stopLocations:[a.location,[320,240],null,b.location]}]);
 guides.paint(800,500,[]);assert.equal(stations.children.length,0);
 close=true;guides.paint(800,500,[]);
 assert.equal(stations.children.length,1);
 const [button]=stations.children;
 assert.equal(button.hidden,false);assert.equal(button.style.left,'320px');
 assert.equal(button.title,'中街');button.onclick();assert.deepEqual(clicked,[0,1]);
 assert.ok(shown('station'));
 guides.paint(800,500,[],[320,240]);assert.ok(!shown('station')&&!button.hidden);
 guides.paint(800,500,[]);assert.ok(shown('station'));
 close=false;guides.paint(800,500,[]);assert.equal(button.hidden,true);
});

test('route and transfer labels can hide independently while the route ink remains',()=>{
 const {guides,ink,shown}=labelFixture();
 const a={name:'起点',location:[100,120]},b={name:'换乘站',location:[450,350]},c={name:'终点',location:[800,550]};
 guides.set([ride(a,b,'1路'),ride(b,c,'2路')]);
 guides.setVisibility({lines:false,transfers:true});guides.paint(900,700,[]);
 assert.ok(!shown('path')&&shown('transfer'));
 guides.setVisibility({lines:true,transfers:false});guides.paint(900,700,[]);
 assert.ok(shown('path')&&!shown('transfer'));
 guides.setVisibility({lines:false,transfers:false});guides.paint(900,700,[]);
 assert.ok(!shown('path')&&!shown('transfer'));
 assert.match(ink.innerHTML,/trail-arrow/);assert.match(ink.innerHTML,/trail-stop/);
});

test('zoom changes a compact transfer into two station markers with the real walking geometry',()=>{
 let scale=400;
 const {guides,ink,shown}=labelFixture(p=>p&&({x:p[0]*scale,y:p[1]*scale}));
 const a={name:'首站',location:[.1,.1]},b={name:'杨庄地铁站',location:[.34,.25]},
  c={name:'杨庄公交站',location:[.38,.28]},d={name:'末站',location:[.6,.46]};
 const walk={type:'walk',distance:381,from:b,to:c,path:[b.location,[.35,.28],c.location]};
 guides.set([ride(a,b,'10号线'),walk,ride(c,d,'93路')]);
 const paint=()=>guides.paint(1200,920,[]);
 paint();
 assert.match(shown('transfer').innerHTML,/杨庄地铁站.*93路/);
 assert.doesNotMatch(shown('transfer').innerHTML,/10号线|381 米|下车/);
 assert.equal(shown('transfer').style.textAlign,'left');
 guides.paint(1200,920,[{left:153,top:0,width:1047,height:920}]);
 assert.equal(shown('transfer').style.textAlign,'right');
 assert.match(ink.innerHTML,/<circle class="trail-stop" r="10"\/><path class="trail-transfer-glyph"/);
 assert.doesNotMatch(ink.innerHTML,/trail-transfer-walk/);
 scale=1200;paint();
 assert.ok(!shown('transfer')&&shown('transfer-alight')&&shown('transfer-board'));
 assert.match(ink.innerHTML,/trail-transfer-walk[^>]+d="M408 300L420 336L456 336"/);
 scale=860;paint();assert.match(ink.innerHTML,/trail-transfer-walk/);
 guides.setVisibility({lines:true,transfers:false});paint();
 assert.doesNotMatch(ink.innerHTML,/trail-transfer-walk|trail-transfer-glyph/);
 assert.ok(shown('path'));
 guides.setVisibility({lines:true,transfers:true});scale=400;paint();
 assert.ok(shown('transfer'));
 assert.doesNotMatch(ink.innerHTML,/trail-transfer-walk/);
});
