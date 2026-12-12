import test from 'node:test';
import assert from 'node:assert/strict';
import { waterloo, isItemOffered } from '../www/waterloo.js';
import { campusBuildings } from '../www/campus-data.js';
import { plansFor, checkSlot, finishPlan } from '../www/menu-engine.js';
import {
  addBreakMeal,
  breakOptions,
  breakWeek,
  clockText,
  initialBreak,
  minuteOfDay,
  removeBreak,
  saveBreak,
  savedBreaks,
  sortChoices,
  validateBreak,
  walkLeg,
} from '../www/break-planner.js';
import { libraryScreen, detailScreen } from '../www/break-view.js';
import { copyPreview, copyDay } from '../www/week.js';

const date = '2026-12-11';
const clock = { date, minute: 735 };
const plan = waterloo.plans.find((p) => p.id === 'C');
const profile = {
  plan: 'C',
  term: 'fall-2026',
  balance: 14400,
  entries: [],
  legacyMeals: null,
};
const context = (day = date) => ({
  plan,
  date: day,
  profile,
  clock,
  allowance: 1200,
  items: [...waterloo.items, ...(waterloo.dailySnapshot[day] || [])].filter((item) =>
    isItemOffered(item, day),
  ),
});
const ctx = context();
const opts = { ...initialBreak(date, clock), reserve: 400 };
const run = (patch = {}, change = {}) =>
  breakOptions({ ...ctx, ...change }, { ...opts, ...patch });
const best = sortChoices(run().choices, 'walk')[0];

test('accepts same-day class times and rejects malformed, negative and overnight input', () => {
  for (const input of [
    { start: '25:00' },
    { start: '9:15' },
    { end: '11:20' },
    { end: '12:30' },
    { end: '00:00' },
    { from: 'none' },
    { to: '__proto__' },
    { queue: -1 },
    { eat: 0 },
    { buffer: 61 },
    { reserve: 1.5 },
    { reserve: null },
    { pace: 'constructor' },
  ])
    assert.throws(() => validateBreak({ ...opts, ...input }));
  for (const m of [0, 1, 59, 60, 719, 720, 1439]) assert.equal(minuteOfDay(clockText(m)), m);
});

test('sample-day route accounts for both walks and the full time at the counter', () => {
  assert.equal(best.item.venueId, 'shawarma-hub-slc');
  assert.equal(best.via, 'SLC');
  assert.equal(best.cents, 350);
  assert.equal(best.order, 752);
  assert.equal(best.pickup, 757);
  assert.equal(best.leave, 767);
  assert.equal(best.arrival, 772);
  assert.equal(best.walking, 7);
  assert.equal(best.slack, 8);
  assert.equal(best.left, 850);
  const markup = detailScreen(best, opts, date, () => null);
  assert.match(markup, /13 min before class/);
  assert.match(markup, /12:52 pm/);
  assert.equal(walkLeg('DC', 'DC', 'regular').minutes, 0);
  assert.ok(walkLeg('MC', 'V1', 'relaxed').minutes > walkLeg('MC', 'V1', 'brisk').minutes);
});

test('a break already underway starts now and an elapsed one cannot be booked', () => {
  const late = run({}, { clock: { date, minute: 751 } });
  assert.equal(late.choices[0].depart, 751);
  assert.equal(run({}, { clock: { date, minute: 785 } }).reason, 'past');
  assert.equal(run({}, { date: '2026-12-10' }).reason, 'off');
  assert.equal(run({}, { allowance: undefined }).reason, 'off');
  assert.equal(run({}, { date: '2026-12-23' }).reason, 'off');
});

test('a minute of extra queue time can turn a tight fit into an honest rejection', () => {
  assert.equal(run({ end: '12:57' }).choices.length, 2);
  const gap = run({ end: '12:57', queue: 6 });
  assert.equal(gap.reason, 'time');
  assert.equal(gap.extraMinutes, 1);
  assert.equal(run({ end: '12:57', eat: 11 }).reason, 'time');
  assert.equal(run({ end: '12:57', buffer: 6 }).reason, 'time');
});

test('reserve can be reduced explicitly to an exact cent, never silently', () => {
  const tight = run({ reserve: 851 });
  assert.equal(tight.shortBy, 1);
  assert.equal(tight.maxReserve, 850);
  assert.equal(run({ reserve: 850 }).choices.length, 1);
  assert.equal(run({ reserve: 0 }, { allowance: 349 }).choices.length, 0);
  assert.equal(run({}, { items: [{ ...best.item, price: null }] }).reason, 'prices');
  assert.equal(run({}, { items: [{ ...best.item, price: 0 }] }).choices.length, 0);
  assert.equal(run({}, { items: [{ ...best.item, venueId: 'unknown' }] }).reason, 'empty');
});

