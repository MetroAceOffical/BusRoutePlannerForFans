import {esc,lineNumber} from './model.mjs';

export function platformChoice(p,index,distanceLabel){
 const seen=new Set(),pairs=[];
 for(const line of p.buslines||[]){
  if(!line.name?.trim())continue;
  const name=lineNumber(line.name);
  const direction=line.boardable===false?'终到本站'+(line.start_stop?'（由'+line.start_stop+'开来）':''):
   line.end_stop?'往 '+line.end_stop:'方向未知';
  const key=JSON.stringify([name,direction]);if(seen.has(key))continue;seen.add(key);
  pairs.push('<span class="platform-service"><b>'+esc(name)+'</b> <span>'+esc(direction)+'</span></span>');
 }
 return '<button type="button" class="rowbtn journey-platform" data-x="station-'+index+'">'+
  '<span class="keynum">'+String(index+1).padStart(2,'0')+'</span><span class="platform-title">'+esc(p.name)+' <small>'+(p.mode==='metro'?'地铁站':'公交站')+'</small></span>'+
  '<small>直线 '+esc(distanceLabel)+'</small><span class="platform-services">'+(pairs.join('')||esc(p.directionLabel||'暂无线路信息'))+'</span></button>';
}
