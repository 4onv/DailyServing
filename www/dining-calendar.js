import { addDays, plansFor, planSummary } from './menu-engine.js';
import { allocate, diningDays } from './planner.js';
import { daySpending } from './meal-history.js';
import { waterloo } from './waterloo.js';

export const dayModes = {
  auto: { name: 'Usual schedule', short: 'Usual', weight: 2 },
  away: { name: 'Away from campus', short: 'Away', weight: 0 },
  light: { name: 'Half day', short: 'Half', weight: 1 },
  campus: { name: 'Campus day', short: 'Full', weight: 2 },
  long: { name: 'Long day', short: 'Long', weight: 3 },
};

export function activeTerm(profile) {
  return waterloo.terms.find((term) => term.id === profile.term);
}

export function termDates(term, today) {
  if (!term) return [];
  const dates = [];
  const first = today > term.start ? today : term.start;
  for (let date = first; date <= term.end; date = addDays(date, 1)) dates.push(date);
  return dates;
}

export function calendarSettings(profile) {
  const settings = profile.calendar?.[profile.term];
  return {
    dates: { ...settings?.dates },
    hold: settings?.hold ? { ...settings.hold } : null,
  };
}

export function calendarModel(profile, today) {
  const term = activeTerm(profile);
  const settings = calendarSettings(profile);
  const included = new Set(diningDays(term, today, profile));
  return termDates(term, today).map((date) => {
    const requested = settings.dates[date];
    const mode = Object.hasOwn(dayModes, requested) ? requested : 'auto';
    const automatic = mode === 'auto';
    const weight = automatic && !included.has(date) ? 0 : dayModes[mode].weight;
    const weekend = [0, 6].includes(new Date(date + 'T12:00:00Z').getUTCDay());
    return {
      date,
      mode,
      weight,
      weekend,
      holiday: term.holidays.includes(date),
      override: !automatic,
    };
  });
}

// Weighted round-down with largest-remainder cents, ties going to earlier days.
export function splitByWeight(cents, rows) {
  if (!rows.length) return [];
  if (
    !Number.isSafeInteger(cents) ||
    cents < 0 ||
    rows.some((row) => !Number.isInteger(row.weight) || row.weight <= 0)
  )
    throw Error('Invalid allocation.');
  const weight = rows.reduce((sum, row) => sum + row.weight, 0);
  const parts = rows.map((row, index) => ({
    index,
    base: Math.floor((cents * row.weight) / weight),
    fraction: (cents * row.weight) % weight,
  }));
  let spare = cents - parts.reduce((sum, p) => sum + p.base, 0);
  const order = [...parts].sort((a, b) => b.fraction - a.fraction || a.index - b.index);
  for (const p of order) {
    if (spare <= 0) break;
    p.base++;
    spare--;
  }
  return parts.map((part) => part.base);
}

export function reservedFunds(profile, today) {
  const hold = calendarSettings(profile).hold;
  if (
    !hold ||
    hold.until <= today ||
    hold.until > activeTerm(profile)?.end ||
    !Number.isSafeInteger(hold.cents) ||
    hold.cents <= 0
  )
    return 0;
  return Math.min(profile.balance, hold.cents);
}

export function todayTarget(profile, today) {
  const rows = calendarModel(profile, today).filter((row) => row.weight);
  if (rows[0]?.date !== today) return null;
  const before =
    profile.balance -
    reservedFunds(profile, today) +
    daySpending(profile, today, 'watcard').cents;
  if (rows.every((row) => row.weight === 2)) return Math.ceil(before / rows.length);
  return splitByWeight(before, rows)[0];
}

export function diningBudget(profile, today) {
  const rows = calendarModel(profile, today).filter((row) => row.weight > 0);
  if (!rows.length) return [];
  const dates = rows.map((row) => row.date);
  const balance = profile.balance - reservedFunds(profile, today);
  const spent = dates[0] === today ? daySpending(profile, today, 'watcard').cents : 0;
  if (rows.every((row) => row.weight === 2)) return allocate(balance, dates, spent);
  const distribution = splitByWeight(balance + spent, rows);
  if (spent <= distribution[0]) distribution[0] -= spent;
  else
    distribution.splice(0, distribution.length, 0, ...splitByWeight(balance, rows.slice(1)));
  return dates.map((date, i) => ({ date, cents: distribution[i] }));
}

