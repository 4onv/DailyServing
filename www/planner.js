// Money is stored in integer cents. A campus date is independent of the device's timezone.
export const money = cents => new Intl.NumberFormat('en-CA',{style:'currency',currency:'CAD'}).format(cents / 100);
export function campusDate(now = new Date()) {
  const parts = new Intl.DateTimeFormat('en-CA',{timeZone:'America/Toronto',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(now);
  const field = type => parts.find(p=>p.type===type).value;
  return [field('year'),field('month'),field('day')].join('-');
}
export function dateLabel(date,options={month:'short',day:'numeric'}) {
  return new Intl.DateTimeFormat('en-CA',{...options,timeZone:'UTC'}).format(new Date(date+'T12:00:00Z'));
}
export function diningDays(term,today,preferences) {
  if (!term) return [];
  const dates=[];
  const start = today > term.start ? today : term.start;
  const cursor=new Date(start+'T12:00:00Z');
  for (let d=start; d<=term.end; cursor.setUTCDate(cursor.getUTCDate()+1),d=cursor.toISOString().slice(0,10)) {
    const weekend=[0,6].includes(cursor.getUTCDay());
    if (!(preferences.weekends && weekend) && !(preferences.holidays && term.holidays.includes(d))) dates.push(d);
  }
  return dates;
}
export function allocate(balance,days,spent=0) {
  if (!days.length) return [];
  const total=balance+spent;
  const first=Math.min(balance,Math.max(0,Math.ceil(total/days.length)-spent));
  const remaining=balance-first;
  const later=days.length-1;
  return days.map((date,i)=>({date,cents:i===0?first:Math.floor(remaining/later)+(i<=remaining%later?1:0)}));
}
export function parseMoney(value) {
  const text=String(value).trim();
  if (!/^\d{1,7}(\.\d{1,2})?$/.test(text)) return null;
  return Math.round(Number(text)*100);
}
