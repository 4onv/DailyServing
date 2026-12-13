import { money, dateLabel, parseMoney } from './planner.js';
import { plansFor, planSummary } from './menu-engine.js';
import { reservedFunds } from './dining-calendar.js';

// Spend is additional money to spend now. Posted purchases are already in balance.
export function forecast(balance, days, spend, daily, reserve) {
  if (![balance, spend, daily, reserve].every((n) => Number.isSafeInteger(n) && n >= 0))
    throw Error('Use amounts like 4.50. Enter 0 to skip an amount.');
  if (!days.length) throw Error('No dining days left.');
  if (spend > balance) throw Error('This purchase would exceed your meal funds.');
  if (reserve > balance - spend)
    throw Error('Lower the reserve or the first day’s spending.');
  const later = days.length - 1;
  const pool = balance - spend - reserve;
  const change = pool - later * daily;
  const firstShort = change < 0 ? days[1 + Math.floor(pool / daily)].date : null;
  return { change, later, reserve, firstShort, safe: later ? Math.floor(pool / later) : 0 };
}

export function forecastForm(profile, days, today) {
  if (!days.length) return '<p>No dining days left.</p>';
  const date = days[0].date;
  const rows = plansFor(profile, date);
  const { total, missing } = planSummary(rows, days[0].cents);
  const first = date === today ? 'today' : 'on ' + dateLabel(date);
  return `<p class="kContext">${money(profile.balance)} left · ${days.length} dining days</p>
    <form id="forecastForm">
      <label for="firstSpend">Still to spend ${first} ($)</label>
      <input class="input" id="firstSpend" inputmode="decimal" value="${(total / 100).toFixed(2)}">
      <p class="fine">${
        missing
          ? 'Missing prices. Enter the full amount.'
          : rows.length
            ? 'Starts with your planned meals.'
            : 'Include all remaining purchases for this day.'
      }</p>
      <div class="pairFields">
        <label>Each later day ($)<input class="input" id="laterSpend" inputmode="decimal" value="${((days[1]?.cents ?? 0) / 100).toFixed(2)}"></label>
        <label>Keep aside ($)<input class="input" id="reserveSpend" inputmode="decimal" value="${(reservedFunds(profile,today)/100).toFixed(2)}"></label>
      </div>
      ${reservedFunds(profile,today)?'<p class="fine">This preview keeps the calendar reserve aside through term end. Adjust to model its release.</p>':''}
      <div id="forecastResult" aria-live="polite"></div>
      <p class="fine">Preview only. Later days use your daily estimate, including any planned meals. Skipped days are excluded.</p>
      <button type="button" class="secondary" data-kitchen="returnDay">Back to my day</button>
    </form>`;
}

export function updateForecast(form, balance, days) {
  const result = form.querySelector('#forecastResult');
  try {
    const read = (id) => parseMoney(form.querySelector('#' + id).value);
    const f = forecast(
      balance,
      days,
      read('firstSpend'),
      read('laterSpend'),
      read('reserveSpend'),
    );
    const deficit = f.change < 0;
    const end = dateLabel(days.at(-1).date);
    const outcome = deficit
      ? 'First shortfall on ' + dateLabel(f.firstShort)
      : 'Covered through ' + end;
    result.innerHTML = `<div class="weekHead forecastBox ${deficit ? 'weekAlert' : ''}">
      <b>${outcome}</b><strong>${money(Math.abs(f.change))} ${deficit ? 'short' : 'spare'}</strong>
      <span>${money(f.reserve)} set aside</span></div>
      ${f.later ? `<button type="button" class="primary spaced" id="safeSpend">Try ${money(f.safe)} per day</button>` : ''}`;
    const safe = form.querySelector('#safeSpend');
    if (safe)
      safe.onclick = () => {
        form.querySelector('#laterSpend').value = (f.safe / 100).toFixed(2);
        updateForecast(form, balance, days);
        form.querySelector('#safeSpend').focus({ preventScroll: true });
      };
  } catch (err) {
    result.textContent = err.message;
  }
}
