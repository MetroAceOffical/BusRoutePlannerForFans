import test from 'node:test';
import assert from 'node:assert/strict';
import {createExplorer} from '../tools/amap-check/explore.mjs';

// The explorer writes its panel as HTML. Drive its ordinary map-pick and
// station-button actions without a live map or a provider credential.
async function pickPlatforms(mode,lines){
 const noop=()=>{},host={ownerDocument:{activeElement:null},contains:()=>false,querySelector:()=>null,querySelectorAll:()=>[]},
  origin={id:'start',name:'起点',location:[118.8,32.1]},destination={id:'end',name:'终点',location:[118.85,32.15]},
  station={id:'stop',name:'玄武湖隧道',location:origin.location,mode},other={...station,id:'opp',location:[118.8004,32.1]},
  platforms=[{...station,feature:'platform',buslines:lines,directionLabel:'往北站'},{...other,feature:'platform',buslines:[],directionLabel:''}],
  service={near:async()=>[station],platforms:async()=>platforms,plan:async()=>null};
 const explorer=createExplorer({host,demo:()=>false,city:()=>'南京',enter:()=>service,
  overlay:{closeBubble:noop,clearFog:noop,setFog:noop},center:noop,trail:noop,note:noop,choices:noop,syncNav:noop});
 const click=x=>host.onclick({target:{closest:()=>({dataset:{x}})}});
 explorer.open(destination);click('pick');explorer.mapPick(origin);click('start');
 await new Promise(setImmediate);click('station-0');await new Promise(setImmediate);
 return host.innerHTML.match(/data-x="station-0"[^>]*>([\s\S]*?)<\/button>/)?.[1]||'';
}
const words=html=>html.replace(/<[^>]*>/g,' ').replace(/\s+/g,' ').trim();

test('a platform button pairs each bus number with its own terminus and shows duplicate provider trips once',async()=>{
 const html=await pickPlatforms('bus',[
  {id:'1',name:'7路(北站--南站)',end_stop:'南站',boardable:true},
  {id:'2',name:'18路',end_stop:'南站',boardable:true},
  {id:'3',name:'7路',end_stop:'南站',boardable:true},
  {id:'4',name:'7路',end_stop:'东站',boardable:true},
  {id:'5',name:'31路',start_stop:'广场',end_stop:'玄武湖隧道',boardable:false}
 ]),shown=words(html);
 assert.match(shown,/7路\s+往\s*南站/);assert.equal((shown.match(/7路\s+往\s*南站/g)||[]).length,1);
 assert.match(shown,/18路\s+往\s*南站/);assert.match(shown,/7路\s+往\s*东站/);
 assert.match(shown,/31路\s+[^路]*终到本站/);assert.doesNotMatch(shown,/往\s*玄武湖隧道/);
});

test('metro platform rows display provider line labels and escape route and station text',async()=>{
 const html=await pickPlatforms('metro',[{id:'sub',name:'地铁S1号线(甲--乙)',end_stop:'<i>乙&站',boardable:true},
  {id:'branch',name:'<b>机场支线',end_stop:'航站楼',boardable:true}]);
 assert.match(words(html),/地铁S1号线\s+往\s*&lt;i&gt;乙&amp;站/);
 assert.match(words(html),/&lt;b&gt;机场支线\s+往\s*航站楼/);
 assert.doesNotMatch(html,/<i>乙|<b>机场支线/);
});
