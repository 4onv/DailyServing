import snapshot from './waterloo-snapshot.js';
import {examsUrl, hoursUrl, menuUrl, parseTermEnds, parseVenues} from './waterloo-feed.js';
export {fetchDailyMenu} from './waterloo-feed.js';

const uw = 'https://uwaterloo.ca';
const valuePicks = uw + '/food-services/blog/affordable-meal-deals-value-picks';
const planPage = uw + '/food-services/traditional-residence-meal-plans';
const suitePlansPage = uw + '/food-services/suite-style-residence-meal-plans';

// Waterloo's 2026–27 terms split the food portion equally between meal funds and overhead.
const tiers = [
  {tier:'A', funds:2190, total:4600},
  {tier:'B', funds:1900, total:4020},
  {tier:'C', funds:1610, total:3440},
  {tier:'D', funds:1265, total:2750},
  {tier:'E', funds:1000, total:2220}
];
const plans = [
  ...tiers.slice(0,3).map(t => ({...t, id:t.tier, family:'traditional', name:'Traditional '+t.tier, source:planPage})),
  ...tiers.map(t => ({...t, id:'advantage-'+t.tier, family:'advantage', name:'Advantage '+t.tier, source:suitePlansPage}))
].map(p => ({...p, overhead:p.funds, flex:100, fee:120, reduction:0.5}));

// Input is the eligible posted food price before HST, in cents. Receipts already
// show the final debit and should be recorded directly.
export function mealFundDebit(plan, priceCents) {
  if (!Number.isSafeInteger(priceCents) || priceCents < 0) return null;
  return Math.round(priceCents * (1 - plan.reduction));
}

// Dining horizon runs from classes beginning through the last scheduled final.
// Reading weeks are not holidays. A venue may operate on a university holiday.
const terms = [
  {id:'fall-2026', name:'Fall 2026', start:'2026-09-09', end:'2026-12-22', holidays:['2026-10-12']},
  {id:'winter-2027', name:'Winter 2027', start:'2027-01-11', end:'2027-04-29', holidays:['2027-02-15','2027-03-26']},
  {id:'spring-2027', name:'Spring 2027', start:'2027-05-10', end:'2027-08-20', holidays:['2027-05-24','2027-07-01','2027-07-02','2027-08-02']}
];

// Each row is a specific item/location pair drawn from the Fall 2026 list.
// Taste is an inference about the named preparation, not a dietary certification.
const offers = [
  ['Breakfast Bagel',6.99,['ceit-cafe','ev3rgreen-cafe','la-cafe','mls-diner'],'likely-mild',[]],
  ['Tomato Grilled Cheese',7.99,['themarket','mudies'],'likely-mild',[]],
  ['Small Veggie Bowl',7.99,['south-side-marketplace'],'unknown',['vegetable-forward'],'The Whet Noodle'],
  ['Samosa Chaat',6.99,['masala'],'unknown',[]],
  ['Small Fattoush Salad with 1 Falafel',6.99,['south-side-marketplace','shawarma-hub-slc'],'unknown',['vegetable-forward'],'Shawarma Hub'],
  ['Dill Slaw Fries',7.99,['chef-and-the-farmer'],'unknown',[]]
];
const items = offers.flatMap(([name,price,venueIds,spice,tags,station]) => venueIds.map(venueId => ({
  id:venueId + '-' + name.toLowerCase().replace(/[^a-z0-9]+/g,'-'),
  name, price, venueId, station:station || '', spice, tags, priceType:'published',
  source:valuePicks, validFrom:'2026-09-25', validThrough:'2026-12-22'
})));

const dailySnapshot = Object.fromEntries(Object.entries(snapshot.daily).map(([date,ids]) => [
  date, ids.map(id => ({...snapshot.dishes[id], date}))
]));

export const waterloo = {
  id:'waterloo', name:'University of Waterloo', currency:'CAD', zone:'America/Toronto',
  verified:'2026-12-03', plans, terms, venues:snapshot.venues, items, dailySnapshot,
  sources:{
    plans:planPage, suitePlans:suitePlansPage, offCampusPlans:uw+'/food-services/campus-meal-plans',
    planTerms:uw+'/food-services/meal-plan-terms-and-conditions',
    menu:menuUrl, prices:valuePicks, hours:hoursUrl, exams:examsUrl,
    starts:uw + '/important-dates/undergraduate/2026-2027/classes-begin',
    holidays:uw + '/secretariat/sites/default/files/uploads/documents/2025-06-16-sgrc-open-v3-june-16-2025_part3_1.pdf#page=36'
  }
};

