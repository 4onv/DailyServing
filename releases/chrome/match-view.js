import { button, esc, price, errorLine, plural } from './hub-view.js';
import { payments } from './receipt-book.js';
import { mealLocation } from './weekly-builder.js';
import { timeText } from './kitchen-view.js';
import { dateLabel } from './planner.js';

function receiptSummary(entry) {
  const when = `${dateLabel(entry.date)}${entry.time ? ' · ' + esc(entry.time) : ''}`;
  return `<div class="wpLine"><b>${when}</b><span>${price(entry.cents)}</span></div>
    <small>${esc(entry.location || 'Unknown counter')} · ${esc(payments[entry.payment || 'watcard'])}</small>`;
}

export function matchPrompt(count) {
  if (!count) return '';
  return `<div class="wp"><section class="wpCard">
    <b>Already in Spending?</b>
    <p>${plural(count, 'possible match')} today. Check before logging this again.</p>
    ${button('matches', 'Review receipts', 'secondary')}
  </section></div>`;
}

export function matchesView(groups) {
  function meal({ row, options }, i) {
    return `<section class="wpCard">
      <small>${timeText(row.time)} · ${esc(mealLocation(row))}</small>
      <div class="wpLine"><b>${esc(row.name)}</b><span>${price(row.cents)} est.</span></div>
      ${options
        .map(
          (option, j) => `
        <div class="wpCheck">${receiptSummary(option.entry)}
          <p class="fine">Matches · ${option.signals.join(' · ')}</p>
          ${option.alternatives ? `<span class="wpWarning">Could also fit ${plural(option.alternatives, 'other plan')}.</span>` : ''}
          ${button('compareReceipt', 'Compare receipt', 'secondary', `data-group="${i}" data-index="${j}"`)}
        </div>
      `,
        )
        .join('')}
    </section>`;
  }
  const explanation = groups.length
    ? 'These receipts share a dish name or counter with a meal you planned. Only link one if you recognize it.'
    : 'No unused dining receipts match today’s planned dishes or counters.';
  return `<p>${explanation}</p>
    ${groups.map(meal).join('')}
    ${button('todayMeals', 'Back to My day')}`;
}

export function comparisonView(choice) {
  const { row, entry, named, alternatives } = choice;
  return `<div class="wpHero"><small>Planned · ${timeText(row.time)}</small>
    <b>${esc(row.name)}</b><span>${esc(mealLocation(row))}</span>
    <span>${price(row.cents)} estimated</span></div>
    <section class="wpCard">
      <small>In Spending</small>
      ${receiptSummary(entry)}
      <p>${esc(entry.name)}</p>
    </section>
    ${alternatives ? '<p class="wpWarning">Other plans could fit this receipt too.</p>' : ''}
    ${!named ? `<p>WatCard didn’t provide a dish name. This adds “${esc(row.name)}” to this receipt.</p>` : ''}
    <p>This finishes the plan. The amount, entry count and balance stay the same.</p>
    ${errorLine}
    ${button('linkReceipt', 'Yes, this is my purchase', 'primary')}
    ${button('matches', 'Back to receipts', 'secondary')}`;
}

export function linkedView({ recorded }) {
  return `<div class="wpHero">
    <small>Finished using an existing receipt</small>
    <strong>${price(recorded.cents)}</strong><b>${esc(recorded.name)}</b>
    <span>No new debit</span></div>
    ${button('todayMeals', 'See My day', 'primary')}
    ${errorLine}
    ${button('unlinkReceipt', 'Undo match')}`;
}
