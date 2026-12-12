import test from 'node:test';
import assert from 'node:assert/strict';
import { waterloo, isItemOffered } from '../www/waterloo.js';
import { plansFor, proposedMeal, savePlan } from '../www/menu-engine.js';
import { forecast } from '../www/forecast.js';
import {
  addOne,
  oneMeal,
  replacements,
  replaceMeal,
  copyPreview,
  copyDay,
  weekAhead,
} from '../www/week.js';
import { allocate, diningDays } from '../www/planner.js';

const today = '2026-12-11',
  monday = '2026-12-14';
const term = waterloo.terms.find((t) => t.id === 'fall-2026');
const days = allocate(14400, diningDays(term, today, {}));
const plan = waterloo.plans.find((p) => p.id === 'C');
const menu = (date) => waterloo.items.filter((item) => isItemOffered(item, date));
const profile = { plan: 'C', term: term.id, balance: 14400, entries: [] };
const ctx = (profile, date = today) => ({
  profile,
  plan,
  items: menu(date),
  date,
  allowance: 1200,
});
const add = (p, name, time, id) => {
  const item = menu(today).find((item) => item.name.startsWith(name));
  return savePlan(
    p,
    proposedMeal({ item, time, date: today, profile: p, plan, today, id }),
    today,
  );
};
const meals = add(
  add(profile, 'Dill Slaw Fries', '12:30', 'a'),
  'Small Fattoush Salad',
  '18:00',
  'b',
);
const source = plansFor(meals, today);
test('term forecast includes the reserve and the first day that cannot be covered', () => {
  const result = forecast(14400, days, 750, 1300, 1000);
  assert.equal(result.firstShort, '2026-12-21');
  assert.equal(result.change, -1650);
  assert.equal(result.safe, 1150);
  assert.equal(forecast(14400, days, 750, result.safe, 1000).change, 0);
  assert.throws(() => forecast(400, days, 401, 0, 0));
  assert.throws(() => forecast(400, days, 301, 0, 100));
  assert.equal(forecast(400, days.slice(-1), 300, 900, 100).change, 0);
});
test('weekdays only and daily rounding never promise overspending', () => {
  const weekdays = allocate(500, diningDays(term, today, { weekends: true }));
  const result = forecast(500, weekdays, 300, 300, 0);
  assert.equal(result.firstShort, monday);
  assert.ok(forecast(500, weekdays, 300, result.safe, 0).change >= 0);
});
test('one meal respects reserve, time, revocation and dietary filters', () => {
  const context = ctx(meals);
  const options = { time: '13:00', reserve: 50 };
  const [first] = oneMeal(context, options.time, 50);
  assert.ok(first.left >= 50);
  assert.equal(oneMeal(context, '03:00', 0).length, 0);
  assert.equal(oneMeal(context, '13:00', 401).length, 0);
  assert.throws(() => addOne({ ...context, items: [] }, options, first, 'c', today));
  assert.throws(() => addOne({ ...context, allowance: 100 }, options, first, 'c', today));
  assert.equal(addOne(context, options, first, 'c', today).tray.length, 3);
  const vegan = oneMeal(ctx({ ...meals, vegan: true }), '13:00', 0);
  assert.ok(vegan.every((row) => row.item.tags.includes('vegan')));
});
test('replacing one meal leaves its slot, other meals and ledger intact', () => {
  const context = ctx(meals);
  const [choice] = replacements(context, source[0]);
  assert.equal(choice.saving, 50);
  const next = replaceMeal(context, source[0], choice, today);
  assert.equal(plansFor(next, today)[0].time, '12:30');
  assert.equal(next.balance, 14400);
  assert.deepEqual(next.entries, []);
  assert.equal(next.tray.length, 2);
  assert.throws(() => replaceMeal(ctx(next), source[0], choice, today));
  assert.throws(() => replaceMeal({ ...context, allowance: 900 }, source[0], choice, today));
});
test('repeat is atomic, rechecks hours, avoids overwrites and catches stale prices', () => {
  const context = ctx(meals, monday);
  const preview = copyPreview(context, source);
  assert.equal(preview.total, 750);
  assert.ok(copyPreview(ctx(meals, '2026-12-12'), source).reason);
  assert.ok(copyPreview({ ...context, allowance: 749 }, source).reason);
  assert.ok(copyPreview({ ...context, allowance: undefined }, source).reason);
  assert.ok(copyPreview(context, [{ ...source[0], time: '03:00' }]).reason);
  assert.throws(() => copyDay({ ...context, items: [] }, source, preview, ['c', 'd'], today));
  assert.throws(() => copyDay(context, source, preview, ['c', 'c'], today));
  assert.equal(meals.tray.length, 2);
  const copied = copyDay(context, source, preview, ['c', 'd'], today);
  assert.equal(copied.tray.length, 4);
  assert.equal(copied.balance, 14400);
  assert.throws(() => copyDay(ctx(copied, monday), source, preview, ['e', 'f'], today));
  const week = weekAhead(copied, today, days, menu);
  assert.equal(
    week.reduce((n, d) => n + d.total, 0),
    1500,
  );
  assert.equal(week[3].remaining, 450);
  assert.equal(weekAhead(copied, today, days, () => [])[0].changed, true);
  assert.equal(weekAhead(copied, term.end, days, menu).length, 1);
});
