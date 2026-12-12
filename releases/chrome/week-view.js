import { money, dateLabel } from './planner.js';
import { timeText } from './kitchen-view.js';
import { campusVenue } from './menu-engine.js';

const esc = (s) =>
  String(s)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');
const short = (date) => dateLabel(date, { weekday: 'short', month: 'short', day: 'numeric' });
const back =
  '<p class="error" role="alert" id="kitchenError"></p><button data-kitchen="returnDay" class="secondary spaced">Back to my day</button>';

export function swapsView(row, choices, photo, missing) {
  const intro = `<p class="kContext">${short(row.date)} · ${timeText(row.time)} ET</p>
    <div class="weekHead"><small>Replacing</small><b>${esc(row.name)}</b>
    <span>${row.cents == null ? 'Price unknown' : money(row.cents)} · ${esc(campusVenue(row.venueId)?.name || '')}</span></div>`;
  if (!choices.length)
    return (
      intro +
      '<p>' +
      (missing
        ? 'Add prices for the other planned meals first.'
        : 'No other priced dishes fit this time, your preferences and the day’s budget. Try editing the time.') +
      '</p>' +
      back
    );
  return (
    intro +
    '<p class="fine">Same time, lowest estimate first. Tap a dish to replace your meal.</p>' +
    choiceRows(choices, photo, 'replace') +
    back
  );
}

function choiceRows(choices, photo, action) {
  return choices
    .map(({ item, cents, left, saving, saved }, i) => {
      const img = photo(item);
      const delta =
        saving == null
          ? 'Listed price'
          : saving > 0
            ? 'Save ' + money(saving)
            : saving < 0
              ? money(-saving) + ' more'
              : 'Same cost';
      return `<button type="button" class="weekRow swapRow" data-${action}="${i}">
        ${img ? `<img alt="" src="assets/photos/${esc(img.file)}.webp">` : ''}
        <span class="weekGrow"><strong>${esc(item.name)}</strong>
        <small>${esc(campusVenue(item.venueId)?.name)}${saved ? ' · Saved' : ''}</small>
        <b>${delta} · ${money(left)} left</b></span><strong>${money(cents)}</strong>
      </button>`;
    })
    .join('');
}

export function singleView(date, time) {
  return (
    `<form id="singleForm"><p class="kContext">${short(date)} · Waterloo time</p>
    <div class="pairFields">
    <label>Meal time<input class="input" type="time" id="singleTime" value="${time}"></label>
    <label>Keep aside ($)<input class="input" inputmode="decimal" id="singleReserve" value="0"></label>
    </div>
    <div id="singleResults" aria-live="polite"></div></form>` + back
  );
}

export function singleResults(choices, photo) {
  return choices.length
    ? '<p class="fine">Tap to add a new dish. Estimated amounts left include your reserve.</p>' +
        choiceRows(choices, photo, 'single')
    : '<p>No new priced dishes fit. Try a different time or a smaller reserve.</p>';
}

export function repeatView(source, days) {
  return (
    `<p class="kContext">From ${short(source[0].date)} · Waterloo time</p>
    <div class="weekHead">${source
      .map((r) => `<span>${timeText(r.time)} · ${esc(r.name)}</span>`)
      .join('')}</div>
    <p class="fine">Tap an available day to copy these meals. We check listed prices, hours and your budget. Existing plans stay put.</p>` +
    (days.length
      ? days
          .map(({ date, preview, alternative }) =>
            alternative
              ? `<button class="weekRow" data-alternate="${date}"><strong>${short(date)}</strong>
      <span><small>${esc(preview.reason)}</small><b>See other pairs</b></span></button>`
              : `<button class="weekRow" data-repeat-date="${date}" ${preview.reason ? 'disabled' : ''}>
        <strong>${short(date)}</strong><span>${
          preview.reason
            ? esc(preview.reason)
            : `<b>${money(preview.total)} total</b><small>${money(preview.left)} left</small>`
        }</span></button>`,
          )
          .join('')
      : '<p>No later dates this term.</p>') +
    back
  );
}

export function weekView(days) {
  const sum = (key) => days.reduce((n, d) => n + (d[key] || 0), 0);
  const incomplete = days.some((d) => d.changed || d.missing);
  return (
    `<section class="kTotals">
    <div><span>Allocated</span><strong>${money(sum('allowance'))}</strong></div>
    <div><span>Planned</span><strong>${money(sum('total'))}${incomplete ? ' *' : ''}</strong></div></section>
    <p class="fine">${incomplete ? '* Check flagged prices or listings. ' : ''}Tap a day to see its meals. Bars show how much of each allowance is planned.</p>` +
    days
      .map((d) => {
        const info =
          d.changed || d.missing
            ? 'Check meal'
            : d.remaining == null
              ? 'Day off'
              : d.remaining < 0
                ? money(-d.remaining) + ' over'
                : money(d.remaining) + ' left';
        const ratio = d.allowance
          ? Math.min(100, (100 * d.total) / d.allowance)
          : d.total
            ? 100
            : 0;
        const alert =
          d.changed || d.missing || d.remaining < 0 || (d.count && d.remaining == null);
        return `<button data-tray-day="${d.date}" class="weekRow ${alert ? 'weekAlert' : ''}">
        <span class="weekGrow"><strong>${short(d.date)}</strong>
        <small>${d.count ? d.count + (d.count === 1 ? ' meal' : ' meals') + ' · ' + money(d.total) : 'No meals yet'}</small>
        <progress value="${ratio}" max="100" aria-label="Planned share of allowance"></progress></span>
        <b>${info}</b></button>`;
      })
      .join('') +
    back
  );
}
