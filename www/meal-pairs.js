import {
  listingPrice,
  itemKey,
  plansFor,
  planSummary,
  proposedMeal,
  savePlan,
  servingClock,
  campusVenue,
} from './menu-engine.js';
import { money, parseMoney, dateLabel, matchesFoodPreferences } from './planner.js';
import { isItemOffered } from './waterloo.js';
import { venueBuildingCodes } from './campus-data.js';
import { timeText } from './kitchen-view.js';

function slotChoices({ items, date, profile, plan }, time) {
  const at = servingClock(date, time);
  const existing = plansFor(profile, date);
  return items.filter((item) => {
    const price = listingPrice(item, plan);
    if (!price || !matchesFoodPreferences(item, profile)) return false;
    if (!isItemOffered(item, date, at)) return false;
    if (existing.some((meal) => meal.time === time && itemKey(meal) === itemKey(item)))
      return false;
    return true;
  });
}

export function pairOptions(context, options) {
  const { first, second, reserve, sameBuilding } = options;
  const { date, profile, plan, allowance } = context;
  if (
    !first ||
    !second ||
    !servingClock(date, first) ||
    !servingClock(date, second) ||
    first >= second ||
    ['any', 'now'].includes(first) ||
    ['any', 'now'].includes(second)
  ) {
    throw Error('Choose two times, with the second meal later than the first.');
  }
  if (!Number.isSafeInteger(reserve) || reserve < 0)
    throw Error('Enter a valid amount to keep aside.');
  const summary = planSummary(plansFor(profile, date), allowance);
  if (summary.remaining === null) throw Error('Choose one of your planned dining days.');
  if (summary.missing) throw Error('Add the missing prices in My day before comparing pairs.');
  const maximum = summary.remaining - reserve;
  if (maximum <= 0)
    throw Error('No budget left for these meals. Check your plans and reserve.');
  const early = slotChoices(context, first);
  const late = slotChoices(context, second);
  const liked = new Set((profile.favourites || []).map(itemKey));
  const candidates = [];
  for (const a of early) {
    for (const b of late) {
      if (a.name === b.name) continue;
      const building = venueBuildingCodes[a.venueId];
      const together = !!building && building === venueBuildingCodes[b.venueId];
      if (sameBuilding && !together) continue;
      const total = listingPrice(a, plan) + listingPrice(b, plan);
      if (total > maximum) continue;
      const favourites = Number(liked.has(itemKey(a))) + Number(liked.has(itemKey(b)));
      candidates.push({
        items: [a, b],
        total,
        together,
        favourites,
        left: summary.remaining - total,
      });
    }
  }
  candidates.sort(
    (a, b) =>
      (options.style && options.style !== 'favourites' ? 0 : b.favourites - a.favourites) ||
      a.total - b.total ||
      Number(b.together) - Number(a.together) ||
      a.items[0].name.localeCompare(b.items[0].name),
  );
  const seen = new Set();
  const choices = [];
  for (const pair of candidates) {
    const key = JSON.stringify(pair.items.map((i) => i.name));
    if (seen.has(key)) continue;
    seen.add(key);
    choices.push(pair);
    if (choices.length === (options.style ? 12 : 5)) break;
  }
  return { choices, maximum, early: early.length, late: late.length };
}

export function addPair(context, options, chosen, ids, today) {
  const { profile, date, plan } = context;
  const latest = pairOptions(context, options).choices.find(
    (candidate) =>
      candidate.total === chosen.total &&
      candidate.items.every((i, n) => itemKey(i) === itemKey(chosen.items[n])),
  );
  if (!latest) throw Error('The menu or budget changed. Compare the meals again.');
  // Both additions are calculated before committing the single profile update.
  return latest.items.reduce((state, item, i) => {
    const time = i === 0 ? options.first : options.second;
    const row = proposedMeal({ profile: state, date, plan, item, time, id: ids[i], today });
    return savePlan(state, row, today);
  }, profile);
}

function escape(text) {
  return String(text)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');
}

export function pairForm(date) {
  return `<form id="pairForm">
    <p>${dateLabel(date)} · Waterloo time</p>
    <div class="pairFields">
      <label>First meal<input class="input" required type="time" name="first" value="12:30"></label>
      <label>Second meal<input class="input" required type="time" name="second" value="18:00"></label>
    </div>
    <label for="pairReserve">Keep aside for later ($)</label>
    <input class="input" id="pairReserve" name="reserve" inputmode="decimal" placeholder="0.00">
    <label class="setting"><span class="grow">Same building only</span><input type="checkbox" name="together"></label>
    <p class="fine">Uses published prices, outlet hours and your plan preferences across campus. Saved dishes come first. Check each counter for availability.</p>
    <button type="submit" class="primary">Compare pairs</button>
    <p class="error" id="kitchenError" role="alert"></p>
    <div id="pairResults" aria-live="polite"></div>
    <button type="button" data-kitchen="returnDay" class="textBtn spaced">Back to my day</button>
  </form>`;
}

export function readPair(form) {
  const data = new FormData(form);
  return {
    first: data.get('first'),
    second: data.get('second'),
    reserve: parseMoney(data.get('reserve').trim() || '0'),
    sameBuilding: data.has('together'),
  };
}

export function pairResults(options, result, plan) {
  const { choices, maximum, early, late } = result;
  if (!choices.length) {
    if (!early || !late)
      return `<p>No priced matches at ${timeText(!early ? options.first : options.second)}. Try another time or browse the daily specials.</p>`;
    return `<p>No two different dishes fit ${money(maximum)}${options.sameBuilding ? ' in the same building' : ''}. Try other times or adjust the amount kept aside.</p>`;
  }
  return (
    `<p class="fine">Up to ${money(maximum)} for both meals. Amounts left include your reserve.</p>` +
    choices
      .map(
        (pair, i) =>
          `<section class="pairResult">
      <div><strong>${money(pair.total)} total</strong><span>${money(pair.left)} left</span></div>
      ${pair.items
        .map(
          (item, n) => `<div class="pairMeal">
        <small>${timeText(n ? options.second : options.first)} · ${escape(campusVenue(item.venueId).name)}</small>
        <span>${escape(item.name)}</span><b>${money(listingPrice(item, plan))}</b>
      </div>`,
        )
        .join('')}
      <button type="button" class="secondary" data-pair="${i}">Add both to my day</button>
    </section>`,
      )
      .join('')
  );
}
