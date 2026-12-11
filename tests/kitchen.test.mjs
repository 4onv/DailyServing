import test from 'node:test';
import assert from 'node:assert/strict';
import { waterloo, isItemOffered } from '../www/waterloo.js';
import { cacheMenu, cachedMenu } from '../www/menu-cache.js';
import {
  recipeFor,
  addDays,
  dayStrip,
  servingClock,
  browseMenu,
  groupMenu,
  nextListings,
  toggleFavourite,
  plansFor,
  planSummary,
  proposedMeal,
  savePlan,
  dropPlan,
  finishPlan,
  checkSlot,
  suggestTime,
  listingPrice,
} from '../www/menu-engine.js';
import { recipeView, resultsView, timeText } from '../www/kitchen-view.js';

const today = '2026-12-11';
const plan = waterloo.plans.find((p) => p.id === 'C');
const profile = {
  plan: 'C',
  term: 'fall-2026',
  balance: 14400,
  entries: [],
  legacyMeals: null,
};
const all = (date) =>
  [...waterloo.items, ...(waterloo.dailySnapshot[date] || [])].filter((i) =>
    isItemOffered(i, date),
  );
const dishes = all(today);
const tofu = dishes.find((i) => i.name === 'Lemon Pepper Tofu');
const cheese = dishes.find(
  (i) => i.venueId === 'mudies' && i.name === 'Tomato Grilled Cheese',
);
const args = {
  date: today,
  profile,
  plan,
  today,
  time: '12:30',
  id: 'lunch',
  item: tofu,
  posted: '9.50',
};
const lunch = proposedMeal(args);
const dinner = proposedMeal({ ...args, item: cheese, time: '18:00', id: 'dinner' });
const planned = savePlan(savePlan(profile, dinner, today), lunch, today);

