import test from 'node:test';
import assert from 'node:assert/strict';

import * as ui from '../tools/amap-check/explore-icons.mjs';

test('the summary separates the endpoints and the timeline shows recorded endpoint detail',()=>{
 const origin={name:'嘉定北站',address:'上海市嘉定区 & 北站路'},destination={name:'东山总站',address:'南京市江宁区'};
 const summary=ui.journeyPair({origin,destination});
 assert.equal(summary.match(/class="journey-pair-row"/g)?.length,2);
 assert.match(summary,/起<\/span>[\s\S]*嘉定北站[\s\S]*终<\/span>[\s\S]*东山总站/);
 assert.doesNotMatch(summary,/→/);
 const legs=[{type:'walk',distance:220,from:origin,to:destination}];
 const complete=ui.journeyLegs(legs,false,null,{origin,destination,complete:true});
 assert.match(complete,/嘉定北站[\s\S]*上海市嘉定区 &amp; 北站路[\s\S]*步行 220 米[\s\S]*东山总站[\s\S]*南京市江宁区/);
 const incomplete=ui.journeyLegs(legs,false,null,{origin,destination,complete:false});
 assert.equal(incomplete.match(/class="leg-node leg-terminal"/g)?.length,1);
 assert.doesNotMatch(incomplete,/南京市江宁区/);
});

test('each itinerary leg shows its own mode, line or walking distance, and stops in order',()=>{
 const legs=ui.journeyLegs([
  {type:'walk',distance:126.8,from:{name:'家'},to:{name:'东门'}},
  {type:'ride',mode:'bus',name:'7路(东门--西门)',distance:900,from:{name:'东门'},to:{name:'东街'}},
  {type:'ride',mode:'metro',name:'2号线',from:{name:'东街'},to:{name:'西门'}},
 ]);
 const rows=[...legs.matchAll(/<li\b[^>]*>([\s\S]*?)<\/li>/g)].map(x=>x[1]);
 assert.equal(rows.length,3);
 for(const [index,expected] of [
  ['walk','步行','127 米','家','东门'],['bus','公交','7路','东门','东街'],['metro','地铁','2号线','东街','西门']
 ].entries()){
  const [glyph,mode,heading,from,to]=expected,row=rows[index];
  assert.ok(row.includes(ui.icon(glyph)));
  assert.match(row,/aria-hidden="true"/);
  for(const word of [mode,heading,from,to])assert.ok(row.includes(word),word);
  assert.ok(row.indexOf(from)<row.lastIndexOf(to));
  assert.doesNotMatch(row,/<span class="sr">(?:127 米|7路|2号线)<\/span>/);
 }
 assert.ok(rows[1].includes('900 米'));
 assert.doesNotMatch(rows[2],/NaN|undefined|0 米/);
 const shapes=['walk','bus','metro'].map(mode=>ui.icon(mode).match(/<svg[^>]*>(.*?)<\/svg>/)[1]);
 assert.equal(new Set(shapes).size,3);
});

test('an unmeasured walk stays unmeasured, a zero distance stays visible, and provider labels are escaped',()=>{
 const first=ui.journeyLegs([{type:'walk',distance:0,from:{name:'<起>'},to:{name:'A&B'}}]);
 assert.match(first,/0 米/);assert.match(first,/&lt;起&gt;/);assert.match(first,/A&amp;B/);
 const missing=ui.journeyLegs([{type:'walk'}]);
 assert.doesNotMatch(missing,/NaN|undefined|0 米/);
 assert.match(missing,/距离待核实/);
});

test('a ride lists its line, direction and count between the boarding and alighting nodes',()=>{
 const ride={type:'ride',mode:'metro',name:'2号线',from:{name:'<东站>（地铁站）'},to:{name:'西站'},end_stop:'港口&码头',
  stopNames:['<东站>','广场','广场','西站'],duration:360};
 const html=ui.journeyLegs([ride]);
 assert.match(html,/leg-board[\s\S]*上车[\s\S]*&lt;东站&gt;[\s\S]*leg-line-number[\s\S]*2号线[\s\S]*往 港口&amp;码头[\s\S]*还有 3 站/);
 assert.doesNotMatch(html,/分钟|预计|<东站>|按当前线路补全/);
 const content=html.match(/<details\b[^>]*>\s*<summary\b[^>]*>[\s\S]*?<\/summary>([\s\S]*?)<\/details>/)?.[1];
 assert.ok(content,'native stop disclosure');
 const text=content.replace(/<[^>]+>/g,'');
 assert.match(text,/广场[\s\S]*广场/);
 assert.doesNotMatch(text,/东站|西站/);
 assert.match(html,/<\/details>[\s\S]*leg-alight[\s\S]*下车[\s\S]*西站/);
 const adjacent=ui.journeyLegs([{...ride,stopNames:['<东站>','西站'],stopsSource:'current'}]);
 assert.match(adjacent,/1 站/);assert.match(adjacent,/按当前线路补全/);
});

