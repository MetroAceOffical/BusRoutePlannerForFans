import test from 'node:test';
import assert from 'node:assert/strict';
import {historyContent} from '../tools/amap-check/explore-history-view.mjs';

for(const complete of [false,true])test('历史详情区分编辑原行程和复用起终点 '+complete,()=>{
 const p={name:'站点',location:[118,32]};
 const leg={type:'walk',from:p,to:p,distance:0,...(complete?{distanceBasis:'straight',confirmedFromHistory:true}:{})};
 const r={id:'trip',time:123,radius:200,complete,origin:p,destination:p,legs:[leg]};
 const render=loading=>historyContent({tab:'journeys',record:r.id,loading},{journeys:[r],origin:[],destination:[]},'南京');
 const label=complete?'编辑行程':'编辑并继续探索';
 assert.ok(render(false).includes('data-x="hist-edit" title="'+label+'"'));
 assert.match(render(true),/data-x="hist-edit"[^>]* disabled/);
 const details=render(false);
 assert.doesNotMatch(details,/data-x="hist-(finish|unfinish|clear)"/);
 assert.match(details,/<div class="journey-actions"><button[^>]*journey-icon-only[^>]*data-x="hist-use"[^>]*用这组起终点重新探索/);
 assert.match(details,/class="[^"]*journey-icon-only" data-x="hist-delete" title="删除本条记录" aria-label="删除本条记录"/);
 if(complete)assert.match(details,/按半径确认到达 · 直线/);
});
