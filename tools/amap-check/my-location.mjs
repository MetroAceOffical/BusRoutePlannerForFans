import {point} from './model.mjs';
import {runQuery} from './query.mjs';
import {findCity} from './city-picker.mjs';
const word=v=>typeof v==='string'?v.trim():'';
export function addressCity(a={}){
 const province=word(a.province);
 const single=/^(北京|上海|天津|重庆)(市)?$|^(香港|澳门)(特别行政区)?$/.test(province);
 const district=word(a.district),city=word(a.city)||((single&&province)||(findCity(district,province)?.city));
 if(!city)throw Error('未能识别所在城市，请手动选择省市。');
 return {province,city};
}
function timeout(task,ms,message){
 let id;return Promise.race([task,new Promise((_,reject)=>{id=setTimeout(()=>reject(Error(message)),ms)})]).finally(()=>clearTimeout(id));
}
export async function locateDevice(A,geo,isCurrent=()=>true){
 if(!geo)throw Error('此浏览器不支持定位，请手动选择城市。');
 const raw=await timeout(new Promise((resolve,reject)=>geo.getCurrentPosition(resolve,e=>reject(Error(({1:'未获定位权限，请在浏览器的网站设置中允许定位。',2:'设备暂时无法定位，请检查系统定位服务。',3:'定位超时，请重试。'})[e.code]||'定位失败，请重试。')),{enableHighAccuracy:true,timeout:12000,maximumAge:30000})),15000,'等待定位超时，请检查浏览器权限后重试。');
 if(!isCurrent())return null;
 const {longitude,latitude,accuracy}=raw.coords;
 if(!Number.isFinite(longitude)||!Number.isFinite(latitude))throw Error('设备未返回有效位置。');
 const cv=await runQuery(cb=>A.convertFrom([longitude,latitude],'gps',cb));
 if(!isCurrent())return null;
 const location=point(cv?.locations?.[0]);if(!location)throw Error('无法将设备位置转换为地图坐标。');
 const result=await cityAt(A,location,isCurrent);
 return result?{...result,location,accuracy}:null;
}
export async function cityAt(A,location,isCurrent=()=>true){
 await loadGeocoder(A);
 if(!isCurrent())return null;
 const result=await runQuery(cb=>new A.Geocoder({extensions:'base'}).getAddress([...location],cb));
 return isCurrent()?addressCity(result?.regeocode?.addressComponent):null;
}
function loadGeocoder(A){
 return timeout(new Promise(ok=>A.plugin('AMap.Geocoder',ok)),10000,'城市查询插件加载超时。');
}
export async function citiesAt(A,positions){
 await loadGeocoder(A);
 const coords=positions.map(p=>new A.LngLat(...p));
 const result=await runQuery(cb=>new A.Geocoder({batch:true,extensions:'base'}).getAddress(coords,cb));
 if(!Array.isArray(result?.regeocodes))throw Error('未能识别周边城市。');
 return result.regeocodes.map(row=>{
  try{return addressCity(row.addressComponent).city}catch{return ''}
 });
}

// Only a user drag arms the lookup. Wait for inertia to settle, then ignore
// replies superseded by another drag, a manual action or a camera change.
export function followDrag(map,{lookup,token,apply,failed=()=>{},delay=450}){
 let generation=0,timer,before;
 map.on('dragstart',()=>{
  generation++;clearTimeout(timer);
  before=[map.getZoom?.(),point(map.getCenter())];
 });
 map.on('dragend',()=>{
  const revision=++generation,scope=token();
  if(scope==null)return;
  function settled(){
   const p=point(map.getCenter());
   clearTimeout(timer);
   timer=setTimeout(async()=>{
    const current=()=>revision===generation&&scope===token();
    if(!p||!current())return;
    const still=()=>String(point(map.getCenter()))===String(p);
    if(!still()){settled();return}
    try{
     const result=await lookup(p,current);
     if(result&&current()&&still())apply(result,before);
    }catch{if(current()&&still())failed()}
   },delay);
  }
  settled();
 });
}
