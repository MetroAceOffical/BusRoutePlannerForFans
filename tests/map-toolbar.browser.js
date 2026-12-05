const check=(value,message)=>{if(!value)throw Error(message)};
const tick=()=>new Promise(resolve=>setTimeout(resolve,30));
try{
 for(const width of [390,1200]){
  const f=document.createElement('iframe');f.style.cssText='width:'+width+'px;height:850px;border:0';
  const loaded=new Promise(resolve=>f.onload=resolve);f.src='/index.html?fresh-history-window';document.body.append(f);await loaded;await tick();
  const d=f.contentDocument,w=f.contentWindow,$=s=>d.querySelector(s),rect=el=>el.getBoundingClientRect();
  const toolbar=$('#searchToolbar'),stage=$('#mapStage'),zoom=$('.mapstage>.zoom'),buttons=[...zoom.querySelectorAll('button')];
  check(!$('#guideNav')&&!$('#guidePage')&&!$('.mapnote'),'页面不应出现指南或固定提示行');
  check(buttons.length===4&&buttons.every(b=>rect(b).width>=32),'地图内应有四个可用的视野按钮');
  const aligned=()=>buttons.every((b,i)=>!i||Math.abs(rect(b).left-rect(buttons[0]).left)<1&&rect(b).top>=rect(buttons[i-1]).bottom-1);
  check(aligned()&&rect(zoom).right<=rect(stage).right&&rect(zoom).bottom<=rect(stage).bottom-15,'视野按钮应竖排且留出署名空间');
  check(rect($('#q')).width>50&&rect($('#navReset')).right<=rect(toolbar).right+1&&d.documentElement.scrollWidth<=w.innerWidth+1,'搜索和操作区不应横向溢出 '+width);
  $('#cityTrigger').click();await tick();check($('#cityPicker').open&&rect($('.city-menu')).right<=w.innerWidth+1,'城市选择应可见');$('#cityTrigger').click();
  const menu=$('.tool-menu');menu.querySelector('summary').click();check(menu.open&&menu.querySelectorAll('a').length===5,'工具目录应能展开');menu.open=false;
  $('#fullscreenToggle').click();await tick();
  check(d.documentElement.classList.contains('atlas-fullscreen')&&aligned()&&rect($('#toolbarGrip')).top>=rect(toolbar).bottom-1,'全屏顶栏、分隔条与视野控件位置应正确');
  check(rect(zoom).top>rect($('#fullscreenToggle')).bottom,'全屏与视野按钮不得重叠');
  f.remove();
 }
 document.getElementById('verdict').textContent='PASS';
}catch(e){document.getElementById('verdict').textContent=e.message}
