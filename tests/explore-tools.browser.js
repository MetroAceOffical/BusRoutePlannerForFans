import {createExplorer} from './explore.mjs';
import {createExploreHistory} from './explore-history.mjs';
import {decodeJourneyFile,encodeJourneyFile} from './explore-file.mjs';

const host=document.createElement('aside');host.id='test-explorer';document.body.append(host);
const pause=()=>new Promise(resolve=>setTimeout(resolve,20));
const assert=(condition,message)=>{if(!condition)throw Error(message)};
const action=name=>'[data-x="'+name+'"]';
const click=async selector=>{
 const element=host.querySelector(selector);assert(element&&!element.disabled,'缺少操作 '+selector);
 element.click();await pause();
};
const setCity=async (id,value)=>{
 const field=host.querySelector('#'+id);assert(field,'缺少城市 '+id);
 field.value=value;field.dispatchEvent(new Event('change',{bubbles:true}));await pause();
};
const place=(name,location,cityName)=>({name,location,cityName});
const from=place('南京起点',[118.8,32.06],'南京市');
const destination=place('上海终点',[121.47,31.23],'上海市');
const boarding={...place('起乘站',[118.8006,32.06],'南京市'),mode:'bus'};
const alight=place('下一站',[118.82,32.07],'南京市');
const line={id:'bus-a',name:'测试101路',mode:'bus',start_stop:boarding.name,end_stop:alight.name,
 via_stops:[boarding,alight],boardable:true,boardIndex:0,boardingStop:boarding,path:[boarding.location,alight.location]};
const noop=()=>{},requests=[];
let bubble,retries=0,opened;
const service={
 search(word,options){requests.push([word,options]);return [word===from.name?from:destination]},
 near:()=>[boarding],boardingLines:()=>[line],plan:()=>null,
 walk:()=>({distance:250,path:[from.location,boarding.location]}),
 stationDetails(stop,{known,retry,onKnown}){
  assert(known.some(l=>l.id===line.id),'站台详情应传入已知经停线路');
  onKnown([line]);if(retry)retries++;
  return {lines:[line],partial:!retry,reason:retry?'':'高德查询未完成 · ACCESS_TOO_FREQUENT',cityName:stop.cityName};
 }
};
const app=createExplorer({host,demo:()=>false,city:()=>'南京市',enter:()=>service,leave:noop,note:noop,syncNav:noop,
 choices:noop,center:noop,trail:noop,color:()=>'#366',lines:stop=>{opened=stop},
 overlay:{clearFog:noop,setFog:noop,closeBubble:()=>{bubble=null},openBubble:value=>{bubble=value}}
});
const archive=createExploreHistory(()=>localStorage);
const bucket=city=>({demo:false,city});
async function search(word){
 const form=host.querySelector('[data-form="search"]');form.querySelector('input').value=word;
 form.dispatchEvent(new Event('submit',{bubbles:true,cancelable:true}));await pause();await click(action('place-0'));
}
try{
 app.open();await click(action('cross-city'));await setCity('exp-city-destination','上海市');
 await click(action('edit-origin'));await search(from.name);await search(destination.name);
 assert(requests[0][1].city==='南京市'&&requests[1][1].city==='上海市'&&requests.every(r=>r[1].limit),'跨城按各自城市搜索');
 await click(action('start'));await click(action('station-0'));await click('.rCard');await click('[data-stop-index="1"]');
 assert(bubble.actions.find(a=>a.label==='探索周围').disabled,'步行超半径时仍可浏览线路');
 bubble.actions.find(a=>a.label==='查看详情').onClick();await pause();
 assert(opened.name===alight.name&&host.querySelector('.rCard')&&host.textContent.includes('ACCESS_TOO_FREQUENT'),'详情补查失败时保留已知线路');
 await click(action('retry-detail'));assert(retries===1&&!host.querySelector(action('retry-detail')),'详情可以原地重查');
 await click(action('near'));await click(action('radius-straight'));await click(action('station-0'));await click('.rCard');
 await click('[data-stop-index="1"]');bubble.actions.find(a=>a.label==='探索周围').onClick();await pause();
 const current=archive.journeys(bucket('南京市'))[0];
 assert(current?.radiusMode==='straight'&&current.legs[0].distanceBasis==='straight'&&!current.legs[0].path?.length,'直线模式保存估算并留下空步行轨迹');
 assert(archive.journeys(bucket('上海市'))[0].id===current.id,'两地历史显示同一个行程');
 let downloaded;
 document.addEventListener('click',event=>{
  if(event.target instanceof HTMLAnchorElement&&event.target.download){event.preventDefault();downloaded=fetch(event.target.href).then(r=>r.text());}
 });
 await click('.journey-record .journey-export summary');
 await click(action('export-json'));
 assert(decodeJourneyFile(await downloaded)[0].id===current.id,'导出当前行程的可重新导入文件');
 app.openHistory();await setCity('hist-city','上海市');
 assert(host.querySelector(action('hist-record-'+current.id))&&host.textContent.includes('南京市 → 上海市'),'历史城市筛选包含跨城行程');
 const portable={...current,id:'imported-test'};
 const field=host.querySelector('#trip-file');const data=new DataTransfer();
 data.items.add(new File([encodeJourneyFile([current,portable])],'routes.json',{type:'application/json'}));
 field.files=data.files;field.dispatchEvent(new Event('change',{bubbles:true}));
 for(let i=0;i<30&&!host.querySelector('.trip-file-preview');i++)await pause();
 assert(host.querySelector('.trip-file-preview')&&archive.journeys(bucket('南京市')).length===1,'导入文件先预览 '+(host.querySelector('[role="status"]')?.textContent||''));
 await click(action('hist-import-save'));
 assert(host.textContent.includes('跳过 1 条重复记录')&&archive.journeys(bucket('上海市')).length===2,'保存导入并跳过重复行程');
 document.getElementById('verdict').textContent='PASS';
}catch(e){document.getElementById('verdict').textContent=e.message+' / '+(host.querySelector('.journey-status')?.textContent||'')}
