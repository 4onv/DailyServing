import recipes from './recipe-data.js';
import { foodSearch } from './food-search.js';
import { matchesFoodPreferences, parseMoney } from './planner.js';
import { waterloo, venueService, isItemOffered, mealFundDebit } from './waterloo.js';
import { venueBuildingCodes, campusBuildings } from './campus-data.js';
import { addMeal } from './meal-history.js';

const recipeRoot = waterloo.sources.menu + '/';
export function recipeFor(item) {
  if (!item?.source?.startsWith(recipeRoot)) return null;
  const id = item.source.slice(recipeRoot.length);
  return Object.hasOwn(recipes, id) ? recipes[id] : null;
}

export function addDays(day, count) {
  const d = new Date(day + 'T12:00:00Z');
  d.setUTCDate(d.getUTCDate() + count);
  return d.toISOString().slice(0, 10);
}

export function dayStrip(first, last, selected) {
  const start = [first, addDays(selected, -2), addDays(last, -6)].sort()[1];
  return Array.from({ length: 7 }, (_, i) => addDays(start, i)).filter(
    (day) => day >= first && day <= last,
  );
}

export function servingClock(date, time, now) {
  if (time === 'any') return null;
  if (time === 'now') return date === now.date ? now : null;
  if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(time)) return null;
  const [hour, minute] = time.split(':').map(Number);
  return { date, minute: hour * 60 + minute };
}

export const campusVenue = (id) => waterloo.venues.find((loc) => loc.id === id);
export const itemKey = (item) => JSON.stringify([item.venueId, item.station || '', item.name]);
export const listingPrice = (item, plan) =>
  item.price == null ? null : mealFundDebit(plan, Math.round(item.price * 100));
export const labels = [
  'vegan',
  'vegetarian',
  'halal',
  'made without dairy',
  'made without gluten',
];
export function matchesLabels(item, requested) {
  return requested.every(
    (label) =>
      item.tags?.includes(label) || (label === 'vegetarian' && item.tags?.includes('vegan')),
  );
}

export function browseMenu(items, filters, profile, plan) {
  const search = foodSearch(filters.query || '');
  const ceiling = filters.limit ? parseMoney(filters.limit) : Infinity;
  const nameSearch = foodSearch(filters.query || '');
  const saved = new Set((profile.favourites || []).map(itemKey));
  return items
    .filter((item) => {
      if (!matchesFoodPreferences(item, profile)) return false;
      if (!matchesLabels(item, filters.labels || [])) return false;
      if (filters.venue && item.venueId !== filters.venue) return false;
      if (filters.saved && !saved.has(itemKey(item))) return false;
      if (filters.dated && !item.date) return false;
      if (filters.priced || filters.limit) {
        const cents = listingPrice(item, plan);
        if (cents === null || ceiling === null || cents > ceiling) return false;
      }
      const venue = campusVenue(item.venueId);
      const code = venueBuildingCodes[item.venueId];
      const recipe = recipeFor(item);
      return search(
        item.name,
        item.station,
        venue?.name,
        venue?.location,
        code,
        campusBuildings[code]?.name,
        recipe?.ingredients,
        ...(item.tags || []),
      );
    })
    .sort((a, b) => {
      const rank = (item) =>
        Number(
          nameSearch(
            item.name,
            item.station,
            campusVenue(item.venueId)?.name,
            venueBuildingCodes[item.venueId],
          ),
        );
      return rank(b) - rank(a);
    });
}

// Group by the actual location and counter. A dish at two outlets has two different hours.
export function groupMenu(items) {
  const groups = new Map();
  for (const item of items) {
    if (!groups.has(item.venueId))
      groups.set(item.venueId, {
        venue: campusVenue(item.venueId),
        count: 0,
        stations: new Map(),
      });
    const group = groups.get(item.venueId);
    const station = item.station || (item.date ? 'Daily menu' : 'Value Picks');
    if (!group.stations.has(station)) group.stations.set(station, []);
    group.stations.get(station).push(item);
    group.count++;
  }
  return [...groups.values()].sort(
    (a, b) => b.count - a.count || a.venue.name.localeCompare(b.venue.name),
  );
}

export function nextListings(item, first, last, lookup) {
  const rows = [];
  const key = itemKey(item);
  for (let date = first; date <= last && rows.length < 5; date = addDays(date, 1)) {
    if (lookup(date).some((other) => itemKey(other) === key && isItemOffered(other, date)))
      rows.push(date);
  }
  return rows;
}

export function toggleFavourite(profile, item) {
  const old = profile.favourites || [];
  const filtered = old.filter((row) => itemKey(row) !== itemKey(item));
  if (filtered.length !== old.length) return { ...profile, favourites: filtered };
  if (old.length >= 100)
    throw Error('You can save up to 100 dishes. Remove a favourite first.');
  const { name, station, venueId } = item;
  return { ...profile, favourites: [...old, { name, station, venueId }] };
}

