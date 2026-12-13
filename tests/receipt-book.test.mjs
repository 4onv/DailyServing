import { test } from 'node:test';
import assert from 'node:assert/strict';
import { compareWindows, describePrices, receiptBook, onMenu } from '../www/receipt-book.js';
import {
  receiptOptions,
  compareReceipt,
  matchList,
  confirmReceipt,
  revertReceipt,
} from '../www/receipt-match.js';
import { priceList, dishView, trendsView } from '../www/receipt-view.js';
import { waterloo } from '../www/waterloo.js';
import { addDays } from '../www/menu-engine.js';

const today = '2026-12-11';
const profile = { term: 'fall-2026', plan: 'C', balance: 12000 };
const venue = waterloo.venues.find((v) => v.id === 'mudies');
const plan = waterloo.plans.find((p) => p.id === 'C');
const meal = {
  term: profile.term,
  id: 'lunch',
  venueId: venue.id,
  time: '12:30',
  date: today,
  cents: 400,
  name: 'Tomato Grilled Cheese',
};
function purchase(id, offset, cents, extra = {}) {
  return {
    id,
    location: venue.name,
    name: meal.name,
    date: addDays(today, offset),
    payment: 'watcard',
    deduct: false,
    cents,
    ...extra,
  };
}
const anonymous = purchase('watcard-import:test', 0, 400, {
  name: 'WatCard purchase',
  time: '12:38 pm',
  terminal: 'POS-FS-MUDIES',
});
const ready = { ...profile, tray: [meal], entries: [anonymous] };

test('medians use integer cents including even counts and zero-value receipts', () => {
  assert.equal(describePrices([]), null);
  assert.deepEqual(describePrices([{ cents: 0 }, { cents: 451 }]), {
    count: 2,
    median: 226,
    min: 0,
    max: 451,
    total: 451,
  });
});

test('dish history normalizes spacing and case, separates payment methods and skips unknown dishes', () => {
  const p = {
    ...profile,
    entries: [
      purchase('a', 0, 400),
      purchase('b', -1, 350, { name: ' tomato  GRILLED cheese ' }),
      purchase('c', -4, 450, { location: 'Another counter' }),
      purchase('d', -5, 800, { payment: 'other' }),
      purchase('e', -6, 200, { dining: false }),
      purchase('f', -7, 500),
      anonymous,
    ],
  };
  const book = receiptBook(p, today, { range: 7 });
  assert.equal(book.dishes.length, 2);
  assert.equal(book.unnamed, 1);
  const dish = book.dishes[0];
  assert.equal(dish.count, 3);
  assert.equal(dish.median, 400);
  assert.equal(dish.difference, 50);
  assert.equal(dish.counters.length, 2);
  assert.equal(receiptBook(p, today, { payment: 'other' }).dishes[0].median, 800);
  assert.equal(receiptBook(p, today, { query: 'cheese another' }).dishes.length, 1);
  assert.equal(receiptBook(p, today, { query: 'pizza' }).dishes.length, 0);
});

test('order frequency and total spent give different rankings', () => {
  const p = {
    ...profile,
    entries: [
      purchase('a', 0, 200),
      purchase('b', -1, 250),
      purchase('c', -2, 500, { name: 'Curry' }),
    ],
  };
  assert.equal(receiptBook(p, today, { order: 'often' }).dishes[0].name, meal.name);
  assert.equal(receiptBook(p, today, { order: 'spent' }).dishes[0].name, 'Curry');
});

test('past receipt prices are not used as a current listing estimate', () => {
  const item = { name: meal.name, venueId: venue.id, price: 7.99 };
  const rows = onMenu(
    meal,
    [item, { ...item, name: 'Cheese' }, { ...item, price: null }],
    profile,
    plan,
  );
  assert.deepEqual(
    rows.map((r) => r.estimate),
    [400, null],
  );
  assert.equal(onMenu(meal, [item], { ...profile, vegan: true }, plan).length, 0);
});

