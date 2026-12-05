import {lineNumber,point} from './model.mjs';

const normalize = value => String(value ?? '').normalize('NFKC').trim().replace(/\s+/g, ' ');
const opposite = new Map([
  ['上行','下行'], ['下行','上行'], ['内环','外环'], ['外环','内环'],
  ['顺时针','逆时针'], ['逆时针','顺时针'], ['0','1'], ['1','0']
]);

function describe(line) {
  const raw = normalize(line.name);
  const withoutTerminals = lineNumber(raw);
  const suffix = raw.slice(withoutTerminals.length).trim();
  const [fromName,toName] = suffix.slice(1,-1).split(/--|→|—/);
  const direction = withoutTerminals.match(/\s*(?:\((上行|下行|内环|外环|顺时针|逆时针)\)|(上行|下行|内环|外环|顺时针|逆时针))$/);
  const name = direction ? withoutTerminals.slice(0,direction.index).trim() || withoutTerminals : withoutTerminals;
  const flag = direction?.[1] || direction?.[2] || normalize(line.direction);
  return {
    line, name, identity: raw && name, flag,
    company: normalize(line.company || line.operator),
    from: normalize(line.start_stop || fromName || line.via_stops?.[0]?.name),
    to: normalize(line.end_stop || toName || line.via_stops?.at(-1)?.name)
  };
}

function closePlatforms(a,b) {
  const p=point(a?.location), q=point(b?.location);
  if (!p || !q) return false;
  const rad=Math.PI/180, dx=(p[0]-q[0])*Math.cos((p[1]+q[1])*rad/2);
  return Math.hypot(dx,p[1]-q[1])*111320 <= 700;
}

function reverseItinerary(a,b) {
  const av=a.line.via_stops, bv=b.line.via_stops;
  if (!Array.isArray(av) || !Array.isArray(bv) || Math.min(av.length,bv.length)<5) return false;
  const an=av.map(s=>normalize(s?.name)), bn=bv.map(s=>normalize(s?.name)).reverse();
  // A terminal inside the other journey can indicate a short turn. Different
  // terminal labels need a shared place name or nearby returned coordinates.
  function sameEnd(x,y,s,t,atStart) {
    if (x===y) return true;
    const samePlace=Math.min(x.length,y.length)>=2 && (x.startsWith(y)||y.startsWith(x));
    const inside=(names,n)=>names.some((v,i)=>v===n && i>0 && i<names.length-1 &&
      !(samePlace && i===(atStart?1:names.length-2)));
    if (inside(an,y) || inside(bn,x)) return false;
    return samePlace || closePlatforms(s,t);
  }
  if (!sameEnd(a.from,b.to,av[0],bv.at(-1),true) || !sameEnd(a.to,b.from,av.at(-1),bv[0],false)) return false;
  function uniquePositions(names) {
    const positions=new Map();
    names.forEach((n,i)=>{if(n)positions.set(n,positions.has(n)?-1:i)});
    return positions;
  }
  const as=uniquePositions(an),bs=uniquePositions(bn),sequence=[];
  for (const [n,i] of as) if(i>=0 && bs.get(n)>=0) sequence.push(bs.get(n));
  // Longest common subsequence of distinct names in opposing trip orders.
  const tails=[];
  for (const n of sequence) {
    let lo=0,hi=tails.length;
    while(lo<hi){const mid=(lo+hi)>>>1;if(tails[mid]<n)lo=mid+1;else hi=mid}
    tails[lo]=n;
  }
  return tails.length>=5 && tails.length>=.75*Math.max(as.size,bs.size);
}

