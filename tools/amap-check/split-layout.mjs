const clamp=(n,min,max)=>Math.max(min,Math.min(max,n));
export function splitSize(kind,extent,offset){
 if(!Number.isFinite(extent)||extent<=0)return 32;
 const [min,max]=kind==='row'?[16,66]:[20,62];
 return clamp((extent-offset)*100/extent,min,max);
}
export function initSplitLayout(doc,onResize){
 const $=id=>doc.getElementById(id),root=doc.documentElement,page=$('mapPage'),workspace=$('splitWorkspace'),pane=$('panelGrip');
 const mobile=matchMedia('(max-width:690px) and (min-height:501px), (max-width:539px)');
 const values={col:32,row:32};let dragging=null,frame=0;
 const redraw=()=>{if(!frame)frame=requestAnimationFrame(()=>{frame=0;onResize()})};
 const axis=()=>mobile.matches?'row':'col';
 function paint(){
  root.classList.toggle('split-stacked',mobile.matches);
  const k=axis(),vertical=k==='col',size=values[k],actual=Math.round(size);
  pane.setAttribute('aria-orientation',vertical?'vertical':'horizontal');
  pane.setAttribute('aria-valuemin',vertical?'20':'16');pane.setAttribute('aria-valuemax',vertical?'62':'66');
  pane.setAttribute('aria-valuenow',String(actual));pane.setAttribute('aria-valuetext','详情区 '+actual+'%');
  page.style.setProperty('--detail-share',size+'%');
 }
 function assign(e){
  const k=axis(),r=workspace.getBoundingClientRect();
  values[k]=k==='col'?splitSize(k,r.width,e.clientX-r.left):splitSize(k,r.height,e.clientY-r.top);paint();
 }
 pane.addEventListener('pointerdown',e=>{if(e.button!==0||dragging!==null)return;e.preventDefault();dragging=e.pointerId;pane.setPointerCapture(e.pointerId);pane.focus();root.classList.add('dragging-split')});
 pane.addEventListener('pointermove',e=>{if(e.pointerId===dragging&&pane.hasPointerCapture(e.pointerId))assign(e)});
 const stop=e=>{if(e.pointerId!==dragging)return;dragging=null;root.classList.remove('dragging-split');redraw()};
 pane.addEventListener('lostpointercapture',stop);pane.addEventListener('pointercancel',stop);
 pane.addEventListener('dblclick',()=>{values[axis()]=32;paint()});
 pane.addEventListener('keydown',e=>{
  const k=axis(),vertical=k==='col',increase=vertical?'ArrowLeft':'ArrowUp',decrease=vertical?'ArrowRight':'ArrowDown';
  if(![increase,decrease,'Home','End'].includes(e.key))return;e.preventDefault();
  const min=Number(pane.getAttribute('aria-valuemin')),max=Number(pane.getAttribute('aria-valuemax')),v=Number(pane.getAttribute('aria-valuenow'));
  values[k]=e.key==='Home'?min:e.key==='End'?max:clamp(v+(e.key===increase?1:-1)*(e.shiftKey?10:4),min,max);paint();
 });
 mobile.addEventListener('change',paint);paint();
 new ResizeObserver(()=>{if(root.classList.contains('atlas-fullscreen')){paint();redraw()}}).observe($('mapStage'));
}
