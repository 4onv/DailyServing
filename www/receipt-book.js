import { addDays, listingPrice } from './menu-engine.js';
import { hasDish, spendingPeriod } from './purchase-analytics.js';
import { isDining } from './meal-insights.js';
import { matchesFoodPreferences } from './planner.js';

export const payments = {
  watcard: 'Meal funds',
  card: 'WatCard · fund unspecified',
  other: 'Other payment',
};

const key = (s) =>
  String(s ?? '')
    .normalize('NFKC')
    .trim()
    .toLowerCase()
    .replace(/\s+/g, ' ');
const venue = (row) => row.location?.trim() || 'Unknown location';

function groupBy(rows, identify) {
  const groups = new Map();
  for (const row of rows) {
    const id = identify(row);
    if (!groups.has(id)) groups.set(id, []);
    groups.get(id).push(row);
  }
  return [...groups.values()];
}

function inPeriod(profile, start, end, payment) {
  return (profile.entries || []).filter(
    (row) =>
      row.date >= start &&
      row.date <= end &&
      (!payment || payment === (row.payment || 'watcard')) &&
      isDining(row) &&
      Number.isSafeInteger(row.cents) &&
      row.cents >= 0,
  );
}

function total(rows) {
  return rows.reduce((sum, row) => sum + row.cents, 0);
}

function byRecent(a, b) {
  return (
    b.date.localeCompare(a.date) || String(b.time || '').localeCompare(String(a.time || ''))
  );
}

export function describePrices(rows) {
  if (!rows.length) return null;
  const values = rows.map((row) => row.cents).sort((a, b) => a - b);
  const lo = Math.floor((values.length - 1) / 2);
  const hi = Math.ceil((values.length - 1) / 2);
  const median = Math.round((values[lo] + values[hi]) / 2);
  return {
    count: rows.length,
    total: total(rows),
    median,
    min: values[0],
    max: values.at(-1),
  };
}

function dishRecord(receipts) {
  const rows = receipts.sort(byRecent);
  const last = rows[0];
  const counters = groupBy(rows, (r) => key(venue(r)))
    .map((list) => ({
      name: venue(list[0]),
      latest: list[0].cents,
      date: list[0].date,
      ...describePrices(list),
    }))
    .sort((a, b) => a.median - b.median || b.count - a.count);
  const previous = rows.find(
    (row) => row.date < last.date && key(venue(row)) === key(venue(last)),
  );
  return {
    name: last.name.trim(),
    payment: last.payment || 'watcard',
    rows,
    counters,
    ...describePrices(rows),
    last,
    previous,
    difference: previous ? last.cents - previous.cents : null,
  };
}

export function receiptBook(
  profile,
  today,
  { range = 'term', payment = '', query = '', order = 'recent' } = {},
) {
  const period = spendingPeriod(today, range, profile.term);
  const all = inPeriod(profile, period.start, period.end, payment);
  const named = all.filter((row) => hasDish(row) && key(row.name));
  const words = key(query).split(' ');
  const dishes = groupBy(named, (r) => JSON.stringify([key(r.name), r.payment || 'watcard']))
    .map(dishRecord)
    .filter((dish) =>
      words.every(
        (word) =>
          key(dish.name).includes(word) ||
          dish.counters.some((counter) => key(counter.name).includes(word)),
      ),
    );
  dishes.sort((a, b) => {
    if (order === 'often') return b.count - a.count || b.total - a.total;
    if (order === 'spent') return b.total - a.total || b.count - a.count;
    if (order === 'spread') return b.max - b.min - (a.max - a.min) || b.count - a.count;
    return byRecent(a.last, b.last);
  });
  return { period, dishes, unnamed: all.length - named.length, named: named.length };
}

export function onMenu(dish, items, profile, plan) {
  return items
    .filter(
      (item) => key(item.name) === key(dish.name) && matchesFoodPreferences(item, profile),
    )
    .map((item) => ({ item, estimate: listingPrice(item, plan) }))
    .sort((a, b) => (a.estimate ?? Infinity) - (b.estimate ?? Infinity));
}

function breakdown(rows, identify, label) {
  return groupBy(rows, identify)
    .map((list) => ({
      name: label(list[0]),
      count: list.length,
      total: total(list),
      days: new Set(list.map((row) => row.date)).size,
    }))
    .sort((a, b) => b.total - a.total || b.count - a.count);
}

export function spendingWindow(profile, end, length, payment) {
  if (![7, 30].includes(length)) throw Error('Choose 7 or 30 days.');
  const start = addDays(end, 1 - length);
  const rows = inPeriod(profile, start, end, payment);
  const days = Array.from({ length }, (_, index) => {
    const date = addDays(start, index);
    const day = rows.filter((row) => row.date === date);
    return { date, count: day.length, total: total(day) };
  });
  const recorded = days.filter((day) => day.count > 0);
  const amount = total(rows);
  const outlets = breakdown(rows, (r) => key(venue(r)), venue);
  const named = rows.filter(hasDish);
  const dishes = breakdown(
    named,
    (r) => key(r.name),
    (r) => r.name,
  );
  const weekday = (date) => new Date(date + 'T12:00:00Z').getUTCDay();
  const weekdays = Array.from({ length: 7 }, (_, i) => {
    const logged = recorded.filter((day) => weekday(day.date) === (i + 1) % 7);
    const sum = logged.reduce((n, day) => n + day.total, 0);
    return {
      name: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'][i],
      count: logged.length,
      mean: logged.length ? Math.round(sum / logged.length) : null,
    };
  });
  return {
    start,
    end,
    days,
    recorded: recorded.length,
    count: rows.length,
    amount,
    average: recorded.length ? Math.round(amount / recorded.length) : null,
    outlets,
    dishes,
    weekdays,
    unnamed: rows.length - named.length,
  };
}

export function compareWindows(profile, today, length, payment) {
  const current = spendingWindow(profile, today, length, payment);
  const previous = spendingWindow(profile, addDays(current.start, -1), length, payment);
  const comparable = current.recorded && previous.recorded;
  return {
    current,
    previous,
    difference: comparable ? current.amount - previous.amount : null,
    dailyChange: comparable ? current.average - previous.average : null,
  };
}
