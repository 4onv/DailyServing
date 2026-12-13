import { icon } from './icons.js';
import { money, dateLabel } from './planner.js';
import { dayModes } from './dining-calendar.js';
import { mealLocation } from './weekly-builder.js';
import { listingPrice } from './menu-engine.js';
import { timeText } from './kitchen-view.js';

export const esc = (value) =>
  String(value ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');
export const dateName = (date) =>
  dateLabel(date, { weekday: 'short', day: 'numeric', month: 'short' });
export const price = (cents) => (cents == null ? '—' : money(cents));
export function plural(n, word) {
  const many = word.endsWith('entry')
    ? word.slice(0, -1) + 'ies'
    : word + (word.endsWith('match') || word.endsWith('dish') ? 'es' : 's');
  return `${n} ${n === 1 ? word : many}`;
}
export const button = (key, title, cls = 'textBtn', attr = '') =>
  `<button type="button" data-hub="${key}" class="${cls}" ${attr}>${title}</button>`;
const amount = (cents) => (cents == null ? '' : (cents / 100).toFixed(2));
const selected = (b) => (b ? 'selected' : '');
const checked = (b) => (b ? 'checked' : '');
const dayAttr = (date) => `data-date="${date}"`;
const tick = (name, title, on) =>
  `<label class="setting"><span class="grow">${title}</span><input type="checkbox" name="${name}" ${checked(on)}></label>`;
const dateField = (name, title, value, min, max) =>
  `<label>${title}<input class="input" type="date" name="${name}" value="${value}" min="${min}" max="${max}" required></label>`;
export const errorLine = '<p class="wpError" role="alert" id="wpError" tabindex="-1"></p>';
export const back = () => button('home', '‹ Weekly planner');
export function hubHome(days, checks, held, until) {
  const count = checks.filter((d) => d.attention).length;
  const link = (key, label, info) =>
    button(
      key,
      `<span><b>${label}</b><small>${info}</small></span>${icon('right', 18)}`,
      'wpLink',
    );
  return `<div class="wpHero"><small>Next allowance · ${dateName(days[0].date)}</small>
    <strong>${money(days[0].cents)}</strong>
    ${held ? `<span>${money(held)} set aside until ${dateLabel(until)}</span>` : `<span>${plural(days.length, 'dining day')} left</span>`}
    ${button('build', 'Build my week', 'primary')}</div>
    ${link('calendar', 'Dining calendar', 'Set days away, long days and reserves')}
    ${link('check', 'Plan check', count ? `${plural(count, 'day')} to review` : checks.length ? `${plural(checks.length, 'day')} checked` : 'Check times, prices and budget')}
    ${link('prices', 'My price book', 'Compare your receipts by dish')}
    ${link('trends', 'Spending trends', 'Compare 7 or 30 days with the prior period')}`;
}

export function buildForm(opt, min, end) {
  const strategy = (value, label) =>
    `<option value="${value}" ${selected(opt.style === value)}>${label}</option>`;
  return `<form id="wpBuild">
    <p>Up to seven days of lunch and dinner. Days with plans stay untouched.</p>
    ${dateField('start', 'Start on', opt.start, min, end)}
    <div class="wpFields">
      <label>Lunch · ET<input class="input" type="time" name="first" value="${opt.first}" required></label>
      <label>Dinner · ET<input class="input" type="time" name="second" value="${opt.second}" required></label>
      <label>Save daily ($)<input class="input" inputmode="decimal" name="reserve" value="${amount(opt.reserve)}" required></label>
      <label>Week cap ($)<input class="input" inputmode="decimal" name="limit" value="${amount(opt.limit)}" placeholder="Optional"></label>
    </div>
    <p class="fine">Save daily leaves room for extras. The cap covers new pairs only.</p>
    <label>Prioritize<select name="style">
      ${strategy('variety', 'Fewer repeats')}${strategy('cheap', 'Lowest price')}${strategy('favourites', 'Saved dishes')}
    </select></label>
    ${tick('weekdays', 'Weekdays only', opt.weekdays)}
    ${tick('sameBuilding', 'Both meals in one building', opt.sameBuilding)}
    ${errorLine}
    <button class="primary" type="submit">Preview week</button>
    ${back()}
  </form>`;
}

export function weekPreview(week, photo, plan, comparison) {
  const { total, covered, distinct, options, rows } = week;
  const dish = (item, time) => {
    const picture = photo(item);
    return `<div class="wpDish">
      ${picture ? `<img src="assets/photos/${esc(picture.file)}.webp" alt="">` : ''}
      <div><small>${timeText(time)} · ${esc(mealLocation(item))}</small><b>${esc(item.name)}</b></div>
      <b>${price(listingPrice(item, plan))}</b>
    </div>`;
  };
  const dayCard = (row) => {
    const { date, choice, reason, pin, choices } = row;
    const action = (key, title) => button(key, title, 'textBtn', dayAttr(date));
    const label = `<div class="wpLine"><b>${dateName(date)}</b><span>${choice ? `${price(choice.left)} left` : reason}</span></div>`;
    if (!choice) {
      return `<section class="wpCard wpMuted">${label}
        ${
          choices.length
            ? `<div class="wpActions">${row.skip || pin ? action('auto', 'Try again') : action('skip', 'Skip')}${choices.length > 1 ? action('cycle', 'Next pair') : ''}</div>`
            : reason === 'Already planned'
              ? action('day', 'Open day')
              : ''
        }
        </section>`;
    }
    return `<section class="wpCard">${label}
      ${dish(choice.items[0], options.first)}
      ${dish(choice.items[1], options.second)}
      <div class="wpActions">
        ${choices.length > 1 ? action('cycle', 'Next pair') : ''}
        ${pin ? action('auto', 'Unpin') : action('pin', 'Pin pair')}
        ${action('skip', 'Skip')}
      </div>
    </section>`;
  };
  return `<div class="wpHero" aria-live="polite">
      <small>${dateLabel(rows[0].date)} – ${dateLabel(rows.at(-1).date)} · ${covered} of ${rows.length} days</small>
      <strong>${price(total)}</strong>
      <span>${plural(covered * 2, 'meal')} · ${plural(distinct, 'dish')}${options.limit != null ? ` · ${money(options.limit - total)} under cap` : ''}</span>
    </div>
    <p class="fine">Estimates from available listings. Check hours and prices before leaving. Pinning gives a pair priority under the cap.</p>
    ${comparison}
    ${button('adjust', 'Edit times & budget', 'secondary')}
    ${rows.map(dayCard).join('')}
    ${errorLine}
    ${covered ? button('saveWeek', `Save ${covered * 2} meals`, 'primary') : button('adjust', 'Adjust my week', 'primary')}
    <p class="fine">Planning leaves your balance unchanged.</p>`;
}

export function savedWeek(receipt, total) {
  const days = [...new Set(receipt.added.map((row) => row.date))];
  return `<div class="wpHero"><small>Added to My day</small><strong>${plural(receipt.added.length, 'meal')}</strong>
    <span>${money(total)} planned across ${plural(days.length, 'day')}</span></div>
    <p>Your balance hasn’t changed. Log each meal when you buy it.</p>
    ${button('check', 'Check all plans', 'primary')}
    ${button('day', 'Open ' + dateName(days[0]), 'secondary', dayAttr(days[0]))}
    ${errorLine}${button('undo', 'Undo this batch')}`;
}

export function checkView(days, onlyIssues) {
  const count = days.filter((d) => d.attention).length;
  function report(day) {
    const { date, issues, checked: items, latest } = day;
    const overview = latest.missing
      ? 'Incomplete prices'
      : latest.remaining == null
        ? 'No allowance'
        : `${price(latest.total)} of ${price(day.allowance)}`;
    return `<section class="wpCard"><div class="wpLine"><b>${dateName(date)}</b><span>${overview}</span></div>
    ${issues.length ? `<b class="wpWarning">${issues.join(' · ')}</b>` : ''}
    ${items
      .map(
        ({ row, flags, changed, updated }, index) => `
      <div class="wpCheck">
        <small>${timeText(row.time)} · ${esc(mealLocation(row))}</small>
        <div class="wpLine"><b>${esc(row.name)}</b><span>${price(row.cents)}</span></div>
        ${flags.length ? `<span class="wpWarning">${flags.join(' · ')}</span>` : ''}
        ${changed ? button('refresh', `Use ${price(updated)} estimate`, 'textBtn', `${dayAttr(date)} data-index="${index}"`) : ''}
      </div>`,
      )
      .join('')}
    ${button('day', 'Review day', 'textBtn', dayAttr(date))}
    </section>`;
  }
  return `${back()}
    <p>${days.length ? (count ? `${count} of ${days.length} planned days need a look.` : 'No issues found in available listings.') : 'No upcoming meals. Build a week or use My day.'}</p>
    ${days.length ? '<p class="fine">Checks menu listings, food preferences, hours and estimates. Confirm availability at the counter.</p>' : button('build', 'Build my week', 'primary')}
    ${count ? button('toggleIssues', onlyIssues ? 'Show all days' : 'Only show issues', 'secondary') : ''}
    ${errorLine}
    ${days
      .filter((d) => !onlyIssues || !count || d.attention)
      .map(report)
      .join('')}`;
}

const modeOptions = (mode, short = false) =>
  Object.entries(dayModes)
    .map(
      ([id, item]) =>
        `<option value="${id}" ${selected(mode === id)}>${short ? item.short : item.name}</option>`,
    )
    .join('');

export function scheduleView(preview, offset, draft) {
  const { changes, projected, warnings, held, changed } = preview;
  const rows = changes.slice(offset, offset + 7);
  const next = projected[0];
  function row(day) {
    const notes = [
      day.holiday ? 'Holiday' : '',
      day.planned ? plural(day.planned, 'meal') : '',
      day.needsReview ? 'Review plans' : '',
    ].filter(Boolean);
    return `<div class="wpDate">
      <div><label for="date${day.date}">${dateName(day.date)}</label>
        ${notes.length ? `<small class="${day.needsReview ? 'wpWarning' : ''}">${notes.join(' · ')}</small>` : ''}</div>
      <select id="date${day.date}" data-calendar="${day.date}">${modeOptions(day.mode, true)}</select>
      <div class="wpCost">${day.before !== day.after ? `<small><s>${price(day.before)}</s></small>` : ''}<b>${day.after == null ? 'Off' : price(day.after)}</b></div>
    </div>`;
  }
  return `<div class="wpLine">
    <b>${plural(projected.length, 'dining day')}</b>
    <span>${next ? `${dateName(next.date)} · ${price(next.cents)}` : 'All days off'}</span>
    </div>
    <p class="fine">Half, full and long days get 1, 2 and 3 shares. Usual follows your weekend and holiday settings.</p>
    <div class="wpActions">
      ${button('repeat', 'Edit a range', 'secondary')}
      ${button('hold', draft.hold ? 'Edit reserve' : 'Set reserve', 'secondary')}
    </div>
    ${held ? `<p class="wpWarning">${money(held)} held until ${dateLabel(draft.hold.until)}</p>` : ''}
    ${rows.map(row).join('')}
    ${
      changes.length > 7
        ? `<div class="wpLine">
      ${button('prev', '‹ Earlier', 'textBtn', offset === 0 ? 'disabled' : '')}
      <small>${offset + 1}–${offset + rows.length} of ${changes.length}</small>
      ${button('next', 'Later ›', 'textBtn', offset + 7 >= changes.length ? 'disabled' : '')}
    </div>`
        : ''
    }
    <p class="fine" aria-live="polite">${plural(changed, 'allowance')} changed. ${warnings.length ? `${plural(warnings.length, 'day')} to review in Plan check.` : ''} Saved meals stay in place.</p>
    ${errorLine}
    ${button('saveCalendar', 'Save calendar', 'primary')}
    ${button('resetCalendar', 'Preview usual days with no reserve')}
    ${button('home', 'Discard & go back')}`;
}

export function rangeForm(days, offset) {
  const min = days[0].date,
    max = days.at(-1).date;
  return `<form id="wpRange">
    ${dateField('start', 'From', days[offset].date, min, max)}
    ${dateField('end', 'Through', days[Math.min(offset + 6, days.length - 1)].date, min, max)}
    <label>Apply to<select name="pattern">
      <option value="all">Every day</option>
      <option value="weekdays">Weekdays</option>
      <option value="weekends">Weekends</option>
      <option value="weekly">Same weekday as first date</option>
    </select></label>
    <label>Day type<select name="mode">${modeOptions('away')}</select></label>
    ${errorLine}<button class="primary" type="submit">Preview changes</button>
    ${button('resume', 'Cancel')}</form>`;
}

export function holdForm(preview, draft, today) {
  const days = preview.changes.filter((day) => day.date > today);
  if (!days.length)
    return `<p>No later dates in this term.</p>${button('resume', 'Back to calendar')}`;
  const suggested =
    preview.projected.filter((day) => day.date > today).at(-1)?.date || days.at(-1).date;
  return `<form id="wpHold">
    <p>Take money out of your daily estimates until a big day. Your card can still spend it.</p>
    <label>Keep aside ($)<input class="input" inputmode="decimal" name="amount" value="${amount(draft.hold?.cents)}" required></label>
    ${dateField('until', 'Return to the budget on', draft.hold?.until || suggested, days[0].date, days.at(-1).date)}
    <p class="fine">From that morning the money is shared across remaining dining days. Future estimates exclude it until then.</p>
    ${errorLine}
    <button class="primary" type="submit">Preview reserve</button>
    ${draft.hold ? button('clearHold', 'Remove reserve', 'secondary') : ''}
    ${button('resume', 'Cancel')}
  </form>`;
}
