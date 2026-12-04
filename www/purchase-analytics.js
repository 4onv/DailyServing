import { waterloo } from './waterloo.js';
import { venueBuildingCodes } from './campus-data.js';

const key = text => String(text || '').normalize('NFKD').replace(/\p{M}/gu,'').toLowerCase()
  .replace(/['’]/g,'').replace(/[^\p{L}\p{N}]+/gu,' ').trim();
const nameOf = venue => venue.name.replace(/\s+- closed for .+$/i,'');
const aliases = {
  mudies:['v1 dining','v1 cafeteria','village 1 cafeteria'], revelation:['rev dining','rev cafeteria'],
  themarket:['cmh market','cmh dining','cmh cafeteria','market at uwp'], brubakers:['brubakers','brubaker'],
  'south-side-marketplace':['southside marketplace'], 'tim-hortons-slc':['tim hortons','tim horton','timhortons','tims'],
  'starbucks-stc':['sbux'], 'la-cafe':['la cafe'], 'teriyaki-exp-slc':['teriyaki exp']
};
const outletNames = waterloo.venues.flatMap(v => {
  const title = nameOf(v);
  return [title,...(aliases[v.id] || [])].map(alias=>({alias:key(alias),title}));
});

export function purchaseOutlet(terminal) {
  const raw = String(terminal || '').trim();
  const pos = /^(?:\d+\s*:\s*)?pos[-\s]+fs[-\s]+/i;
  const campusFood = pos.test(raw);
  const label = raw.replace(pos,'').replace(/^\d+\s*:\s*/,'').trim();
  const cleaned = campusFood ? label.replace(/[-\s]+\d+\s*$/,'').replace(/-/g,' ').trim() : label;
  const tokens = ' ' + key(cleaned) + ' ';
  const names = [...new Set(outletNames.filter(({alias}) => tokens.includes(' '+alias+' ')).map(v=>v.title))];
  if (names.length === 1) {
    const title = names[0];
    const locations = waterloo.venues.filter(v => nameOf(v) === title);
    const branch = locations.find(v => tokens.includes(' '+key(venueBuildingCodes[v.id])+' '));
    return {name:locations.length > 1 && branch ? title+' · '+venueBuildingCodes[branch.id] : title, dining:true};
  }
  return {name:cleaned || raw, dining:campusFood && !!cleaned};
}

export function spendingPeriod(today, range, termId) {
  const end = new Date(today+'T12:00:00Z');
  const iso = d => d.toISOString().slice(0,10);
  if (range !== 'term') {
    const days = Number(range) === 30 ? 30 : 7;
    const start = new Date(end);
    start.setUTCDate(start.getUTCDate()-days+1);
    return {start:iso(start),end:today,days};
  }
  // Waterloo's four-month terms include move-in and the days after the last exam.
  const term = waterloo.terms.find(t=>t.id===termId);
  const anchor = term ? new Date(term.start+'T12:00:00Z') : end;
  const firstMonth = Math.floor(anchor.getUTCMonth()/4)*4;
  const start = new Date(Date.UTC(anchor.getUTCFullYear(),firstMonth,1,12));
  const last = new Date(Math.min(end.getTime(),Date.UTC(anchor.getUTCFullYear(),firstMonth+4,0,12)));
  return {start:iso(start),end:iso(last),days:Math.max(0,Math.round((last-start)/86400000)+1),label:term?.name || 'This term'};
}

export const hasDish = entry => !!entry.name && !(entry.id?.startsWith('watcard-import:') && entry.name === 'WatCard purchase');

export function diningRankings(entries) {
  const restaurants = new Map(), dishes = new Map();
  function count(group,name,cents) {
    const id = key(name);
    if (!id) return;
    const record = group.get(id) || {name,count:0,cents:0};
    record.count++;
    record.cents+=cents;
    group.set(id,record);
  }
  let diningCents=0, diningCount=0;
  for (const entry of entries) {
    const outlet=purchaseOutlet(entry.location);
    if (!(entry.dining ?? (entry.payment!=='card' || outlet.dining || hasDish(entry)))) continue;
    diningCents+=entry.cents; diningCount++;
    if (outlet.name) count(restaurants,outlet.name,entry.cents);
    if (hasDish(entry)) count(dishes,entry.name,entry.cents);
  }
  const byCount=(a,b)=>b.count-a.count || b.cents-a.cents || a.name.localeCompare(b.name);
  const venues=[...restaurants.values()].sort(byCount);
  return {venues,dishes:[...dishes.values()].sort(byCount),diningCents,diningCount,
    highest:[...venues].sort((a,b)=>b.cents-a.cents || byCount(a,b))[0]};
}
