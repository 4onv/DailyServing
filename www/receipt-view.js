import { back, button, esc, plural, price } from './hub-view.js';
import { mealLocation } from './weekly-builder.js';
import { dateLabel, money } from './planner.js';
import { payments } from './receipt-book.js';

const option = (v, title, selected) =>
  `<option value="${v}" ${String(selected) === v ? 'selected' : ''}>${title}</option>`;
const line = (name, value) =>
  `<div class="wpLine"><span>${esc(name)}</span><b>${esc(value)}</b></div>`;
const delta = (cents) =>
  cents === 0 ? 'Same amount' : `${money(Math.abs(cents))} ${cents > 0 ? 'more' : 'less'}`;
const interval = (period) => `${dateLabel(period.start)} – ${dateLabel(period.end)}`;

function paymentFilter(payment) {
  return `<label>Payment<select name="payment">${option('', 'All', payment)}
    ${Object.entries(payments)
      .map(([key, name]) => option(key, name, payment))
      .join('')}</select></label>`;
}

export function pricesForm(filter) {
  return `${back()}
    <form id="wpPrices">
      <label>Dish or counter<input class="input" name="query" type="search" value="${esc(filter.query)}" placeholder="Search receipts"></label>
      <div class="wpFields">
        <label>Period<select name="range">
          ${option('term', 'Term', filter.range)}
          ${option('30', '30 days', filter.range)}
          ${option('7', '7 days', filter.range)}
        </select></label>
        ${paymentFilter(filter.payment)}
      </div>
      <label>Sort by<select name="order">${option('recent', 'Most recent', filter.order)}
        ${option('often', 'Most ordered', filter.order)}${option('spent', 'Total spent', filter.order)}
        ${option('spread', 'Biggest price range', filter.order)}</select></label>
    </form>
    <div id="wpPriceList"></div>
    ${button('trends', 'See spending trends', 'secondary')}`;
}

export function priceList(book, page) {
  const { dishes, unnamed, named } = book;
  const start = page * 10;
  const results = dishes.slice(start, start + 10);
  const row = (dish, i) => {
    const details =
      dish.count === 1
        ? dateLabel(dish.last.date)
        : `${dish.count} entries · ${money(dish.median)} median`;
    return button(
      'dish',
      `<span><b>${esc(dish.name)}</b>
      <small>${esc(payments[dish.payment])} · ${details}</small></span>
      <span>${money(dish.last.cents)}<small>Latest</small></span>`,
      'wpLink',
      `data-index="${start + i}"`,
    );
  };
  return `<p class="fine" role="status">${plural(dishes.length, 'match')} · ${named} named entries in period${unnamed ? ` · ${unnamed} unnamed excluded` : ''}</p>
    ${
      results.length
        ? results.map(row).join('')
        : `<p>${named ? 'Try another dish or counter.' : 'Log a meal or name a purchase in Spending to start a price history.'}</p>`
    }
    ${
      dishes.length > 10
        ? `<div class="wpLine">
      ${button('less', 'Previous', 'textBtn', page ? '' : 'disabled')}
      <small>${start + 1}–${start + results.length} of ${dishes.length}</small>
      ${button('more', 'Next', 'textBtn', start + 10 >= dishes.length ? 'disabled' : '')}
    </div>`
        : ''
    }`;
}

