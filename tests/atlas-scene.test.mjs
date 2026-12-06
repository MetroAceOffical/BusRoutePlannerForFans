import test from 'node:test';
import assert from 'node:assert/strict';
import {liveScene} from '../tools/amap-check/scene.mjs';

function world(t,options={}){
 const frames=[],events={},state={layers:[],zoom:14,fitted:[],camera:null,dx:0,projections:0};
 const element=()=>({innerHTML:'',
  get textContent(){return this.innerHTML.replace(/<[^>]+>/g,'')},
  set textContent(text){this.innerHTML=text},
  style:{setProperty(k,v){this[k]=v}},children:[],append(el){this.children.push(el)},
  setAttribute(name,value){this[name]=value},addEventListener(name,fn){this['on'+name]=fn}});
 const container={...element(),clientWidth:800,clientHeight:500};
 globalThis.document={documentElement:{dataset:{theme:'light'}},createElement:element};
 globalThis.requestAnimationFrame=f=>(frames.push(f),frames.length);
 t.after(()=>{delete globalThis.document;delete globalThis.requestAnimationFrame});
 class Overlay{
  constructor(opts){this.opts=opts;this.events={}}
  on(name,cb){this.events[name]=cb}
  getPosition(){return this.opts.position}
  setOptions(opts){Object.assign(this.opts,opts)}
 }
 const A={Marker:class extends Overlay{},Polyline:class extends Overlay{},Pixel:class{}};
 const map={on:(n,f)=>events[n]=f,add:l=>state.layers.push(l),remove:ls=>{state.layers=state.layers.filter(l=>!ls.includes(l))},
  setFitView:ls=>{state.fitted=ls},getZoom:()=>state.zoom,setZoomAndCenter:(z,p)=>{state.camera=p;state.zoom=z},getContainer:()=>container,
  lngLatToContainer:([x,y])=>{state.projections++;return {x:x-state.dx,y}}};
 const picked=[],scene=liveScene(A,map,{onRoute:id=>picked.push(id),onStop:s=>picked.push(s.id),...options});
 return {scene,container,state,events,picked,flush:()=>{while(frames.length)frames.shift()()},
  paths:()=>state.layers.filter(l=>l instanceof A.Polyline),
  elements:cls=>state.layers.map(l=>l.opts.content).filter(el=>el?.className.split(' ').includes(cls))};
}
const stops=[{id:'a',name:'西站',location:[60,80]},{id:'b',name:'中站',location:[230,140]},{id:'c',name:'东站',location:[500,280]}];
const lines=['去','回'].map((id,i)=>({id,colorIndex:2,name:i?'二路':'一路',path:i?[[490,285],[450,350],[65,85]]:[[60,80],[400,200],[500,280]],via_stops:i?[...stops].reverse():stops}));

test('full map renders both directions, prioritizes selected labels and fits the chosen line',t=>{
 const {scene,flush,state,picked,paths,elements}=world(t);
 scene.detail(stops[1],lines,'');flush();
 const [a,b]=paths();assert.equal(paths().length,2);assert.equal(a.opts.strokeColor,b.opts.strokeColor);
 assert.equal(elements('atlas-pin').length,3);b.events.click();assert.deepEqual(picked,['回']);
 scene.highlight('去');scene.fit('去');flush();
 assert.equal(a.opts.strokeWeight,7);assert.ok(b.opts.strokeOpacity<.3);assert.deepEqual(state.fitted,[a]);
 assert.equal(elements('atlas-badge').length,0);
 a.events.click();assert.deepEqual(picked,['回','去']);
 scene.choices([],()=>{});assert.equal(state.layers.length,0);
});

