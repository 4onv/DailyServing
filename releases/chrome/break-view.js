import { campusBuildings } from './campus-data.js';
import { icon } from './icons.js';
import { money, dateLabel, parseMoney } from './planner.js';
import { campusVenue } from './menu-engine.js';
import { timeText } from './kitchen-view.js';
import { buildingCodes, clockText, savedBreaks, minuteOfDay } from './break-planner.js';

const esc = (value) =>
  String(value ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
const at = (minute) => timeText(clockText(minute));
const day = (date) => dateLabel(date, { weekday: 'short', month: 'short', day: 'numeric' });
const active = (yes) => (yes ? ' selected' : '');
const errorLine = '<p class="error" role="alert" id="kitchenError"></p>';

function buildingSelect(field, label, selected) {
  return `<label>${label}
    <select name="${field}" class="input">${buildingCodes
      .map(
        (code) =>
          `<option value="${code}"${active(code === selected)}>${code} · ${esc(campusBuildings[code].name)}</option>`,
      )
      .join('')}</select></label>`;
}

function minuteField(field, label, value, min, max) {
  return `<label>${label}<input class="input" required name="${field}" inputmode="numeric"
    value="${value}" type="number" min="${min}" max="${max}"></label>`;
}

export function breakForm(date, options, profile, today, remaining, missing, previous) {
  const entries = savedBreaks(profile);
  const summary = missing
    ? 'Missing prices'
    : remaining == null
      ? 'Day off'
      : remaining < 0
        ? money(-remaining) + ' over'
        : money(remaining) + ' left';
  return `<div class="cb">
    <div class="cbLead"><span>${day(date)} · ET</span><b>${summary}</b></div>
    ${previous ? `<p class="fine">Replacing ${esc(previous.name)}. Its cost is available to reuse. Your original plan stays until you confirm.</p>` : ''}
    <div class="cbTools">
    <button data-break="library" class="textBtn">Saved breaks · ${entries.length}</button>
    <button data-break="save" class="textBtn">Save break</button></div>
    <form id="breakForm">
    <div class="cbTrip">
      ${buildingSelect('from', 'Leaving', options.from)}
      <button type="button" data-break="reverse" aria-label="Reverse class buildings" class="cbReverse">⇅</button>
      ${buildingSelect('to', 'Next class', options.to)}
    </div>
    <div class="cbFields">
      <label>Class ends<input class="input" type="time" name="start" required value="${options.start}"></label>
      <label>Next class starts<input class="input" type="time" name="end" required value="${options.end}"></label>
    </div>
    <div class="cbFields">
      <label>Keep aside ($)<input class="input" name="reserve" inputmode="decimal" value="${(options.reserve / 100).toFixed(2)}"></label>
      <label>Walking pace<select class="input" name="pace">
        ${[
          ['relaxed', 'Relaxed'],
          ['regular', 'Regular'],
          ['brisk', 'Brisk'],
        ]
          .map(
            ([id, name]) =>
              `<option value="${id}"${active(id === options.pace)}>${name}</option>`,
          )
          .join('')}
      </select></label>
    </div>
    <details class="cbAdjust">
      <summary id="breakSettings">${minutesSummary(options)}</summary>
      <div class="cbFields cbThree">
      ${minuteField('queue', 'Queue', options.queue, 0, 60)}
      ${minuteField('eat', 'Eat', options.eat, 1, 90)}
      ${minuteField('buffer', 'Early', options.buffer, 0, 60)}
      </div>
      <p class="fine">Minutes for ordering, eating and getting to class early. Pace options use 60, 75 or 90 metres per minute.</p>
    </details>
    <p class="fine">Estimated walks use 1.3× straight-line building distances. Allow extra time for stairs, delays and detours.${today === date ? ' A break in progress starts now.' : ''}</p>
    ${errorLine}
    <button class="primary" type="submit">Find food on the way</button>
    ${
      previous
        ? '<button type="button" class="secondary spaced" data-break="day">Cancel change</button>'
        : '<button data-break="week" type="button" class="secondary spaced">Check the next 7 days</button>'
    }
    </form></div>`;
}

export function minutesSummary(o) {
  return `Queue ${o.queue}m · Eat ${o.eat}m · Arrive ${o.buffer}m early`;
}

export function readOptions(form) {
  const data = new FormData(form);
  const value = (k) => String(data.get(k) || '').trim();
  const minutes = (k) => (/^\d+$/.test(value(k)) ? Number(value(k)) : NaN);
  return {
    from: value('from'),
    to: value('to'),
    start: value('start'),
    end: value('end'),
    pace: value('pace'),
    queue: minutes('queue'),
    eat: minutes('eat'),
    buffer: minutes('buffer'),
    reserve: parseMoney(value('reserve') || '0'),
  };
}

function photoView(item, photo) {
  const image = photo(item);
  return image ? `<img src="assets/photos/${esc(image.file)}.webp" alt="">` : '';
}

function routeHeader(date, options) {
  return `<div class="cbLead"><span>${day(date)}</span>
    <button class="textBtn" data-break="edit">Edit break</button></div>
    <div class="cbBanner">
      <div><strong>${options.from} → ${options.to}</strong>
      <span>${timeText(options.start)} – ${timeText(options.end)} ET</span></div>
      <b>${minuteOfDay(options.end) - minuteOfDay(options.start)} min</b>
    </div>`;
}

function explain(result) {
  const extra =
    result.shortBy != null
      ? ' You need ' + money(result.shortBy) + ' more.'
      : result.extraMinutes
        ? ' The closest fit needs ' + result.extraMinutes + ' more min.'
        : '';
  return `<section class="cbNone"><h3>Nothing fits yet</h3>
    <p>${esc(result.message)}${extra}</p>
    ${result.maxReserve >= 0 ? `<button data-break="reduce" class="primary">Try keeping ${money(result.maxReserve)} aside</button>` : ''}
    <button class="secondary spaced" data-break="edit">Change time or budget</button>
    <button class="textBtn" data-break="day">Review My day</button>
  </section>`;
}

export function resultsScreen(date, options, result, choices, mode, photo, replacing) {
  const header = routeHeader(date, options);
  if (!choices.length) return `<div class="cb">${header}${explain(result)}${errorLine}</div>`;
  return `<div class="cb">${header}
    <p class="cbMeta">${money(result.limit)} to spend · ${money(options.reserve)} kept aside</p>
    <div class="cbSort" role="group" aria-label="Order meals">
    ${[
      ['walk', 'Least walking'],
      ['price', 'Cheapest'],
      ['saved', 'Saved first'],
    ]
      .map(
        ([id, label]) =>
          `<button data-break-sort="${id}" aria-pressed="${mode === id}">${label}</button>`,
      )
      .join('')}
    </div>
    <p class="fine">Estimated walking time for both legs. Tap a meal for the full timeline.</p>
    ${choices
      .map(
        (trip, i) => `<button class="cbChoice" data-break-choice="${i}">
      ${photoView(trip.item, photo)}
      <span><strong>${esc(trip.item.name)}</strong>
      <small>${esc(campusVenue(trip.item.venueId).name)} · ${trip.via}${trip.favourite ? ' · Saved' : ''}</small>
      <b>${trip.walking} min walking · ${trip.end - trip.arrival} min early</b></span>
      <strong>${money(trip.cents)}</strong>
    </button>`,
      )
      .join('')}
    ${errorLine}
    ${
      replacing
        ? '<button data-break="day" class="secondary spaced">Cancel change</button>'
        : '<button data-break="week" class="secondary spaced">Compare days</button>'
    }
    </div>`;
}

function step(time, title, caption) {
  return `<li><time>${at(time)}</time><div><b>${esc(title)}</b><small>${esc(caption)}</small></div></li>`;
}

function walkCaption(leg, code) {
  return leg.minutes ? 'Walk about ' + leg.minutes + ' min to ' + code : 'Same building';
}

export function itinerary(trip, options, date) {
  return `<ol class="cbTimeline">
    ${step(trip.depart, 'Leave ' + options.from, walkCaption(trip.first, trip.via))}
    ${step(trip.order, 'Order at ' + trip.via, options.queue + ' min to order and collect')}
    ${step(trip.pickup, 'Eat', options.eat + ' min for your meal')}
    ${step(trip.leave, 'Leave ' + trip.via, walkCaption(trip.second, options.to))}
    ${step(trip.arrival, 'Arrive at ' + options.to, trip.end - trip.arrival + ' min before class')}
  </ol><p class="fine">${day(date)} · Waterloo time. Estimated walks and queues. Check the counter before ordering.</p>`;
}

export function detailScreen(trip, options, date, photo, replacing) {
  return `<div class="cb">
    <div class="cbDish">${photoView(trip.item, photo)}<div>
      <strong>${esc(trip.item.name)}</strong><small>${esc(campusVenue(trip.item.venueId).name)}</small>
    </div></div>
    <div class="cbBanner"><div><span>Estimated debit</span><strong>${money(trip.cents)}</strong></div>
      <div><span>After planning</span><strong>${money(trip.left)} left</strong></div></div>
    ${itinerary(trip, options, date)}${errorLine}
    <button class="primary" data-break="add">${replacing ? 'Replace planned meal' : 'Add to My day'}</button>
    <button class="secondary spaced" data-break="results">Back to choices</button>
  </div>`;
}

export function saveForm(options) {
  return `<form id="saveBreakForm" class="cb">
    <label>Break name<input class="input" name="name" value="${options.from} to ${options.to}" maxlength="36" required></label>
    <p>${timeText(options.start)} – ${timeText(options.end)} · ${money(options.reserve)} set aside</p>
    <p class="fine">Saves these buildings, times, pace and budget on this device. Menu options refresh when you reuse it.</p>
    ${errorLine}<button class="primary">Save break</button>
    <button type="button" class="secondary spaced" data-break="edit">Cancel</button>
  </form>`;
}

export function libraryScreen(list) {
  return `<div class="cb">
    ${
      list.length
        ? '<p class="fine">Pick a break to reuse its times and settings on this date.</p>'
        : '<p>No saved breaks yet. Choose your buildings and times, then tap Save break.</p>'
    }
    ${list
      .map(
        (row, i) => `<section class="cbSaved"><button data-break-load="${i}">
      <strong>${esc(row.name)}</strong><small>${row.options.from} → ${row.options.to} · ${timeText(row.options.start)} – ${timeText(row.options.end)}</small>
      </button><button data-break-remove="${i}" aria-label="Remove ${esc(row.name)}" class="textBtn">Remove</button></section>`,
      )
      .join('')}
    ${errorLine}<button class="secondary spaced" data-break="edit">Back to break</button></div>`;
}

export function weekScreen(days, options) {
  const label = {
    off: 'Day off',
    conflict: 'Already planned',
    time: 'Too little time',
    cost: 'Over budget',
    empty: 'No matches',
    past: 'Break ended',
    unknown: 'Check prices',
    full: 'Day is full',
    prices: 'No prices',
  };
  return `<div class="cb">${routeHeader(days[0].date, options)}
    <p class="fine">Best match per day. Tap any date to review it. Only meals you add will be planned.</p>
    ${days
      .map(
        ({ date, top, reason }) => `<button class="cbWeek" data-break-date="${date}">
      <span><b>${day(date)}</b><small>${top ? esc(top.item.name) : label[reason]}</small></span>
      ${top ? `<span><b>${money(top.cents)}</b><small>${top.walking} min walk</small></span>` : icon('right', 16)}
    </button>`,
      )
      .join('')}${errorLine}
  </div>`;
}
