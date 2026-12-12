import { campusBuildings, venueBuildingCodes } from './campus-data.js';
import { distanceMetres } from './campus-nearby.js';
import { matchesFoodPreferences } from './planner.js';
import { isItemOffered, waterloo } from './waterloo.js';
import {
  addDays,
  itemKey,
  listingPrice,
  planSummary,
  plansFor,
  proposedMeal,
  savePlan,
} from './menu-engine.js';

export const paces = { relaxed: 60, regular: 75, brisk: 90 };
export const buildingCodes = Object.keys(campusBuildings).sort();
export const maxBreaks = 8;

export function minuteOfDay(time) {
  if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(time)) throw Error('Choose both class times.');
  return Number(time.slice(0, 2)) * 60 + Number(time.slice(3));
}

export function clockText(minute) {
  const two = (n) => String(n).padStart(2, '0');
  return two(Math.floor(minute / 60)) + ':' + two(minute % 60);
}

export function initialBreak(date, clock) {
  const earliest = date === clock.date ? Math.ceil(clock.minute / 5) * 5 : 0;
  const start = Math.max(750, Math.min(earliest, 1438));
  return {
    from: 'MC',
    to: 'DC',
    start: clockText(start),
    end: clockText(Math.min(start + 35, 1439)),
    pace: 'regular',
    queue: 5,
    eat: 10,
    buffer: 5,
    reserve: 0,
  };
}

export function validateBreak(options) {
  if (
    !options ||
    !buildingCodes.includes(options.from) ||
    !buildingCodes.includes(options.to)
  )
    throw Error('Select a campus building for both classes.');
  const start = minuteOfDay(options.start);
  const end = minuteOfDay(options.end);
  if (end <= start) throw Error('The next class must start later on the same day.');
  if (!Object.hasOwn(paces, options.pace)) throw Error('Pick a walking pace.');
  for (const [value, min, max, name] of [
    [options.queue, 0, 60, 'Queue'],
    [options.eat, 1, 90, 'Eating time'],
    [options.buffer, 0, 60, 'Arrival buffer'],
  ]) {
    if (!Number.isInteger(value) || value < min || value > max)
      throw Error(name + ' must be ' + min + '–' + max + ' whole minutes.');
  }
  if (!Number.isSafeInteger(options.reserve) || options.reserve < 0)
    throw Error('Enter a valid amount to keep aside.');
  return { start, end };
}

// Approximation between building centres. This is deliberately not turn-by-turn routing.
export function walkLeg(from, to, pace) {
  if (from === to) return { metres: 0, minutes: 0 };
  const straight = distanceMetres(campusBuildings[from], campusBuildings[to]);
  const metres = Math.ceil(straight * 1.3);
  return { metres, minutes: Math.ceil(metres / paces[pace]) };
}

function visit(item, date, start, options) {
  const via = venueBuildingCodes[item.venueId];
  if (!via || !campusBuildings[via]) return null;
  const first = walkLeg(options.from, via, options.pace);
  const second = walkLeg(via, options.to, options.pace);
  const order = start + first.minutes;
  const pickup = order + options.queue;
  const leave = pickup + options.eat;
  const arrival = leave + second.minutes;
  if (arrival >= 1440) return null;
  // A queue that crosses a closure cannot be counted even when the outlet reopens.
  for (let minute = order; minute <= pickup; minute++) {
    if (!isItemOffered(item, date, { date, minute })) return null;
  }
  return {
    via,
    order,
    pickup,
    leave,
    arrival,
    first,
    second,
    walking: first.minutes + second.minutes,
  };
}

function unavailable(reason, message, extra = {}) {
  return { choices: [], reason, message, ...extra };
}