test('ambient platforms keep their coordinates, reveal direction at zoom 16, and reuse pins when panned',t=>{
 const {scene,flush,state,events,elements}=world(t);
 const east={id:'shared',name:'广场',directionLabel:'往东门',location:[80,130]};
 const west={...east,directionLabel:'往西门',location:[260,120]};
 scene.setAmbient([east,west]);flush();
 const originals=[...state.layers];assert.deepEqual(originals.map(l=>l.getPosition()),[[80,130],[260,120]]);
 const labels=()=>elements('ambient').map(el=>el.children[0]);
 assert.deepEqual(labels().map(l=>l.hidden),[true,true]);
 state.zoom=16;events.zoomend();flush();assert.deepEqual(labels().map(l=>l.hidden),[false,false]);
 assert.match(labels()[0].textContent,/广场.*往东门/);assert.match(labels()[1].textContent,/广场.*往西门/);
 state.dx=200;events.moveend();flush();assert.deepEqual(labels().map(l=>l.hidden),[true,false]);
 scene.setAmbient([{...west,directionLabel:'往南门'}]);flush();
 assert.deepEqual(state.layers,[originals[1]]);assert.match(labels()[0].textContent,/往南门/);
 scene.fit();assert.deepEqual(state.fitted,[]);assert.equal(state.camera,null);
});

test('numbered and route pins take the exact point while other ambient platforms survive every view',t=>{
 const {scene,flush,state,elements}=world(t);
 const other={...stops[0],location:[60.000001,80]},far={...stops[0],location:[75,200]};
 scene.setAmbient([stops[0],other,far]);flush();
 const visible=()=>state.layers.filter(l=>l.opts.content?.className.split(' ').includes('ambient')&&!l.opts.content.hidden);
 const original=visible();
 scene.choices([{item:{...stops[0],id:'result'}}],()=>{});flush();
 assert.deepEqual(visible().map(l=>l.getPosition()),[other.location,far.location]);
 assert.ok(state.fitted.every(l=>!original.includes(l)));
 scene.detail(stops[0],[{...lines[0],via_stops:[stops[0],other]}],'去');flush();
 assert.deepEqual(visible().map(l=>l.getPosition()),[far.location]);
 assert.equal(elements('current').length,1);assert.equal(elements('end').length,1);
 scene.clear();flush();assert.deepEqual(new Set(visible()),new Set(original));
 scene.setAmbient([]);flush();assert.deepEqual(state.layers,[]);
});

test('station and place choices use the same numbered map markers and remain selectable',t=>{
 const {scene,state,elements,flush}=world(t);
 const a={...stops[0],mode:'bus',directionLabel:'往东门'};
 const b={...stops[1],mode:'bus',directionLabel:'往广场'};
 const c={...stops[2],name:'公园'};
 const selected=[];
 scene.choices([{item:a},{item:b},{kind:'place',item:c}],i=>selected.push(i));
 flush();
 const markers=elements('number');
 assert.deepEqual(markers.map(m=>m.textContent),['1','2','3']);
 assert.match(markers[0]['aria-label'],/西站.*往东门/);
 state.layers[0].events.click();
 markers[0].onkeydown({key:'Enter',preventDefault(){},stopPropagation(){}});
 assert.deepEqual(selected,[0,0]);
});

test('ambient clicks resolve the currently displayed platform and picking mode once without map bubbling',t=>{
 const clicks=[],{scene,flush,state}=world(t,{onAmbient:(s,picking)=>clicks.push([s,picking])});
 const s={...stops[0],coincident:[stops[0],{...stops[0],id:'second'}]};
 scene.setAmbient([s]);flush();const marker=state.layers[0];
 assert.equal(marker.opts.bubble,false);marker.events.click();
 scene.setPicking(true);const revised={...s,directionLabel:'往广场'};scene.setAmbient([revised]);flush();
 marker.events.click();assert.deepEqual(clicks,[[s,false],[revised,true]]);
});

