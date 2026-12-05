import {layout,esc as E,lineNumber,cleanStation,coordinate,samePlatform} from './model.mjs';
import {chooseDirection} from './navigation.mjs';
import {timeLabel} from './query.mjs';

export function fitSequence(panel){
 const grid=panel.querySelector('.seqGrid');if(!grid?.children.length)return;
 const width=grid.parentElement.clientWidth-18;if(width<=0)return;
 const {cols,rows,cells}=layout(grid.children.length,width);grid.dataset.layout=rows===1?'straight':'snake';
 if(grid.style.getPropertyValue('--cols')===String(cols))return;grid.style.setProperty('--cols',cols);
 Array.from(grid.children).forEach((el,i)=>{el.style.gridRow=cells[i].row;el.style.gridColumn=cells[i].col;const a=el.querySelector('.seqLink');if(a)a.className='seqLink '+cells[i].link});
}
function sequence(l,g,v){
 const stops=l.via_stops||[],n=g.directions.length,idx=g.directions.indexOf(l);
 return '<div class="seqBlock arrive"><div class="dirTools"><div><strong>开往 '+E(l.end_stop||stops.at(-1)?.name||'未知终点')+'</strong><small>'+E(n===1?v.directionStatus||'仅收录此方向':'方向 '+(idx+1)+' / '+n)+'</small></div><button class="chip direction" data-action="direction" '+(n<2?'disabled':'')+'>⇄ 换方向</button></div>'+
 (v.live&&l.company?'<p class="sourcehint">运营方 · '+E(l.company)+'</p>':'')+
 (l.boardable===false?'<p class="sourcehint">'+(l.boardIndex===stops.length-1?'此站是该方向的终点，可查看沿线站序。':'此方向供沿线浏览，当前站台未列出此方向。')+'</p>':'')+
 '<div class="seqHead"><h3>'+E(lineNumber(l.name))+' · 完整站序</h3><small>共 '+stops.length+' 站</small></div>'+
 (stops.length?'<ol class="seqGrid" aria-label="沿线站序">'+stops.map((s,i)=>{
  const current=samePlatform(s,v.station),flags=[i===0?'首站':'',i===stops.length-1?'末站':'',current?'当前站':'',!v.live&&s.one?'单向停靠':'',!v.live&&s.metro?s.metro:''].filter(Boolean),valid=v.canLocate(s);
  return '<li class="seqStop'+(current?' current':'')+'">'+(i<stops.length-1?'<i aria-hidden="true" class="seqLink"></i>':'')+'<button class="seqJump" data-stop-index="'+i+'" aria-label="'+E((i+1)+'，'+s.name+(valid?'，在地图定位':'，坐标未提供'))+'" aria-pressed="'+(v.locatedIndex===i)+'" '+(valid?'':'disabled')+'><span class="node">'+String(i+1).padStart(2,'0')+'</span><span class="seqName">'+E(s.name||'未命名站')+'</span></button>'+flags.map(f=>'<small class="seqFlag">'+E(f)+'</small>').join('')+'</li>'
 }).join('')+'</ol>':'<p>高德未提供这个方向的站序。</p>')+
 (v.located?'<div class="locinfo">已定位 · '+E(v.located.name)+' <button class="back" data-action="stationHere">查看本站线路</button></div>':'')+'</div>';
}
export function renderPanel(panel,v){
 const {gs,lines,station,focus,live}=v,src=document.activeElement,ref=panel.contains(src)?['line','stopIndex','action'].find(k=>src.dataset[k]!=null):null,value=ref&&src.dataset[ref],scroll=panel.scrollTop;
 panel.innerHTML='<div class="eyeline">'+(station?'PLATFORM / 站台':'BUS LINE / 线路')+'</div><h2>'+E(station?cleanStation(station.name):lineNumber(lines[0]?.name))+'</h2><p>'+E(station?(station.side||coordinate(station.location)||'具体站台'):'按行车方向阅读')+(live?' · '+E(v.city):' · 江城示例')+'</p>'+
 (!live&&station?.metro?'<span class="pill">Ⓜ '+E(station.metro)+'</span> ':'')+'<span class="pill">'+gs.length+' 条线路</span>'+(live&&station?(station.physical?'<p class="sourcehint">仅列出与所点位置坐标吻合的线路方向。</p><button class="back" data-action="allPositions">查看同名站台</button>':'<p class="sourcehint">同线方向已合并。高德可能合并同名站台，请核对现场站牌。</p>'):'')+
 '<div class="cards routeCards">'+gs.map((g,i)=>{
  const l=chooseDirection(g,focus),sel=focus===l.id,st=l.via_stops||[],from=l.start_stop||st[0]?.name||'首站待查',to=l.end_stop||st.at(-1)?.name||'末站待查';
  return '<div class="lineEntry" style="--c:'+v.color(i,l)+'"><button class="rCard" data-line="'+i+'" aria-expanded="'+sel+'" aria-pressed="'+sel+'" '+(!l.ready?'disabled':'')+'><span class="linehead"><span class="rnum">'+E(g.name)+'</span><span>'+E(from)+'</span><span class="arr">→</span><span>'+E(to)+'</span></span><small>'+(!l.ready?(l.error?'详情未载入 · '+E(l.error):'正在读取线路…'):'首末班 '+timeLabel(l.stime)+' – '+timeLabel(l.etime)+' · '+st.length+' 站')+'</small></button>'+g.directions.filter(d=>d.error).map(d=>'<button class="back" data-retry="'+lines.indexOf(d)+'">重试往'+E(d.end_stop||'未知终点')+'方向</button>').join('')+(sel&&l.ready?sequence(l,g,v):'')+'</div>'
 }).join('')+'</div>'+(live?'<p class="panelhint">'+(lines.length?'已载入 '+lines.filter(l=>l.ready).length+' / '+lines.length+' 个方向。':'高德未返回本站的经停线路。')+'</p>':'<div class="sampleHint"><small>当前为虚构街区</small><button class="btn" data-action="access">连接真实地图 ↗</button></div>');
 fitSequence(panel);panel.scrollTop=scroll;
 if(ref)Array.from(panel.querySelectorAll('button')).find(b=>b.dataset[ref]===value)?.focus({preventScroll:true});
}
