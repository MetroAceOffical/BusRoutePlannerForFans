const tick=()=>new Promise(resolve=>setTimeout(resolve,20));
const check=(value,why)=>{if(!value)throw Error(why);return value};
let doc=document,frame,step='创建示例行程';
const one=s=>doc.querySelector(s),all=s=>Array.from(doc.querySelectorAll(s));
const action=id=>'#explorePanel [data-x="'+id+'"]';
async function click(selector,word=''){
 const el=check(all(selector).find(b=>!b.disabled&&b.textContent.includes(word)),'缺少可用操作 '+selector+' '+word);
 el.click();await tick();
}
const act=id=>click(action(id));
const legCount=()=>all('.journey-record .journey-legs > :is(.leg-walk,.leg-ride)').length;
const storageKey='metroace.bus-atlas.explore-history.v1.demo';
const records=()=>JSON.parse(localStorage.getItem(storageKey)).journeys;
async function reopen(){
 frame?.remove();frame=document.createElement('iframe');
 frame.src='/index.html?fresh-history-window';
 const loaded=new Promise(ok=>frame.addEventListener('load',ok,{once:true}));
 document.body.append(frame);await loaded;doc=frame.contentDocument;
 await click('#journeyHistoryToggle');
}
async function ride(line,stop){
 await act('station-0');await click('#exp-lines .rCard',line);
 await click('#exp-lines .seqJump',stop);await click('.explore-bubble button','探索周围');
}
try{
 await tick();await click('#exploreToggle');await act('preset');await act('start');
 await ride('16路','滨河广场');
 const [original]=records(),recordAction='hist-record-'+original.id;
 check(original.legs.length===2&&!original.complete,'示例第一段乘车应已保存');
 await click('#exploreToggle');await click('#exploreToggle');await act('preset');await act('start');
 const [other]=records(),savedOther=JSON.stringify(other);
 check(other.id!==original.id&&!other.legs.length,'另有一条更新的空行程，可区分正在编辑的记录');

 step='重新打开未完成的记录';await reopen();await act(recordAction);
 check(one(action('hist-edit')),'历史详情缺少继续编辑此行程的入口');
 await act('hist-edit');
 check(legCount()===2&&one(action('station-0'))?.textContent.includes('滨河广场'),'续写应保留原行程，并从滨河广场选下一班车');
 await ride('42路','青石巷');
 check(legCount()===4&&records().find(r=>r.id===original.id).legs.at(-1).to.name==='青石巷','从已保存的换乘站追加乘车');
 await act('edit-history-back');
 check(one('.trip-archived')?.textContent.includes('未完成')&&legCount()===4,'返回后应打开刚才修改的记录详情');

 step='撤回并更改下车站';await reopen();await act(recordAction);await act('hist-edit');
 check(one(action('station-0'))?.textContent.includes('青石巷'),'再次打开应从上次保存的青石巷出发');
 await act('undo');
 check(legCount()===2&&one(action('station-0'))?.textContent.includes('滨河广场'),'跨页面撤回一段乘车应回到原换乘站');
 await ride('42路','南湖公园');await act('finish');
 const finished=records().find(r=>r.id===original.id);
 check(records().length===2&&finished?.complete&&finished.legs.length===5&&records().some(r=>JSON.stringify(r)===savedOther),'完成后应只更新选中的原记录');
 check(JSON.stringify(finished.legs.slice(0,2))===JSON.stringify(original.legs),'修改后原有步行和乘车详情应完整保留');
 check(finished.legs[3].to.name==='南湖公园','更改后行程应保存新下车站');

 step='重新打开已完成的记录';await reopen();await act(recordAction);
 const before=localStorage.getItem(storageKey);await act('hist-edit');
 check(legCount()===5&&one('.journey-record .journey-section').textContent.includes('已抵达')&&!one(action('station-0')),'编辑已完成记录应保留抵达状态');
 await act('edit-history-back');
 check(one('.trip-archived')?.textContent.includes('已抵达')&&localStorage.getItem(storageKey)===before,'打开再返回不应改写已完成行程');
 await act('hist-edit');await act('undo');
 check(legCount()===4&&!records().find(r=>r.id===original.id).complete&&one(action('station-0'))?.textContent.includes('南湖公园'),'撤回到达只移除末段步行');
 await act('finish');await act('edit-history-back');

 step='复用起终点新建独立行程';const saved=JSON.stringify(records().find(r=>r.id===original.id));
 await act('hist-use');check(!one('.journey-record')&&!one(action('start')).disabled,'复用两端先进入准备页面');
 await act('start');check(legCount()===0,'复用两端应从空行程开始');
 await reopen();
 const after=records();
 check(after.length===3&&after.some(r=>r.id!==original.id&&r.id!==other.id&&!r.legs.length)&&after.some(r=>JSON.stringify(r)===saved)&&after.some(r=>JSON.stringify(r)===savedOther),'新行程应有独立编号，两份已有历史保持原样');
 await act(recordAction);
 check(legCount()===5&&one('.trip-archived')?.textContent.includes('已抵达'),'重开后仍可选择原来的已完成记录');

 step='只删除当前历史行程';
 const reuse=one(action('hist-use')),remove=one(action('hist-delete'));
 check(remove?.parentElement===reuse.parentElement&&!one(action('hist-clear')),'详情中的两个图标应并排显示');
 check(reuse.getBoundingClientRect().top===remove.getBoundingClientRect().top&&
  reuse.getBoundingClientRect().width===remove.getBoundingClientRect().width,'两个图标按钮应同高对齐且等宽');
 const endpoints=JSON.parse(localStorage.getItem(storageKey));
 await act('hist-delete');await act('hist-cancel');
 check(records().length===3&&one(action('hist-delete')),'取消删除应保留选中的记录');
 await act('hist-delete');await act('hist-confirm');
 const remaining=JSON.parse(localStorage.getItem(storageKey));
 check(!one('.trip-archived')&&!one(action(recordAction))&&one(action('hist-record-'+other.id)),'删除后返回剩余行程列表');
 check(JSON.stringify(remaining.journeys)===JSON.stringify(after.filter(r=>r.id!==original.id))&&
  ['origin','destination'].every(key=>JSON.stringify(remaining[key])===JSON.stringify(endpoints[key])),'删除应保留其他行程和常用起终点');
 frame.remove();document.getElementById('verdict').textContent='PASS';
}catch(e){document.getElementById('verdict').textContent=step+' / '+e.message}
