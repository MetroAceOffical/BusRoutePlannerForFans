import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const local=new URL('../tools/amap-check/',import.meta.url);
const html=readFileSync(new URL('index.html',local),'utf8');
test('navigation uses the shared portrait, labelled home link and five tool listings',()=>{
 const header=html.match(/<header class="topbar[^>]*>([\s\S]*?)<\/header>/)[1];
 assert.match(header,/href="https:\/\/metroace.cn\/" aria-label="返回 MetroAce 公交工具首页"/);
 assert.match(header,/<img[^>]+metroace-avatar\.jpg[^>]+width="36"/);
 assert.equal(readFileSync(new URL('brand/metroace-avatar.jpg',local)).readUInt16BE(0),0xffd8);
 const links=[...header.matchAll(/href="https:\/\/metroace.cn\/#([^"]+)"/g)].map(x=>x[1]);
 assert.deepEqual(links,['display','route-planner','announcements','stop-signs','line-maps']);
 assert.match(header,/<small>公交漫游地图<\/small>/);
});
test('the single map page keeps its theme and settings, with an SVG tools menu chevron',()=>{
 assert.doesNotMatch(html,/id="(?:mapNav|guideNav|guidePage|goMap)"/);
 assert.match(html,/<summary>工具目录\s*<svg[^>]*aria-hidden="true"/);
 for(const id of ['settings','motion','theme-toggle'])assert.equal(html.split('id="'+id+'"').length,2,id);
 assert.ok(html.indexOf('brand/showcase-theme.js')<html.indexOf('</head>'));
 assert.match(readFileSync(new URL('brand/showcase-theme.js',local),'utf8'),/bus-display-theme/);
 assert.match(readFileSync(new URL('site-header.css',local),'utf8'),/\.atlas-fullscreen \.atlas-controls\{display:none\}/);
});
test('city search, radius and the single point-picking button sit in the map header',()=>{
 const bar=html.match(/<header class="maphead[^>]*>[\s\S]*?<\/header>/)?.[0]||'';
 for(const id of ['cityPicker','searchForm','q','kind','journeyHistoryToggle','pick','radiusForm'])assert.ok(bar.includes('id="'+id+'"'),id);
 assert.match(bar,/id="pick"[^>]*aria-pressed="false"[^>]*>[\s\S]*?<svg/);
 assert.doesNotMatch(html,/class="rail"/);
 assert.match(bar,/id="navReset"[\s\S]*id="ambientToggle"[^>]*aria-pressed="true"/);
 const js=readFileSync(new URL('atlas.mjs',local),'utf8');
 assert.doesNotMatch(js,/在地图上选点找站|\$\('guideNav'\)/);
 assert.match(js,/\$\('pick'\)\.setAttribute\('aria-pressed',String\(picking\)\)/);
});
test('map controls are inside the canvas and routine status has no footer row',()=>{
 const stage=html.slice(html.indexOf('id="mapStage"'),html.indexOf('<footer class="mapfoot"'));
 for(const id of ['myLocation','zoomOut','zoomIn','resetZoom'])assert.ok(stage.includes('id="'+id+'"'),id);
 assert.doesNotMatch(html,/class="mapnote"/);
});