test('food preferences and deduplication precede sorting', () => {
  const fries = ctx.items.find((i) => i.name === 'Dill Slaw Fries');
  const result = run(
    {},
    { profile: { ...profile, favourites: [fries] }, items: [fries, fries, best.item] },
  );
  assert.equal(result.choices.length, 2);
  assert.equal(sortChoices(result.choices, 'saved')[0].item.name, fries.name);
  assert.equal(sortChoices(result.choices, 'price')[0].cents, 350);
  const restricted = run(
    {},
    { profile: { ...profile, vegan: true }, items: [{ ...best.item, tags: ['vegetarian'] }] },
  );
  assert.equal(restricted.choices.length, 0);
});

test('a change in the menu, time, price or available funds requires another review', () => {
  const changed = [
    { items: [] },
    { items: [{ ...best.item, price: 7.5 }] },
    { allowance: 1100 },
    { clock: { date, minute: 751 } },
    { profile: { ...profile, plan: 'A' } },
  ];
  for (const patch of changed)
    assert.throws(() => addBreakMeal({ ...ctx, ...patch }, opts, best, 'lunch', date));
  assert.throws(() => addBreakMeal(ctx, opts, best, 'meal', '2026-12-12'));
});

test('planning changes no money, blocks overlap and logs only the confirmed debit', () => {
  const planned = addBreakMeal(ctx, opts, best, 'lunch', date);
  const [row] = plansFor(planned, date);
  assert.equal(row.time, '12:32');
  assert.equal(row.classBreak.to, 'DC');
  assert.equal(checkSlot(row, planned, ctx.items), '');
  assert.equal(planned.balance, profile.balance);
  assert.deepEqual(planned.entries, []);
  assert.equal(run({}, { profile: planned }).reason, 'conflict');
  assert.throws(() => addBreakMeal({ ...ctx, profile: planned }, opts, best, 'again', date));
  const logged = finishPlan(
    planned,
    row,
    { id: 'pay', cents: 375, payment: 'watcard' },
    date,
  );
  assert.equal(logged.balance, 14025);
  assert.equal(logged.entries.length, 1);
  assert.equal(plansFor(logged, date).length, 0);
  assert.throws(() =>
    finishPlan(logged, row, { id: 'again', cents: 375, payment: 'watcard' }, date),
  );
});

test('existing plans consume budget, with missing prices blocking an estimate', () => {
  const row = { date, term: profile.term, id: 'early', cents: 451, time: '10:00' };
  const before = run({}, { profile: { ...profile, tray: [row] } });
  assert.equal(before.reason, 'cost');
  assert.equal(before.shortBy, 1);
  assert.equal(
    run({}, { profile: { ...profile, tray: [{ ...row, cents: null }] } }).reason,
    'unknown',
  );
});

test('each day has independent menus, non-dining dates and end-of-term bounds', () => {
  const week = breakWeek(date, context, opts, 'walk');
  assert.equal(week.length, 7);
  assert.equal(week[0].top.cents, 350);
  assert.equal(week[1].reason, 'time');
  assert.equal(week[2].reason, 'time');
  assert.equal(week[3].top.cents, 350);
  const end = breakWeek('2026-12-21', context, opts, 'price');
  assert.equal(end.length, 2);
  assert.equal(end.at(-1).date, '2026-12-22');
});

test('saved settings survive a JSON round trip, escaped labels and duplicates', () => {
  const saved = saveBreak(profile, opts, '  Lab <A>  ', 'lab');
  const list = savedBreaks(JSON.parse(JSON.stringify(saved)));
  assert.equal(list[0].name, 'Lab <A>');
  assert.deepEqual(list[0].options, opts);
  assert.ok(libraryScreen(list).includes('Lab &lt;A&gt;'));
  assert.ok(!libraryScreen(list).includes('<A>'));
  assert.throws(() => saveBreak(saved, opts, 'lab <a>', 'other'));
  assert.throws(() => saveBreak(saved, opts, ' ', 'other'));
  assert.throws(() => saveBreak(saved, opts, 'second', 'lab'));
  assert.throws(() => removeBreak(saved, 'missing'));
  assert.deepEqual(removeBreak(saved, 'lab').breaks, []);
  assert.equal(savedBreaks({ breaks: [null, {}, ...list] }).length, 1);
  assert.equal(profile.breaks, undefined);
});

test('all selectable origins resolve to finite nonnegative walks', () => {
  for (const from of Object.keys(campusBuildings)) {
    const leg = walkLeg(from, 'SLC', 'regular');
    assert.ok(Number.isSafeInteger(leg.minutes) && leg.minutes >= 0);
    assert.equal(leg.minutes, walkLeg('SLC', from, 'regular').minutes);
  }
});

test('repeat preserves the class trip and checks the reserve against the destination day', () => {
  const planned = addBreakMeal(ctx, opts, best, 'lunch', date);
  const monday = { ...context('2026-12-14'), profile: planned, allowance: 750 };
  const preview = copyPreview(monday, planned.tray);
  assert.equal(preview.left, 400);
  const copied = copyDay(monday, planned.tray, preview, ['copy'], date);
  assert.equal(plansFor(copied, monday.date)[0].classBreak.to, 'DC');
  assert.equal(
    copyPreview({ ...monday, allowance: 749 }, planned.tray).reason,
    'Break no longer fits',
  );
});
