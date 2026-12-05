import {lineNumber} from './model.mjs';

export const trailStyles={
 walk:{color:'#94501d',width:4,dashed:true},
 metro:{color:'#285bb3',width:6,dashed:false},
 bus:{color:'#087568',width:6,dashed:false}
};

const mode=l=>l.type==='walk'?'walk':l.mode==='metro'?'metro':'bus';
const walkLabel=l=>'步行 '+Math.round(l.distance)+' 米';
const heading=l=>l.end_stop?'往'+l.end_stop:'在'+l.to.name+'下车';
const row=(mode,text)=>({mode,text});
const onRow=(l,verb)=>row(mode(l),verb+' '+lineNumber(l.name)+' · '+heading(l));
const offRow=l=>row(mode(l),lineNumber(l.name)+' · 在'+l.to.name+'下车');
const samePoint=(a,b)=>a[0]===b[0]&&a[1]===b[1];
function walkRow(l){
 if(l.distanceBasis==='straight')return row('walk','距'+l.to.name+'直线 '+Math.round(l.distance)+' 米，已按半径确认到达');
 const name=p=>p.side&&l.from.name===l.to.name?p.name+'（'+p.side+'）':p.name;
 return row('walk','从'+name(l.from)+walkLabel(l)+'至'+name(l.to));
}
function transfer(previous,next,walk){
 const a=previous.to,b=next.from,same=samePoint(a.location,b.location);
 const connection=walk?.distance>0?walkRow(walk):
  row('walk',same&&a.name===b.name?'同站换乘，无需步行':'从'+a.name+'换乘至'+b.name);
 return {role:'transfer',location:a.location,...(same?{}:{alternate:b.location}),title:a.name+' · 换乘',
  rows:[offRow(previous),connection,onRow(next,'换乘')]};
}

// Only committed legs are supplied. The destination pin and possible next
// moves belong to other layers and must never become part of this trail.
export function trailGuide(legs){
 const paths=[],stops=[];
 let previous=null,walk=null;
 function alight(){
  if(previous)stops.push({role:'alight',location:previous.to.location,title:previous.to.name+' · 下车',
   rows:[offRow(previous),...(walk?.distance>0||walk?.distanceBasis==='straight'?[walkRow(walk)]:[])]});
 }
 for(const l of legs){
  if(l.type==='gap'){alight();previous=walk=null;continue}
  if(l.type==='walk'){
   walk=l;
   if(l.distanceBasis!=='straight'&&l.distance>0&&l.path?.length>=2)
    paths.push({mode:'walk',points:l.path,label:walkLabel(l),detail:'至'+l.to.name});
   continue;
  }
  if(l.type!=='ride')continue;
  if(l.path?.length>=2)
   paths.push({mode:mode(l),points:l.path,label:lineNumber(l.name),detail:heading(l)});
  if(previous)stops.push(transfer(previous,l,walk));
  else stops.push({role:'board',location:l.from.location,title:l.from.name+' · 上车',
   rows:[...(walk?.distance>0?[walkRow(walk)]:[]),onRow(l,'乘坐')]});
  previous=l;walk=null;
 }
 alight();
 return {paths,stops};
}
