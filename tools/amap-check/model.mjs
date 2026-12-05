export function point(p){
 if(!p)return null;
 const q=typeof p==='string'?p.split(','):p;
 const x=Number(q.lng??q.getLng?.()??q[0]), y=Number(q.lat??q.getLat?.()??q[1]);
 return Number.isFinite(x)&&Number.isFinite(y)?[x,y]:null;
}
export function coordinate(p){return point(p)?.map(n=>n.toFixed(5)).join(', ')||''}
export const positionKey=p=>point(p)?.join(',')||'';
export const cleanStation=n=>String(n||'').replace(/\s*[(（]公交(?:车)?站[）)]\s*$/u,'').trim();

// Split names for display only. Keep the full provider name for matching and search.
export function stationNameParts(value){
 const full=String(value||'').trim();
 let name='', depth=0, start=0, after=0;
 const subtitles=[];
 for(let i=0;i<full.length;i++){
  const char=full[i];
  if(char==='('||char==='（'){
   if(depth++===0)start=i;
  }else if((char===')'||char==='）')&&depth>0&&--depth===0){
   const subtitle=full.slice(start+1,i).trim();
   if(!subtitle)continue;
   name+=full.slice(after,start);
   subtitles.push(subtitle);
   after=i+1;
  }
 }
 name=(name+full.slice(after)).trim();
 return name?{name,subtitle:subtitles.join(' · ')}:{name:full,subtitle:''};
}
export function samePlatform(a,b){
 if(!a||!b)return false;
 const x=positionKey(a.location),y=positionKey(b.location);
 if(x&&y&&x!==y)return false;
 if(a.id&&b.id)return a.id===b.id;
 return !!x&&x===y&&cleanStation(a.name)===cleanStation(b.name);
}
export function lineNumber(name){
 const s=String(name||'公交线路').trim();if(!/[)）]$/.test(s))return s;
 let depth=0;
 for(let i=s.length-1;i>=0;i--){
  if(s[i]===')'||s[i]==='）')depth++;
  else if((s[i]==='('||s[i]==='（')&&--depth===0)return /--|→|—/.test(s.slice(i))?s.slice(0,i).trim()||s:s;
 }
 return s;
}
export function layout(n,width){
 const capacity=Math.max(1,Math.floor(width/48)), rows=Math.ceil(n/capacity),cols=rows?Math.ceil(n/rows):1;
 return {cols,rows,cells:Array.from({length:n},(_,i)=>{
  const row=Math.floor(i/cols),index=i%cols,reverse=row%2===1;
  return {row:row+1,col:reverse?cols-index:index+1,link:i===n-1?'':index===cols-1?(reverse?'turnL':'turnR'):(reverse?'left':'right')};
 })};
}
export async function pageItems(fetchPage,current=()=>true,size=25){
 const all=[],seen=new Set();
 for(let n=1;current();n++){
  const page=(await fetchPage(n))||[];if(!current())return [];
  let added=0;
  for(const item of page){const pos=positionKey(item.location),key=JSON.stringify(item.id?[item.id,pos]:[item.name,pos,item.start_stop,item.end_stop]);
   if(!seen.has(key)){seen.add(key);all.push(item);added++}}
  if(page.length<size||!added)break;
 }
 return all;
}
export const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[c]);