export function breakOptions(context, options) {
  const { date, profile, plan, allowance, clock, items } = context;
  const { start, end } = validateBreak(options);
  const term = waterloo.terms.find((entry) => entry.id === profile.term);
  if (!term || date > term.end || date < term.start || date < clock.date || allowance == null)
    return unavailable('off', 'Choose an active dining day.');
  if (date === clock.date && end <= clock.minute)
    return unavailable('past', 'This break has ended. Try another time or date.');
  const depart = date === clock.date ? Math.max(start, clock.minute) : start;
  const planned = plansFor(profile, date);
  if (planned.length >= 12)
    return unavailable('full', 'Your day already has 12 planned meals.');
  const day = planSummary(planned, allowance);
  if (day.missing) return unavailable('unknown', 'Add prices for your planned meals first.');
  if (
    planned.some((row) => {
      const t = minuteOfDay(row.time);
      return t >= depart && t < end;
    })
  )
    return unavailable(
      'conflict',
      'A meal is already planned during this break. Review My day.',
    );
  const limit = day.remaining - options.reserve;
  const saved = new Set((profile.favourites || []).map(itemKey));
  const choices = [];
  let cheapest = Infinity,
    shortest = Infinity,
    pricesMissing = false;
  const seen = new Set();
  for (const item of items) {
    if (!matchesFoodPreferences(item, profile)) continue;
    const key = itemKey(item);
    if (seen.has(key)) continue;
    const trip = visit(item, date, depart, options);
    if (!trip) continue;
    const cents = listingPrice(item, plan);
    const slack = end - options.buffer - trip.arrival;
    if (cents == null || cents <= 0) {
      if (slack >= 0) pricesMissing = true;
      continue;
    }
    seen.add(key);
    if (slack >= 0) cheapest = Math.min(cheapest, cents);
    if (cents <= limit) shortest = Math.min(shortest, -slack);
    if (slack < 0 || cents > limit) continue;
    choices.push({
      ...trip,
      item,
      key,
      cents,
      depart,
      slack,
      end,
      left: day.remaining - cents,
      favourite: saved.has(key),
    });
  }
  if (!choices.length) {
    if (cheapest < Infinity)
      return unavailable('cost', 'No priced meal fits the amount available.', {
        shortBy: cheapest - limit,
        maxReserve: day.remaining - cheapest,
      });
    if (shortest < Infinity)
      return unavailable('time', 'No meal fits with this buffer.', {
        extraMinutes: shortest,
      });
    if (pricesMissing)
      return unavailable('prices', 'Only counter prices available. Check Menu for details.');
    return unavailable(
      'empty',
      'No priced matches at this time. Try a different break or check the menu.',
    );
  }
  return { choices, depart, end, limit, remaining: day.remaining };
}

export function sortChoices(rows, mode) {
  const tie = (a, b) =>
    Number(b.favourite) - Number(a.favourite) ||
    a.item.name.localeCompare(b.item.name) ||
    a.key.localeCompare(b.key);
  return [...rows].sort((a, b) => {
    if (mode === 'price') return a.cents - b.cents || a.walking - b.walking || tie(a, b);
    if (mode === 'saved' && a.favourite !== b.favourite) return a.favourite ? -1 : 1;
    return a.walking - b.walking || a.cents - b.cents || tie(a, b);
  });
}

export function addBreakMeal(context, options, chosen, id, today) {
  const { date, profile, plan } = context;
  const latest = breakOptions(context, options).choices.find(
    (option) => option.key === chosen.key,
  );
  if (
    !latest ||
    latest.order !== chosen.order ||
    latest.cents !== chosen.cents ||
    latest.left !== chosen.left ||
    latest.arrival !== chosen.arrival
  )
    throw Error('Time, menu or funds changed. Refresh the choices before adding.');
  const row = proposedMeal({
    date,
    profile,
    plan,
    today,
    id,
    item: latest.item,
    time: clockText(latest.order),
  });
  return savePlan(
    profile,
    {
      ...row,
      classBreak: { ...options, start: clockText(latest.depart) },
    },
    today,
  );
}

export function breakWeek(first, contextForDate, options, mode) {
  const ctx = contextForDate(first);
  const term = waterloo.terms.find((entry) => entry.id === ctx.profile.term);
  const week = [];
  for (let i = 0; i < 7; i++) {
    const date = addDays(first, i);
    if (!term || date > term.end) break;
    const result = breakOptions(i === 0 ? ctx : contextForDate(date), options);
    week.push({ date, top: sortChoices(result.choices, mode)[0], reason: result.reason });
  }
  return week;
}

export function savedBreaks(profile) {
  if (!Array.isArray(profile.breaks)) return [];
  return profile.breaks
    .filter((entry) => {
      try {
        validateBreak(entry.options);
        return typeof entry.id === 'string' && typeof entry.name === 'string';
      } catch {
        return false;
      }
    })
    .slice(0, maxBreaks);
}

export function saveBreak(profile, options, name, id) {
  validateBreak(options);
  const list = savedBreaks(profile);
  const label = name.trim().replace(/\s+/g, ' ');
  if (!label || label.length > 36) throw Error('Name your break in 1–36 characters.');
  if (list.some((row) => row.id === id || row.name.toLowerCase() === label.toLowerCase()))
    throw Error('You already saved a break with that name.');
  if (list.length >= maxBreaks) throw Error('Remove a saved break to make room for another.');
  return { ...profile, breaks: [...list, { id, name: label, options: { ...options } }] };
}

export function removeBreak(profile, id) {
  const list = savedBreaks(profile);
  if (!list.some((entry) => entry.id === id)) throw Error('This break was already removed.');
  return { ...profile, breaks: list.filter((entry) => entry.id !== id) };
}
