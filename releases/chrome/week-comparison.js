import { previewWeek, pairKey } from './weekly-builder.js';
import { money, dateLabel } from './planner.js';
import { button, price, plural } from './hub-view.js';

// Keep skipped days and explicit choices intact. A higher proposed cap is
// only applied to the draft after the student chooses it.
export function coverageSteps(week) {
  const options = week.rows.filter((day) => day.choices.length && !day.skip);
  const pins = options.filter((day) => day.pin);
  const free = options
    .filter((day) => !day.pin)
    .sort((a, b) => a.minimum - b.minimum || a.date.localeCompare(b.date));
  const steps = [];
  let cents = pins.reduce((sum, r) => sum + r.minimum, 0);
  const days = pins.map((r) => r.date);
  if (days.length) steps.push({ days: [...days], cents });
  for (const row of free) {
    cents += row.minimum;
    days.push(row.date);
    steps.push({ days: [...days].sort(), cents });
  }
  return steps;
}

export function inspectCap(week) {
  const steps = coverageSteps(week);
  const remaining = steps.find((step) => step.days.length > week.covered);
  const all = steps.at(-1);
  const limit = week.options.limit;
  const held = week.rows.filter((row) => row.pin).length;
  const blocked = week.rows.filter((row) => row.reason === 'Weekly cap reached');
  const cheap = week.rows
    .filter((row) => row.included)
    .reduce((sum, row) => sum + row.minimum, 0);
  return {
    steps,
    remaining,
    all,
    held,
    blocked,
    cheap,
    possibleSavings: week.total - cheap,
    additional: remaining && limit != null ? Math.max(0, remaining.cents - limit) : null,
    unavailable: week.rows.filter((row) => !row.skip && !row.choices.length).length,
  };
}

function differences(base, other) {
  const changes = [];
  for (const prior of base.rows) {
    const revised = other.rows.find((r) => r.date === prior.date);
    if (!prior.choice && !revised?.choice) continue;
    const priorKey = prior.choice ? pairKey(prior.choice) : null;
    const nextKey = revised?.choice ? pairKey(revised.choice) : null;
    if (priorKey !== nextKey || prior.choice?.total !== revised?.choice?.total) {
      changes.push({
        date: prior.date,
        before: prior.choice?.total,
        after: revised?.choice?.total,
        swapped: !!(prior.choice && revised?.choice),
      });
    }
  }
  return changes;
}

export function strategySummary(base, week, title) {
  const selected = week.rows.filter((row) => row.choice);
  return {
    title,
    week,
    counters: new Set(selected.flatMap((row) => row.choice.items.map((i) => i.venueId))).size,
    saved: selected.reduce((n, row) => n + row.choice.favourites, 0),
    together: selected.filter((row) => row.choice.together).length,
    changes: differences(base, week),
  };
}

export function compareStrategies(state, base, clock, available) {
  const keys = ['cheap', 'variety', 'favourites'];
  const labels = ['Lowest price', 'Fewer repeats', 'Saved dishes'];
  const comparisons = [];
  for (const [index, style] of keys.entries()) {
    const options = { ...base.options, style };
    const revised = previewWeek(state, options, clock, available, base.edits);
    // A different ranking can surface different shortlist entries. Never
    // silently replace an explicitly pinned meal with another suggestion.
    if (
      base.rows.some((day) => day.pin && !revised.rows.find((d) => d.date === day.date)?.pin)
    )
      continue;
    comparisons.push(strategySummary(base, revised, labels[index]));
  }
  return comparisons;
}

function stepText(week, step) {
  const extra = step.cents - week.options.limit;
  return `${plural(step.days.length, 'day')} · ${money(step.cents)} cap (+${money(extra)})`;
}

function coverageView(week, info) {
  const { remaining, all, held, unavailable, steps } = info;
  const more = steps.filter((step) => step.days.length > week.covered);
  if (!steps.length)
    return `<p>Adjust times, daily savings or filters to find a pair first.</p>`;
  return `<div class="wpHero">
    <small>Minimum across suggested pairs</small>
    <strong>${price(all.cents)}</strong>
    <span>${plural(all.days.length, 'eligible day')} · ${held} pinned</span>
    </div>
    ${unavailable ? `<p class="fine">${plural(unavailable, 'day')} left out for schedule, menu or daily budget reasons.</p>` : ''}
    ${
      remaining
        ? `<h3>Try a different cap</h3>
      <p class="fine">Keep your times, pins and daily savings. A higher cap can change which days fit.</p>
      ${more.map((step) => button('capStep', stepText(week, step), 'wpLink', `data-cents="${step.cents}"`)).join('')}`
        : `<p>All eligible days fit.</p>`
    }`;
}

function strategyCard(option, i) {
  const { title, week, changes, counters, together, saved } = option;
  return `<section class="wpCard">
    <div class="wpLine"><b>${title}</b><span>${money(week.total)}</span></div>
    <p>${plural(week.covered, 'day')} · ${plural(week.distinct, 'dish')} · ${plural(counters, 'counter')}</p>
    <small>${saved} saved picks · ${plural(together, 'same-building day')}</small>
    ${
      changes.length
        ? `<details><summary>${plural(changes.length, 'date')} would change</summary>
      ${changes
        .map(
          (row) => `<div class="wpLine">
        <b>${dateLabel(row.date)}</b>
        <span>${price(row.before)} → ${price(row.after)}</span>
        </div>`,
        )
        .join('')}
      </details>
      ${button('pickStrategy', 'Preview this option', 'secondary', `data-index="${i}"`)}`
        : '<p class="fine">Same meals as your current preview</p>'
    }
  </section>`;
}

export function compareView(week, strategies) {
  const info = inspectCap(week);
  return `${button('backWeek', '‹ Current preview')}
    ${coverageView(week, info)}
    <h3>Compare priorities</h3>
    <p class="fine">Current preview · ${money(week.total)} for ${plural(week.covered, 'day')}. Each option keeps your current cap and skips.</p>
    ${strategies.length < 3 ? '<p>Some priorities can’t keep a pinned pair. Unpin to compare all three.</p>' : ''}
    ${strategies.map(strategyCard).join('')}
    ${button('backWeek', 'Keep current preview', 'secondary')}`;
}

export function capPrompt(week) {
  const { additional, remaining, possibleSavings, steps } = inspectCap(week);
  if (!steps.length) return '';
  const clue = remaining
    ? `Raise the cap by ${money(additional)} to fit ${plural(remaining.days.length, 'day')}.`
    : possibleSavings
      ? `Other suggested pairs could save ${money(possibleSavings)}.`
      : '';
  return `<div class="wpLine">
    <span class="fine">${clue}</span>
    ${button('compareWeek', 'Compare options')}
  </div>`;
}