test('Waterloo recipe is looked up by exact official URL', () => {
  assert.deepEqual(recipeFor(tofu).contains, ['Soy', 'Sulphites']);
  assert.match(recipeFor(tofu).ingredients, /maple syrup/i);
  assert.equal(recipeFor(cheese), null);
  assert.equal(
    recipeFor({ ...tofu, source: 'https://untrusted.test/' + tofu.source.split('/').at(-1) }),
    null,
  );
  assert.equal(recipeFor({ ...tofu, source: waterloo.sources.menu + '/constructor' }), null);
});
test('ingredient, venue and dish terms compose', () => {
  assert.deepEqual(browseMenu(dishes, { query: 'rev parsley tofu' }, profile, plan), [tofu]);
  assert.deepEqual(browseMenu(dishes, { query: 'v1 tomato', limit: '4' }, profile, plan), [
    cheese,
  ]);
  assert.deepEqual(
    browseMenu(dishes, { query: 'v1 tomato', limit: '3.99' }, profile, plan),
    [],
  );
});
test('unknown costs never pass a maximum or a priced filter', () => {
  for (const filters of [{ priced: true }, { limit: '100' }, { limit: '0' }, { limit: 'bad' }])
    assert.deepEqual(browseMenu([tofu], filters, profile, plan), []);
});
test('dated and dietary labels use published metadata and respect profile', () => {
  assert.deepEqual(
    browseMenu(
      [tofu, cheese],
      { dated: true, labels: ['vegan', 'vegetarian'] },
      profile,
      plan,
    ),
    [tofu],
  );
  assert.deepEqual(browseMenu([tofu], { labels: ['halal'] }, profile, plan), []);
  assert.deepEqual(browseMenu([cheese], {}, { ...profile, vegan: true }, plan), []);
  assert.deepEqual(browseMenu([tofu], {}, { ...profile, mild: true }, plan), []);
});
test('grouping preserves each station and venue', () => {
  const groups = groupMenu(dishes);
  assert.equal(
    groups.reduce((n, g) => n + g.count, 0),
    dishes.length,
  );
  assert.ok(
    groups
      .find((g) => g.venue.id === 'revelation')
      .stations.get('Hot Dish')
      .includes(tofu),
  );
});
test('saved dishes are outlet-specific and reversible', () => {
  const saved = toggleFavourite(profile, cheese);
  assert.deepEqual(browseMenu(dishes, { saved: true }, saved, plan), [cheese]);
  assert.equal(toggleFavourite(saved, cheese).favourites.length, 0);
  assert.equal(profile.favourites, undefined);
});
test('next listings do not treat a one-day special as a daily item', () => {
  assert.deepEqual(nextListings(tofu, today, addDays(today, 2), all), [today]);
  assert.equal(nextListings(cheese, today, addDays(today, 12), all).length, 5);
});
test('seven day strip respects both calendar edges and leap days', () => {
  assert.equal(addDays('2028-02-28', 1), '2028-02-29');
  assert.equal(addDays('2026-12-31', 1), '2027-01-01');
  assert.equal(dayStrip(today, addDays(today, 40), today)[0], today);
  assert.deepEqual(dayStrip(today, addDays(today, 1), today), [today, addDays(today, 1)]);
  assert.equal(
    dayStrip(today, addDays(today, 8), addDays(today, 8)).at(-1),
    addDays(today, 8),
  );
});
test('open now is never applied to tomorrow and custom times keep the requested date', () => {
  const now = { date: today, minute: 725 };
  assert.equal(servingClock(today, 'now', now), now);
  assert.equal(servingClock(addDays(today, 1), 'now', now), null);
  assert.equal(servingClock(today, 'any', now), null);
  assert.equal(servingClock(today, '25:00', now), null);
  assert.deepEqual(servingClock(today, '18:05', now), { date: today, minute: 1085 });
  assert.equal(timeText('00:05'), '12:05 am');
  assert.equal(timeText('12:00'), '12:00 pm');
});
test('default time falls within published outlet hours', () => {
  for (const item of dishes) {
    const time = suggestTime(item, today, { date: today, minute: 735 });
    assert.ok(time);
    assert.equal(isItemOffered(item, today, servingClock(today, time)), true);
  }
});
test('plan is sorted by time and leaves funds unchanged', () => {
  assert.deepEqual(plansFor(planned, today), [lunch, dinner]);
  assert.deepEqual(planSummary(planned.tray, 1200), {
    total: 875,
    missing: 0,
    remaining: 325,
  });
  assert.deepEqual(planSummary(planned.tray, 300), {
    total: 875,
    missing: 0,
    remaining: -575,
  });
  assert.equal(planned.balance, profile.balance);
  assert.equal(planned.entries.length, 0);
  assert.equal(listingPrice(cheese, plan), 400);
  assert.equal(listingPrice(tofu, plan), null);
});
test('unpriced plans show a partial total and keep odd-cent prices for editing', () => {
  const unknown = proposedMeal({ ...args, posted: '' });
  assert.deepEqual(planSummary([unknown, dinner], 1200), {
    total: 400,
    remaining: 800,
    missing: 1,
  });
  const odd = proposedMeal({ ...args, posted: '9.49' });
  assert.equal(odd.cents, 475);
  assert.equal(odd.posted, '9.49');
  assert.equal(planSummary([odd], null).remaining, null);
});
test('invalid times, amounts, wrong term and stale menus are rejected', () => {
  for (const change of [
    { time: '04:00' },
    { time: '24:60' },
    { posted: '0' },
    { posted: '-12' },
    { posted: '3.112' },
    { date: '2026-12-10' },
    { date: '2027-01-01' },
    { date: '2026-12-12' },
    { profile: { ...profile, plan: 'B' } },
  ])
    assert.throws(() => proposedMeal({ ...args, ...change }));
  assert.equal(checkSlot(lunch, profile, []), 'Listing changed');
  assert.equal(checkSlot(lunch, { ...profile, mild: true }, dishes), 'Preferences changed');
  assert.equal(
    checkSlot({ ...lunch, time: '02:00' }, profile, dishes),
    'Outside opening hours',
  );
});
test('duplicate plans cannot be added and a stale edit cannot undo a change', () => {
  assert.throws(() => savePlan(planned, { ...lunch, id: 'extra' }, today));
  const updated = savePlan(planned, { ...lunch, time: '13:05' }, today, lunch);
  assert.throws(() => dropPlan(updated, lunch));
  assert.throws(() => savePlan(updated, lunch, today, lunch));
  assert.equal(dropPlan(planned, dinner).tray.length, 1);
});
test('closing a plan uses the actual receipt once and leaves other meals alone', () => {
  const payment = { id: 'paid', cents: 450, payment: 'watcard' };
  const paid = finishPlan(planned, lunch, payment, today);
  assert.equal(paid.balance, 13950);
  assert.deepEqual(paid.tray, [dinner]);
  assert.equal(paid.entries[0].name, tofu.name);
  assert.equal(paid.entries[0].location, 'REVelation');
  assert.throws(() => finishPlan(paid, lunch, payment, today));
  assert.throws(() => finishPlan(planned, lunch, payment, addDays(today, 1)));
  assert.throws(() => finishPlan(planned, lunch, { ...payment, cents: 20000 }, today));
  assert.equal(planned.tray.length, 2);
});
test('other payments and reconciled charges leave the balance alone', () => {
  for (const payment of ['other', 'included']) {
    const paid = finishPlan(planned, lunch, { id: 'paid', cents: 475, payment }, today);
    assert.equal(paid.balance, planned.balance);
    assert.equal(paid.entries[0].deduct, false);
    assert.equal(paid.entries[0].payment, payment === 'other' ? 'other' : 'watcard');
  }
});
test('cache validates dates and source, limits size, and tolerates unavailable storage', () => {
  let raw = 'invalid';
  const storage = {
    getItem: () => raw,
    setItem: (k, value) => {
      raw = value;
    },
  };
  assert.equal(cachedMenu(today, storage), undefined);
  assert.equal(cacheMenu(today, [tofu], today, storage), true);
  assert.deepEqual(cachedMenu(today, storage), [tofu]);
  assert.equal(cacheMenu(today, [{ ...tofu, date: '2026-12-12' }], today, storage), false);
  assert.equal(cacheMenu(today, [{ ...tofu, source: 'file:///test' }], today, storage), false);
  for (let i = 1; i < 18; i++) cacheMenu(addDays(today, i), [], today, storage);
  assert.equal(JSON.parse(raw).length, 14);
  assert.equal(cachedMenu(today, storage), undefined);
  assert.equal(
    cacheMenu(today, [], today, {
      setItem() {
        throw Error();
      },
    }),
    false,
  );
});
test('remote fields render as plain text and missing ingredient lists stay unknown', () => {
  const hostile = { ...tofu, name: '<img src=x>', station: '<script>', source: '' };
  const view = resultsView([hostile], {
    profile,
    filters: {},
    date: today,
    addItem: () => 0,
    charge: () => null,
  });
  assert.doesNotMatch(view.html, /<script>|<img src=x>/);
  assert.match(recipeView(hostile, [], true), /Ingredient information unavailable/);
});

