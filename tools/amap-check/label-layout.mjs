// All coordinates are CSS pixels relative to the map viewport. A segment's fifth
// value is the clearance around its centreline, including half its stroke width.
export function segmentTouchesBox([x1,y1,x2,y2,pad=0],{x,y,width,height}){
 let enter=0,exit=1;
 for(const [start,delta,min,max] of [[x1,x2-x1,x-pad,x+width+pad],[y1,y2-y1,y-pad,y+height+pad]]){
  if(!delta){if(start<min||start>max)return false;continue}
  const a=(min-start)/delta,b=(max-start)/delta;
  enter=Math.max(enter,Math.min(a,b));exit=Math.min(exit,Math.max(a,b));
  if(enter>exit)return false;
 }
 return true;
}

function overlaps(a,b){
 return a.x<=b.x+b.width&&a.x+a.width>=b.x&&a.y<=b.y+b.height&&a.y+a.height>=b.y;
}

// Only inspect obstacles in nearby cells. Clip the grid to the viewport so a
// segment with two distant offscreen endpoints cannot allocate offscreen cells.
export function layoutLabels({width,height,segments=[],markers=[],labels=[]}){
 const placed=new Map();
 if(!labels.length||width<=0||height<=0)return placed;
 const cell=64,cols=Math.ceil(width/cell),rows=Math.ceil(height/cell),grid=[];
 function visit(box,fn){
  const left=Math.max(0,Math.floor(box.x/cell)),right=Math.min(cols-1,Math.floor((box.x+box.width)/cell));
  const top=Math.max(0,Math.floor(box.y/cell)),bottom=Math.min(rows-1,Math.floor((box.y+box.height)/cell));
  for(let j=top;j<=bottom;j++)for(let i=left;i<=right;i++)if(fn(j*cols+i))return true;
  return false;
 }
 function insert(item,box){visit(box,k=>{(grid[k]??=[]).push(item)})}
 for(const seg of segments){
  const [a,b,c,d,p=0]=seg;
  insert(seg,{x:Math.min(a,c)-p,y:Math.min(b,d)-p,width:Math.abs(c-a)+2*p,height:Math.abs(d-b)+2*p});
 }
 for(const {x,y,radius:r} of markers){
  const box={x:x-r,y:y-r,width:2*r,height:2*r};insert(box,box);
 }
 for(const item of [...labels].sort((a,b)=>a.priority-b.priority)){
  const {x,y,width:w,height:h,gap:g}=item;
  if(x<0||x>width||y<0||y>height)continue;
  // Prefer adjacent placements; diagonal alternatives leave the horizontal
  // and vertical route strokes passing through a station unobstructed.
  const middle=x-w/2,above=y-g-h,below=y+g,left=x-g-w,right=x+g,half=y-h/2;
  for(const [px,py] of [[right,half],[left,half],[middle,above],[middle,below],[right,above],[left,above],[right,below],[left,below]]){
   const box={x:px,y:py,width:w,height:h};
   if(px<1||py<1||px+w>width-1||py+h>height-1)continue;
   if(visit(box,k=>grid[k]?.some(o=>Array.isArray(o)?segmentTouchesBox(o,box):overlaps(o,box))))continue;
   placed.set(item.id,box);
   const padded={x:px-2,y:py-2,width:w+4,height:h+4};insert(padded,padded);break;
  }
 }
 return placed;
}
