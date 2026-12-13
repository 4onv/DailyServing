import { icon } from './icons.js';
import { dateLabel, money } from './planner.js';
import { waterloo, venueService } from './waterloo.js';
import { venueBuildingCodes } from './campus-data.js';
import { searchField } from './food-search.js';
import {
  campusVenue,
  dayStrip,
  groupMenu,
  recipeFor,
  itemKey,
  plansFor,
  planSummary,
  labels,
  checkSlot,
  scheduleFor,
  addDays,
} from './menu-engine.js';

const esc = (text) =>
  String(text ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');
const shortDate = (date) =>
  dateLabel(date, { weekday: 'short', day: 'numeric', month: 'short' });
const selected = (yes) => (yes ? ' selected' : '');
const checked = (yes) => (yes ? ' checked' : '');
const control = (action, text, cls = 'textBtn') =>
  `<button type="button" class="${cls}" data-kitchen="${action}">${text}</button>`;
const jump = (day, text) =>
  `<button class="dateJump" data-menu-date="${day}">${text}</button>`;
const errorLine = '<p class="error" id="kitchenError" role="alert"></p>';
export function timeText(time) {
  const [hours, minutes] = time.split(':');
  return `${Number(hours) % 12 || 12}:${minutes} ${Number(hours) >= 12 ? 'pm' : 'am'}`;
}
export function newFilters() {
  return { time: 'any', priced: false, dated: false, saved: false, labels: [], limit: '' };
}
export function activeFilters(filters) {
  return (
    filters.labels.length +
    Number(filters.priced) +
    Number(filters.dated) +
    Number(Boolean(filters.limit))
  );
}
function strip(date, today, last, profile) {
  return `<div class="kDays" role="group" aria-label="Menu days">${dayStrip(today, last, date)
    .map(
      (day) =>
        `<button data-menu-date="${day}" aria-pressed="${day === date}" aria-label="${shortDate(day)}${day === today ? ', today' : ''}"><span>${day === today ? 'Today' : dateLabel(day, { weekday: 'short' })}</span><b>${Number(day.slice(-2))}</b>${plansFor(profile, day).length ? '<i></i>' : ''}</button>`,
    )
    .join('')}</div>`;
}

export function menuPage({
  date,
  today,
  clock,
  profile,
  filters,
  venue,
  query,
  results,
  feed,
  last,
}) {
  const current = campusVenue(venue);
  const count = activeFilters(filters);
  const planned = plansFor(profile, date);
  const custom = !['now', 'any'].includes(filters.time);
  const time = custom
    ? timeText(filters.time)
    : filters.time === 'now'
      ? 'Open now'
      : 'All hours';
  const dietary = [
    profile.vegan ? 'Vegan' : profile.vegetarian ? 'Vegetarian' : '',
    profile.mild ? 'Mild' : '',
  ].filter(Boolean);
  return `<div class="kHead"><div><h1>Campus menu</h1><p>${shortDate(date)} · ${date === today ? esc(clock.time) : 'Waterloo time'}</p></div>
      ${control('tray', icon('calendar', 17) + ' My day' + (planned.length ? ' · ' + planned.length : ''), 'kDayBtn')}</div>
    ${strip(date, today, last, profile)}
    ${searchField('menuQuery', 'clearMenuQuery', 'Menu search', 'Dish, ingredient or building', query, 'menuResults')}
    <div class="kToolbar">
      ${control('filters', icon('sliders', 16) + ' Filters' + (count ? ' · ' + count : ''), 'kChip')}
      ${control('hours', icon('clock', 16) + ' ' + time, 'kChip' + (filters.time !== 'any' ? ' isOn' : ''))}
      ${control('saved', icon('heart', 16) + ' Saved', 'kChip' + (filters.saved ? ' isOn' : ''))}
    </div>
    <label class="kVenue">${icon('pin', 17)}<select id="venue" aria-label="Dining location">
      <option value="">All dining locations</option>
      ${waterloo.venues.map((v) => `<option value="${esc(v.id)}"${selected(v.id === venue)}>${esc(v.name)} · ${esc(venueBuildingCodes[v.id] || v.location)}</option>`).join('')}
    </select></label>
    ${current ? `<p class="kContext">${esc(current.location)} · ${esc(venueService(current, date).hours)}<br><a href="${esc(current.url)}" target="_blank" rel="noopener noreferrer">Waterloo outlet page</a></p>` : ''}
    ${dietary.length ? `<button class="textBtn" data-act="profile">${dietary.join(' · ')} · Edit preferences</button>` : ''}
    <div class="kSummary"><span id="menuCount" role="status">${results.status}</span>${control('calendar', icon('calendar', 15) + ' Pick date')}</div>
    ${filters.saved ? control('library', 'Manage saved dishes', 'textBtn') : ''}
    <div id="menuResults">${results.html}</div>
    <footer class="kFooter"><p>${esc(feed)}</p><p>Hours refer to the outlet. Station hours, stock and prices can change.</p>
    <button class="secondary spaced" data-act="refresh">Refresh menu</button>
    <a href="${waterloo.sources.menu}?date=${date}" target="_blank" rel="noopener noreferrer">Waterloo’s menu for ${dateLabel(date)}</a></footer>`;
}

export function resultsView(items, context) {
  const { date, clock, at, addItem, filters, profile, photo, charge, venue, feed } = context;
  const groups = groupMenu(items);
  const status = `${items.length} ${items.length === 1 ? 'dish' : 'dishes'} · ${groups.length} ${groups.length === 1 ? 'outlet' : 'outlets'}`;
  const saved = new Set((profile.favourites || []).map(itemKey));
  const planned = new Set(plansFor(profile, date).map(itemKey));
  if (!items.length) {
    const closed = venue && venueService(venue, date).state === 'closed';
    const title = closed
      ? 'Closed on ' + dateLabel(date)
      : filters.saved
        ? 'No saved matches'
        : venue
          ? 'No matching dishes here'
          : 'No matching dishes';
    const reason = closed
      ? 'Choose another day or explore other dining locations.'
      : filters.saved
        ? 'Save a dish with the heart on its menu row. Use Manage saved dishes to see other dates.'
        : venue
          ? 'Some outlets publish hours only. Check the outlet page or try another location.'
          : 'Try a different day or clear the search and filters. Your food preferences still apply.';
    return {
      status,
      html: `<div class="kEmpty"><h2>${title}</h2><p>${reason}</p><p>${esc(feed)}</p>${control('clear', 'Show all dishes', 'secondary')}</div>`,
    };
  }
  function row(item) {
    const index = addItem(item);
    const price = charge(item);
    const image = item.price != null && photo(item);
    const isSaved = saved.has(itemKey(item));
    const isPlanned = planned.has(itemKey(item));
    const tags = item.tags.filter((label) => labels.includes(label));
    return `<div class="kRow">
      <button class="kDish" data-food="${index}">
        ${image ? `<img alt="" loading="lazy" src="assets/photos/${image.file}.webp">` : ''}
        <span class="kName"><strong>${esc(item.name)}</strong>
        ${tags.length ? `<small>${esc(tags.join(' · '))}</small>` : ''}
        ${isPlanned ? '<small>In my day</small>' : ''}
        </span><span class="kPrice">${price === null ? 'At counter' : money(price) + '<small>est. debit</small>'}</span>
      </button>
      <button class="kHeart" data-favourite="${index}" aria-pressed="${isSaved}" aria-label="${isSaved ? 'Unsave' : 'Save'} ${esc(item.name)} at ${esc(campusVenue(item.venueId).name)}">${icon('heart', 20)}</button>
    </div>`;
  }
  const html = groups
    .map((group) => {
      const { venue: v, stations } = group;
      const service = venueService(v, date, at || clock);
      const live = at && service.state === 'open';
      const detail = at && filters.time !== 'now' ? service.hours : service.label;
      return `<section class="kGroup"><div class="kGroupHead">
      <div><h2>${esc(v.name)}</h2><p class="${live ? 'kOpen' : ''}">${esc(detail)}</p></div>
      <button data-outlet="${esc(v.id)}" aria-label="View ${esc(v.name)} hours">${esc(venueBuildingCodes[v.id] || 'Hours')} ${icon('right', 14)}</button>
      </div>${[...stations].map(([station, dishes]) => `<h3>${esc(station)}</h3>${dishes.map(row).join('')}`).join('')}</section>`;
    })
    .join('');
  return { status, html };
}

export function filterForm(filters) {
  return `<form id="kFilters"><p class="fine">Match all selected Waterloo labels. Your plan preferences stay on.</p>
    ${labels.map((label) => `<label class="setting"><span class="grow">${esc(label[0].toUpperCase() + label.slice(1))}</span><input type="checkbox" name="labels" value="${label}"${checked(filters.labels.includes(label))}></label>`).join('')}
    <label class="setting"><span class="grow">Daily specials only</span><input name="dated" type="checkbox"${checked(filters.dated)}></label>
    <label class="setting"><span class="grow">Published prices only</span><input name="priced" type="checkbox"${checked(filters.priced)}></label>
    <label for="kLimit">Maximum estimated debit ($)</label><input id="kLimit" name="limit" class="input" inputmode="decimal" placeholder="No limit" value="${esc(filters.limit)}">
    <p class="fine">A maximum hides dishes without a published price. Always check allergens with the kitchen.</p>
    ${errorLine}<button class="primary">Apply filters</button>${control('resetFilters', 'Reset filters', 'textBtn spaced')}</form>`;
}

export function hoursForm(time, isToday) {
  return `<form id="kHours"><p>Check when the outlet is scheduled to open. Individual stations may have shorter hours.</p>
    <div class="kOptions">${control('any', 'All hours', 'secondary')}${isToday ? control('now', 'Open now', 'secondary') : ''}</div>
    <label for="kTime">Choose a time in Waterloo</label><input class="input" id="kTime" required type="time" value="${time.includes(':') ? time : '12:00'}">
    <button class="primary spaced">Check this time</button></form>`;
}

export function dateForm(date, today, last) {
  return `<form id="kDate"><label for="menuDay">Menu date</label><input class="input" type="date" id="menuDay" required value="${date}" min="${today}" max="${last}">
    <button class="primary spaced">See this menu</button><button type="button" class="dateJump" data-kitchen="backToday">Back to today</button></form>`;
}

export function outletView(v, date) {
  return `<p>${esc(v.location)}</p>
    <div class="kWeek">${Array.from({ length: 7 }, (_, i) => {
      const day = addDays(date, i);
      return `<button data-outlet-day="${day}" data-id="${esc(v.id)}"><strong>${shortDate(day)}</strong><span>${esc(venueService(v, day).hours)}</span>${icon('right', 16)}</button>`;
    }).join(
      '',
    )}</div><p class="fine">Waterloo time · tap a day to see the listed dishes. Individual counters may close earlier.</p>
    <a target="_blank" rel="noopener noreferrer" href="${esc(v.url)}">Official hours</a>`;
}

export function recipeView(item, next, canPlan, planned = false) {
  const record = recipeFor(item);
  const tags = item.tags.filter((label) => labels.includes(label));
  return `<div class="kRecipe">
    ${tags.length ? `<p class="kOpen">${esc(tags.join(' · '))}</p>` : ''}
    ${planned ? control('tray', 'In my day · Review or log', 'secondary') : canPlan ? control('plan', 'Plan this meal', 'secondary') : ''}
    ${
      record
        ? `<details open><summary>Ingredients</summary><p>${esc(record.ingredients || 'No ingredient list available.')}</p>
    <strong>Waterloo’s “Contains” list</strong><p>${esc(record.contains.join(', ') || 'No list available')}</p></details>`
        : '<p>Ingredient information unavailable.</p>'
    }
    <p class="fine">Recipes can change. Ask staff about allergens and cross-contact before ordering.</p>
    ${next.length ? `<details><summary>Other listed dates</summary><div class="kOptions">${next.map((day) => jump(day, shortDate(day))).join('')}</div></details>` : ''}
    </div>`;
}

export function libraryView(items, dates) {
  if (!items.length)
    return '<p>Tap a heart in Menu to save a dish and its location here.</p>';
  return `<p class="fine">Dates from the menus on this device. Tap a date to browse that outlet.</p>${items
    .map(
      (item, i) => `<section class="kSaved"><strong>${esc(item.name)}</strong>
    <p>${esc(campusVenue(item.venueId)?.name || item.venueId)} · ${esc(item.station || 'Value Picks')}</p>
    <div class="kOptions">${dates[i].length ? dates[i].map((day) => `<button data-outlet-day="${day}" data-id="${esc(item.venueId)}" class="dateJump">${shortDate(day)}</button>`).join('') : 'No upcoming listing found'}</div>
    <button class="textBtn" data-unsave="${i}">Remove from saved</button></section>`,
    )
    .join('')}${errorLine}`;
}

export function dayButton(profile, date, allowance) {
  const rows = plansFor(profile, date);
  const { total, missing } = planSummary(rows, allowance);
  const left = allowance - total;
  const summary = missing
    ? 'Check prices'
    : left < 0
      ? money(-left) + ' over'
      : money(left) + ' free';
  return `<button class="kToday" data-kitchen="tray">${icon('calendar')}<span>${rows.length ? 'My day · ' + rows.length + ' planned' : 'Plan my day'}</span><b>${rows.length ? summary : 'Browse meals'}</b>${icon('right', 16)}</button>
    <div class="wpLaunch"><button class="cbEntry" data-break="open">${icon('clock', 18)}<span>Between classes</span></button>
    <button class="cbEntry" data-hub="home">${icon('calendar',18)}<span>Weekly planner</span></button></div>
    <div class="weekShortcuts">
      <button class="textBtn" data-kitchen="week">${icon('calendar', 16)} Week ahead</button>
      <button class="textBtn" data-kitchen="forecast">Term forecast ${icon('right', 16)}</button>
    </div>`;
}

export function trayView({ profile, date, today, available, allowance }) {
  const rows = plansFor(profile, date);
  const { remaining, total, missing } = planSummary(rows, allowance);
  const upcoming = [
    ...new Set(
      (profile.tray || [])
        .filter((row) => row.date >= today && row.term === profile.term && row.date !== date)
        .map((row) => row.date),
    ),
  ].sort();
  const left =
    remaining == null
      ? 'Outside dining days'
      : remaining < 0
        ? money(-remaining) + ' over budget'
        : money(remaining) + ' left';
  return `<p class="kContext">${shortDate(date)} · Waterloo time</p>
    <section class="kTotals">
      <div><span>Planned debits</span><strong>${money(total)}${missing ? ' + ?' : ''}</strong></div>
      <div><span>${missing ? 'Before missing prices' : 'After planned meals'}</span><strong>${left}</strong></div>
    </section>
    <p class="fine">${missing ? missing + ' missing ' + (missing === 1 ? 'price. ' : 'prices. ') : ''}Planning leaves your balance unchanged. Log each receipt once.</p>
    <div class="weekNav">${control('week', 'Week ahead', 'secondary')}${rows.length ? control('repeat', 'Repeat this day', 'secondary') : ''}</div>
    ${rows
      .map((row, i) => {
        const warning = checkSlot(row, profile, available);
        return `<section class="kPlanned">
        <div><span>${timeText(row.time)}</span><b>${row.cents === null ? 'At counter' : money(row.cents) + (row.entered ? ' · yours' : ' est.')}</b></div>
        <h3>${esc(row.name)}</h3><p>${esc([campusVenue(row.venueId)?.name, row.station].filter(Boolean).join(' · '))}</p>
        ${warning ? `<p class="kWarn">${esc(warning)} · Check with the outlet</p>` : ''}
        ${row.classBreak ? `<button class="textBtn" data-break-timeline="${i}">View class timeline</button>` : ''}
        <div class="kOptions">
        ${row.date === today ? `<button class="kDayBtn" data-finish="${i}">Log receipt</button>` : ''}
        ${
          row.classBreak
            ? `<button class="textBtn" data-break-replan="${i}">Replan</button>`
            : !warning
              ? `<button class="textBtn" data-adjust="${i}">Edit</button>`
              : ''
        }
        ${allowance != null && !row.classBreak ? `<button class="textBtn" data-swap="${i}">Swap</button>` : ''}
        <button class="textBtn" data-drop="${i}">Remove</button></div>
      </section>`;
      })
      .join('')}
    ${!rows.length ? '<p>Choose a dish in Menu and tap <b>Plan this meal</b> to add it here.</p>' : ''}
    ${errorLine}
    ${allowance > 0 ? `<div class="weekNav">${control('single', 'Find one meal', 'secondary')}${!rows.length ? control('pairs', 'Find two meals', 'primary') : ''}</div>` : ''}
    ${control('browse', 'Browse this day’s menu', 'secondary spaced')}
    ${control('forecast', 'What if I spend more?', 'textBtn spaced')}
    ${upcoming.length ? `<h3>Other planned days</h3><div class="kOptions">${upcoming.map((day) => `<button class="dateJump" data-tray-day="${day}">${shortDate(day)}</button>`).join('')}</div>` : ''}`;
}

export function planForm(item, day, time, posted, cost) {
  return `<form id="kPlan">
    <h3>${esc(item.name)}</h3>
    <p>${esc(campusVenue(item.venueId).name)} · ${shortDate(day)}</p>
    <p class="fine">Outlet hours · ${esc(scheduleFor(item, day))}</p>
    <label for="kWhen">Planned time in Waterloo</label><input class="input" type="time" id="kWhen" required value="${time}">
    ${
      cost === null
        ? `<label for="kPosted">Posted price before tax ($) · optional</label>
      <input class="input" id="kPosted" inputmode="decimal" value="${esc(posted)}" placeholder="Check at counter">`
        : ''
    }
    <p class="kEstimate" id="kProjection" aria-live="polite"></p><p class="fine">Only recording a receipt changes your balance. Check the station before you go.</p>
    ${errorLine}<button class="primary">Save to my day</button></form>`;
}

export function logForm(row) {
  return `<form id="kLog"><h3>${esc(row.name)}</h3><p>${esc(campusVenue(row.venueId)?.name)} · ${shortDate(row.date)}</p>
    <label for="kPaid">Receipt amount ($)</label>
    <input class="input" id="kPaid" inputmode="decimal" required value="${row.cents === null ? '' : (row.cents / 100).toFixed(2)}">
    <label for="kMethod">Payment</label>
    <select id="kMethod"><option value="watcard">Deduct from meal funds</option><option value="other">Other / out of pocket</option><option value="included">Already in my balance</option></select>
    <p class="fine">Already in Spending? Remove this plan instead of logging the purchase twice.</p>
    ${errorLine}<button class="primary">Record and finish</button></form>`;
}
