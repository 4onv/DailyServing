import test from 'node:test';
import assert from 'node:assert/strict';
import { foodSearch } from '../www/food-search.js';
import { journalResults, spendingView } from '../www/spending-view.js';

test('menu terms combine across a dish, station, venue and building, ignoring accents and apostrophes', () => {
  const row = ['Tomato Grilled Cheese', 'Grill', 'Mudie’s Café', 'Village 1', 'V1'];
  assert.ok(foodSearch("v1 cafe mudie's toma grill")(...row));
  assert.equal(foodSearch('v1 bagel')(...row), false);
});

const profile = {
  entries: [
    {id:'1', name:'Tomato grilled cheese', location:'Mudie’s', cents:400, date:'2026-12-03'},
    {id:'2', name:'Falafel', location:'Shawarma Hub', cents:350, date:'2026-12-03'},
    {id:'3', name:'Breakfast bagel', location:'Café', cents:349, date:'2026-12-13'}
  ],
  legacyMeals: {date:'2026-12-01', count:2, cents:500}
};
const today = '2026-12-13';

test('journal searches dates, including legacy purchases, and shows only matching subtotals', () => {
  const found = journalResults(profile, today, 'december 3 mudies');
  assert.equal(found.status, '1 meal found');
  assert.match(found.html, /Tomato grilled cheese/);
  assert.match(found.html, /\$4.00/);
  assert.doesNotMatch(found.html, /Falafel|Breakfast bagel|\$7.50/);
  assert.equal(journalResults(profile, today, '2026-12-03').status, '2 meals found');
  assert.equal(journalResults(profile, today, '2026-03-12').status, '0 meals found');
  assert.equal(journalResults(profile, today, 'Dec 1').status, '2 meals found');
  assert.equal(journalResults(profile, today, 'today Cafe').status, '1 meal found');
  assert.equal(journalResults(profile, today).status, '5 meals logged');
});

test('filtering the journal leaves chart totals untouched and escapes user input', () => {
  const initial = spendingView(profile, today, 30);
  const filtered = spendingView(profile, today, 30, null, '"><img src=x>');
  assert.equal(initial.split('class="section journalTitle"')[0], filtered.split('class="section journalTitle"')[0]);
  assert.match(filtered, /0 purchases found/);
  assert.doesNotMatch(filtered, /<img src=x>/);
});
