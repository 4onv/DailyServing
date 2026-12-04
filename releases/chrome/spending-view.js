import { money, dateLabel, parseMoney } from './planner.js';
import { spendingSummary, daySpending } from './meal-history.js';
import { icon } from './icons.js';
import { foodSearch, searchField } from './food-search.js';

const htmlEscapes = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
const escape = value => String(value ?? '').replace(/[&<>"']/g, character => htmlEscapes[character]);

function dailyChart(summary) {
  const { days } = summary;
  const highest = days.reduce((peak, day) => day.cents > peak.cents ? day : peak);
  const bars = days.map(day => {
    const height = highest.cents ? day.cents / highest.cents * 100 : 0;
    return `<div class="spendingBarSlot" title="${dateLabel(day.date)} · ${money(day.cents)}"><span style="height:${height}%" class="${day.cents ? 'hasSpend' : ''}"></span></div>`;
  }).join('');
  const weekly = days.length === 7;
  const ticks = weekly
    ? days.map(day => `<span>${dateLabel(day.date, {weekday:'short'})}</span>`).join('')
    : [days[0], days[Math.floor(days.length / 2)], days.at(-1)].map(day => `<span>${dateLabel(day.date)}</span>`).join('');
  const chartDescription = highest.cents
    ? `Daily spending. Highest day was ${dateLabel(highest.date)} at ${money(highest.cents)}. Daily totals are in the meal log below.`
    : 'Daily recorded spending was zero throughout this period.';
  return `<figure class="spendingChart" role="img" aria-label="${chartDescription}">
    <figcaption aria-hidden="true"><span>Daily spending</span><span>${money(highest.cents)} peak</span></figcaption>
    <div aria-hidden="true" class="spendingBars ${weekly ? 'weeklyBars' : ''}">${bars}</div>
    <div aria-hidden="true" class="spendingTicks ${weekly ? 'weekdayTicks' : ''}">${ticks}</div>
  </figure>`;
}

function todayComparison(spent, target) {
  if (!Number.isSafeInteger(target) || target < 0) return '';
  const remaining = target - spent;
  const status = remaining > 0 ? `${money(remaining)} left` : remaining < 0 ? `${money(-remaining)} over` : 'At allowance';
  return `<p class="spendingPace"><span>WatCard today <b>${money(spent)}</b> of ${money(target)}</span><strong>${status}</strong></p>`;
}

function mealLine(entry) {
  const detail = [entry.location, entry.payment === 'other' ? 'Out of pocket' : ''].filter(Boolean).join(' · ');
  return `<button type="button" class="journalItem" data-meal-id="${escape(entry.id)}" aria-label="Edit ${escape(entry.name)}, ${money(entry.cents)}">
    <span class="journalItemText"><strong>${escape(entry.name)}</strong>${detail ? `<small>${escape(detail)}</small>` : ''}</span>
    <span class="journalItemAmount">${money(entry.cents)}</span>${icon('right', 14)}
  </button>`;
}

export function journalResults(profile, today, query = '') {
  const groups = new Map();
  const dates = new Map();
  const matches = foodSearch(query);
  function matchesEntry(date, ...fields) {
    if (!query.trim()) return true;
    if (!dates.has(date)) dates.set(date, dateLabel(date, {weekday:'long', month:'long', day:'numeric', year:'numeric'}));
    return matches(date, dates.get(date), date === today && 'today', ...fields);
  }
  let count = 0;
  for (const entry of [...(profile.entries || [])].reverse()) {
    if (!matchesEntry(entry.date, entry.name, entry.location, entry.payment === 'other' ? 'out of pocket' : 'WatCard')) continue;
    if (!groups.has(entry.date)) groups.set(entry.date, {entries:[], cents:0});
    const group = groups.get(entry.date);
    group.entries.push(entry);
    group.cents += entry.cents;
    count++;
  }
  const legacy = profile.legacyMeals;
  if (legacy && legacy.count && matchesEntry(legacy.date, 'earlier purchases WatCard')) {
    if (!groups.has(legacy.date)) groups.set(legacy.date, {entries:[], cents:0});
    const group = groups.get(legacy.date);
    group.cents += legacy.cents;
    group.legacy = legacy;
    count += legacy.count;
  }
  const status = `${count} ${count === 1 ? 'meal' : 'meals'}${query.trim() ? ' found' : ' logged'}`;
  if (!groups.size) return {status, html: query.trim()
    ? '<p class="journalEmpty">Try a different meal, location or date.</p>'
    : '<p class="journalEmpty">Log your first meal with the amount on your receipt.</p>'};

  const html = Array.from(groups.keys()).sort().reverse().map(date => {
    const group = groups.get(date);
    const label = dateLabel(date, {weekday:'short', month:'short', day:'numeric', ...(date.slice(0, 4) !== today.slice(0, 4) ? {year:'numeric'} : {})});
    const old = group.legacy;
    return `<section class="journalDay"><div class="journalDayTitle"><h3>${date === today ? 'Today' : label}</h3><span>${money(group.cents)}</span></div>
      ${group.entries.map(mealLine).join('')}
      ${old ? `<div class="journalItem journalLegacy"><span class="journalItemText"><strong>${old.count} earlier ${old.count === 1 ? 'purchase' : 'purchases'}</strong><small>Saved before meal names were tracked</small></span><span class="journalItemAmount">${money(old.cents)}</span></div>` : ''}
    </section>`;
  }).join('');
  return {status, html};
}

export function spendingView(profile, today, range = 7, todayTarget = null, query = '') {
  const windowDays = Number(range) === 30 ? 30 : 7;
  const summary = spendingSummary(profile, today, windowDays);
  const period = `${dateLabel(summary.days[0].date)} – ${dateLabel(today)}`;
  const filter = [7, 30].map(days => `<button type="button" data-range="${days}" aria-pressed="${days === windowDays}" aria-label="Last ${days} days">${days} days</button>`).join('');
  const journal = journalResults(profile, today, query);
  const searchable = Boolean(profile.entries?.length || profile.legacyMeals?.count || query);
  return `<div class="spendingHeading"><h1>Spending</h1><button class="primary addMealButton" type="button" data-act="addMeal">Log a meal</button></div>
    <section class="spendingPanel" aria-label="Spending summary">
      <div class="spendingControls"><span>${period}</span><div class="spendingRange" role="group" aria-label="Spending period">${filter}</div></div>
      <div class="spendingTotal"><span>Total logged</span><strong>${money(summary.cents)}</strong><p>${summary.count} ${summary.count === 1 ? 'meal' : 'meals'}${summary.count ? ` · ${money(summary.average)} per meal` : ''}</p></div>
      ${summary.count ? dailyChart(summary) : ''}
      ${todayComparison(daySpending(profile, today, 'watcard').cents, todayTarget)}
    </section>
    ${summary.topLocation ? `<p class="spendingTop"><span>Most spent at <b>${escape(summary.topLocation.name)}</b></span><strong>${money(summary.topLocation.cents)}</strong></p>` : ''}
    <div class="section journalTitle"><h2>Meal log</h2><small>All dates</small></div>
    ${searchable ? searchField('journalQuery','clearJournalQuery','Meal log search','Meal, location or date',query,'journalResults') : ''}
    <p class="searchCount" id="journalCount" role="status"${searchable ? '' : ' hidden'}>${journal.status}</p>
    <div id="journalResults">${journal.html}</div>`;
}

export function mealForm(today, entry) {
  const date = entry?.date || today;
  const amount = entry ? (entry.cents / 100).toFixed(2) : '';
  const deduct = entry ? entry.deduct : date === today;
  const other = entry?.payment === 'other';
  return `<form id="mealEntry" class="mealEntryForm" data-id="${escape(entry?.id)}">
    <div><label for="mealName">What did you eat?</label><input id="mealName" name="name" class="input" type="text" maxlength="160" required placeholder="e.g. Tomato grilled cheese" value="${escape(entry?.name)}"></div>
    <div class="mealFormPair"><div><label for="mealDate">Date eaten</label><input id="mealDate" name="date" class="input" type="date" required max="${today}" value="${escape(date)}"></div>
    <div><label for="mealCost">Amount paid (CAD)</label><input id="mealCost" name="amount" class="input" type="text" inputmode="decimal" placeholder="0.00" required value="${amount}"></div></div>
    <div><label for="mealPayment">Paid with</label><select id="mealPayment" name="payment"><option value="watcard"${other ? '' : ' selected'}>WatCard meal funds</option><option value="other"${other ? ' selected' : ''}>Other / out of pocket</option></select></div>
    <div><label for="mealLocation">Location <small>(optional)</small></label><input class="input" id="mealLocation" name="location" type="text" maxlength="160" placeholder="Dining hall or café" value="${escape(entry?.location)}"></div>
    <label class="mealDeduction" for="mealDeduct"${other ? ' hidden' : ''}><input type="checkbox" id="mealDeduct" name="deduct" ${deduct ? 'checked' : ''} ${other ? 'disabled' : ''}><span>Subtract from my meal balance<small>Leave off if your balance already includes this meal.</small></span></label>
    <p id="mealError" class="error" role="alert"></p>
    <button class="primary" type="submit">${entry ? 'Save changes' : 'Save meal'}</button>
    ${entry ? `<button type="button" class="removeMealButton" data-act="removeMeal" data-id="${escape(entry.id)}">Delete meal</button>` : ''}
  </form>`;
}

export function syncMealFormDate(form, today, changed = form.elements.date) {
  const other = form.elements.payment.value === 'other';
  form.elements.deduct.disabled = other;
  form.elements.deduct.closest('label').hidden = other;
  if (changed === form.elements.deduct) form.dataset.deductTouched = 'true';
  if (!form.dataset.id && !form.dataset.deductTouched && form.elements.date.value) {
    form.elements.deduct.checked = form.elements.date.value === today;
  }
}

export function readMealForm(form) {
  const fields = form.elements;
  const name = fields.namedItem('name').value.trim();
  const location = fields.location.value.trim();
  const date = fields.date.value;
  const cents = parseMoney(fields.amount.value);
  if (!name) throw new Error('Enter the name of your meal.');
  if (!date || !fields.date.validity.valid) throw new Error('Choose today or an earlier date.');
  if (cents === null) throw new Error('Enter the receipt amount in dollars and cents, such as 4.75.');
  const payment = fields.payment.value;
  return {name, date, cents, location, payment, deduct:payment === 'watcard' && fields.deduct.checked};
}
