import {
  addDays,
  checkSlot,
  itemKey,
  listingPrice,
  plansFor,
  planSummary,
  proposedMeal,
  savePlan,
} from './menu-engine.js';
import { waterloo } from './waterloo.js';
import { breakOptions, clockText } from './break-planner.js';

// A plan is an estimate. A swap or copy must never create a purchase.
export function replacements({ profile, plan, date, items, allowance }, original) {
  if (date !== original.date || allowance == null) return [];
  const others = plansFor(profile, date).filter((r) => r.id !== original.id);
  const room = planSummary(others, allowance);
  if (room.missing) return [];
  const choices = [];
  const seen = new Set([itemKey(original), ...others.map(itemKey)]);
  for (const item of items) {
    const key = itemKey(item);
    const cents = listingPrice(item, plan);
    if (seen.has(key) || !cents || cents > room.remaining) continue;
    const candidate = { ...item, date, time: original.time };
    if (checkSlot(candidate, profile, [item])) continue;
    seen.add(key);
    choices.push({
      item,
      cents,
      left: room.remaining - cents,
      saving: original.cents == null ? null : original.cents - cents,
      saved: (profile.favourites || []).some((r) => itemKey(r) === key),
    });
  }
  return choices.sort(
    (a, b) =>
      a.cents - b.cents ||
      Number(b.saved) - Number(a.saved) ||
      a.item.name.localeCompare(b.item.name),
  );
}

export function replaceMeal(context, original, choice, today) {
  const { profile, date, plan } = context;
  const latest = replacements(context, original).find(
    (x) =>
      itemKey(x.item) === itemKey(choice.item) &&
      x.cents === choice.cents &&
      x.left === choice.left,
  );
  if (!latest) throw Error('The menu or budget changed. Reopen Swap to compare again.');
  const row = proposedMeal({
    profile,
    date,
    plan,
    item: latest.item,
    today,
    time: original.time,
    id: original.id,
  });
  return savePlan(profile, row, today, original);
}

export function oneMeal(context, time, reserve) {
  if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(time)) throw Error('Pick a time.');
  if (!Number.isSafeInteger(reserve) || reserve < 0)
    throw Error('Enter an amount like 3.50.');
  const day = planSummary(plansFor(context.profile, context.date), context.allowance);
  if (day.missing) throw Error('Enter the missing meal prices first.');
  if (day.remaining == null || day.remaining <= reserve)
    throw Error('No room left. Review planned meals or keep less aside.');
  return replacements(context, { date: context.date, time }).filter((c) => c.left >= reserve);
}

export function addOne(context, options, chosen, id, today) {
  const { profile, date, plan } = context;
  const current = oneMeal(context, options.time, options.reserve).find(
    (c) =>
      itemKey(c.item) === itemKey(chosen.item) &&
      c.cents === chosen.cents &&
      c.left === chosen.left,
  );
  if (!current) throw Error('Prices or funds changed. Check the options again.');
  return savePlan(
    profile,
    proposedMeal({ profile, plan, item: current.item, time: options.time, date, today, id }),
    today,
  );
}

// Reprice from the destination listings. A typed counter price is specific to its day.
export function copyPreview(context, source) {
  const { profile, date, plan, items, allowance } = context;
  if (!source.length) return { reason: 'Plan a meal first' };
  if (allowance == null) return { reason: 'Outside dining days' };
  if (plansFor(profile, date).length) return { reason: 'Already planned' };
  const matches = [];
  let total = 0;
  for (const row of source) {
    const item = items.find((i) => itemKey(i) === itemKey(row));
    const issue = checkSlot({ ...row, date }, profile, items);
    if (issue) return { reason: issue === 'Listing changed' ? 'Dish not listed' : issue };
    const cents = listingPrice(item, plan);
    if (!cents) return { reason: 'Check price at counter' };
    total += cents;
    matches.push({ item, time: row.time, cents });
  }
  if (total > allowance) return { reason: 'Over budget' };
  for (const [index, row] of source.entries()) {
    if (!row.classBreak) continue;
    const other = source
      .map((r, i) => ({ ...r, date, cents: matches[i].cents }))
      .filter((r) => r.id !== row.id);
    const checked = breakOptions(
      {
        ...context,
        profile: { ...profile, tray: other },
        // Recheck the full break using destination prices, including the other meals.
        clock: { date, minute: 0 },
      },
      row.classBreak,
    );
    if (
      !checked.choices.some((c) => c.key === itemKey(row) && clockText(c.order) === row.time)
    )
      return { reason: 'Break no longer fits' };
    matches[index].classBreak = row.classBreak;
  }
  return { matches, total, left: allowance - total };
}

export function copyDay(context, source, expected, ids, today) {
  const { profile, date, plan } = context;
  const current = plansFor(profile, source[0]?.date);
  if (
    !source.length ||
    JSON.stringify(current) !== JSON.stringify(source) ||
    date <= source[0].date ||
    source[0].date < today ||
    date > addDays(source[0].date, 7)
  )
    throw Error('Your starting day changed. Review it again.');
  const next = copyPreview(context, current);
  if (
    next.reason ||
    !expected?.matches ||
    next.left !== expected.left ||
    next.matches.some((m, i) => m.cents !== expected.matches[i]?.cents)
  )
    throw Error('This day changed. Check the dates again.');
  if (ids.length !== next.matches.length || ids.some((id) => !id))
    throw Error('Unable to prepare this day.');
  return next.matches.reduce((state, { item, time, classBreak }, i) => {
    const row = proposedMeal({ item, time, date, profile: state, plan, id: ids[i], today });
    return savePlan(state, classBreak ? { ...row, classBreak } : row, today);
  }, profile);
}

export function weekAhead(profile, start, budget, available) {
  const term = waterloo.terms.find((t) => t.id === profile.term);
  const days = [];
  for (let i = 0; i < 7; i++) {
    const date = addDays(start, i);
    if (!term || date > term.end) break;
    const allowance = budget.find((d) => d.date === date)?.cents;
    const rows = plansFor(profile, date);
    const summary = planSummary(rows, allowance);
    const items = rows.length ? available(date) : [];
    const changed = rows.some((r) => {
      if (checkSlot(r, profile, items)) return true;
      const item = items.find((i) => itemKey(i) === itemKey(r));
      const price = listingPrice(
        item,
        waterloo.plans.find((p) => p.id === profile.plan),
      );
      return price !== null ? price !== r.cents : !r.entered;
    });
    days.push({ date, allowance, count: rows.length, changed, ...summary });
  }
  return days;
}