export function calendarDraft(profile, today) {
  const existing = calendarSettings(profile);
  const dates = {};
  for (const row of calendarModel(profile, today))
    if (row.override) dates[row.date] = row.mode;
  const held = reservedFunds(profile, today);
  const eligible = calendarModel(profile, today).filter(
    (day) => day.weight && day.date >= existing.hold?.until,
  );
  const hold = held > 0 && eligible.length ? { ...existing.hold, cents: held } : null;
  return { term: profile.term, dates, hold };
}

export function changeDates(draft, start, end, mode, pattern = 'all') {
  if (!Object.hasOwn(dayModes, mode)) throw Error('Choose a schedule.');
  if (!['all', 'weekdays', 'weekends', 'weekly'].includes(pattern))
    throw Error('Choose a repeat option.');
  const term = activeTerm(draft);
  const days = termDates(term, term?.start);
  if (!days.includes(start) || !days.includes(end) || end < start)
    throw Error('Choose dates in order within this term.');
  const dates = { ...draft.dates };
  const first = new Date(start + 'T12:00:00Z').getUTCDay();
  for (const day of days) {
    if (day < start || day > end) continue;
    const weekday = new Date(day + 'T12:00:00Z').getUTCDay();
    const weekend = weekday === 0 || weekday === 6;
    if (
      (pattern === 'weekly' && weekday !== first) ||
      (pattern === 'weekdays' && weekend) ||
      (pattern === 'weekends' && !weekend)
    )
      continue;
    if (mode === 'auto') delete dates[day];
    else dates[day] = mode;
  }
  return { ...draft, dates };
}

export function applyCalendar(profile, today, draft) {
  if (profile.term !== draft.term) throw Error('The term changed. Reopen Dining calendar.');
  const days = termDates(activeTerm(profile), today);
  const dates = {};
  for (const [date, mode] of Object.entries(draft.dates)) {
    if (!days.includes(date) || !Object.hasOwn(dayModes, mode))
      throw Error('The date changed. Reopen Dining calendar.');
    if (mode !== 'auto') dates[date] = mode;
  }
  const hold = draft.hold;
  if (hold) {
    if (!days.includes(hold.until) || hold.until <= today)
      throw Error('Choose a release date after today in this term.');
    if (!Number.isSafeInteger(hold.cents) || hold.cents <= 0 || hold.cents > profile.balance)
      throw Error('Keep aside an amount within your current balance.');
  }
  const next = {
    ...profile,
    calendar: { ...profile.calendar, [profile.term]: { dates, hold } },
  };
  if (hold && !calendarModel(next, today).some((r) => r.date >= hold.until && r.weight))
    throw Error('Leave at least one dining day on or after the release date.');
  return next;
}

export function calendarPreview(profile, today, draft) {
  const next = applyCalendar(profile, today, draft);
  const prior = diningBudget(profile, today);
  const projected = diningBudget(next, today);
  const changes = calendarModel(next, today).map((day) => {
    const before = prior.find((r) => r.date === day.date)?.cents;
    const after = projected.find((r) => r.date === day.date)?.cents;
    const planned = plansFor(profile, day.date);
    const summary = planSummary(planned, after);
    return {
      ...day,
      before,
      after,
      planned: planned.length,
      needsReview:
        planned.length > 0 && (after == null || summary.missing > 0 || summary.remaining < 0),
    };
  });
  return {
    prior,
    projected,
    changes,
    changed: changes.filter((day) => day.before !== day.after).length,
    warnings: changes.filter((day) => day.needsReview),
    held: reservedFunds(next, today),
  };
}

export function calendarStamp(profile, today) {
  return JSON.stringify([
    profile.term,
    profile.weekends,
    profile.holidays,
    profile.balance,
    calendarSettings(profile),
    today,
    daySpending(profile, today, 'watcard').cents,
    (profile.tray || []).filter((r) => r.term === profile.term && r.date >= today),
  ]);
}

export function commitCalendar(profile, today, draft, stamp) {
  if (calendarStamp(profile, today) !== stamp)
    throw Error('Your schedule or funds changed. Close and reopen the calendar.');
  const next = applyCalendar(profile, today, draft);
  if (!diningBudget(next, today).length) throw Error('Leave at least one campus day.');
  return next;
}
