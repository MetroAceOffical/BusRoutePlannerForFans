import {layout,esc as E,lineNumber,cleanStation,coordinate,samePlatform,stationNameParts} from './model.mjs';
import {chooseDirection} from './navigation.mjs';
import {badgeMarkup,railLineBadge} from './metro-transfers.mjs';
import {timeLabel} from './query.mjs';
import {icon} from './explore-icons.mjs';

let verticalSequence=false;
function layoutIcon(){
 return icon(verticalSequence?'sequenceSnake':'sequenceList');
}
function layoutTitle(){
 return verticalSequence?'切换为 S 形站序':'切换为竖线站序';
}
function railIcon(line){
 const badge=railLineBadge(line);
 return badge?badgeMarkup([badge]):'';
}
function serviceHours(line){
 const first=timeLabel(line.stime),last=timeLabel(line.etime);
 if(first!=='暂无'&&last!=='暂无')return '首末班 '+first+' – '+last;
 if(first!=='暂无')return '首班 '+first+' · 末班未提供';
 if(last!=='暂无')return '首班未提供 · 末班 '+last;
 return '高德 API 未提供首末班';
}
export function toggleSequence(panel){
 const button=panel.querySelector('[data-action="sequenceLayout"]');
 if(!button)return;
 verticalSequence=!verticalSequence;
 button.innerHTML=layoutIcon();
 button.title=layoutTitle();
 button.setAttribute('aria-pressed',String(verticalSequence));
 fitSequence(panel);
}