export function dishView(dish, matches, date, limit) {
  const { last, previous, difference } = dish;
  return `${button('pricesBack', '‹ My price book')}
    <div class="wpHero"><small>${esc(payments[dish.payment])} · ${dateLabel(last.date)}</small>
      <strong>${money(last.cents)}</strong>
      <span>${esc(last.location || 'Unknown location')}</span>
      ${previous ? `<span>${delta(difference)} vs ${dateLabel(previous.date)} here</span>` : ''}
    </div>
    <section class="wpCard">
      ${line('Total paid', money(dish.total))}
      ${line('Median', money(dish.median))}
      ${line('Range', `${money(dish.min)} – ${money(dish.max)}`)}
    </section>
    <p class="fine">Same name and payment type. Receipt totals can include extras or different portions.</p>
    <h3>By counter</h3>
    ${dish.counters
      .map(
        (counter) => `<section class="wpCard">
      <b>${esc(counter.name)}</b>
      ${line(`${plural(counter.count, 'entry')} · median`, money(counter.median))}
      ${line('Latest · ' + dateLabel(counter.date), money(counter.latest))}
    </section>`,
      )
      .join('')}
    <h3>${dateLabel(date)} listings</h3>
    ${
      matches.length
        ? `<p class="fine">Estimated meal funds on your current plan</p>
      ${matches
        .map(({ item, estimate }, i) =>
          button(
            'listing',
            `<span>${esc(mealLocation(item))}</span><b>${estimate == null ? 'Check price' : money(estimate)}</b>`,
            'wpLink',
            `data-index="${i}"`,
          ),
        )
        .join('')}`
        : '<p class="fine">No matching listing for your preferences on this date.</p>'
    }
    <h3>Receipts</h3>
    ${dish.rows
      .slice(0, limit)
      .map((r) =>
        line(`${dateLabel(r.date)} · ${r.location || 'Unknown location'}`, money(r.cents)),
      )
      .join('')}
    ${dish.count > limit ? button('longer', 'More receipts') : ''}`;
}

function ranked(title, rows) {
  const top = rows.slice(0, 5);
  if (!top.length) return '';
  return `<h3>${title}</h3>${top
    .map(
      (row) => `<div class="wpLine">
      <span>${esc(row.name)}<small>${plural(row.count, 'entry')} · ${plural(row.days, 'day')}</small></span>
      <b>${money(row.total)}</b></div>`,
    )
    .join('')}`;
}

export function trendControls(filter) {
  return `${back()}<form id="wpTrends" class="wpFields">
    <label>Compare<select name="length">
      ${option('7', '7 days', filter.length)}${option('30', '30 days', filter.length)}</select></label>
    ${paymentFilter(filter.payment)}</form>
    <div id="wpAnalysis" aria-live="polite"></div>
    ${button('prices', 'Find a dish', 'secondary')}`;
}

function bar(name, cents, peak, explanation) {
  const size = peak ? Math.round(((cents || 0) * 100) / peak) : 0;
  return `<div class="wpBar">
    <span>${name}<small>${explanation}</small></span>
    <span class="wpTrack"><i style="width:${size}%"></i></span>
    <b>${price(cents)}</b></div>`;
}

export function trendsView({ current, previous, difference, dailyChange }) {
  const peak = Math.max(...current.weekdays.map((day) => day.mean || 0));
  const high = Math.max(...current.days.map((day) => day.total));
  return `<div class="wpHero">
    <small>${interval(current)} · Dining</small>
    <strong>${money(current.amount)}</strong>
    <span>${difference === null ? 'Need entries in both periods to compare' : `${delta(difference)} than the prior period`}</span>
  </div>
  <p class="fine">Recorded purchases only. Missing days don’t count toward averages. Today may be incomplete.</p>
  ${[current, previous]
    .map(
      (period) => `<section class="wpCard">
    <b>${interval(period)}</b>
    ${line(`${plural(period.count, 'entry')} · ${plural(period.recorded, 'day')}`, money(period.amount))}
    ${line('Per recorded day', price(period.average))}
    </section>`,
    )
    .join('')}
  ${dailyChange == null ? '' : `<p>${delta(dailyChange)} per recorded day.</p>`}
  ${
    current.recorded
      ? `<h3>Average by weekday</h3>
    ${current.weekdays.map((day) => bar(day.name, day.mean, peak, plural(day.count, 'day'))).join('')}
    ${ranked('Top counters', current.outlets)}${ranked('Top dishes', current.dishes)}
    ${current.unnamed ? `<p class="fine">${plural(current.unnamed, 'unnamed entry')} excluded from dishes.</p>` : ''}
    <details><summary>Daily breakdown</summary>
      ${[...current.days]
        .reverse()
        .filter((day) => day.count)
        .map((day) => bar(dateLabel(day.date), day.total, high, plural(day.count, 'entry')))
        .join('')}
    </details>`
      : '<p>Log meals in Spending to see your patterns.</p>'
  }`;
}
