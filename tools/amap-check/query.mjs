const knownErrors=new Set(('INVALID_USER_KEY INVALID_USER_SCODE INVALID_USER_DOMAIN USERKEY_PLAT_NOMATCH INSUFFICIENT_PRIVILEGES SERVICE_NOT_AVAILABLE USER_DAILY_QUERY_OVER_LIMIT ACCESS_TOO_FREQUENT IP_QUERY_OVER_LIMIT DAILY_QUERY_OVER_LIMIT QPS_HAS_EXCEEDED_THE_LIMIT CUQPS_HAS_EXCEEDED_THE_LIMIT CQPS_HAS_EXCEEDED_THE_LIMIT INVALID_PARAMS SERVICE_NOT_EXIST').split(' '));
export function sdkUrl(key){
  const u=new URL('https://webapi.amap.com/maps');
  u.search=new URLSearchParams({v:'2.0',key,plugin:'AMap.StationSearch,AMap.LineSearch,AMap.PlaceSearch',callback:'metroAceMapReady'});
  return u.href;
}
export function runQuery(start){
  return new Promise((resolve,reject)=>{
    const timer=setTimeout(()=>reject(new Error('查询超时')),15000);
    try{start((status,data)=>{
      clearTimeout(timer);
      if(status==='complete')return resolve(data);
      if(status==='no_data')return resolve(null);
      const info=typeof data==='string'?data:data?.info;
      reject(new Error(knownErrors.has(info)?info:'查询失败'));
    })}catch{clearTimeout(timer);reject(new Error('查询失败'))}
  });
}
export function stationLines(station){
  const seen=new Set();
  return (Array.isArray(station?.buslines)?station.buslines:[]).filter(l=>{
    if(!l?.id || seen.has(l.id))return false;
    seen.add(l.id);return true;
  });
}
export function timeLabel(value){
  if(typeof value!=='string'&&typeof value!=='number')return '暂无';
  const text=String(value).trim();
  if(/^24:?00$/.test(text))return '24:00';
  const m=/^([01]?\d|2[0-3]):?([0-5]\d)$/.exec(text);
  return m?m[1].padStart(2,'0')+':'+m[2]:'暂无';
}