function listedHours(venue,date) {
  if (!venue || !/^\d{4}-\d{2}-\d{2}$/.test(date)) return 'Check venue';
  for (const [start,end,hours] of venue.exceptions) {
    if (date >= start && date <= end) {
      // A yearless reversed range like "Dec 24 - Dec 3" is ambiguous.
      if (start.slice(0,4) !== end.slice(0,4) && start.slice(5,7) === end.slice(5,7)) return 'Check venue';
      return hours;
    }
  }
  if (Math.abs(Date.parse(date)-Date.parse(venue.checked)) > 28*86400000) return 'Check venue';
  return venue.week[new Date(date+'T12:00:00Z').getUTCDay()];
}

function minuteOfDay(stamp) {
  const match = stamp.trim().match(/^(1[0-2]|[1-9]):([0-5]\d)\s*([ap])m$/i);
  return match ? (Number(match[1])%12 + (match[3].toLowerCase() === 'p' ? 12 : 0))*60 + Number(match[2]) : NaN;
}

function hourRange(hours) {
  const [start,end] = (hours || '').split(/\s*[-–]\s*/).map(minuteOfDay);
  if (start === end) return null; // Brubakers posts midnight-to-midnight when individual counter hours vary.
  const close = end === 0 ? 1440 : end;
  return start < close ? [start,close] : null;
}

function timeLabel(minutes) {
  const hour = Math.floor(minutes/60)%24;
  return (hour%12 || 12) + ':' + String(minutes%60).padStart(2,'0') + (hour < 12 ? ' am' : ' pm');
}

export function venueService(venue,date,clock) {
  if (typeof venue === 'string') venue = waterloo.venues.find(v => v.id === venue);
  const hours = listedHours(venue,date);
  const isToday = date === clock?.date;
  const closed = {state:'closed',hours:'Closed',label:isToday ? 'Closed today' : 'Closed'};
  if (hours === 'Closed') return closed;
  const range = hourRange(hours);
  if (!range) return {state:'unknown',hours:'Hours unconfirmed',label:'Hours unconfirmed'};
  const [start,end] = range;
  const pause = hourRange(venue.dailyBreak);
  const intervals = pause ? [[start,Math.min(end,pause[0])],[Math.max(start,pause[1]),end]].filter(([a,b]) => a < b) : [range];
  if (!intervals.length) return closed;
  const schedule = intervals.map(([a,b]) => timeLabel(a) + ' – ' + timeLabel(b)).join(', ');
  if (!isToday) return {state:'scheduled',hours:schedule,label:schedule};
  for (const [open,close] of intervals) {
    if (clock.minute < open) return {state:'later',hours:schedule,label:'Opens at ' + timeLabel(open)};
    if (clock.minute < close) return {state:'open',hours:schedule,label:'Open until ' + timeLabel(close)};
  }
  return {state:'ended',hours:schedule,label:'Closed for today'};
}

export function hoursOn(venue,date) {
  return venueService(venue,date).hours;
}

export function venueOpenOn(venue,date) {
  return venueService(venue,date).state === 'scheduled';
}

export function isItemOffered(item,date,clock) {
  if (item.date && item.date !== date) return false;
  if (item.validFrom && date < item.validFrom) return false;
  if (item.validThrough && date > item.validThrough) return false;
  const {state} = venueService(item.venueId,date,clock);
  return state === 'open' || state === 'scheduled';
}

// Restore a same-day cache immediately. Read the two public schedules in
// parallel; a failed request never replaces a verified schedule with empties.
export async function refreshWaterlooSchedule(date, options = {}) {
  const getter = options.fetch || globalThis.fetchWaterlooPage || globalThis.fetch;
  const storage = options.storage || globalThis.localStorage;
  async function readPage(key,url,parse) {
    const cacheKey = 'dailyserving-waterloo-' + key + (key === 'hours' ? '-v2' : '-v1');
    let cached;
    try {cached=JSON.parse(storage?.getItem(cacheKey));} catch { /* optional offline cache */ }
    if (cached?.date === date && typeof cached?.value === 'object' && cached.value) return cached.value;
    try {
      const response = await getter(url,{signal:options.signal});
      if (!response.ok) throw new Error('Waterloo schedule unavailable.');
      const value = parse(await response.text());
      try {storage?.setItem(cacheKey,JSON.stringify({date,value}));} catch { /* storage disabled/full */ }
      return value;
    } catch { return cached?.value || null; }
  }
  const [venues,ends] = await Promise.all([
    readPage('hours',hoursUrl,html => parseVenues(html,date)),
    readPage('finals',examsUrl,parseTermEnds)
  ]);
  if (Array.isArray(venues) && venues.every(v => v?.id && Array.isArray(v.week) && Array.isArray(v.exceptions))) {
    waterloo.venues=venues;
  }
  if (ends && typeof ends === 'object') {
    for (const term of waterloo.terms) {
      const end=ends[term.name];
      if (/^\d{4}-\d{2}-\d{2}$/.test(end) && end>=term.start) term.end=end;
    }
  }
  return {venues:waterloo.venues, terms:waterloo.terms};
}