export function fitSequence(panel){
 const grid=panel.querySelector('.seqGrid');if(!grid?.children.length)return;
 if(verticalSequence){
  if(grid.dataset.layout==='list')return;
  grid.dataset.layout='list';
  grid.style.removeProperty('--cols');
  for(const stop of grid.children){
   stop.style.gridRow='';stop.style.gridColumn='';
   const link=stop.querySelector('.seqLink');if(link)link.className='seqLink';
  }
  return;
 }
 const width=grid.parentElement.clientWidth-18;if(width<=0)return;
 const {cols,rows,cells}=layout(grid.children.length,width);grid.dataset.layout=rows===1?'straight':'snake';
 if(grid.style.getPropertyValue('--cols')===String(cols))return;grid.style.setProperty('--cols',cols);
 Array.from(grid.children).forEach((el,i)=>{el.style.gridRow=cells[i].row;el.style.gridColumn=cells[i].col;const a=el.querySelector('.seqLink');if(a)a.className='seqLink '+cells[i].link});
}
function sequence(l,g,v){
 const stops=l.via_stops||[],n=g.directions.length,idx=g.directions.indexOf(l);
 const layoutButton=stops.length?'<button type="button" class="chip seqIcon" data-action="sequenceLayout" aria-label="竖线站序" aria-pressed="'+verticalSequence+'" title="'+layoutTitle()+'">'+layoutIcon()+'</button>':'';
 const directionButton='<button type="button" class="chip seqIcon direction" data-action="direction" aria-label="换方向" title="换方向" '+(n<2?'disabled':'')+'>'+icon('direction')+'</button>';
 const scheduleLink=v.live&&/^\d{12}$/.test(l.id)&&[l.stime,l.etime].some(time=>timeLabel(time)==='暂无')
  ?'<a class="chip seqIcon seqSchedule" target="_blank" rel="noopener noreferrer" href="https://ditu.amap.com/ssr/search/busline/'+l.id+'" aria-label="在高德查看首末班（新标签页）" title="在高德查看首末班">'+icon('schedule')+'</a>':'';
 return '<div class="seqBlock arrive"><div class="dirTools"><div><strong>开往 '+E(l.end_stop||stops.at(-1)?.name||'未知终点')+'</strong><small>'+E(n===1?v.directionStatus||'仅收录此方向':'方向 '+(idx+1)+' / '+n)+'</small></div><div class="seqControls">'+scheduleLink+layoutButton+directionButton+'</div></div>'+
 (v.live&&l.company?'<p class="sourcehint">运营方 · '+E(l.company)+'</p>':'')+
 (v.boardingNote?'<p class="sourcehint direction-boarding" role="status">'+E(v.boardingNote)+'</p>':'')+
 (l.boardable===false?'<p class="sourcehint">'+(l.boardIndex===stops.length-1?'此站是该方向的终点，可查看沿线站序。':'此方向供沿线浏览，当前站台未列出此方向。')+'</p>':'')+
 (stops.length?'<ol class="seqGrid" aria-label="沿线站序">'+stops.map((s,i)=>{
  const current=samePlatform(s,v.station),oneWay=Boolean(s.one),flag=i===0?'首站':i===stops.length-1?'末站':'',valid=v.canLocate(s);
  const badges=v.transfers?.(s,l)||[];
  const {name,subtitle}=stationNameParts(s.name||'未命名站');
  const caption='<span class="seqNames"><span class="seqName">'+E(name)+'</span>'+
   (subtitle?'<small class="seqSubname">'+E(subtitle)+'</small>':'')+'</span>';
  const label=[i+1,s.name,current?'当前站':'',oneWay?'单向停靠':'',valid?'在地图定位':'坐标未提供'].filter(Boolean).join('，');
  return '<li class="seqStop'+(current?' current':'')+(oneWay?' one':'')+'">'+
   (i<stops.length-1?'<i aria-hidden="true" class="seqLink"></i>':'')+
   '<button class="seqJump" data-stop-index="'+i+'" aria-label="'+E(label)+'" aria-pressed="'+(v.locatedIndex===i)+'" '+(valid?'':'disabled')+'>'+
   '<span class="node">'+String(i+1).padStart(2,'0')+'</span>'+caption+'</button>'+
   (badges.length?'<span class="seqTransfers'+(badges.length>1?' multiple':'')+'">'+badgeMarkup(badges,true)+'</span>':'')+
   (flag?'<small class="seqFlag">'+flag+'</small>':'')+'</li>';
 }).join('')+'</ol>':'<p>高德未提供这个方向的站序。</p>')+
 (v.located?'<div class="locinfo">已定位 · '+E(v.located.name)+'</div>':'')+'</div>';
}
export function renderPanel(panel,v){
 const {gs,lines,station,focus,live}=v,src=document.activeElement,ref=panel.contains(src)?['line','stopIndex','action'].find(k=>src.dataset[k]!=null):null,value=ref&&src.dataset[ref],scroll=panel.scrollTop;
 const positionsButton=live&&station?.physical
  ?'<button type="button" class="chip station-positions" data-action="allPositions" aria-label="查看同名站台" title="查看同名站台">'+icon('platforms')+'</button>':'';
 const retryButton=live&&station?.lookupIssue
  ?'<button type="button" class="chip station-positions" data-action="retryStation" aria-label="重新核对本站线路" title="重新核对本站线路">'+icon('refresh')+'</button>':'';
 const actions=positionsButton||retryButton?'<div class="seqControls">'+positionsButton+retryButton+'</div>':'';
 const summary=station?.lookupPending?'正在核对经停方向…':lines.length?'已载入 '+lines.filter(l=>l.ready).length+' / '+lines.length+' 个方向。':station?.lookupIssue?'':'高德未返回本站的经停线路。';
 panel.innerHTML='<div class="eyeline">'+(station?'PLATFORM / 站台':'BUS LINE / 线路')+'</div><div class="detail-title"><h2>'+(station?E(cleanStation(station.name)):railIcon(lines.find(l=>l.id===focus)||lines[0])+E(lineNumber(lines[0]?.name)))+'</h2>'+actions+'</div><p>'+E(station?(station.side||coordinate(station.location)||'具体站台'):'按行车方向阅读')+(live?' · '+E(station?.cityName||v.city):' · 江城示例')+'</p>'+
 badgeMarkup(station?v.transfers?.(station,lines.find(l=>l.id===focus)):[],true)+'<span class="pill">'+gs.length+' 条线路</span>'+(station?.lookupIssue?'<p class="sourcehint" role="status">'+E(station.lookupIssue)+(lines.length?' 已保留核实的方向。':'')+'</p>':live&&station&&station.mode!=='metro'&&!station.physical?'<p class="sourcehint">同线方向已合并。高德可能合并同名站台，请核对现场站牌。</p>':'')+
 '<div class="cards routeCards">'+gs.map((g,i)=>{
  const l=chooseDirection(g,focus),sel=focus===l.id,st=l.via_stops||[],from=l.start_stop||st[0]?.name||'首站待查',to=l.end_stop||st.at(-1)?.name||'末站待查';
  return '<div class="lineEntry" style="--c:'+v.color(i,l)+'"><button class="rCard" data-line="'+i+'" aria-expanded="'+sel+'" aria-pressed="'+sel+'" '+(!l.ready?'disabled':'')+'><span class="linehead"><span class="rnum">'+railIcon(l)+E(g.name)+'</span><span>'+E(from)+'</span><span class="arr">→</span><span>'+E(to)+'</span></span><small>'+(!l.ready?(l.error?'详情未载入 · '+E(l.error):'正在读取线路…'):serviceHours(l)+' · '+st.length+' 站')+'</small></button>'+g.directions.filter(d=>d.error).map(d=>'<button class="back" data-retry="'+lines.indexOf(d)+'">重试往'+E(d.end_stop||'未知终点')+'方向</button>').join('')+(sel&&l.ready?sequence(l,g,v):'')+'</div>'
 }).join('')+'</div>'+(live?(summary?'<p class="panelhint">'+summary+'</p>':''):'<div class="sampleHint"><small>当前为虚构街区</small><button class="btn" data-action="access">连接真实地图 ↗</button></div>');
 fitSequence(panel);panel.scrollTop=scroll;
 if(ref)Array.from(panel.querySelectorAll('button')).find(b=>b.dataset[ref]===value)?.focus({preventScroll:true});
}
