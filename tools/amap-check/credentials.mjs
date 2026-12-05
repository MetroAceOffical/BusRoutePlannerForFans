export const storageKey='metroace.bus-atlas.amap.v1';
export function credentialOrigin(origin){
 try{
  const u=new URL(origin);
  if(['https://metroace.cn','https://www.metroace.cn'].includes(u.origin))return true;
  return ['http:','https:'].includes(u.protocol)&&['localhost','127.0.0.1','[::1]'].includes(u.hostname);
 }catch{return false}
}
const valid=x=>typeof x==='string'&&/^[0-9a-f]{32}$/i.test(x);
export const validPair=p=>!!p&&valid(p.key)&&valid(p.code);
// Origin-local only. Access can throw in private or storage-restricted profiles.
export function credentialStore(getStorage){
 function forget(){try{getStorage().removeItem(storageKey);return true}catch{return false}}
 function read(){
  try{const raw=getStorage().getItem(storageKey);if(raw==null)return null;
   const p=JSON.parse(raw);if(validPair(p))return {key:p.key,code:p.code};
  }catch{}
  forget();return null;
 }
 function save(p){if(!validPair(p))return false;try{getStorage().setItem(storageKey,JSON.stringify({key:p.key,code:p.code}));return true}catch{return false}}
 return {read,save,forget};
}