// Provider records sometimes credit a transit group on one trip and a named
// branch on the other. Accept this spelling variation only with evidence from
// both the terminal pair and the actual reversed station lists.
function operatorLabel(company) {
  return company.replace(/[()（）\s]/g,'').replace(/公共交通/g,'公交').replace(/控股(?=集团)/g,'')
    .replace(/(?:有限责任公司|股份有限公司|有限公司)$/,'');
}
function sameOperatorFamily(a,b) {
  const x=operatorLabel(a),y=operatorLabel(b);
  if(x===y)return true;
  const [parent,branch]=x.length<y.length?[x,y]:[y,x];
  return parent.length>=4 && parent.endsWith('集团') && branch.startsWith(parent) && branch.endsWith('分公司');
}
function match(a,b) {
  if (!a.identity || a.identity !== b.identity) return false;
  if (a.company && b.company && a.company !== b.company &&
    !(sameOperatorFamily(a.company,b.company) && a.from===b.to && a.to===b.from && reverseItinerary(a,b))) return false;
  if (a.line === b.line || (a.line.id != null && String(a.line.id) === String(b.line.id))) return false;
  const pairedFlags = opposite.has(a.flag) && opposite.get(a.flag) === b.flag;
  if (a.flag && a.flag === b.flag && opposite.has(a.flag)) return false;
  if (a.from && a.to && b.from && b.to) {
    if (a.from === a.to || b.from === b.to) return a.from === a.to && b.from === b.to && (pairedFlags || reverseItinerary(a,b));
    return a.from === b.to && a.to === b.from || reverseItinerary(a,b);
  }
  // Even explicit up/down labels cannot override known contradictory terminals.
  return pairedFlags && !(a.from && b.to && a.from !== b.to || a.to && b.from && a.to !== b.from);
}

export function relatedDirection(base, candidate) {
  return !!base && !!candidate && match(describe(base),describe(candidate));
}

function keyFor(members) {
  const pair=x=>JSON.stringify([x.from,x.to].sort());
  const known = members.filter(x=>x.from && x.to).sort((a,b)=>pair(a).localeCompare(pair(b)))[0] || members[0];
  const company = members.find(x=>x.company)?.company || '';
  const flags = opposite.has(known.flag) ? [known.flag,opposite.get(known.flag)].sort() : [];
  const terminals = known.from && known.to && !(known.from === known.to && flags.length);
  const service = terminals ? ['ends', ...[known.from,known.to].sort()] :
    flags.length ? ['direction', ...flags] : ['id',known.line.id ?? ''];
  return encodeURIComponent(JSON.stringify([known.name,company,service]));
}

// Input comes from one city search. Two records must prove they are opposite
// directions of the same named service. Keep ambiguous records independent.
export function groupRoutes(lines) {
  const rows = [], byName = new Map(), seen = new Set();
  for (const line of lines) {
    if (!line) continue;
    const id = line.id == null ? line : String(line.id);
    if (seen.has(id)) continue;
    seen.add(id);
    const row = describe(line);
    rows.push(row);
    if (!byName.has(row.name)) byName.set(row.name,[]);
    byName.get(row.name).push(row);
  }
  const peers = new Map();
  for (const row of rows) {
    const options = byName.get(row.name).filter(other=>match(row,other));
    const sameCompany = options.filter(other=>row.company && row.company === other.company);
    const best = sameCompany.length ? sameCompany : options;
    if (best.length === 1) peers.set(row,best[0]);
  }
  const claimed = new Set(), keys = new Map(), groups = [];
  for (const row of rows) {
    if (claimed.has(row)) continue;
    const peer = peers.get(row);
    const members = peer && peers.get(peer) === row ? [row,peer] : [row];
    members.forEach(x=>claimed.add(x));
    const key = keyFor(members);
    keys.set(key,(keys.get(key) || 0)+1);
    groups.push({key, name:row.name, directions:members.map(x=>x.line)});
  }
  // Two unpaired same-way records can share a name, operator and termini.
  groups.forEach((g,i)=>{
    if (keys.get(g.key)>1) g.key += '/' + encodeURIComponent(g.directions[0].id ?? i);
  });
  return groups;
}

export function groupLineHits(hits) {
  const groups = groupRoutes(hits.filter(h=>h.kind === 'line').map(h=>h.item));
  const first = new Map(groups.map(g=>[g.directions[0],g.directions]));
  return hits.flatMap(h=>{
    if (h.kind !== 'line') return [h];
    if (!first.has(h.item)) return [];
    const directions = first.get(h.item);
    first.delete(h.item);
    return [{...h,directions}];
  });
}