export function plansFor(profile, date) {
  return (profile.tray || [])
    .filter((row) => row.term === profile.term && row.date === date)
    .sort((a, b) => a.time.localeCompare(b.time));
}

export function planSummary(rows, allowance) {
  const total = rows.reduce((n, row) => n + (row.cents ?? 0), 0);
  const missing = rows.filter((row) => row.cents == null).length;
  return { total, missing, remaining: allowance == null ? null : allowance - total };
}

export function checkSlot(row, profile, available) {
  const item = available.find((i) => itemKey(i) === itemKey(row));
  if (!item || !isItemOffered(item, row.date)) return 'Listing changed';
  if (!matchesFoodPreferences(item, profile)) return 'Preferences changed';
  if (!isItemOffered(item, row.date, servingClock(row.date, row.time)))
    return 'Outside opening hours';
  return '';
}

export function proposedMeal({ item, profile, date, time, id, posted, plan, today }) {
  const term = waterloo.terms.find((t) => t.id === profile.term);
  if (
    !term ||
    date < today ||
    date < term.start ||
    date > term.end ||
    plan.id !== profile.plan
  )
    throw Error('Choose a date in your active term.');
  if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(time)) throw Error('Choose a valid meal time.');
  const at = servingClock(date, time);
  if (!isItemOffered(item, date, at))
    throw Error('Choose a time within the dining hours shown above.');
  if (!matchesFoodPreferences(item, profile))
    throw Error('This dish no longer matches your food preferences.');
  let cents = listingPrice(item, plan);
  if (cents === null && posted) {
    const price = parseMoney(posted);
    if (!price) throw Error('Check the posted price or leave it blank.');
    cents = mealFundDebit(plan, price);
  }
  return {
    id,
    date,
    time,
    term: term.id,
    name: item.name,
    venueId: item.venueId,
    station: item.station || '',
    cents,
    posted: item.price == null ? posted : undefined,
    entered: item.price == null && cents !== null,
  };
}

export function savePlan(profile, row, today, previous = null) {
  if (profile.term !== row.term || row.date < today)
    throw Error('Reopen your plan to see the current dates.');
  const tray = (profile.tray || []).filter((other) => other.date >= today);
  if (previous) verifyPlan(tray, previous);
  const rest = tray.filter((other) => other.id !== previous?.id);
  if (rest.some((other) => other.id === row.id)) throw Error('Meal already saved.');
  const day = rest.filter((other) => other.date === row.date);
  if (day.length >= 12) throw Error('This day already has 12 planned items.');
  if (day.some((other) => other.time === row.time && itemKey(other) === itemKey(row)))
    throw Error('This dish is already planned for that time.');
  return { ...profile, tray: [...rest, row] };
}

function verifyPlan(tray, row) {
  if (!tray.some((r) => r.id === row.id && JSON.stringify(row) === JSON.stringify(r)))
    throw Error('This planned meal changed. Reopen your day to review it.');
}

export function dropPlan(profile, row) {
  verifyPlan(profile.tray || [], row);
  return { ...profile, tray: profile.tray.filter((r) => r.id !== row.id) };
}

// Remove the plan and write the receipt in the same profile transaction.
export function finishPlan(profile, row, { id, cents, payment }, today) {
  if (row.date !== today || row.term !== profile.term)
    throw Error('Only today’s meals can be recorded here.');
  if (!Number.isSafeInteger(cents) || cents <= 0) throw Error('Enter the amount paid.');
  if (!['watcard', 'other', 'included'].includes(payment)) throw Error('Choose how you paid.');
  const remaining = dropPlan(profile, row);
  return addMeal(
    remaining,
    {
      id,
      name: row.name,
      location: campusVenue(row.venueId)?.name || '',
      date: today,
      cents,
      payment: payment === 'other' ? 'other' : 'watcard',
      deduct: payment === 'watcard',
    },
    today,
  );
}

export function suggestTime(item, date, now) {
  const choices = [720, 1080, 510, 900, 600, 1140];
  const current = date === now.date ? now.minute : 0;
  const open = (minute) => isItemOffered(item, date, { date, minute });
  const available = choices.filter((n) => n >= current && open(n));
  let at = available[0];
  if (at == null && open(current)) at = current;
  if (at == null) {
    for (let n = 0; n < 1440; n += 5)
      if (open(n)) {
        at = n;
        break;
      }
  }
  return at == null
    ? ''
    : String(Math.floor(at / 60)).padStart(2, '0') + ':' + String(at % 60).padStart(2, '0');
}

export function scheduleFor(item, date) {
  return venueService(item.venueId, date).hours;
}