test('coincident records stay on one real point and keyboard activation can choose between them',t=>{
 const picked=[],{scene,flush,state}=world(t,{onStop:s=>picked.push(s)});
 const a=stops[0],b={...a,id:'second',directionLabel:'往江边'};
 scene.setAmbient([a,b]);flush();assert.equal(state.layers.length,1);
 const el=state.layers[0].opts.content;assert.equal(el.tabIndex,0);
 const key=key=>({key,preventDefault(){},stopPropagation(){}});
 el.onkeydown(key('Enter'));el.onkeydown({...key('Enter'),repeat:true});el.onkeydown(key('Escape'));
 assert.equal(picked.length,1);assert.deepEqual(picked[0].coincident,[a,b]);
 el.onkeydown(key(' '));assert.equal(picked.length,2);
});

test('a foreground platform keeps its own known direction at street zoom without borrowing another stop’s label',t=>{
 const {scene,flush,state,events,elements}=world(t);
 const s={id:'route',name:'新桥',location:[200,180]};
 const ambient={...s,id:'poi',directionLabel:'往银杏园'};
 scene.detail(s,[],'');scene.setAmbient([ambient]);flush();
 const label=elements('current')[0].children[0];assert.doesNotMatch(label.textContent,/往银杏园/);
 state.zoom=16;events.zoomend();flush();assert.match(label.textContent,/新桥.*往银杏园/);
 scene.setAmbient([{...ambient,name:'码头'}]);flush();assert.doesNotMatch(label.textContent,/往银杏园/);
});

test('ambient labels avoid numbered choices and defer to nearby route text',t=>{
 const {scene,flush,state,container,elements}=world(t);
 state.zoom=16;container.clientWidth=82;container.clientHeight=40;
 const s={id:'ambient',name:'公园',location:[6,20]};
 scene.setAmbient([s]);flush();const label=elements('ambient')[0].children[0];
 assert.equal(label.hidden,false);
 scene.choices([{item:{id:'result',name:'终点',location:[32,20]}}],()=>{});flush();
 assert.equal(label.hidden,true);
 scene.detail({id:'stop',name:'终点',location:[74,20]},[],'');flush();
 const routeLabel=elements('current')[0].children[0];
 assert.equal(routeLabel.hidden,false);assert.equal(label.hidden,true);
 assert.equal(routeLabel.style['--label-align'],'end');
 scene.clear();flush();assert.equal(label.hidden,false);
});

test('two-line station names reserve both lines and use the selected route color',t=>{
 const {scene,flush,state,container,events,elements,paths}=world(t);
 const s={id:'stop',name:'新华公寓场站（福英路）',location:[100,15]};
 container.clientHeight=30;state.zoom=16;
 scene.detail(s,[{...lines[0],via_stops:[s]}],'去');flush();
 const label=elements('current')[0].children[0];
 assert.equal(label.hidden,true,'a viewport shorter than both lines must not clip the subtitle');
 container.clientHeight=100;events.resize();flush();
 assert.equal(label.hidden,false);
 assert.equal(label.style.color,paths()[0].opts.strokeColor);
 assert.match(label.innerHTML,/class="map-label-main">新华公寓场站<\/span><span class="map-label-sub">福英路<\/span>/);
 assert.equal(elements('current')[0].title,s.name);
});

test('zoom updates label, transfer badge and route sizes without rebuilding any overlays',t=>{
 const transfers=()=>[{number:'5',color:'#FCD600',title:'换乘 地铁5号线'}];
 const {scene,flush,state,container,events,elements,paths}=world(t,{transfers});
 scene.detail(stops[1],lines,'去');flush();
 const label=elements('current')[0].children[0],path=paths()[0];
 const sizes=()=>[
  Number(label.style.font.match(/ ([\d.]+)px/)[1]),
  Number(container.style['--map-overlay-scale']),
  path.opts.strokeWeight
 ];
 assert.match(label.innerHTML,/class="metro-badge"/);
 const original=sizes();
 state.zoom=18;events.zoomchange();flush();
 assert.ok(sizes().every((size,i)=>size>original[i]));
 assert.equal(paths()[0],path);assert.equal(elements('current')[0].children[0],label);
 state.zoom=11;events.zoomend();flush();
 assert.ok(sizes().every((size,i)=>size<original[i]));
});

