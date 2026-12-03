// Waterloo's public menu page has one food-location section per residence.
// Parse only known, public fields. Never insert source HTML into the app.
export const menuUrl = 'https://uwaterloo.ca/food-services/daily-menu';
const official = 'https://uwaterloo.ca';
export const hoursUrl = official + '/food-services/locations-and-hours';
export const examsUrl = official + '/important-dates/undergraduate/2026-2027/final-examinations-end';

export function plain(value) {
  return value.replace(/<[^>]*>/g, ' ').replace(/&(?:amp|quot|apos|nbsp|#0*39|#8217|#x27);/gi, token => {
    if (token === '&amp;') return '&';
    if (token === '&quot;') return '"';
    if (token === '&nbsp;') return ' ';
    return "'";
  }).replace(/\s+/g, ' ').trim();
}

export function parseDailyMenu(html, date) {
  const input = html.match(/<input\b[^>]*\bname="date"[^>]*>/i)?.[0];
  if (!input || !input.includes('value="' + date + '"')) {
    throw new Error('Waterloo did not return the requested menu date.');
  }
  const items = [];
  const venues = { "Mudie's": 'mudies', 'REVelation': 'revelation', 'The Market': 'themarket' };
  for (const article of html.matchAll(/<article\b[^>]*card__teaser-food-daily-menu[^>]*>([\s\S]*?)<\/article>/g)) {
    const hall = plain(article[1].match(/<h2[^>]*>([\s\S]*?)<\/h2>/)?.[1] || '').split(' - ')[0];
    const venueId = venues[hall];
    if (!venueId) continue;
    let station = '';
    for (const part of article[1].split(/(?=<h3\b|<div class="food_item">)/)) {
      if (part.startsWith('<h3')) {
        station = plain(part.match(/<h3[^>]*>([\s\S]*?)<\/h3>/)?.[1] || '');
        continue;
      }
      if (!part.startsWith('<div class="food_item">')) continue;
      const link = part.match(/<a\b[^>]*class="food_link"[^>]*href="([^"]*)"[^>]*>([\s\S]*?)<\/a>/);
      if (!link) continue;
      const name = plain(link[2]);
      // "Build your own" counters sometimes link to Google Drive instead of a recipe.
      const source = link[1].startsWith('/food-services/daily-menu/') ? official + link[1] : menuUrl + '?date=' + date;
      const tags = [...new Set([...part.matchAll(/<title>([^<]+)<\/title>/g)].map(m => plain(m[1]).toLowerCase()))]
        .filter(tag => ['vegan','vegetarian','halal','made without gluten','made without dairy'].includes(tag));
      const slug = (station + '-' + name).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
      items.push({id:venueId + '-' + slug, name, venueId, station, tags, source,
        price:null, priceType:'unpublished', date, spice:/\b(spicy|hot pepper|jalapeño)\b/i.test(name) ? 'spicy' : 'unknown'});
    }
  }
  return items;
}

export async function fetchDailyMenu(date, options = {}) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) throw new Error('Use a calendar date.');
  const getter = options.fetch || globalThis.fetchWaterlooPage || globalThis.fetch;
  const response = await getter(menuUrl + '?date=' + date, {signal:options.signal});
  if (!response.ok) throw new Error('Waterloo menu is unavailable.');
  return parseDailyMenu(await response.text(), date);
}

const weekdays = ['Sunday','Monday','Tuesday','Wednesday','Thursday','Friday','Saturday'];
const months = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];

function weekdaysInLabel(label) {
  if (label.includes(' - ')) {
    const [first,last] = label.split(' - ').map(day => weekdays.indexOf(day));
    if (first < 0 || last < 0) return [];
    return weekdays.map((_,day) => day).filter(day => (day-first+7)%7 <= (last-first+7)%7);
  }
  return label.split(/,\s*/).map(day => weekdays.indexOf(day)).filter(day => day >= 0);
}

function exceptionRange(label, checked) {
  const parts = label.split(/\s+-\s+/).map(s => s.match(/^([A-Za-z]+)\s+(\d{1,2})$/));
  if (parts.some(p => !p || !months.includes(p[1].slice(0,3)))) return null;
  const year = Number(checked.slice(0,4));
  const dateString = (y,p) => String(y) + '-' + String(months.indexOf(p[1].slice(0,3))+1).padStart(2,'0') + '-' + p[2].padStart(2,'0');
  const near = [year-1,year,year+1].map(y => dateString(y,parts[0])).sort((a,b) =>
    Math.abs(Date.parse(a)-Date.parse(checked)) - Math.abs(Date.parse(b)-Date.parse(checked)))[0];
  let end = dateString(Number(near.slice(0,4)), parts.at(-1));
  if (end < near) end = dateString(Number(near.slice(0,4))+1,parts.at(-1));
  return [near,end];
}

export function parseVenues(html, checked) {
  const venues = [];
  for (const card of html.matchAll(/<article\b[^>]*card__teaser-food-location[^>]*>([\s\S]*?)<\/article>/g)) {
    const section = card[1];
    const path = section.match(/<a href="(\/food-services\/locations-and-hours\/[^"#]+)" class="card__link">/)?.[1];
    const head = section.match(/<h2 class="food_header_title">([\s\S]*?)<span[^>]*>([\s\S]*?)<\/span>/);
    if (!head || !path || path.endsWith('/admin')) continue;
    const id = path.split('/').pop();
    const [regular,overrides=''] = section.split('<div class="food__exceptions">');
    const pairs = /<div class="food__hours-title">([^<]+):<\/div>\s*<div class="food__hours-time">([^<]+)<\/div>/g;
    const week = Array(7).fill('Check venue');
    for (const [,label,hours] of regular.matchAll(pairs)) {
      for (const day of weekdaysInLabel(plain(label))) week[day]=plain(hours);
    }
    const exceptions = [];
    for (const [,label,hours] of overrides.matchAll(pairs)) {
      const range = exceptionRange(plain(label),checked);
      if (range) exceptions.push([...range,plain(hours)]);
    }
    venues.push({id, name:plain(head[1]).replace(' - Residence Dining Hall',''), location:plain(head[2]),
      url:official + path, week, exceptions, checked});
  }
  if (!venues.some(v => v.id === 'mudies') || !venues.some(v => v.id === 'themarket')) {
    throw new Error('Waterloo hours could not be verified.');
  }
  return venues;
}

export function parseTermEnds(html) {
  const ends = {};
  for (const [,term,stamp] of html.matchAll(/<div class="important-dates__term">([^<]+)<\/div>\s*<div class="important-dates__date"><span[^>]*>([^<]+)<\/span>/g)) {
    const p = plain(stamp).match(/^\w+, (\w+) (\d{1,2}), (\d{4})$/);
    const month = p && months.indexOf(p[1].slice(0,3));
    if (p && month >= 0) ends[plain(term)] = p[3] + '-' + String(month+1).padStart(2,'0') + '-' + p[2].padStart(2,'0');
  }
  if (!Object.keys(ends).length) throw new Error('Waterloo exam dates could not be verified.');
  return ends;
}
