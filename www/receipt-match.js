import { plansFor, dropPlan, savePlan } from './menu-engine.js';
import { hasDish, purchaseOutlet } from './purchase-analytics.js';
import { isDining } from './meal-insights.js';
import { mealLocation } from './weekly-builder.js';
import { minuteOfDay } from './break-planner.js';

function canonical(label) {
  return String(label || '')
    .normalize('NFKD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]/gu, '');
}

function timeDifference(time, planned) {
  const match = String(time || '')
    .trim()
    .match(/^(\d{1,2}):(\d{2})(?::\d{2})?\s*(am|pm)?$/i);
  if (!match) return null;
  let hour = Number(match[1]);
  const minute = Number(match[2]);
  if (minute > 59 || hour > 23) return null;
  if (match[3]) {
    if (hour > 12 || hour === 0) return null;
    hour = (hour % 12) + (match[3].toLowerCase() === 'pm' ? 12 : 0);
  }
  return Math.abs(hour * 60 + minute - minuteOfDay(planned));
}

export function compareReceipt(row, entry) {
  if (!entry.id || row.date !== entry.date || !isDining(entry) || entry.cents <= 0)
    return null;
  const named = hasDish(entry);
  const sameName = named && canonical(row.name) === canonical(entry.name);
  if (named && !sameName) return null;
  const expected = canonical(mealLocation(row));
  const outlet = purchaseOutlet(entry.location).name;
  const sameVenue =
    !!expected && [outlet, entry.location].some((label) => canonical(label) === expected);
  const sameCost =
    row.cents != null && row.cents === entry.cents && entry.payment !== 'other';
  const minutes = timeDifference(entry.time, row.time);
  const close = minutes !== null && minutes <= 30;
  // Never infer a dish from the amount alone, even with an exact time.
  if (!sameName && !sameVenue) return null;
  const signals = [];
  if (sameName) signals.push('Dish name');
  if (sameVenue) signals.push('Counter');
  if (sameCost) signals.push('Amount');
  if (close) signals.push('Within 30 min');
  return {
    row,
    entry,
    signals,
    named,
    minutes,
    score:
      Number(sameName) * 8 + Number(sameVenue) * 4 + Number(sameCost) * 2 + Number(close),
  };
}

export function receiptOptions(profile, row, today) {
  if (row.date !== today || row.term !== profile.term) return [];
  const plans = plansFor(profile, today);
  if (!plans.some((plan) => plan.id === row.id)) return [];
  const used = new Set(
    profile.matchedReceipts?.date === today ? profile.matchedReceipts.ids : [],
  );
  return (profile.entries || [])
    .filter((entry) => !used.has(entry.id))
    .map((entry) => compareReceipt(row, entry))
    .filter(Boolean)
    .map((option) => ({
      ...option,
      alternatives: plans.filter((p) => p.id !== row.id && compareReceipt(p, option.entry))
        .length,
    }))
    .sort((a, b) => b.score - a.score || (a.minutes ?? Infinity) - (b.minutes ?? Infinity));
}

export function matchList(profile, today) {
  return plansFor(profile, today)
    .map((row) => ({ row, options: receiptOptions(profile, row, today) }))
    .filter((group) => group.options.length);
}

function same(a, b) {
  return JSON.stringify(a) === JSON.stringify(b);
}

// Require a fresh receipt and a fresh planned meal in the same local write.
// A manual receipt may have already affected the balance. Preserve every
// financial field for both manual receipts and imported WatCard entries.
export function confirmReceipt(profile, choice, today) {
  const { row, entry } = choice;
  const current = plansFor(profile, today).find((r) => r.id === row.id);
  if (!same(current, row)) throw Error('The plan changed. Review your meals again.');
  const fresh = receiptOptions(profile, current, today).find((c) => c.entry.id === entry.id);
  if (!fresh || !same(fresh.entry, entry) || fresh.alternatives !== choice.alternatives)
    throw Error('The purchase or possible matches changed. Review the list again.');
  const next = dropPlan(profile, row);
  const recorded = fresh.named ? entry : { ...entry, name: row.name };
  const entries = profile.entries.map((e) => (e.id === entry.id ? recorded : e));
  const used = profile.matchedReceipts?.date === today ? profile.matchedReceipts.ids : [];
  const matchedReceipts = { date: today, ids: [...used, entry.id] };
  return {
    profile: { ...next, entries, matchedReceipts },
    undo: { row, entry, recorded },
  };
}

export function revertReceipt(profile, undo, today) {
  const { row, entry, recorded } = undo;
  const tracked = profile.matchedReceipts;
  if (row.date !== today || tracked?.date !== today || !tracked.ids.includes(entry.id))
    throw Error('This receipt is no longer linked today.');
  const stored = profile.entries.find((e) => e.id === entry.id);
  if (!same(stored, recorded)) throw Error('The receipt changed. Review it in Spending.');
  const next = savePlan(profile, row, today);
  return {
    ...next,
    entries: profile.entries.map((e) => (e.id === entry.id ? entry : e)),
    matchedReceipts: { date: today, ids: tracked.ids.filter((id) => id !== entry.id) },
  };
}
