import {esc as E,coordinate} from './model.mjs';
import {actionButton as button,journeyLegs,icon} from './explore-icons.mjs';
import {archivedArrivalDistance} from './explore-history.mjs';

const names={journeys:'行程',origin:'起点',destination:'终点'};
const stamp=new Intl.DateTimeFormat('zh-CN',{month:'short',day:'numeric',year:'numeric',hour:'2-digit',minute:'2-digit'});
function detail(p){return p.address||p.side||coordinate(p.location)}
export function recentFields(role,places){
 if(!role||!places.length)return '';
 return '<section class="trip-recent" aria-label="最近'+names[role]+'"><div><small>最近'+names[role]+'</small> '+button('hist-tab-'+role,'全部'+names[role],'back')+'</div><div class="trip-chips">'+places.slice(0,3).map((p,i)=>'<button type="button" class="chip" data-x="recent-'+i+'" title="'+E(detail(p))+'">'+icon('history')+E(p.name)+'</button>').join('')+'</div></section>';
}
export function historyContent(v,data,city){
 const tabs=Object.entries(names).map(([k,n])=>'<button type="button" data-x="hist-tab-'+k+'" aria-pressed="'+(k===v.tab)+'">'+n+' <small>'+data[k].length+'</small></button>').join('');
 const top='<div class="eyeline">TRANSIT / HISTORY</div><div class="trip-heading"><h2 tabindex="-1" id="trip-history-title">历史记录</h2>'+button('hist-close','关闭历史记录','back')+'</div>';
 const end='<p class="trip-privacy">仅保存在此浏览器。这里显示'+E(city)+'的记录。</p>';
 const any=Object.keys(names).some(k=>data[k].length);
 const manage=v.confirm?'<div class="trip-confirm" role="group" aria-label="确认清除历史"><p>清除这里的行程、起点和终点记录？当前行程仍可继续。</p>'+button('hist-cancel','取消清除','btn')+' '+button('hist-confirm','确认清除','btn')+'</div>':any?button('hist-clear','清除本城市历史','back'):'';
 let body='';
 const r=v.tab==='journeys'&&data.journeys.find(it=>it.id===v.record);
 if(r){
  const d=archivedArrivalDistance(r);
  const confirm=!v.loading&&d!==null?'<div class="journey-arrival"><strong>最后记录的位置已在终点半径内</strong>'+button('hist-finish','按半径确认到达 · 直线 '+Math.round(d)+' 米','btn')+'</div>':'';
  const edit=button('hist-edit',r.complete?'编辑行程':'编辑并继续探索','btn primary',v.loading||!!v.resumeError);
  body='<div class="trip-heading">'+button('hist-list','返回历史行程','back')+'<small>'+stamp.format(r.time)+'</small></div><article class="journey-record trip-archived"><div class="journey-section"><h3>'+E(r.origin.name)+' → '+E(r.destination.name)+'</h3><small>'+(r.complete?'已抵达':'未完成')+'</small></div><p>步行半径 '+E(r.radius)+' 米</p>'+edit+(v.resumeError?'<p role="status">'+E(v.resumeError)+'</p>':'')+confirm+(r.legs.length?journeyLegs(r.legs,true,v.transfers):'<p>当时已选好起终点，尚未记录乘车或步行。</p>')+'</article>'+button('hist-use','用这组起终点重新探索','btn');
  if(r.complete&&r.legs.at(-1)?.confirmedFromHistory)body+=button('hist-unfinish','撤回这次到达确认','back');
 }else if(v.tab==='journeys'){
  body=data.journeys.length?'<div class="trip-list">'+data.journeys.map(r=>'<button type="button" class="trip-item" data-x="hist-record-'+E(r.id)+'"><span>'+icon('history')+'</span><span><strong>'+E(r.origin.name)+' → '+E(r.destination.name)+'</strong><small>'+stamp.format(r.time)+' · '+(r.complete?'已抵达':'未完成')+' · '+r.legs.length+' 段</small></span><b aria-hidden="true">›</b></button>').join('')+'</div>':'<p class="trip-empty">还没有行程。开始一次探索后，这里会保留你选的起终点和每一段已确认的行程。</p>';
 }else{
  const places=data[v.tab],n=names[v.tab];
  body=places.length?'<p class="trip-instruction">'+(v.hasJourney?'选择后将以此为新行程的':'选择一个地点，用作')+n+'。</p><div class="trip-list">'+places.map((p,i)=>'<button type="button" class="trip-item" data-x="hist-place-'+i+'" aria-label="用'+E(p.name)+'作'+n+'"><span>'+icon(v.tab)+'</span><span><strong>'+E(p.name)+'</strong><small>'+E(detail(p))+'</small></span><b aria-hidden="true">›</b></button>').join('')+'</div>':'<p class="trip-empty">还没有历史'+n+'。选过的地点会出现在这里。</p>';
 }
 const note=v.message?'<p role="status">'+E(v.message)+'</p>'+(!v.loading&&r&&v.partial?button('hist-retry-stops','重新载入历史路线','back'):''):'';
 return top+'<div class="trip-tabs" role="group" aria-label="历史分类">'+tabs+'</div>'+body+note+end+manage;
}
