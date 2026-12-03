import test from 'node:test';
import assert from 'node:assert/strict';
import {
  withMealHistory, addMeal, editMeal, removeMeal, rebaseMealBalance, daySpending, spendingSummary
} from '../www/meal-history.js';

const today = '2026-12-03';
const fresh = () => ({balance: 24000, plan: 'C', term: 'fall-2026'});
const lunch = {id: 'lunch', date: today, name: 'Tomato grilled cheese', location: 'Mudie’s', cents: 400, deduct: true};

test('a receipt modifies the balance once and retains its plan on a correction', () => {
  const original = fresh();
  const added = addMeal(original, lunch, today);
  assert.equal(original.balance, 24000);
  assert.equal(added.balance, 23600);
  assert.deepEqual(added.entries[0], {...lunch, plan: 'C', term: 'fall-2026', payment: 'watcard'});
  assert.strictEqual(addMeal(added, lunch, today), added);
  assert.throws(() => addMeal(added, {...lunch, cents: 450}, today));
  const corrected = editMeal({...added, plan: 'B'}, lunch.id, {...lunch, name: 'Grilled cheese and soup', cents: 599}, today);
  assert.equal(corrected.balance, 23401);
  assert.equal(corrected.entries[0].plan, 'C');
  assert.equal(added.entries[0].cents, 400);
  assert.equal(removeMeal(corrected, lunch.id).balance, original.balance);
});

test('backdated receipts and free meals are recorded and do not debit again', () => {
  const first = addMeal(fresh(), {...lunch, date: '2026-12-01', deduct: false}, today);
  assert.equal(first.entries[0].plan, null);
  assert.equal(first.entries[0].term, null);
  const updated = editMeal(first, lunch.id, {...first.entries[0], cents: 650, date: today}, today);
  assert.equal(updated.balance, 24000);
  const free = addMeal(updated, {...lunch, id: 'breakfast', cents: 0, name: 'Breakfast at home', location: ''}, today);
  assert.deepEqual(daySpending(free, today), {date: today, cents: 650, count: 2});
  assert.equal(removeMeal(free, lunch.id).balance, 24000);
  const switched = editMeal(updated, lunch.id, {...updated.entries[0], deduct: true}, today);
  assert.equal(switched.balance, 23350);
  assert.equal(editMeal(switched, lunch.id, {...switched.entries[0], deduct: false}, today).balance, 24000);
});

test('other payment appears in overall spending while only WatCard entries use the WatCard target', () => {
  const old = {...fresh(), spentDate: today, spent: 200, purchases: 1};
  const prior = {...withMealHistory(old), entries: [{...lunch, deduct: false}]};
  const sandwich = withMealHistory(prior);
  assert.equal(sandwich.entries[0].payment, 'watcard');
  const journal = addMeal(sandwich, {...lunch, id: 'soup', cents: 899, payment: 'other'}, today);
  assert.equal(journal.balance, old.balance);
  assert.equal(journal.entries[1].deduct, false);
  assert.equal(journal.entries[1].plan, null);
  assert.deepEqual(daySpending(journal, today, 'watcard'), {date: today, cents: 600, count: 2});
  assert.deepEqual(daySpending(journal, today, 'other'), {date: today, cents: 899, count: 1});
  assert.equal(spendingSummary(journal, today, 7).cents, 1499);
  const changed = editMeal(journal, 'soup', {...journal.entries[1], payment: 'watcard', deduct: true}, today);
  assert.equal(changed.balance, old.balance - 899);
  assert.deepEqual(daySpending(changed, today, 'watcard'), {date: today, cents: 1499, count: 3});
  const corrected = editMeal(changed, 'soup', {...changed.entries[1], payment: 'other'}, today);
  assert.equal(corrected.balance, old.balance);
  assert.equal(corrected.entries[1].deduct, false);
  assert.equal(corrected.entries[1].plan, null);
  assert.equal(spendingSummary(corrected, today, 7).cents, 1499);
});

test('record provenance supports unknown and revised dates or payment methods', () => {
  const withoutPlan = addMeal(fresh(), {...lunch, plan: null, term: null}, today);
  assert.equal(withoutPlan.entries[0].plan, null);
  assert.equal(withoutPlan.entries[0].term, null);
  const later = addMeal(fresh(), lunch, today);
  const moved = editMeal(later, lunch.id, {...lunch, date: '2026-04-15', term: 'winter-2026', plan: null}, today);
  assert.equal(moved.entries[0].plan, null);
  assert.equal(moved.entries[0].term, 'winter-2026');
  const corrected = editMeal(moved, lunch.id, {...lunch, date: '2026-04-14'}, today);
  assert.equal(corrected.entries[0].term, 'winter-2026');
  const other = editMeal(later, lunch.id, {...lunch, payment: 'other'}, today);
  assert.equal(other.entries[0].plan, null);
  assert.equal(other.entries[0].term, 'fall-2026');
});

