const $=s=>document.querySelector(s), $$=s=>Array.from(document.querySelectorAll(s)), tick=()=>new Promise(r=>setTimeout(r,20));
let step='load';
const must=(ok,why)=>{if(!ok)throw Error(why)};
const x=id=>'#explorePanel [data-x="'+id+'"]';
const interact=async (s,word='')=>{const item=$$(s).find(b=>!b.disabled&&b.textContent.includes(word));must(item,s+' '+word);if(item.click)item.click();else item.dispatchEvent(new MouseEvent('click',{bubbles:true}));await tick()};
const xp=(id)=>interact(x(id)), line=name=>interact('#exp-lines .rCard',name), stop=name=>interact('#exp-lines .seqJump',name);
const bubble=label=>interact('.explore-bubble button',label);
const recordedLegs='.journey-legs > :is(.leg-walk,.leg-ride)';
const legCount=()=>$$('.journey-record '+recordedLegs).length;
try{
 await tick();step='真实地图标记点击范围';
 const probe=document.createElement('div');probe.className='is-exploring';probe.style='position:fixed;left:12px;top:12px;z-index:99999';
 probe.innerHTML='<div class="amap-marker" style="position:absolute;width:25px;height:20px"><div class="atlas-pin" style="width:100%;height:100%"></div></div><div class="amap-marker" style="position:absolute;width:25px;height:20px"><div class="atlas-pin" style="transform:translateX(35px);width:25px;height:20px"></div></div>';
 document.body.append(probe);must(document.elementFromPoint(20,20)?.classList.contains('atlas-pin'),'透明标记容器不应挡住相邻站点');must(document.elementFromPoint(55,20)?.classList.contains('atlas-pin'),'可见的站点仍可点击');probe.remove();
 step='普通模式';
 await interact('#panel .rCard','16');await interact('#panel .seqJump','市图书馆');
 must($('.explore-bubble')?.textContent.includes('到这里去'),'普通站点操作');await bubble('查看详情');must($('#panel h2').textContent==='市图书馆','普通模式经停详情');
 step='到这里去';await interact('#panel .rCard','16');await interact('#panel .seqJump','东岸码头');await bubble('到这里去');must($('#explorePanel').innerText.includes('东岸码头'),'气泡终点');
 const searchRow=$('.journey-search>div'),pick=$(x('pick')),device=$(x('device'));
 const rect=el=>el.getBoundingClientRect();
 must(searchRow.contains(pick)&&searchRow.contains(device)&&pick.querySelector('.sr'),'搜索、选点和定位同一行，选点只显示图标');
 const submitSearch=searchRow.querySelector('[type="submit"]'),controlSize=rect(submitSearch).width;
 must([pick,device,submitSearch].every(b=>Math.abs(rect(b).top-rect(submitSearch).top)<1&&
  Math.abs(rect(b).width-controlSize)<1&&Math.abs(rect(b).height-controlSize)<1),'搜索、选点和定位图标同宽同高');
 must(!$('#exp-radius'),'设置起终点时隐藏步行半径');
 await xp('swap-ends');must($(x('edit-origin')).textContent.includes('东岸码头')&&$(x('edit-destination')).getAttribute('aria-pressed')==='true','仅有终点时也可互换，随后编辑缺失端点');
 await xp('swap-ends');
 step='搜索选点';const q=$('#exp-word');q.value='西桥头';q.dispatchEvent(new Event('input',{bubbles:true}));$('#explorePanel [data-form="search"]').requestSubmit();await tick();await xp('place-0');must(!$(x('start')).disabled,'完成起点');
 await xp('edit-destination');await xp('pick');await interact('#pins [data-station="h"]');must($('#explorePanel').innerText.includes('南湖公园'),'终点可地图选点');
 await xp('swap-ends');must($(x('edit-origin')).textContent.includes('南湖公园')&&$(x('edit-destination')).textContent.includes('西桥头')&&!$(x('start')).disabled,'互换后两端和开始探索状态正确');
 await xp('swap-ends');
 const startRect=rect($(x('start'))),endRect=rect($('.journey-ends'));
 must(Math.abs(startRect.width-endRect.width)<1&&startRect.top-endRect.bottom>=12&&rect($('.trip-privacy')).top-startRect.bottom>=12,'开始探索与起终点等宽，上下有空隙');
 step='未揭晓参考路线';await xp('start');must(!$('.journey-answer')&&legCount()===0,'开始时不得显露答案');
 const radiusRow=$('.journey-radius-row'),refresh=$(x('refresh-near')),apply=$('.journey-radius [type="submit"]');
 must(radiusRow.contains(refresh)&&rect(refresh).left>rect(apply).right&&Math.abs(rect(refresh).height-rect(apply).height)<1,'重新查站位于半径右侧并与应用按钮等高');
 must(Math.abs(rect($('#exp-radius')).height-rect(apply).height)<1&&Math.abs(rect($(x('hint'))).width-rect($(x('answer'))).width)<1,'半径输入和操作等高，提示和答案等宽');
 must(parseFloat(getComputedStyle($('.journey-title')).fontSize)>parseFloat(getComputedStyle($('.journey-radius label')).fontSize),'行程有独立标题字号');
 await xp('refresh-near');
 const firstStationPin=$('#expSampleChoices [data-choice="0"]');
 must(firstStationPin?.querySelector('circle')&&firstStationPin.querySelector('text')?.textContent==='1','候选站恢复圆形编号');
 await interact('#expSampleChoices [data-choice="0"]');
 step='地图总览直点下车站';await interact('#pins [data-station="s"]');
 must($$('.explore-bubble button').some(b=>b.textContent.includes('探索周围')&&!b.disabled),'未预选线路时，确实可达的下车站应允许探索');await bubble('探索周围');must(legCount()===2,'总览直点路线记账');await xp('undo');await xp('station-0');await line('16路');
 step='站点预览';await stop('梧桐街');await bubble('查看详情');must(legCount()===0&&$('#exp-lines h2').textContent==='梧桐街','查看详情不记账');await line('16路');await stop('滨河广场');must($$('.explore-bubble button').some(b=>b.textContent.includes('探索周围')&&!b.disabled),'详情里点到当前上车站可达的下车站应可继续');await bubble('探索周围');must(legCount()===2,'详情只在确认时记账');await xp('undo');await xp('station-0');await line('16路');
 step='从详情确认换乘';await stop('滨河广场');await bubble('查看详情');await line('42路');await stop('南湖公园');
 must(legCount()===0&&$('.explore-bubble button:disabled')?.textContent==='探索周围','不能从详情直接跳到其他线路');await bubble('先到滨河广场换乘');must(legCount()===2,'记录起点步行和16路');must(!$('.explore-bubble'),'已消费的站台操作应关闭');
 step='提示';await xp('hint');must($('.journey-answer').textContent.includes('提示 1')&&!$('.journey-answer ol'),'轻提示');await xp('answer');must($('.journey-answer .journey-legs'),'按需给出答案');await xp('closehelp');
 step='第二段';await xp('station-0');await line('42路');await stop('北门');must($('.explore-bubble button:disabled')?.textContent==='探索周围'&&$('.explore-bubble').textContent.includes('上车站之前'),'逆向站应解释原因');await interact('#pins [data-station="h"]');await bubble('探索周围');must(legCount()===4,'确认地图下车站后追加换乘');await xp('finish');must(legCount()===5&&$('#explorePanel').innerText.includes('已抵达终点'),'完成末段');
 step='已探索地图标注';
 must($('.explore-fog').hidden&&$('#expSampleTrail polyline'),'抵达后消除迷雾并保留路线');
 const sharing=$(x('share'));
 must(sharing.previousElementSibling.matches(x('undo')),'分享位于撤回旁边');
 await xp('share');
 const shareText=$('#journey-share-text')?.value;
 must(shareText.includes('已抵达')&&shareText.includes('西桥头 → 南湖公园')&&shareText.includes('乘公交 16路（往东岸码头）')&&shareText.includes('乘公交 42路（往南湖公园）')&&!shareText.includes('分钟'),'文字分享包含实际乘车方向，不估算时间');
 let copied='';
 Object.defineProperty(navigator,'clipboard',{configurable:true,value:{writeText:async text=>{copied=text}}});
 await xp('copy-share');must(copied===shareText&&$('.journey-share-status').textContent.includes('已复制'),'复制完整的行程文字');
 delete navigator.clipboard;
 await xp('close-share');must(!$('#journey-share-text'),'分享预览可关闭');
 step='下载线路图和行程长图';
 $('#verdict').textContent=step;
 await import('/vendor/html2canvas-1.4.1.min.js');
 const rasterize=window.html2canvas;
 let badgePainted=false,itineraryBadgeFits=false;
 window.html2canvas=async (node,options)=>{
  if(node.classList.contains('journey-export-detail'))options={...options,onclone:(doc,copy)=>{
   const badge=copy.querySelector('.leg-line-number'),label=badge.lastChild,range=doc.createRange();
   range.selectNodeContents(label);
   // Reproduce a rasterized badge with slightly less space than the text needs.
   badge.style.width=(rect(badge).width-6)+'px';
   const glyphs=range.getClientRects(),box=rect(badge);
   itineraryBadgeFits=glyphs.length===1&&glyphs[0].right<=box.right-1&&glyphs[0].bottom<=box.bottom;
  }};
  const canvas=await rasterize(node,options);
  const text=node.querySelector('.trail-card:not([hidden]) .trail-line-badge b');
  if(text){
   const box=node.getBoundingClientRect(),r=text.getBoundingClientRect(),scale=options.scale;
   const pixels=canvas.getContext('2d').getImageData(Math.floor((r.left-box.left)*scale),Math.floor((r.top-box.top)*scale),
    Math.ceil(r.width*scale),Math.ceil(r.height*scale)).data;
   for(let i=0;i<pixels.length;i+=4){
    if(pixels[i]>210&&pixels[i+1]>210&&pixels[i+2]>210&&pixels[i+3]>200){badgePainted=true;break}
   }
  }
  return canvas;
 };
 const downloads=[],urls=new Map(),createURL=URL.createObjectURL;
 URL.createObjectURL=blob=>{const url=createURL(blob);urls.set(url,blob);return url};
 document.addEventListener('click',event=>{
  if(event.target instanceof HTMLAnchorElement&&event.target.download){
   event.preventDefault();downloads.push({name:event.target.download,blob:urls.get(event.target.href)});
  }
 });
 const cameraBeforeExport=$('#map').getAttribute('viewBox');
 await interact('.journey-record .journey-export summary');
 for(const [i,type] of ['export-text','export-map','export-detail'].entries()){
  $('#verdict').textContent=step+' / '+type;
  await xp(type);
  for(let n=0;n<100&&downloads.length<=i;n++)await tick();
  must(downloads.length===i+1,'导出已生成文件 '+type+' '+$('.journey-export-status')?.textContent);
 }
 URL.createObjectURL=createURL;
 $('#verdict').textContent='核对下载文件';
 const files=new Map(downloads.map(d=>[d.name,d.blob]));
 must(files.get('metroace-journey.txt')?.type.startsWith('text/plain'),'可以下载文字文件');
 for(const name of ['metroace-route.png','metroace-itinerary.png']){
  const png=files.get(name);
  must(png?.type==='image/png'&&png.size>1000,'可以下载生成的 PNG 文件 '+name);
 }
 must(badgePainted,'实测线路徽标文字写入 PNG');
 must(itineraryBadgeFits,'行程长图的线路徽标须在一行内完整包住线路名及路字');
 window.html2canvas=rasterize;
 must($('#map').getAttribute('viewBox')===cameraBeforeExport,'导出全图保持当前地图视角');
 await interact('.journey-record .journey-export summary');
 const saved=JSON.parse(localStorage.getItem('metroace.bus-atlas.explore-history.v1.demo')).journeys[0];
 const {journeyMapImage,journeyDetailImage}=await import('/explore-image.mjs');
 $('#verdict').textContent='核对全程取景和标注';
 const renderer=window.html2canvas,shots=[];
 let compositedBase=false;
 window.html2canvas=async (node,options)=>{
  shots.push(node.cloneNode(true));
  if(node.querySelector('img.journey-image-base')){
   const composite=await renderer(node,options);
   const pixels=composite.getContext('2d').getImageData(70,70,1,1).data;
   compositedBase=pixels[0]===24&&pixels[1]===106&&pixels[2]===188;
   composite.toBlob=callback=>callback(new Blob(['render boundary'],{type:'image/png'}));
   return composite;
  }
  const canvas=document.createElement('canvas');
  canvas.width=node.offsetWidth;canvas.height=node.offsetHeight;
  if(node.classList.contains('journey-image-base'))canvas.getContext('2d').drawImage(node.querySelector('canvas'),0,0);
  canvas.toBlob=callback=>callback(new Blob(['render boundary'],{type:'image/png'}));
  return canvas;
 };
 await journeyMapImage(document,saved);
 await journeyMapImage(document,saved,{lines:true,transfers:false});
 await journeyMapImage(document,saved,{lines:false,transfers:true});
 await journeyMapImage(document,saved,{lines:false,transfers:false});
 const [normal,linesOnly,transfersOnly,quiet]=shots;
 const has=(node,role)=>Boolean(node.querySelector('.trail-card[data-role="'+role+'"]:not([hidden])'));
 const polylines=node=>Array.from(node.querySelectorAll('.journey-image-route polyline[stroke="#087568"]'),el=>el.getAttribute('points'));
 must(has(normal,'path')&&has(normal,'transfer')&&has(linesOnly,'path')&&!has(linesOnly,'transfer')&&has(transfersOnly,'transfer')&&
  !has(transfersOnly,'path')&&!has(quiet,'path')&&!has(quiet,'transfer'),'页面的线路和换乘徽标按开关独立显示');
 must(polylines(quiet).length===2&&JSON.stringify(polylines(quiet))===JSON.stringify(polylines(normal)),'关闭标注时仍画出完整的乘车轨迹');
 must(normal.querySelector('.journey-image-base #roads polyline'),'示例线路图保留原来的底图');
 const source=$('.journey-record');
 await journeyDetailImage(document,source.cloneNode(true),430);
 const full=shots.at(-1);
 must(full.querySelector('.journey-pair').innerHTML===source.querySelector('.journey-pair').innerHTML&&
  full.querySelector('.leg-line-number').textContent===source.querySelector('.leg-line-number').textContent&&
  full.querySelector('.leg-stops[open] [role=listitem]').textContent.includes('梧桐街'),'行程长图复用右栏样式并展开途经站');
 $('#verdict').textContent='核对蛇形行程长图';
 const {journeyLegs}=await import('/explore-icons.mjs');
 const longTrip=source.cloneNode(true);
 const rides=[15,15,10,21].flatMap((count,i)=>{
  const stopNames=Array.from({length:count+1},(_,n)=>`第 ${i+1} 段第 ${n} 站`);
  const from={name:stopNames[0]},to={name:stopNames.at(-1)};
  return [{type:'walk',distance:120},{type:'ride',name:`嘉定${59+i}路`,from,to,stopNames,end_stop:'公交总站'}];
 });
 rides.push({type:'walk',distance:65});
 longTrip.querySelector('.journey-legs').outerHTML=journeyLegs(rides,false,undefined,saved);
 const captureBoundary=window.html2canvas;
 window.html2canvas=async (node,options)=>{
  const columns=[...node.querySelectorAll('.journey-export-columns > .journey-legs')];
  const stopLabels=columns.map(column=>[...column.querySelectorAll('.leg-timeline [role=listitem],.leg-alight .leg-title')]);
  must(stopLabels.map(stops=>stops.length).join(',')==='20,20,20,1'&&
   stopLabels[0].at(-1).textContent==='第 2 段第 5 站'&&stopLabels[1][0].textContent==='第 2 段第 6 站',
   '每列排到二十站就立即回弯，乘车中途按站序接续');
  must(stopLabels.flat().map(stop=>stop.textContent.replace(/^下车 /,'')).join('|')===
   rides.filter(leg=>leg.type==='ride').flatMap(leg=>leg.stopNames.slice(1)).join('|')&&
   columns.at(-1).lastElementChild.classList.contains('leg-terminal'),'保留完整站序和终点');
  must(stopLabels.slice(0,3).every((stops,i)=>(rect(stops.at(-1)).top-rect(stops[0]).top)*(i%2?-1:1)>0),
   '各列交替向下和向上阅读');
  const badge=columns[1].querySelector('.leg-line-number');
  must(rect(columns[1].querySelector('.leg-board .leg-title')).bottom<=rect(badge).top&&getComputedStyle(badge).whiteSpace==='nowrap',
   '反向列站名仍在线路色块上方，线路名保持单行');
  const turns=[...node.querySelectorAll('.journey-export-turns path')];
  must(turns.length===3&&turns[0].getAttribute('stroke')==='#087568'&&!turns[1].hasAttribute('stroke')&&
   turns[2].getAttribute('stroke')==='#087568','乘车中途使用线路色连接，换乘处保留虚线');
  return renderer(node,options);
 };
 const serpentine=await journeyDetailImage(document,longTrip,330);
 must(serpentine.extension==='png'&&serpentine.blob.size>1000,'蛇形行程成功导出为 PNG');
 const crossCityTrip=source.cloneNode(true);
 const crossCityRides=Array.from({length:24},(_,i)=>{
  const stopNames=Array.from({length:17+i%7},(_,n)=>`第 ${i+1} 段第 ${n} 站`);
  return [{type:'walk',distance:120},{type:'ride',name:`城际${59+i}路`,from:{name:stopNames[0]},
   to:{name:stopNames.at(-1)},stopNames,end_stop:'公交总站'}];
 }).flat();
 crossCityTrip.querySelector('.journey-legs').outerHTML=journeyLegs(crossCityRides,false,undefined,saved);
 window.html2canvas=async (node,options)=>{
  const columns=[...node.querySelectorAll('.journey-export-columns > .journey-legs')];
  const paths=[...node.querySelectorAll('.journey-export-turns path')].map(turn=>turn.getBBox());
  must(columns.length===23&&paths.length===22&&node.offsetWidth<=330*10&&node.offsetHeight>1400,
   '跨城长图排成多排，限制横向宽度并连接全部二十三列');
  const breaks=paths.filter(path=>path.width<1);
  must(breaks.length>=2,'各排在边缘接续');
  const gridTop=rect(columns[0].parentElement).top;
  must(paths.every((path,i)=>{
   if(path.width<1)return true;
   const box=rect(columns[i+1]),previous=rect(columns[i]);
   const bottom=columns[i+1].classList.contains('journey-export-up');
   const turnY=(bottom?path.y+path.height:path.y)+gridTop;
   return Math.abs(box.top-previous.top)<1&&Math.abs(box.bottom-previous.bottom)<1&&
    Math.abs(turnY-(bottom?box.bottom+12:box.top-12))<1;
  }),'同一排的每列齐头齐尾，回弯沿着统一的上下边界');
  must(columns.some(column=>[...column.querySelectorAll('.leg-timeline [role=listitem]')].some(stop=>
   parseFloat(getComputedStyle(stop).paddingBlockEnd)>4)),'短列将额外高度分配到站点间距');
  const second=paths.indexOf(breaks[0])+1;
  must(columns[1].offsetLeft>columns[0].offsetLeft&&columns[second+1].offsetLeft<columns[second].offsetLeft,
   '下一排从上一排末端继续蛇形阅读');
  return captureBoundary(node,options);
 };
 await journeyDetailImage(document,crossCityTrip,330);
 window.html2canvas=captureBoundary;
 const sampleCanvas=document.createElement('canvas');sampleCanvas.width=1280;sampleCanvas.height=760;
 const ctx=sampleCanvas.getContext('2d');ctx.fillStyle='#eeccaa';ctx.fillRect(0,0,1280,760);ctx.fillStyle='#186abc';ctx.fillRect(0,0,640,760);
 let destroyed=false;
 class ExportMap{
  constructor(host,options){
   must(options.WebGLParams.preserveDrawingBuffer,'仅为导出底图保留 WebGL 缓冲区');host.append(sampleCanvas);
  }
  on(event,complete){must(event==='complete','等待底图载入');queueMicrotask(complete)}
  off(){}
  getZoom(){return 14}
  lngLatToContainer([x,y]){return {x:(this.fitted?100:1500)+x*10000,y:100-y*10000}}
  setBounds(){this.fitted=true}
  destroy(){destroyed=true}
 }
 const live={...saved,origin:{...saved.origin,demo:false}};
 const mapApi={Map:ExportMap,Bounds:class{}};
 async function waitForImage(job){
  let result,failed,settled=false;
  job.then(value=>{result=value;settled=true},error=>{failed=error;settled=true});
  for(let n=0;n<100&&!settled;n++)await tick();
  must(settled,'底图位图已解码');
  if(failed)throw failed;
  return result;
 }
 $('#verdict').textContent='核对底图捕获和读取失败';
 await waitForImage(journeyMapImage(document,live,{mapApi}));
 must(destroyed&&!sampleCanvas.isConnected&&shots.at(-1).querySelector('img.journey-image-base')?.src.startsWith('data:image/png;base64,'),'先捕获高德底图，再叠加现有标注并释放临时地图');
 must(compositedBase,'底图实际写入线路图像素');
 ctx.fillRect(0,0,1280,760);
 let missingBase='';
 try{await waitForImage(journeyMapImage(document,live,{mapApi}))}catch(e){missingBase=e.message}
 must(missingBase.includes('没有捕获到高德底图'),'空白底图返回明确错误');
 window.html2canvas=renderer;
 step='已探索地图标注';
 await interact('#resetZoom');
 const guide=$('.trail-guide'), cards=()=>Array.from(guide?.querySelectorAll('.trail-card:not([hidden])')||[]);
 // Overlay geometry is committed during the browser's next rendered frame.
 const hasTransfer=()=>cards().some(el=>el.dataset.role==='transfer'&&el.textContent.includes('滨河广场')&&
  el.textContent.includes('42路')&&!el.textContent.includes('16路'));
 for(let n=0;n<80&&!hasTransfer();n++)await tick();
 must(hasTransfer()&&guide.querySelector('.trail-transfer-glyph'),'地图总览显示换乘符号、站名和下一程线路');
 must(cards().some(el=>el.dataset.role==='path'&&el.querySelector('.trail-line-badge [data-icon="bus"]')),'线路徽标带有交通方式图标');
 must(guide.querySelector('.trail-arrow')&&getComputedStyle(guide).pointerEvents==='none','方向箭头沿轨迹且不挡选站');
 const labelToggles=[$('#trailLineLabels'),$('#trailTransferLabels')];
 must(labelToggles.every(b=>b.querySelector('svg')&&b.title&&Math.abs(rect(b).width-rect(b).height)<1)&&
  Math.abs(rect(labelToggles[0]).top-rect(labelToggles[1]).top)<1,'地图标注开关是同尺寸对齐的图标');
 await interact('#trailLineLabels');must(!cards().some(el=>el.dataset.role==='path')&&hasTransfer(),'单独关闭线路标注');
 await interact('#trailTransferLabels');must(!cards().length&&guide.querySelector('.trail-arrow')&&guide.querySelector('.trail-stop'),'关闭文字仍保留路线箭头和站点');
 await interact('#trailLineLabels');must(cards().some(el=>el.dataset.role==='path')&&!hasTransfer(),'线路与换乘标注可独立显示');
 await interact('#trailTransferLabels');
 step='新窗口查看历史行程';
 async function checkTimeline(doc,selector){
  const q=path=>doc.querySelector(selector+' '+path);
  const pair=Array.from(doc.querySelectorAll(selector+' .journey-pair-row'));
  must(pair.length===2&&pair[0].textContent.includes('西桥头')&&pair[1].textContent.includes('南湖公园')&&
   rect(pair[1]).top>=rect(pair[0]).bottom,'起终点分行');
  const timeline=q('.journey-legs'),origin=timeline.firstElementChild,destination=timeline.lastElementChild;
  must(origin.matches('.leg-terminal')&&destination.matches('.leg-terminal')&&
   origin.querySelector('.journey-terminal-mark').textContent==='起'&&destination.querySelector('.journey-terminal-mark').textContent==='终','完成的行程两端有方形标记');
  const railStyle=(s,pseudo)=>doc.defaultView.getComputedStyle(q(s),pseudo);
  must(railStyle('.leg-walk','::before').borderInlineStartStyle==='dashed'&&
   railStyle('.leg-ride-body','::before').borderInlineStartStyle==='solid','步行虚线和乘车实线');
  const center=el=>rect(el).left+rect(el).width/2;
  must(['.leg-walk .leg-symbol','.leg-board .leg-symbol','.leg-alight .leg-symbol'].every(s=>
   Math.abs(center(q(s))-center(origin.querySelector('.journey-terminal-mark')))<1),'步行和上下车标记共用一条轴');
  const centered=(badge,title,detail)=>{
   const [mark,first,second]=[badge,title,detail].map(rect);
   return Math.abs(mark.top+mark.height/2-(first.top+second.bottom)/2)<1;
  };
  must(centered(q('.leg-board .leg-symbol'),q('.leg-board .leg-title'),q('.leg-heading')),
   '乘车方块对齐站名和线路信息的整体中心');
  must(Math.abs(rect(q('.leg-board')).bottom-rect(q('.leg-ride-body')).top)<1,'乘车实线连续到途经站区域');
  for(const end of [origin,destination]){
   const detail=end.querySelector('.leg-copy small');
   must(detail&&centered(end.querySelector('.journey-terminal-mark'),end.querySelector('.leg-title'),detail),
    '起终点方块对齐地点名和地址的整体中心');
  }
  const cards=Array.from(doc.querySelectorAll(selector+' .leg-stops'));
  must(cards.length===2,'每段乘车独立展开，步行保持紧凑');
  const [first,second]=cards,summary=first.querySelector('summary');
  must(!first.open&&!second.open&&summary,'默认收起的原生站点列表');
  const row=first.closest('li');
  must(row.querySelector('.leg-board').innerText.includes('西桥头')&&row.querySelector('.leg-alight').innerText.includes('滨河广场')&&
   row.querySelector('.leg-heading').innerText.includes('东岸码头')&&summary.innerText.includes('还有 3 站')&&
   !row.innerText.includes('梧桐街')&&!row.innerText.includes('分钟'),'折叠时显示两端站名、终点方向和到下车的站数');
  summary.focus();must(doc.activeElement===summary,'键盘焦点可进入站点展开控件');
  summary.click();await tick();
  must(first.open&&!second.open,'展开本段不影响其他线路');
  const stops=Array.from(first.querySelectorAll('[role="listitem"]'),s=>s.textContent.trim());
  must(stops.length===2&&stops[0]==='梧桐街'&&stops[1]==='集市口','仅在展开后按行车顺序列出中间站');
  summary.click();await tick();must(!first.open,'站点列表可重新收起');
 }
 await checkTimeline(document,'.journey-record');
 const visibleStop='button.trail-station:not([hidden])';
 const wayStop=visibleStop+'[data-ride-stop="1-1"]';
 const stopActions=doc=>Array.from(doc.querySelectorAll('.explore-bubble:not([hidden]) .explore-actions button'),b=>b.getAttribute('aria-label'));
 const expectStopBubble=doc=>{
  must(doc.querySelector('.explore-bubble:not([hidden]) strong')?.textContent==='梧桐街'&&
   stopActions(doc).join()===['到这里去','查看详情','搜索周边'].join(),'途经站打开带三个操作的站点气泡');
 };
 await interact('#resetZoom');must(!$(visibleStop),'缩小到全图时保持路线简洁');
 await interact('#zoomIn');
 for(let n=0;n<40&&!$(wayStop);n++)await tick();
 must($(wayStop)?.getAttribute('aria-label')==='梧桐街','放大后显示实际途经站 · '+$('#map').getAttribute('viewBox')+' · '+
  $$('.trail-station').map(b=>b.dataset.rideStop+':'+b.title).join(', '));
 const pinBounds=rect($(wayStop));
 must(document.elementFromPoint(pinBounds.left+pinBounds.width/2,pinBounds.top+pinBounds.height/2)===$(wayStop),'途经站可直接在地图上点中');
 await interact(wayStop);expectStopBubble(document);
 must($('#map').getAttribute('viewBox').split(' ')[2]<560&&!$('#expSampleFocus text')&&$(wayStop),'点途经站定位并保留圆点，站名仅在气泡显示');
 await interact('#resetZoom');must(!$('.explore-bubble'),'回到全图关闭当前站点气泡');
 const frame=document.createElement('iframe');frame.src='/index.html?fresh-history-window';const loaded=new Promise(ok=>frame.addEventListener('load',ok,{once:true}));document.body.append(frame);await loaded;
 const d=frame.contentDocument,f=(sel)=>d.querySelector(sel),fc=async(sel)=>{const b=f(sel);must(b,'新窗口 '+sel);b.click();await tick()};
 await fc('#journeyHistoryToggle');must(f('#trip-history-title')?.textContent==='历史记录','独立入口可从普通浏览打开历史');
 await fc('[data-x^="hist-record-"]');must(f('.trip-archived')?.textContent.includes('已抵达')&&d.querySelectorAll('.trip-archived '+recordedLegs).length===5,'刷新后保留五段已完成路线');
 must(!f('.trip-record-summary + p'),'历史详情起终点下方不显示城市和半径说明');
 must(f('.explore-fog').hidden,'已完成历史路线也不显示迷雾');
 must(f('#expSampleTrail polyline')&&f('.trail-card[data-role="transfer"]')?.textContent.includes('滨河广场'),'新窗口打开历史自动重绘当次路线及换乘点');
 await checkTimeline(d,'.trip-archived');
 await fc('.trip-archived summary');const archivedStop=f('.trip-archived button[data-x="locate-leg-1-stop-1"]');
 must(archivedStop?.textContent==='梧桐街','途经站可以按真实站序定位');await fc('[data-x="locate-leg-1-stop-1"]');
 expectStopBubble(d);
 must(!f('#expSampleFocus text')&&f('#map').getAttribute('viewBox')!=='0 0 840 485'&&f('.trip-archived details').open,'站名点击保留展开，地图放大且无重复标签');
 await fc('#resetZoom');must(!f('.explore-bubble')&&f('#map').getAttribute('viewBox')==='0 0 840 485','历史全图恢复行程范围');
 must(d.querySelectorAll('.trip-archived li svg').length>=5,'每段显示交通方式图标');
 const openArchivedStop=async()=>{
  await fc('#journeyHistoryToggle');await fc('[data-x^="hist-record-"]');
  await fc('.trip-archived summary');await fc('[data-x="locate-leg-1-stop-1"]');expectStopBubble(d);
 };
 await fc('[data-x="locate-leg-1-stop-1"]');
 await fc('.explore-bubble [aria-label="搜索周边"]');
 must(f('#panel h2')?.textContent==='梧桐街附近'&&f('#nearResults [data-hit]')?.textContent.includes('梧桐街'),'搜索周边以该站为圆心');
 await openArchivedStop();await fc('.explore-bubble [aria-label="查看详情"]');
 must(f('#panel h2')?.textContent==='梧桐街'&&f('#panel .rCard')?.textContent.includes('16路'),'详情动作打开该站的经停线路');
 await fc('#journeyHistoryToggle');await fc('[data-x^="hist-record-"]');
 await fc('[data-x="hist-use"]');must(!f('[data-x="start"]').disabled,'复用两端无需重新搜索');must(!f('.journey-record'),'读历史不会直接开始');
 await fc('[data-x="edit-origin"]');must(f('[data-x="recent-0"]').textContent.includes('西桥头'),'起点栏有自己的历史');await fc('[data-x="recent-0"]');
 await fc('[data-x="edit-destination"]');must(f('[data-x="recent-0"]').textContent.includes('南湖公园'),'终点栏有自己的历史');await fc('[data-x="hist-tab-destination"]');
 await fc('[data-x="hist-place-0"]');must(!f('[data-x="start"]').disabled,'历史地点可选用');frame.remove();
 step='撤回和退出';await xp('undo');must(legCount()===4&&!$('.explore-fog').hidden,'撤回最后步行并恢复迷雾');await xp('undo');must(legCount()===2,'撤回一次换乘');
 const beforeChoices=$('#expSampleChoices').innerHTML;await interact('#journeyHistoryToggle');await interact('[data-x^="hist-record-"]');must(!$('#expSampleChoices [data-choice]'),'历史地图不应叠加当前候车站位');await xp('hist-close');must($('#expSampleChoices').innerHTML===beforeChoices&&legCount()===2,'关闭历史恢复原探索行程和选站图');
 await interact('#exploreToggle');must($('#explorePanel').hidden&&!$('#panel').hidden&&!$('.explore-bubble'),'返回普通浏览');
 await interact('#journeyHistoryToggle');await interact('[data-x^="hist-record-"]');must($('.trip-archived').textContent.includes('未完成')&&legCount()===2&&
  $$('.trip-archived .leg-terminal').length===1,'撤回同步到原记录，行程线只保留已到达的地点');await xp('hist-list');
 must($$('[data-x^="hist-record-"]').length===1,'没有重复保存相同行程');await xp('hist-clear');await xp('hist-cancel');must(!!$('[data-x^="hist-record-"]'),'取消清除保留记录');await xp('hist-clear');await xp('hist-confirm');must(!$('.trip-item'),'清空本城市行程');await xp('hist-tab-origin');must(!$('.trip-item'),'清空已选起点');await xp('hist-close');
 $('#verdict').textContent='PASS';
}catch(e){$('#verdict').textContent=step+' / '+e.message+' / '+($('#explorePanel .journey-status')?.textContent||'')}

