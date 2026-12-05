import {createExplorer} from './explore.mjs';

const host=document.createElement('aside');
document.body.append(host);
const pause=()=>new Promise(ok=>setTimeout(ok,20));
const check=(ok,why)=>{if(!ok)throw Error(why)};
const click=async selector=>{
 const el=host.querySelector(selector);
 check(el&&!el.disabled,'缺少操作 '+selector);el.click();await pause();
};
const action=name=>'[data-x="'+name+'"]';
const station=(id,name,lng)=>({id,name,location:[lng,39.9],mode:'bus'});
const anchor=station('from','原下车点',116.4);
const east=station('p-east','中科蓝郡',116.4002),west=station('p-west','中科蓝郡',116.401);
const eastEnd=station('east-end','东总站',116.407),westEnd=station('west-end','西总站',116.391);
const lines=[east,west].map((boardingStop,i)=>{
 const from=i?eastEnd:westEnd,to=i?westEnd:eastEnd;
 const via_stops=[from,boardingStop,to];
 return {id:i?'west':'east',name:'201路',mode:'bus',start_stop:from.name,end_stop:to.name,
  via_stops,boardingStop,boardIndex:1,boardable:true,path:via_stops.map(s=>s.location)};
});
let longWalk=true,bubble,drawnStand;
const requests=[],noOp=()=>{};
const service={
 near:()=>[east],lines:()=>lines.slice(0,1),boardingLines:()=>lines,plan:()=>null,
 walk(from,to){
  requests.push([from.id,to.id]);
  return {distance:to===west?(longWalk?250:110):25,path:[from.location,to.location]};
 }
};
const controller=createExplorer({
 host,overlay:{clearFog:noOp,setFog:noOp,closeBubble:()=>{bubble=null},openBubble:value=>{bubble=value}},
 demo:()=>false,city:()=>'方向测试市',enter:()=>service,leave:noOp,note:noOp,syncNav:noOp,
 choices:noOp,center:noOp,trail:noOp,color:()=>'#366',
 lines:stop=>{drawnStand=stop}
});
const saved=()=>JSON.parse(localStorage.getItem('metroace.bus-atlas.explore-history.v1.city.方向测试市')).journeys[0];
const direction='[data-action="direction"]',sequence='[data-stop-index="2"]';
const rideAction=()=>bubble?.actions.find(a=>a.label==='探索周围');
try{
 controller.open(westEnd);await click(action('pick'));controller.mapPick(anchor);await pause();
 await click(action('start'));await click(action('station-0'));await click('.rCard');
 check(drawnStand.id===east.id&&requests.at(-1).join()==='from,p-east','初始应核对点中的站位');
 await click(direction);
 check(drawnStand.id===west.id&&host.querySelector('.dirTools').textContent.includes('西总站'),'换向同步切换地图站位和站序');
 check(requests.at(-1).join()==='from,p-west'&&!saved().legs.length,'换向从原下车点重新查步行，不写入行程');
 check(host.querySelector('.direction-boarding').textContent.includes('超过当前半径'),'超出步行半径时仍可浏览站序');
 await click(sequence);
 check(rideAction()?.disabled,'超出半径时无法确认乘车');
 longWalk=false;
 await click(direction);await click(direction);
 check(host.querySelector('.direction-boarding').textContent.includes('110 米'),'显示核对后的实际步行距离');
 await click(sequence);
 check(rideAction()&&!rideAction().disabled,'核对通过后可选择反方向下车');
 rideAction().onClick();await pause();
 const [walk,ride]=saved().legs;
 check(walk.distance===110&&walk.to.location[0]===west.location[0]&&
  ride.from.location[0]===west.location[0]&&ride.to.name===westEnd.name,'只记入实际换向后的步行和乘车站位');
 document.getElementById('verdict').textContent='PASS';
}catch(e){
 document.getElementById('verdict').textContent=e.message+' / '+(host.querySelector('.journey-status')?.textContent||'');
}
