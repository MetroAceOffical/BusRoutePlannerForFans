const check=(value,message)=>{if(!value)throw Error(message)};
const tick=()=>new Promise(resolve=>setTimeout(resolve,30));
try{
 for(const width of [320,390,768,989,1200,1655]){
  const f=document.createElement('iframe');f.style.cssText='width:'+width+'px;height:850px;border:0';
  const loaded=new Promise(resolve=>f.onload=resolve);f.src='/index.html?fresh-history-window';document.body.append(f);await loaded;await tick();
  const d=f.contentDocument,w=f.contentWindow,$=s=>d.querySelector(s),rect=el=>el.getBoundingClientRect();
  const toolbar=$('#searchToolbar'),stage=$('#mapStage'),zoom=$('.mapstage>.zoom'),buttons=[...zoom.querySelectorAll('button')];
  check(!$('#guideNav')&&!$('#guidePage')&&!$('.mapnote'),'页面不应出现指南或固定提示行');
  const edition=rect($('.editionTag')),actions=rect($('.control-actions'));
  check(edition.width>0&&edition.bottom<=actions.top&&Math.abs(edition.right-actions.right)<1,'连接状态应在按钮上方右对齐');
  check($('#exploreToggle .sr')&&$('#exploreToggle svg')&&rect($('#exploreToggle')).width<=40,'探索按钮应为纯图标');
  check($('#navReset svg[data-icon="home"]')&&$('#navReset').getAttribute('aria-label')==='重置','重置用房屋图标并保留名称');
  const bus=$('#ambientToggle');
  check(bus?.hidden&&bus.querySelector('svg[data-icon="bus"]')&&bus.querySelector('.sr'),'示例街区隐藏公交图层按钮，真实地图使用纯图标');
  bus.hidden=false; // Measure the connected toolbar without loading external map data.
  const toolSize=rect(bus).width;
  const near=(a,b)=>Math.abs(a-b)<1;
  const sameHeight=els=>els.every(el=>near(rect(el).height,toolSize));
  const square=els=>sameHeight(els)&&els.every(el=>near(rect(el).width,toolSize));
  const searchButton=$('#searchForm>.primary'),mapActions=[...$('.map-actions').querySelectorAll('button:not([hidden])')];
  check(square([searchButton,...mapActions])&&sameHeight([$('#q'),$('#kind'),$('#cityTrigger')]),
   '统一搜索和导航区尺寸 '+width+' '+[searchButton,...mapActions,$('#q'),$('#kind'),$('#cityTrigger')].map(el=>[el.id||el.title,rect(el).width,rect(el).height].join(':')).join(' '));
  check(sameHeight([$('#theme-toggle'),$('.tool-menu summary'),...$('.control-actions').querySelectorAll('button')]),'导航栏、主题和连接操作行高统一 '+width);
  check(rect(bus).right<=rect(toolbar).right&&rect(bus).left>=rect($('#navReset')).right,'公交图标应在工具栏右侧 '+width+' '+[rect(bus).left,rect(bus).right,rect($('#navReset')).right,rect(toolbar).right].join(' '));
  if(width>=989)check(Math.abs(rect(bus).top-rect($('#q')).top)<3,'桌面宽度应保持一行 '+width);
  check(buttons.length===4&&buttons.every(b=>rect(b).width>=32),'地图内应有四个可用的视野按钮');
  const aligned=()=>buttons.every((b,i)=>!i||Math.abs(rect(b).left-rect(buttons[0]).left)<1&&rect(b).top>=rect(buttons[i-1]).bottom-1);
  check(square([$('#fullscreenToggle'),...buttons])&&near(rect(zoom).left,rect($('#fullscreenToggle')).left),'全屏与地图视野按钮应同宽同高并共用右边线 '+width);
  check(aligned()&&rect(zoom).right<=rect(stage).right&&rect(zoom).bottom<=rect(stage).bottom-15,'视野按钮应竖排且留出署名空间');
  check(rect($('#q')).width>50&&rect($('#navReset')).right<=rect(toolbar).right+1&&d.documentElement.scrollWidth<=w.innerWidth+1,'搜索和操作区不应横向溢出 '+width);
  $('#cityTrigger').click();await tick();check($('#cityPicker').open&&rect($('.city-menu')).right<=w.innerWidth+1,'城市选择应可见');$('#cityTrigger').click();
  const menu=$('.tool-menu');menu.querySelector('summary').click();check(menu.open&&menu.querySelectorAll('a').length===5,'工具目录应能展开');menu.open=false;
  $('#panel .rCard').click();
  const sequence=$('.seqGrid'),toggle=$('[data-action="sequenceLayout"]'),direction=$('[data-action="direction"]');
  check(square([toggle,direction])&&near(rect(toggle).top,rect(direction).top),'站序切换与换向按钮对齐 '+width);
  check(toggle?.querySelector('svg')&&direction?.querySelector('svg')&&!toggle.textContent.trim()&&!direction.textContent.trim(),'换向与站序切换使用纯图标');
  check(sequence.querySelector('.seqStop.one [aria-label*="单向停靠"]')&&$('#pins [data-station="l"] path.dot'),'站序和示例地图使用同一单向停靠标记');
  toggle.click();
  const [first,second]=sequence.children,firstNode=first.querySelector('.node'),secondNode=second.querySelector('.node'),name=first.querySelector('.seqName');
  check(sequence.dataset.layout==='list'&&toggle.getAttribute('aria-pressed')==='true','站序切换为竖线');
  check(Math.abs(rect(firstNode).left-rect(secondNode).left)<1&&rect(firstNode).bottom<rect(secondNode).top&&rect(name).left>rect(firstNode).right,'站号竖排在左，站名在右');
  first.querySelector('.seqJump').click();
  check($('.seqGrid').dataset.layout==='list'&&$('.locinfo')&&!$('.locinfo button'),'定位保留竖线视图与状态，去掉重复按钮');
  $('[data-action="direction"]').click();
  check($('.seqGrid').dataset.layout==='list'&&$('.seqGrid .seqName').textContent==='东岸码头','换方向保留布局并切换站序');
  $('[data-action="sequenceLayout"]').click();
  check(['straight','snake'].includes($('.seqGrid').dataset.layout),'能切回网格站序');
  $('#access').showModal();
  check(sameHeight([$('#key'),$('#security'),$('#load')])&&square([$('#closeAccess')]),'设置弹窗的输入和操作尺寸统一 '+width);
  $('#access').close();
  $('#fullscreenToggle').click();await tick();
  const paneGrip=$('#panelGrip');
  check(d.documentElement.classList.contains('atlas-fullscreen')&&aligned()&&!$('#toolbarGrip')&&rect(paneGrip).width>0,'全屏只保留详情分隔条');
  const key=paneGrip.getAttribute('aria-orientation')==='vertical'?'ArrowLeft':'ArrowUp';
  const share=Number(paneGrip.getAttribute('aria-valuenow'));
  paneGrip.dispatchEvent(new w.KeyboardEvent('keydown',{key}));
  check(Number(paneGrip.getAttribute('aria-valuenow'))>share,'全屏仍可调整详情大小');
  check(rect(zoom).top>rect($('#fullscreenToggle')).bottom,'全屏与视野按钮不得重叠');
  $('#exploreToggle').click();await tick();
  const trailControls=[$('#trailLineLabels'),$('#trailTransferLabels')];
  check(trailControls.every(b=>!b.hidden&&b.title&&b.querySelector('svg'))&&square(trailControls)&&
   near(rect(trailControls[0]).top,rect(trailControls[1]).top)&&rect(trailControls[1]).right<=rect(toolbar).right,
   '探索标注开关等宽对齐并保留图标提示 '+width);
  $('#journeyHistoryToggle').click();await tick();
  const historyControls=[...$('#explorePanel .trip-heading .journey-control-group').querySelectorAll('button')];
  check(historyControls.length===3&&square(historyControls)&&historyControls.every(b=>b.title&&b.querySelector('svg'))&&
   historyControls.every(b=>near(rect(b).top,rect(historyControls[0]).top)), '历史的导入、导出和关闭图标等宽同排 '+width);
  f.remove();
 }
 document.getElementById('verdict').textContent='PASS';
}catch(e){document.getElementById('verdict').textContent=e.message}
