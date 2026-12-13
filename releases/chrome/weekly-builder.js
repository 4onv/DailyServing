import { pairOptions, addPair } from './meal-pairs.js';
import {
  addDays,
  plansFor,
  itemKey,
  listingPrice,
  planSummary,
  checkSlot,
  campusVenue,
  savePlan,
  proposedMeal,
} from './menu-engine.js';
import { activeTerm, diningBudget } from './dining-calendar.js';
import { minuteOfDay } from './break-planner.js';
import { waterloo } from './waterloo.js';

export function weeklyDefaults(first, clock) {
  const start = first === clock.date && clock.minute > 750 ? addDays(first, 1) : first;
  return {
    start,
    first: '12:30',
    second: '18:00',
    reserve: 300,
    sameBuilding: false,
    weekdays: false,
    style: 'variety',
    limit: null,
  };
}

export function validateWeek(profile, options, clock) {
  const term = activeTerm(profile);
  if (
    !term ||
    !/^\d{4}-\d\d-\d\d$/.test(options.start) ||
    options.start < term.start ||
    options.start < clock.date ||
    options.start > term.end ||
    addDays(options.start, 0) !== options.start
  )
    throw Error('Choose a start date within the remaining term.');
  if (
    ![options.first, options.second].every((time) => /^([01]\d|2[0-3]):[0-5]\d$/.test(time))
  )
    throw Error('Choose lunch and dinner times.');
  if (minuteOfDay(options.first) >= minuteOfDay(options.second))
    throw Error('Dinner must follow lunch.');
  if (!Number.isSafeInteger(options.reserve) || options.reserve < 0)
    throw Error('Check the amount to keep aside each day.');
  if (options.limit !== null && (!Number.isSafeInteger(options.limit) || options.limit <= 0))
    throw Error('Enter a positive weekly cap or leave it blank.');
  if (!['variety', 'cheap', 'favourites'].includes(options.style))
    throw Error('Choose a priority.');
}

function dayContext(profile, date, days, available) {
  return {
    date,
    profile,
    allowance: days.find((d) => d.date === date)?.cents,
    plan: waterloo.plans.find((plan) => plan.id === profile.plan),
    items: available(date),
  };
}

export function pairKey(pair) {
  return JSON.stringify(pair.items.map(itemKey));
}

export function pairFingerprint(pair, plan) {
  return JSON.stringify([
    pairKey(pair),
    pair.items.map((i) => listingPrice(i, plan)),
    pair.left,
  ]);
}

function candidates(context, options, clock) {
  const { date, profile, allowance } = context;
  if (allowance == null) return { reason: 'Day off' };
  if (options.weekdays && [0, 6].includes(new Date(date + 'T12:00:00Z').getUTCDay()))
    return { reason: 'Weekend skipped' };
  if (plansFor(profile, date).length) return { reason: 'Already planned' };
  if (date === clock.date && minuteOfDay(options.first) < clock.minute)
    return { reason: 'Lunch time passed' };
  if (allowance <= options.reserve) return { reason: 'No room after reserve' };
  const result = pairOptions(context, options);
  if (result.choices.length) return result;
  if (!result.early || !result.late)
    return { reason: !result.early ? 'No priced lunch' : 'No priced dinner' };
  if (
    options.sameBuilding &&
    pairOptions(context, { ...options, sameBuilding: false }).choices.length
  )
    return { reason: 'Different buildings' };
  if (options.reserve && pairOptions(context, { ...options, reserve: 0 }).choices.length)
    return { reason: 'Reserve too high' };
  return { reason: 'No pair fits' };
}

function rankPairs(list, style, counts, previous) {
  const penalty = (pair) =>
    pair.items.reduce(
      (sum, item) => sum + (counts.get(item.name) || 0) + (previous.has(item.name) ? 3 : 0),
      0,
    );
  return [...list].sort((a, b) => {
    if (style === 'variety' && penalty(a) !== penalty(b)) return penalty(a) - penalty(b);
    if (style === 'favourites' && a.favourites !== b.favourites)
      return b.favourites - a.favourites;
    return (
      a.total - b.total ||
      b.favourites - a.favourites ||
      Number(b.together) - Number(a.together)
    );
  });
}

// Reserve the cheapest feasible future choices before spending extra for variety.
// With a cap, cover the greatest possible number of days, preferring earlier ties.
function fitDays(rows, limit) {
  let room = limit ?? Infinity;
  const eligible = rows.filter((row) => row.choices?.length && !row.skip);
  const byCost = [...eligible].sort(
    (a, b) =>
      Number(!!b.pin) - Number(!!a.pin) ||
      a.minimum - b.minimum ||
      a.date.localeCompare(b.date),
  );
  for (const day of byCost) {
    if (day.minimum > room) {
      day.reason = 'Weekly cap reached';
      continue;
    }
    day.included = true;
    room -= day.minimum;
  }
  return room;
}