test('rail lines and their selected stop use the provider line color',t=>{
 const {scene,flush,paths,elements}=world(t);
 const rail={...lines[0],name:'地铁1号线',type:'地铁',uicolor:'01A2E2'};
 scene.detail(stops[1],[rail],rail.id);flush();
 assert.equal(paths()[0].opts.strokeColor,'#01A2E2');
 assert.equal(elements('atlas-badge').length,0);
 assert.equal(elements('current')[0].children[0].style.color,'#01A2E2');
});

test('transfer stops and line termini have larger and bolder labels than ordinary stops',t=>{
 const transfer={id:'x',name:'换乘站',location:[315,240]};
 const {scene,flush,elements}=world(t,{transfers:s=>s===transfer?[{number:'5',color:'#FCD600',title:'地铁5号线'}]:[]});
 scene.detail(null,[{...lines[0],via_stops:[...stops.slice(0,2),transfer,stops[2]]}],'去');flush();
 const font=name=>elements('atlas-pin').find(el=>el.title.startsWith(name)).children[0].style.font;
 assert.match(font('西站'),/^700 18px\//);
 assert.match(font('换乘站'),/^700 18px\//);
 assert.match(font('中站'),/^500 15px\//);
});

test('station location raises zoom and marks one stop without rebuilding any displayed route',t=>{
 const {scene,flush,state,paths,elements,container}=world(t);
 scene.detail(stops[1],lines,'去');flush();const pathsBefore=paths(),diameter=parseFloat(container.style['--atlas-dot']);
 assert.equal(scene.locate(stops[0]),true);flush();
 assert.ok(state.zoom>=17);assert.deepEqual(state.camera,stops[0].location);
 assert.ok(parseFloat(container.style['--atlas-dot'])>diameter);assert.deepEqual(paths(),pathsBefore);
 assert.equal(elements('located')[0].title,'西站');assert.equal(elements('located')[0].children[0].hidden,false);
 assert.equal(scene.locate({name:'无坐标'}),false);
 scene.locate(stops[1]);flush();assert.equal(elements('located').length,1);
 const elsewhere={id:'x',name:'换向站',location:[115,335]};
 scene.locate(elsewhere);assert.deepEqual(state.camera,elsewhere.location);assert.equal(elements('located').length,1);
 scene.detail(stops[1],lines,'去',elsewhere);flush();assert.equal(elements('located')[0].title,'换向站');
 scene.detail(stops[1],lines,'回',null);flush();assert.equal(elements('located').length,0);
 assert.equal(elements('atlas-pin').length,3);
});

test('muted route strokes block names, resizing finds free space, and panning culls offscreen text',t=>{
 const {scene,flush,state,container,events,elements}=world(t);
 container.clientWidth=110;container.clientHeight=40;
 const s={id:'z',name:'中站',location:[6,20]};
 const active={id:'active',name:'支线',path:[[100,-40],[500,-40]],via_stops:[{},s,{}]};
 const muted={id:'muted',name:'干线',path:[[-500,20],[500,20]],via_stops:[]};
 scene.detail(null,[active,muted],'active');flush();const label=elements('atlas-pin')[0].children[0];
 assert.equal(label.hidden,true);
 container.clientHeight=100;events.resize();flush();assert.equal(label.hidden,false);
 assert.ok(parseFloat(label.style['--label-y'])>0);
 state.dx=1000;events.moveend();flush();assert.equal(label.hidden,true);
 state.dx=0;events.moveend();flush();assert.equal(label.hidden,false);
 const last=state.projections;container.clientHeight=0;events.resize();flush();
 assert.equal(state.projections,last,'a hidden map should wait until it has a viewport');
});