import { pairOptions, addPair } from '../www/meal-pairs.js';

const context = { date: today, items: dishes, profile, plan, allowance: 1200 };
const options = { first: '12:30', second: '18:00', reserve: 300, sameBuilding: false };
test('two meals fit the remaining budget after the reserve', () => {
  const { maximum, choices } = pairOptions(context, options);
  assert.equal(maximum, 900);
  assert.ok(choices.length > 0 && choices.length <= 5);
  for (const pair of choices) {
    assert.ok(pair.total <= 900);
    assert.ok(pair.left >= 300);
    assert.notEqual(pair.items[0].name, pair.items[1].name);
    assert.ok(isItemOffered(pair.items[0], today, { date: today, minute: 750 }));
    assert.ok(isItemOffered(pair.items[1], today, { date: today, minute: 1080 }));
    assert.ok(pair.items.every((i) => i.price != null));
  }
});
test('pairs respect both service windows, saved dishes, and dietary settings', () => {
  const early = { ...options, first: '01:00' };
  assert.equal(pairOptions(context, early).choices.length, 0);
  const vegan = { ...context, profile: { ...profile, vegan: true } };
  assert.equal(pairOptions(vegan, options).choices.length, 0);
  const favourite = toggleFavourite(profile, cheese);
  const preferred = pairOptions({ ...context, profile: favourite }, options);
  assert.ok(preferred.choices[0].favourites);
  const same = pairOptions(context, { ...options, second: '13:15', sameBuilding: true });
  assert.ok(same.choices.every((pair) => pair.together));
});
test('pair search refuses invalid times, unavailable budgets and unknown prices', () => {
  for (const change of [
    { reserve: null },
    { reserve: -1 },
    { first: '18:05' },
    { first: 'now' },
    { second: '25:00' },
  ])
    assert.throws(() => pairOptions(context, { ...options, ...change }));
  assert.throws(() => pairOptions({ ...context, allowance: null }, options));
  const pending = savePlan(profile, proposedMeal({ ...args, posted: '' }), today);
  assert.throws(() => pairOptions({ ...context, profile: pending }, options));
  assert.equal(pairOptions(context, { ...options, reserve: 1100 }).choices.length, 0);
});
test('pair confirmation rechecks budget and commits both planned meals together', () => {
  const choice = pairOptions(context, options).choices[0];
  const ids = ['one', 'two'];
  const saved = addPair(context, options, choice, ids, today);
  assert.equal(saved.balance, profile.balance);
  assert.equal(saved.tray.length, 2);
  assert.equal(saved.entries.length, 0);
  assert.throws(() => addPair({ ...context, allowance: 700 }, options, choice, ids, today));
  assert.throws(() => addPair({ ...context, items: [] }, options, choice, ids, today));
  assert.throws(() => addPair(context, options, choice, ['one', 'one'], today));
  assert.equal(profile.tray, undefined);
});