test('rides without a verified sequence keep known endpoints and never imply the stops are adjacent',()=>{
 const old={type:'ride',mode:'bus',name:'7路',from:{name:'上桥'},to:{name:'下桥'}};
 for(const stopNames of [undefined,[],['上桥',''],['其他站','下桥'],['上桥',{},'下桥']]){
  const html=ui.journeyLegs([{...old,stopNames}]);
  assert.match(html,/上桥/);assert.match(html,/下桥/);assert.match(html,/方向未记录/);assert.match(html,/站序未记录/);
  assert.doesNotMatch(html,/<details|\d+ 站|往下桥|按当前线路补全/);
 }
 assert.doesNotMatch(ui.journeyLegs([{type:'walk',distance:70,from:old.from,to:old.to}]),/<details|上车|下车/);
});

test('familiar icon controls keep native button behavior and the action name for speech and tooltips',()=>{
 for(const [key,label] of [['device','我的位置'],['hist-close','关闭历史记录'],['undo','撤回上一段'],
  ['hist-use','用这组起终点重新探索'],['hist-delete','删除本条记录']]){
  const markup=ui.actionButton(key,label,'btn',true);
  assert.ok(markup.includes('data-x="'+key+'"'));
  assert.match(markup,/<button\b[^>]*\btype="button"/);
  assert.match(markup,/<button\b[^>]*\bdisabled\b/);
  assert.ok(markup.includes('aria-label="'+label+'"')&&markup.includes('title="'+label+'"'));
  assert.ok(markup.includes('<span class="sr">'+label+'</span>'));
  assert.match(markup,/<svg\b[^>]*\baria-hidden="true"/);
 }
});

test('primary, scoped destructive, dynamic, and unknown choices keep the full visible label',()=>{
 for(const [key,label] of [['start','开始探索'],['finish','到达终点 · 86 米'],
  ['hist-confirm','确认清除'],['hist-clear','清除北京的历史'],
  ['recent-place-4','同名地铁站 · 东门'],['future-choice','选择 "A" <门>']]){
  const markup=ui.actionButton(key,label);
  const body=markup.replace(/^[^>]*>/,'').split('</button>')[0];
  assert.doesNotMatch(body,/<span class="sr">/);
  assert.ok(body.includes(label==='选择 "A" <门>'?'选择 &quot;A&quot; &lt;门&gt;':label));
  assert.doesNotMatch(markup,/\sdisabled\b/);
 }
 assert.equal(ui.icon('constructor'),'');
});

test('single-item deletion and recent-place shortcuts use the applicable icons without concealing the place name',()=>{
 const remove=ui.actionButton('delete','删除这条记录');
 assert.match(remove,/data-icon="delete"/);assert.match(remove,/<span class="sr">删除这条记录<\/span>/);
 const recent=ui.actionButton('recent-0','西门');
 assert.match(recent,/data-icon="history"/);assert.match(recent,/<span>西门<\/span>/);
 assert.match(ui.actionButton('hist-tab-origin','全部起点'),/data-icon="origin"/);
 assert.match(ui.actionButton('hist-tab-destination','全部终点'),/data-icon="destination"/);
});

test('static map buttons keep existing attributes and listeners and leave changing labels alone',()=>{
 function button(label,attrs={}){
  const el=new EventTarget(),classes=new Set();
  Object.assign(el,{textContent:label,innerHTML:label,disabled:true,
   getAttribute:n=>attrs[n]??null,setAttribute:(n,v)=>attrs[n]=v,
   classList:{toggle:(c,on)=>on?classes.add(c):classes.delete(c)}});
  return el;
 }
 const nav=button('上一步',{'aria-disabled':'true'}),display=button('全屏'),detail=button('收起详情');
 const items=new Map([['#navBack',nav],['#fullscreenToggle',display],['#detailToggle',detail]]);
 let clicks=0;nav.addEventListener('click',()=>clicks++);
 ui.decorateMapControls({querySelector:s=>items.get(s)});
 nav.dispatchEvent(new Event('click'));
 assert.equal(clicks,1);assert.equal(nav.disabled,true);assert.equal(nav.getAttribute('aria-disabled'),'true');
 assert.equal(nav.getAttribute('aria-label'),'上一步');assert.match(nav.innerHTML,/<svg/);
 assert.equal(display.innerHTML,'全屏');assert.equal(detail.innerHTML,'收起详情');
});

test('popup choices keep route names visible while generic information buttons expose their accessible name',()=>{
 const attrs={},button={setAttribute:(n,v)=>attrs[n]=v,classList:{toggle(){}}};
 ui.decorateAction(button,'info','查看详情');
 assert.match(button.innerHTML,/<span class="sr">查看详情<\/span>/);
 assert.equal(attrs['aria-label'],'查看详情');
 ui.decorateAction(button,'metro','2号线 · 往西门');
 assert.ok(button.innerHTML.includes('2号线 · 往西门'));assert.doesNotMatch(button.innerHTML,/class="sr"/);
 ui.decorateAction(button,undefined,'<备选>');assert.equal(button.textContent,'<备选>');
});
