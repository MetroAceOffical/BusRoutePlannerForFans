const clamp=(n,min,max)=>Math.max(min,Math.min(max,n));
export function splitSize(kind,extent,offset){
 if(!Number.isFinite(extent)||extent<=0)return 32;
 const [min,max]=kind==='bar'?[5,40]:kind==='row'?[16,66]:[20,62];
 return clamp((kind==='bar'?offset:extent-offset)*100/extent,min,max);
}
export function initSplitLayout(doc,onResize){
 const $=id=>doc.getElementById(id),root=doc.documentElement,page=$('mapPage'),workspace=$('splitWorkspace'),bar=$('toolbarGrip'),pane=$('panelGrip');
 const mapCard=$('searchToolbar').parentElement;
 const mobile=matchMedia('(max-width:690px) and (min-height:501px), (max-width:539px)');
 const values={col:32,row:32,bar:null};let dragging=null,frame=0;
 const redraw=()=>{if(!frame)frame=requestAnimationFrame(()=>{frame=0;onResize()})};
 function axis(handle){return handle===bar?'bar':mobile.matches?'row':'col'}
 function paint(){
  root.classList.toggle('split-stacked',mobile.matches);
  for(const handle of [bar,pane]){
   const k=axis(handle),isBar=k==='bar',vertical=k==='col',size=values[k];
   handle.setAttribute('aria-orientation',vertical?'vertical':'horizontal');
   handle.setAttribute('aria-valuemin',isBar?'5':vertical?'20':'16');handle.setAttribute('aria-valuemax',isBar?'40':vertical?'62':'66');
   const natural=100*($('searchToolbar').offsetHeight||0)/(mapCard.clientHeight||1);
   const actual=Math.round(size??Math.min(40,Math.max(5,natural)));
   handle.setAttribute('aria-valuenow',String(actual));handle.setAttribute('aria-valuetext',(isBar?'搜索区':'详情区')+' '+actual+'%');
   if(isBar&&size===null)page.style.removeProperty('--search-share');
   else page.style.setProperty(isBar?'--search-share':'--detail-share',size+'%');
  }
 }
 function assign(handle,offset){
  const k=axis(handle),r=(k==='bar'?mapCard:workspace).getBoundingClientRect();
  values[k]=splitSize(k,k==='col'?r.width:r.height,offset-(k==='col'?r.left:r.top));paint();
 }
 for(const handle of [bar,pane]){
  handle.addEventListener('pointerdown',e=>{if(e.button!==0||dragging!==null)return;e.preventDefault();dragging=e.pointerId;handle.setPointerCapture(e.pointerId);handle.focus();root.classList.add('dragging-split')});
  handle.addEventListener('pointermove',e=>{if(e.pointerId===dragging&&handle.hasPointerCapture(e.pointerId))assign(handle,axis(handle)==='col'?e.clientX:e.clientY)});
  const stop=e=>{if(e.pointerId!==dragging)return;dragging=null;root.classList.remove('dragging-split');redraw()};
  handle.addEventListener('lostpointercapture',stop);handle.addEventListener('pointercancel',stop);
  handle.addEventListener('dblclick',()=>{const k=axis(handle);values[k]=k==='bar'?null:32;paint()});
  handle.addEventListener('keydown',e=>{
   const k=axis(handle),vertical=k==='col',minus=vertical?'ArrowLeft':'ArrowUp',plus=vertical?'ArrowRight':'ArrowDown';
   if(![minus,plus,'Home','End'].includes(e.key))return;e.preventDefault();
   const min=Number(handle.getAttribute('aria-valuemin')),max=Number(handle.getAttribute('aria-valuemax')),v=Number(handle.getAttribute('aria-valuenow'));
   values[k]=e.key==='Home'?min:e.key==='End'?max:clamp(v+(e.key===plus?1:-1)*(k==='bar'?1:-1)*(e.shiftKey?10:4),min,max);paint();
  });
 }
 mobile.addEventListener('change',paint);paint();
 new ResizeObserver(()=>{if(root.classList.contains('atlas-fullscreen')){paint();redraw()}}).observe($('mapStage'));
}
