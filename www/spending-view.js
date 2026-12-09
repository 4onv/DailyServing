import { money, dateLabel, parseMoney } from './planner.js';
import {nutritionFields, readNutrition} from './nutrition-view.js';
import { spendingSummary, daySpending } from './meal-history.js';
import { icon } from './icons.js';
import { foodSearch, searchField } from './food-search.js';
import { spendingPeriod, purchaseOutlet, diningRankings, hasDish } from './purchase-analytics.js';

const htmlEscapes = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
const escape = value => String(value ?? '').replace(/[&<>"']/g, character => htmlEscapes[character]);

function dailyChart(summary) {
  let { days } = summary;
  const grouped = days.length > 31;
  if (grouped) {
    const weeks=[];
    for (let i=0;i<days.length;i+=7) {
      const slice=days.slice(i,i+7);
      weeks.push({date:slice[0].date,through:slice.at(-1).date,cents:slice.reduce((sum,d)=>sum+d.cents,0)});
    }
    days=weeks;
  }
  const label=grouped ? 'Weekly spending' : 'Daily spending';
  const highest = days.reduce((peak, day) => day.cents > peak.cents ? day : peak);
  const bars = days.map(day => {
    const height = highest.cents ? day.cents / highest.cents * 100 : 0;
    return `<div class="spendingBarSlot" title="${dateLabel(day.date)}${day.through ? ' – '+dateLabel(day.through) : ''} · ${money(day.cents)}"><span style="height:${height}%" class="${day.cents ? 'hasSpend' : ''}"></span></div>`;
  }).join('');
  const weekly = !grouped && days.length === 7;
  const ticks = weekly
    ? days.map(day => `<span>${dateLabel(day.date, {weekday:'short'})}</span>`).join('')
    : [days[0], days[Math.floor(days.length / 2)], days.at(-1)].map(day => `<span>${dateLabel(day.date)}</span>`).join('');
  const chartDescription = highest.cents
    ? `${label}. Highest ${grouped ? 'week started' : 'day was'} ${dateLabel(highest.date)} at ${money(highest.cents)}.`
    : 'Daily recorded spending was zero throughout this period.';
  return `<figure class="spendingChart" role="img" aria-label="${chartDescription}">
    <figcaption aria-hidden="true"><span>${label}</span><span>${money(highest.cents)} peak</span></figcaption>
    <div aria-hidden="true" class="spendingBars ${weekly ? 'weeklyBars' : ''}">${bars}</div>
    <div aria-hidden="true" class="spendingTicks ${weekly ? 'weekdayTicks' : ''}">${ticks}</div>
  </figure>`;
}

function todayComparison(spent, target) {
  if (!Number.isSafeInteger(target) || target < 0) return '';
  const remaining = target - spent;
  const status = remaining > 0 ? `${money(remaining)} left` : remaining < 0 ? `${money(-remaining)} over` : 'At allowance';
  return `<p class="spendingPace"><span>Logged meal funds today <b>${money(spent)}</b> of ${money(target)}</span><strong>${status}</strong></p>`;
}

function paymentBreakdown(summary) {
  const totals = {watcard:summary.legacy?.cents ?? 0, card:0, other:0};
  for (const entry of summary.entries) totals[entry.payment || 'watcard'] += entry.cents;
  const labels = {watcard:'Meal funds', card:'WatCard · fund unspecified', other:'Out of pocket'};
  return `<details class="paymentBreakdown"><summary>How I paid</summary><dl>${Object.entries(labels).map(([type,label]) =>
    `<div><dt>${label}</dt><dd>${money(totals[type])}</dd></div>`).join('')}</dl></details>`;
}

function mealLine(entry) {
  const outlet = purchaseOutlet(entry.location).name;
  const dish = hasDish(entry);
  const name = dish ? entry.name : outlet || 'WatCard purchase';
  const detail = [entry.time?.slice(0,5),dish ? outlet : 'Add dish name',entry.payment==='other' ? 'Out of pocket' : ''].filter(Boolean).join(' · ');
  return `<button type="button" class="journalItem" data-meal-id="${escape(entry.id)}" aria-label="Edit ${escape(name)}, ${money(entry.cents)}">
    <span class="journalItemText"><strong>${escape(name)}</strong>${detail ? `<small>${escape(detail)}</small>` : ''}</span>
    <span class="journalItemAmount">${money(entry.cents)}</span>${icon('right', 14)}
  </button>`;
}

export function journalResults(profile, today, query = '', period = null) {
  const groups = new Map();
  const dates = new Map();
  const matches = foodSearch(query);
  function matchesEntry(date, ...fields) {
    if (!query.trim()) return true;
    if (!dates.has(date)) dates.set(date, dateLabel(date, {weekday:'long', month:'long', day:'numeric', year:'numeric'}));
    return matches(date, dates.get(date), date === today && 'today', ...fields);
  }
  let count = 0;
  const inPeriod=date=>!period || (date>=period.start && date<=period.end);
  const importTimes=new Map((profile.watcardImports || []).map(r=>[r.key,r.time]));
  for (const entry of [...(profile.entries || [])].reverse()) {
    if (!inPeriod(entry.date) || !matchesEntry(entry.date, entry.name, entry.location, purchaseOutlet(entry.location).name, entry.payment === 'other' ? 'out of pocket' : 'WatCard')) continue;
    if (!groups.has(entry.date)) groups.set(entry.date, {entries:[], cents:0});
    const group = groups.get(entry.date);
    group.entries.push({...entry,time:entry.time ?? importTimes.get(entry.id)});
    group.cents += entry.cents;
    count++;
  }
  const legacy = profile.legacyMeals;
  if (legacy && legacy.count && inPeriod(legacy.date) && matchesEntry(legacy.date, 'earlier purchases WatCard')) {
    if (!groups.has(legacy.date)) groups.set(legacy.date, {entries:[], cents:0});
    const group = groups.get(legacy.date);
    group.cents += legacy.cents;
    group.legacy = legacy;
    count += legacy.count;
  }
  const noun=period ? 'purchase' : 'meal';
  const status = `${count} ${noun}${count===1?'':'s'}${query.trim() ? ' found' : ' logged'}`;
  if (!groups.size) return {status, html: query.trim()
    ? '<p class="journalEmpty">Try a different meal, location or date.</p>'
    : '<p class="journalEmpty">No purchases logged for this period.</p>'};

  const html = Array.from(groups.keys()).sort().reverse().map(date => {
    const group = groups.get(date);
    const label = dateLabel(date, {weekday:'short', month:'short', day:'numeric', ...(date.slice(0, 4) !== today.slice(0, 4) ? {year:'numeric'} : {})});
    const old = group.legacy;
    return `<section class="journalDay"><div class="journalDayTitle"><h3>${date === today ? 'Today' : label}</h3><span>${money(group.cents)}</span></div>
      ${group.entries.sort((a,b)=>(b.time||'').localeCompare(a.time||'')).map(mealLine).join('')}
      ${old ? `<div class="journalItem journalLegacy"><span class="journalItemText"><strong>${old.count} earlier ${old.count === 1 ? 'purchase' : 'purchases'}</strong><small>Saved before meal names were tracked</small></span><span class="journalItemAmount">${money(old.cents)}</span></div>` : ''}
    </section>`;
  }).join('');
  return {status, html};
}

export function spendingView(profile, today, range = 7, todayTarget = null, query = '', chromePanel = false) {
  const bounds = spendingPeriod(today,range,profile.term);
  const summary = bounds.days ? spendingSummary(profile,bounds.end,bounds.days) : {days:[],entries:[],count:0,cents:0,average:0};
  const period = bounds.days ? `${dateLabel(bounds.start)} – ${dateLabel(bounds.end)}` : `${bounds.label} starts ${dateLabel(bounds.start)}`;
  const filter = [7,30,'term'].map(value => `<button type="button" data-range="${value}" aria-pressed="${value === range}" aria-label="${value==='term'?'Entire term':'Last '+value+' days'}">${value==='term'?'Entire term':value+' days'}</button>`).join('');
  const journal = journalResults(profile, today, query,bounds);
  const stats=diningRankings(summary.entries);
  const sync=profile.watcardSync;
  const searchable = Boolean(profile.entries?.length || profile.legacyMeals?.count || query);
  return `<div class="spendingHeading"><h1>Spending</h1><button class="primary addMealButton" type="button" data-act="addMeal">Log a meal</button></div>
    ${chromePanel ? `<div class="spendingSync"><button class="secondary" data-act="syncPurchases">Sync WatCard purchases</button>${sync ? `<small>Planner balance <b>${money(profile.balance)}</b></small><small>Last checked ${dateLabel(sync.date)}${sync.range ? ' · '+dateLabel(sync.range.start)+' – '+dateLabel(sync.range.end) : ''}</small>${(sync.warnings||[]).map(w=>'<small>'+escape(w)+'</small>').join('')}` : ''}</div>` : ''}
    <section class="spendingPanel" aria-label="Spending summary">
      <div class="spendingControls"><div class="spendingRange" role="group" aria-label="Spending period">${filter}</div><span>${period}</span></div>
      <div class="spendingTotal"><span>Total spending</span><strong>${money(summary.cents)}</strong><p>${summary.count} ${summary.count === 1 ? 'purchase' : 'purchases'}${summary.count ? ` · ${money(summary.average)} on average` : ''}</p></div>
      ${summary.count ? dailyChart(summary) + paymentBreakdown(summary) : ''}
      ${todayComparison(daySpending(profile, today, 'watcard').cents, todayTarget)}
    </section>
    ${summary.count ? diningInsights(stats) : ''}
    <div class="section journalTitle"><h2>Purchase history</h2><small>${bounds.label || period}</small></div>
    ${searchable ? searchField('journalQuery','clearJournalQuery','Meal log search','Meal, location or date',query,'journalResults') : ''}
    <p class="searchCount" id="journalCount" role="status"${searchable ? '' : ' hidden'}>${journal.status}</p>
    <div id="journalResults">${journal.html}</div>`;
}

function diningInsights(stats) {
  const ranking=(rows,noun)=>rows.slice(0,5).map(row=>`<li><div><b>${escape(row.name)}</b>
    <span>${row.count} ${noun}${row.count===1?'':'s'}${noun==='purchase'?' · '+money(row.cents):''}</span></div>
    <div class="frequencyTrack" aria-hidden="true"><i style="width:${100*row.count/rows[0].count}%"></i></div></li>`).join('');
  return `<section class="diningInsights" aria-label="Dining insights">
    <div class="section"><h2>Dining</h2><strong>${money(stats.diningCents)}</strong></div>
    <h3>Most frequent restaurants</h3>${stats.venues.length ? `<ol>${ranking(stats.venues,'purchase')}</ol>
      <p class="spendingTop"><span>Most spent at <b>${escape(stats.highest.name)}</b></span><strong>${money(stats.highest.cents)}</strong></p>` : '<p>No dining locations identified in this period.</p>'}
    <h3>Most-ordered dishes</h3>${stats.dishes.length ? `<ol>${ranking(stats.dishes,'order')}</ol>` : ''}
    <p class="fine">Ranked from named meals. Tap a WatCard purchase to add what you ordered.</p>
  </section>`;
}

export function mealForm(today, entry, previousMeal) {
  const source = entry || previousMeal;
  const date = entry?.date || today;
  const amount = source ? (source.cents / 100).toFixed(2) : '';
  const deduct = entry ? entry.deduct : date === today;
  const other = source?.payment === 'other';
  const unspecified = entry?.payment === 'card';
  const imported = entry?.id?.startsWith('watcard-import:');
  return `<form id="mealEntry" class="mealEntryForm" data-id="${escape(entry?.id)}">
    ${imported ? `<p class="fine">WatCard terminal · ${escape(entry.terminal || entry.location)}${entry.time ? ' · '+escape(entry.time) : ''}</p>` : ''}
    ${previousMeal ? '<p class="fine">New receipt for today. Check the amount and how you paid before saving.</p>' : ''}
    <div><label for="mealName">What did you eat?${imported?' (optional)':''}</label><input id="mealName" name="name" class="input" type="text" maxlength="160" ${imported?'':'required'} placeholder="e.g. Tomato grilled cheese" value="${escape(source && hasDish(source) ? source.name : '')}"></div>
    <div class="mealFormPair"><div><label for="mealDate">Date eaten</label><input id="mealDate" name="date" class="input" type="date" required max="${today}" value="${escape(date)}"></div>
    <div><label for="mealCost">Amount paid (CAD)</label><input id="mealCost" name="amount" class="input" type="text" inputmode="decimal" placeholder="0.00" required value="${amount}"></div></div>
    <div><label for="mealPayment">Paid with</label><select id="mealPayment" name="payment" required>${previousMeal?.payment==='card' ? '<option value="" selected disabled>Choose how you paid</option>' : ''}${imported ? '<option value="card"'+(unspecified?' selected':'')+'>WatCard · fund unspecified</option>':''}<option value="watcard"${other || unspecified || previousMeal?.payment==='card' ? '' : ' selected'}>WatCard meal funds</option><option value="other"${other ? ' selected' : ''}>Other / out of pocket</option></select></div>
    <div><label for="mealLocation">Location <small>(optional)</small></label><input class="input" id="mealLocation" name="location" type="text" maxlength="160" placeholder="Dining hall or café" value="${escape(source?.id?.startsWith('watcard-import:') ? purchaseOutlet(source.location).name : source?.location)}"></div>
    ${imported ? `<label class="accountOption"><input type="checkbox" name="dining" ${(entry.dining ?? (entry.payment!=='card' || purchaseOutlet(entry.location).dining || hasDish(entry)))?'checked':''}><span>Include in dining statistics</span></label>` : ''}
    <label class="mealDeduction" for="mealDeduct"${other || unspecified ? ' hidden' : ''}><input type="checkbox" id="mealDeduct" name="deduct" ${deduct ? 'checked' : ''} ${other || unspecified ? 'disabled' : ''}><span>Subtract from my meal balance<small>Leave off if your balance already includes this meal.</small></span></label>
    ${nutritionFields(source)}
    <p id="mealError" class="error" role="alert"></p>
    <button class="primary" type="submit">${entry ? 'Save changes' : 'Save meal'}</button>
    ${entry && hasDish(entry) && entry.dining !== false ? '<button type="button" class="secondary" data-act="repeatMeal">Log this meal again</button>' : ''}
    ${entry ? `<button type="button" class="removeMealButton" data-act="removeMeal" data-id="${escape(entry.id)}">Delete meal</button>` : ''}
  </form>`;
}

export function syncMealFormDate(form, today, changed = form.elements.date) {
  const other = form.elements.payment.value !== 'watcard';
  form.elements.deduct.disabled = other;
  form.elements.deduct.closest('label').hidden = other;
  if (changed === form.elements.deduct) form.dataset.deductTouched = 'true';
  if (!form.dataset.id && !form.dataset.deductTouched && form.elements.date.value) {
    form.elements.deduct.checked = form.elements.date.value === today;
  }
}

export function readMealForm(form) {
  const fields = form.elements;
  const name = fields.namedItem('name').value.trim() || (form.dataset.id?.startsWith('watcard-import:') ? 'WatCard purchase' : '');
  const location = fields.location.value.trim();
  const date = fields.date.value;
  const cents = parseMoney(fields.amount.value);
  if (!name) throw new Error('Enter the name of your meal.');
  if (!date || !fields.date.validity.valid) throw new Error('Choose today or an earlier date.');
  if (cents === null) throw new Error('Enter the receipt amount in dollars and cents, such as 4.75.');
  const payment = fields.payment.value;
  return {name, date, cents, location, payment, nutrition:readNutrition(form), deduct:payment === 'watcard' && fields.deduct.checked,
    ...(fields.namedItem('dining') ? {dining:fields.namedItem('dining').checked} : {})};
}
