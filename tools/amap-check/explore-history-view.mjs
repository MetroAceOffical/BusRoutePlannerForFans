import {esc as E,coordinate} from './model.mjs';
import {actionButton as button,journeyLegs,journeyPair,journeyExportMenu,icon} from './explore-icons.mjs';

const names={journeys:'行程',origin:'起点',destination:'终点'};
const stamp=new Intl.DateTimeFormat('zh-CN',{month:'short',day:'numeric',year:'numeric',hour:'2-digit',minute:'2-digit'});
function detail(p){return p.address||p.side||coordinate(p.location)}
function cityPair(r){
 const a=r.origin.cityName,b=r.destination.cityName;
 return a&&b&&a!==b?a+' → '+b:a||b||'';
}
const recordTitle=r=>E(r.origin.name)+' → '+E(r.destination.name);
export function recentFields(role,places){
 if(!role||!places.length)return '';
 return '<section class="trip-recent" aria-label="最近'+names[role]+'"><div><small>最近'+names[role]+'</small> '+button('hist-tab-'+role,'全部'+names[role],'back')+'</div><div class="trip-chips">'+places.slice(0,3).map((p,i)=>'<button type="button" class="chip" data-x="recent-'+i+'" title="'+E(detail(p))+'">'+icon('history')+E(p.name)+'</button>').join('')+'</div></section>';
}
export function historyContent(v,data,city){
 const tabs=Object.entries(names).map(([k,n])=>'<button type="button" data-x="hist-tab-'+k+'" aria-pressed="'+(k===v.tab)+'">'+n+' <small>'+data[k].length+'</small></button>').join('');
 const fileInput='<input type="file" id="trip-file" accept=".json,application/json" hidden>';
 const top='<div class="eyeline">TRANSIT / HISTORY</div><div class="trip-heading"><h2 tabindex="-1" id="trip-history-title">历史记录</h2><div class="journey-control-group">'+
  (v.record?'':button('hist-import','导入行程文件')+button('hist-export-all','备份全部行程'))+button('hist-close','关闭历史记录','back')+'</div></div>'+fileInput;
 if(v.importFile){
  const {records,index,saved}=v.importFile;
  const record=records[index]||records[0];
  return top+'<section class="trip-file-preview"><div class="journey-section"><h3>预览行程文件</h3><div class="journey-control-group">'+
   button('hist-import-save','保存导入的行程','btn',saved)+button('hist-import-close','关闭文件预览')+'</div></div><p>'+records.length+' 条行程</p>'+
   (records.length>1?'<div class="trip-list">'+records.map((r,i)=>'<button type="button" class="trip-item" data-x="hist-preview-'+i+'" aria-pressed="'+(i===index)+'"><span>'+icon('history')+'</span><span><strong>'+recordTitle(r)+'</strong><small>'+E(cityPair(r))+'</small></span></button>').join('')+'</div>':'')+
   '<article class="trip-archived" aria-label="预览行程">'+journeyPair(record)+(cityPair(record)?'<p>'+E(cityPair(record))+'</p>':'')+
   (record.legs.length?journeyLegs(record.legs,false,null,record):'<p>尚未记录乘车或步行。</p>')+'</article>'+(v.message?'<p role="status">'+E(v.message)+'</p>':'')+'</section>';
 }
 const end='<p class="trip-privacy">仅保存在此浏览器。这里显示'+E(city)+'的记录。</p>';
 const r=v.tab==='journeys'&&data.journeys.find(it=>it.id===v.record);
 const verb=r?'删除':'清除';
 const confirm=v.confirm?'<div class="trip-confirm" role="group" aria-label="确认'+verb+'"><p>'+
  (r?'删除本条行程记录？':'清除这里的行程、起点和终点记录？跨城行程也会从另一端城市移除。')+'</p>'+
  button('hist-cancel','取消'+verb,'btn')+button('hist-confirm','确认'+verb,'btn')+'</div>':'';
 const manage=!r&&!confirm&&Object.keys(names).some(k=>data[k].length)?button('hist-clear','清除本城市历史','back'):'';
 let body='';
 if(r){
  const offline=v.demo!==undefined&&!!r.origin.demo!==v.demo;
  const edit=offline?'':button('hist-edit',r.complete?'编辑行程':'编辑并继续探索','btn primary',v.loading||!!v.resumeError);
  body='<div class="trip-heading">'+button('hist-list','返回历史行程','back')+'<small>'+stamp.format(r.time)+'</small></div><article class="journey-record trip-archived" aria-label="历史行程"><div class="journey-section trip-record-summary">'+journeyPair(r)+'<small>'+(r.complete?'已抵达':'未完成')+'</small></div>'+edit+(v.resumeError?'<p role="status">'+E(v.resumeError)+'</p>':'')+
   (r.legs.length?journeyLegs(r.legs,!offline,v.transfers,r):'<p>当时已选好起终点，尚未记录乘车或步行。</p>')+'</article>'+
   '<div class="journey-actions">'+(offline?'':button('hist-use','用这组起终点重新探索'))+journeyExportMenu('导出本条行程')+button('hist-delete','删除本条记录')+'</div>';
 }else if(v.tab==='journeys'){
  body=data.journeys.length?'<div class="trip-list">'+data.journeys.map(r=>'<button type="button" class="trip-item" data-x="hist-record-'+E(r.id)+'"><span>'+icon('history')+'</span><span><strong>'+recordTitle(r)+'</strong><small>'+E([cityPair(r),stamp.format(r.time),r.complete?'已抵达':'未完成',r.legs.length+' 段'].filter(Boolean).join(' · '))+'</small></span><b aria-hidden="true">›</b></button>').join('')+'</div>':'<p class="trip-empty">这里还没有行程。</p>';
 }else{
  const places=data[v.tab],n=names[v.tab];
  body=places.length?'<p class="trip-instruction">'+(v.hasJourney?'选择后将以此为新行程的':'选择一个地点，用作')+n+'。</p><div class="trip-list">'+places.map((p,i)=>'<button type="button" class="trip-item" data-x="hist-place-'+i+'" aria-label="用'+E(p.name)+'作'+n+'"><span>'+icon(v.tab)+'</span><span><strong>'+E(p.name)+'</strong><small>'+E(detail(p))+'</small></span><b aria-hidden="true">›</b></button>').join('')+'</div>':'<p class="trip-empty">还没有历史'+n+'。选过的地点会出现在这里。</p>';
 }
 const note=v.message?'<p role="status">'+E(v.message)+'</p>'+(!v.loading&&r&&v.partial?button('hist-retry-stops','重新载入历史路线','back'):''):'';
 return top+(!r&&v.cityField?'<label class="trip-city">城市'+v.cityField+'</label>':'')+'<div class="trip-tabs" role="group" aria-label="历史分类">'+tabs+'</div>'+body+(r?confirm+note+end:note+end+confirm+manage);
}