test('a manually reconciled balance becomes the baseline for subsequent changes', () => {
  const old = addMeal(fresh(), lunch, today);
  const reconciled = rebaseMealBalance(old, 10000);
  assert.equal(reconciled.entries[0].deduct, false);
  const corrected = editMeal(reconciled, lunch.id, {...reconciled.entries[0], cents: 450}, today);
  assert.equal(corrected.balance, 10000);
  const later = addMeal(corrected, {...lunch, id: 'dinner', cents: 1000}, today);
  assert.equal(removeMeal(later, lunch.id).balance, 9000);
  assert.equal(removeMeal(later, 'dinner').balance, 10000);
});

test('an old aggregate survives reloads and appears as an unitemized purchase total', () => {
  const old = {...fresh(), balance: 23000, spentDate: today, spent: 1000, purchases: 2};
  const migrated = withMealHistory(old);
  assert.deepEqual(migrated.entries, []);
  assert.deepEqual(migrated.legacyMeals, {date: today, cents: 1000, count: 2});
  assert.equal(migrated.balance, 23000);
  const logged = addMeal(JSON.parse(JSON.stringify(migrated)), lunch, today);
  const summary = spendingSummary(logged, today, 7);
  assert.equal(logged.balance, 22600);
  assert.deepEqual(daySpending(logged, today), {date: today, cents: 1400, count: 3});
  assert.equal(summary.entries.length, 1);
  assert.deepEqual(summary.legacy, migrated.legacyMeals);
  assert.equal(summary.cents, 1400);
  assert.equal(summary.count, 3);
  assert.equal(summary.average, 467);
  assert.equal(spendingSummary(logged, '2027-01-03', 30).legacy, null);
});

test('periods include the first and last local date, fill empty days and order locations by spending', () => {
  let state = fresh();
  for (const [id, date, location, cents] of [
    ['old', '2026-11-26', '', 3500], ['day1', '2026-11-27', 'Mudie’s', 499],
    ['also', '2026-12-02', 'MUDIE’S', 450], ['lunch', today, 'Campus café', 800], ['dinner', today, '', 0]
  ]) state = addMeal(state, {...lunch, id, date, location, cents, deduct: false}, today);
  const week = spendingSummary(state, today, 7);
  assert.equal(week.days.length, 7);
  assert.deepEqual(week.days[0], {date: '2026-11-27', count: 1, cents: 499});
  assert.deepEqual(week.days[1], {date: '2026-11-28', count: 0, cents: 0});
  assert.deepEqual(week.days.at(-1), {date: today, count: 2, cents: 800});
  assert.equal(week.cents, 1749);
  assert.equal(week.count, 4);
  assert.equal(week.activeDays, 3);
  assert.equal(week.average, 437);
  assert.deepEqual(week.topLocation, {name: 'MUDIE’S', cents: 949, count: 2});
  assert.deepEqual(week.entries.map(row => row.id), ['dinner', 'lunch', 'also', 'day1']);
  assert.equal(spendingSummary(state, today, 30).cents, 5249);
  assert.deepEqual(spendingSummary(fresh(), '2024-03-01', 2).days.map(day => day.date), ['2024-02-29', '2024-03-01']);
});

test('failed dates, amounts and insufficient debits leave the journal and balance intact', () => {
  const original = Object.freeze({...fresh(), balance: 400});
  assert.throws(() => addMeal(original, {...lunch, cents: 401}, today), /remaining WatCard balance/);
  for (const invalid of [{date: '2026-02-30'}, {date: '2026-12-04'}, {name: '  '}, {cents: 2.5}, {cents: -1}, {deduct: 'yes'}]) {
    assert.throws(() => addMeal(original, {...lunch, ...invalid}, today));
  }
  const added = addMeal(original, lunch, today);
  assert.throws(() => editMeal(added, lunch.id, {...lunch, cents: 401}, today));
  assert.deepEqual(daySpending(added, today), {date: today, count: 1, cents: 400});
  assert.equal(added.balance, 0);
  assert.throws(() => removeMeal(added, 'missing'));
});