export function previewWeek(profile, options, clock, available, edits = {}) {
  validateWeek(profile, options, clock);
  const days = diningBudget(profile, clock.date);
  const term = activeTerm(profile);
  const rows = [];
  for (let offset = 0; offset < 7; offset++) {
    const date = addDays(options.start, offset);
    if (date > term.end) break;
    const ctx = dayContext(profile, date, days, available);
    const result = candidates(ctx, options, clock);
    const row = {
      date,
      allowance: ctx.allowance,
      choices: result.choices || [],
      reason: result.reason,
    };
    if (row.choices.length) {
      row.skip = edits[date] === false;
      row.pin = row.choices.find((pair) => pairKey(pair) === edits[date]);
      row.minimum = row.pin?.total ?? Math.min(...row.choices.map((p) => p.total));
      if (row.skip) row.reason = 'Skipped by you';
    }
    rows.push(row);
  }
  let slack = fitDays(rows, options.limit);
  let previous = new Set();
  const counts = new Map();
  let total = 0,
    covered = 0;
  const plan = waterloo.plans.find((entry) => entry.id === profile.plan);
  for (const row of rows) {
    if (!row.included) continue;
    const pool = row.choices.filter((pair) => pair.total <= row.minimum + slack);
    const ranked = rankPairs(pool, options.style, counts, previous);
    const choice = row.pin || ranked[0];
    row.choice = choice;
    row.fingerprint = pairFingerprint(choice, plan);
    slack -= choice.total - row.minimum;
    total += choice.total;
    covered++;
    previous = new Set(choice.items.map((item) => item.name));
    for (const name of previous) counts.set(name, (counts.get(name) || 0) + 1);
  }
  return {
    rows,
    covered,
    total,
    distinct: counts.size,
    options: { ...options },
    edits: { ...edits },
    term: profile.term,
    plan: profile.plan,
    today: clock.date,
  };
}

function signature(week) {
  return JSON.stringify([
    week.term,
    week.plan,
    week.today,
    week.rows.map((row) => [row.date, row.allowance, row.fingerprint, row.reason]),
  ]);
}

export function saveWeek(profile, preview, clock, available, id) {
  if (!preview.covered) throw Error('Include at least one day.');
  const latest = previewWeek(profile, preview.options, clock, available, preview.edits);
  if (signature(latest) !== signature(preview))
    throw Error('The menu, time or budget changed. Preview the week again.');
  const days = diningBudget(profile, clock.date);
  let next = profile;
  const added = [];
  for (const row of latest.rows) {
    if (!row.choice) continue;
    const ids = [id(), id()];
    if (!ids.every(Boolean)) throw Error('Unable to save this week.');
    const ctx = dayContext(next, row.date, days, available);
    next = addPair(ctx, latest.options, row.choice, ids, clock.date);
    added.push(...plansFor(next, row.date).filter((meal) => ids.includes(meal.id)));
  }
  if (added.length !== 2 * latest.covered) throw Error('Could not prepare every meal.');
  return { profile: next, receipt: { term: profile.term, added } };
}

export function undoWeek(profile, receipt) {
  if (!receipt?.added?.length || profile.term !== receipt.term)
    throw Error('Reopen your schedule.');
  const added = new Map(receipt.added.map((r) => [r.id, JSON.stringify(r)]));
  const tray = profile.tray || [];
  const matches = tray.filter((row) => added.get(row.id) === JSON.stringify(row));
  if (matches.length !== added.size)
    throw Error('A meal was changed or logged. Review the remaining meals individually.');
  return { ...profile, tray: tray.filter((row) => !added.has(row.id)) };
}

export function auditPlans(profile, clock, available) {
  const term = activeTerm(profile);
  const days = diningBudget(profile, clock.date);
  const plan = waterloo.plans.find((p) => p.id === profile.plan);
  const dates = [
    ...new Set(
      (profile.tray || [])
        .filter((r) => r.term === term.id && r.date >= clock.date)
        .map((r) => r.date),
    ),
  ].sort();
  return dates.map((date) => {
    const rows = plansFor(profile, date);
    const listing = available(date);
    const allowance = days.find((d) => d.date === date)?.cents;
    const original = planSummary(rows, allowance);
    const issues = [];
    const checked = rows.map((row) => {
      const current = listing.find((item) => itemKey(item) === itemKey(row));
      const warning = checkSlot(row, profile, listing);
      const price = current ? listingPrice(current, plan) : null;
      const updated = price ?? (row.entered ? row.cents : null);
      const changed = !warning && price !== null && row.cents !== price;
      const flags = [];
      if (warning) flags.push(warning);
      else if (changed) flags.push('New price');
      else if (updated === null) flags.push('Price needed');
      if (row.date === clock.date && minuteOfDay(row.time) < clock.minute)
        flags.push('Time passed');
      if (rows.some((other) => other.id !== row.id && other.time === row.time))
        flags.push('Same time');
      return { row, flags, updated, changed };
    });
    const latest = planSummary(
      checked.map((entry) => ({ cents: entry.updated })),
      allowance,
    );
    if (allowance == null) issues.push('Day off');
    if (latest.remaining < 0) issues.push('Over budget');
    const attention = issues.length > 0 || checked.some((e) => e.flags.length);
    return { date, issues, attention, checked, allowance, original, latest };
  });
}

export function refreshEstimate(profile, entry, clock, available) {
  const { row } = entry;
  const checked = auditPlans(profile, clock, available)
    .flatMap((day) => day.checked)
    .find((check) => check.row.id === row.id);
  if (!checked?.changed || checked.updated !== entry.updated)
    throw Error('The estimate changed again. Reopen Plan check.');
  const item = available(row.date).find((i) => itemKey(i) === itemKey(row));
  const plan = waterloo.plans.find((p) => p.id === profile.plan);
  const updated = proposedMeal({ ...row, profile, plan, item, today: clock.date });
  return savePlan(
    profile,
    { ...row, cents: updated.cents, entered: false, posted: undefined },
    clock.date,
    row,
  );
}

export function mealLocation(item) {
  return campusVenue(item.venueId)?.name || item.venueId;
}