test('rolling windows use inclusive, disjoint dates and exclude non-dining charges', () => {
  const p = {
    ...profile,
    entries: [
      purchase('a', 0, 400),
      purchase('b', -6, 350),
      purchase('c', -7, 600),
      purchase('d', -13, 500),
      purchase('e', -14, 200),
      purchase('f', -5, 500, { dining: false }),
      purchase('g', 1, 600),
      anonymous,
    ],
  };
  const { current, previous, difference, dailyChange } = compareWindows(p, today, 7);
  assert.equal(current.amount, 1150);
  assert.equal(previous.amount, 1100);
  assert.equal(current.unnamed, 1);
  assert.equal(current.dishes[0].count, 2);
  assert.equal(current.recorded, 2);
  assert.equal(current.weekdays[4].mean, 800);
  assert.equal(difference, 50);
  assert.equal(dailyChange, 25);
  assert.equal(compareWindows(p, today, 30).difference, null);
  assert.throws(() => compareWindows(p, today, 8));
});

test('receipt and location labels are escaped in all generated markup', () => {
  const tag = '<img src=x onerror=alert(1)>';
  const p = { ...profile, entries: [purchase('x', 0, 250, { name: tag, location: tag })] };
  const book = receiptBook(p, today);
  for (const html of [
    priceList(book, 0),
    dishView(book.dishes[0], [], today, 10),
    trendsView(compareWindows(p, today, 7)),
  ]) {
    assert.ok(!html.includes(tag));
    assert.ok(html.includes('&lt;img'));
  }
});

test('a matching debit alone never identifies an order', () => {
  assert.equal(compareReceipt(meal, { ...anonymous, location: 'Other campus outlet' }), null);
  assert.equal(compareReceipt(meal, { ...anonymous, name: 'Curry' }), null);
  assert.equal(compareReceipt(meal, { ...anonymous, dining: false }), null);
  assert.equal(compareReceipt(meal, { ...anonymous, date: addDays(today, -1) }), null);
  assert.equal(compareReceipt(meal, { ...anonymous, time: '00:30' }).minutes, 720);
  assert.equal(compareReceipt(meal, anonymous).minutes, 8);
});

test('confirmed import adds only the dish name, makes no new debit and supports undo', () => {
  const [choice] = receiptOptions(ready, meal, today);
  const { profile: p, undo } = confirmReceipt(ready, choice, today);
  assert.equal(p.balance, ready.balance);
  assert.deepEqual(p.entries, [{ ...anonymous, name: meal.name }]);
  assert.equal(p.tray.length, 0);
  const restored = revertReceipt(p, undo, today);
  assert.deepEqual(restored.entries, ready.entries);
  assert.deepEqual(restored.tray, ready.tray);
  assert.equal(ready.entries[0].name, 'WatCard purchase');
  assert.equal(matchList(restored, today).length, 1);
});

test('one purchase cannot finish two plans, including two dishes at the same counter', () => {
  const second = { ...meal, id: 'dinner', time: '18:00' };
  const p = { ...ready, tray: [meal, second] };
  const choice = matchList(p, today)[0].options[0];
  assert.equal(choice.alternatives, 1);
  const result = confirmReceipt(p, choice, today);
  assert.deepEqual(matchList(result.profile, today), []);
  assert.throws(() => confirmReceipt(result.profile, choice, today), /plan changed/);
});

test('a changed receipt blocks linking and stale undo cannot erase later edits', () => {
  const [choice] = receiptOptions(ready, meal, today);
  assert.throws(
    () =>
      confirmReceipt({ ...ready, entries: [{ ...anonymous, cents: 500 }] }, choice, today),
    /changed/,
  );
  const { profile: p, undo } = confirmReceipt(ready, choice, today);
  assert.throws(
    () =>
      revertReceipt(
        { ...p, entries: [{ ...p.entries[0], name: 'New description' }] },
        undo,
        today,
      ),
    /changed/,
  );
  assert.throws(() => revertReceipt(p, undo, addDays(today, 1)), /no longer/);
});

test('manual receipts retain their recorded name, debit and balance', () => {
  const row = purchase('logged', 0, 444, { deduct: true, name: meal.name.toUpperCase() });
  const state = { ...ready, entries: [row] };
  const result = confirmReceipt(state, receiptOptions(state, meal, today)[0], today);
  assert.deepEqual(result.profile.entries, [row]);
  assert.equal(result.profile.balance, state.balance);
});
