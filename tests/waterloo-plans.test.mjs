import test from 'node:test';
import assert from 'node:assert/strict';
import { waterloo, mealFundDebit } from '../www/waterloo.js';

test('suite residents and off-campus students have five optional Advantage tiers', () => {
  const advantage = waterloo.plans.filter(p => p.family === 'advantage');
  assert.deepEqual(advantage.map(p => [p.name,p.total,p.funds]), [
    ['Advantage A',4600,2190], ['Advantage B',4020,1900], ['Advantage C',3440,1610],
    ['Advantage D',2750,1265], ['Advantage E',2220,1000]
  ]);
  assert.deepEqual(waterloo.plans.filter(p => p.family === 'traditional').map(p => p.id), ['A','B','C']);
  assert.equal(new Set(waterloo.plans.map(p => p.id)).size, 8);
});

test('2026–27 term cost, overhead and register estimate agree for every tier', () => {
  for (const plan of waterloo.plans) {
    assert.equal(plan.total, plan.funds + plan.overhead + plan.flex + plan.fee);
    assert.equal(plan.overhead, plan.funds);
    assert.equal(plan.flex, 100);
    assert.equal(plan.fee, 120);
    assert.equal(mealFundDebit(plan,799), 400);
    assert.equal(mealFundDebit(plan,1016), 508);
    assert.equal(mealFundDebit(plan,null), null);
  }
});
