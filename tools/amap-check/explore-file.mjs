import {snapshotJourney} from './explore-history.mjs';
import {isPoint} from './explore-geometry.mjs';

const format='metroace-journeys';
export const MAX_JOURNEY_FILE_BYTES=8_000_000;
const maxJourneys=300;
const badFile=()=>new Error('无法读取此行程文件。请使用公交漫游地图导出的 JSON 文件。');
const tooLarge=()=>new Error('行程文件过大，请分批导出或导入。');
const isOptionalPoint=p=>p===undefined||isPoint(p);
function checkSize(text){
 if(text.length>MAX_JOURNEY_FILE_BYTES||new TextEncoder().encode(text).byteLength>MAX_JOURNEY_FILE_BYTES)throw tooLarge();
}

function fileRecord(row){
 const saved=snapshotJourney(row);
 if(!saved||row.radiusMode!==undefined&&!['walk','straight'].includes(row.radiusMode))throw badFile();
 // A legacy trip with incomplete connections can still be replayed. The
 // resume flow verifies continuity before it can add or change any legs.
 for(const leg of row.legs){
  if(!isOptionalPoint(leg.from.location)||!isOptionalPoint(leg.to.location)||
     leg.path!==undefined&&(!Array.isArray(leg.path)||!leg.path.every(isPoint))||
     leg.stopLocations!==undefined&&(!Array.isArray(leg.stopLocations)||!leg.stopLocations.every(p=>p===null||isPoint(p))))throw badFile();
 }
 return saved;
}
function fileRows(rows){
 if(!Array.isArray(rows)||!rows.length)throw badFile();
 if(rows.length>maxJourneys)throw tooLarge();
 return rows.map(fileRecord);
}
export function encodeJourneyFile(records){
 const raw=JSON.stringify({format,version:1,journeys:fileRows(records)});
 checkSize(raw);
 return raw;
}
export function decodeJourneyFile(text){
 if(typeof text!=='string')throw badFile();
 checkSize(text);
 let parsed;
 try{parsed=JSON.parse(text.replace(/^\uFEFF/,''))}catch{throw badFile()}
 if(parsed?.format!==format||parsed.version!==1)throw badFile();
 return fileRows(parsed.journeys);
}
