import {hasDish, purchaseOutlet, spendingPeriod} from './purchase-analytics.js';
import {matchesFoodPreferences} from './planner.js';

export function isDining(entry) {
  return entry.dining ?? (entry.payment !== 'card' || hasDish(entry) || purchaseOutlet(entry.location).dining);
}

function nameKey(value) {
  return String(value || '').normalize('NFKD').toLowerCase().replace(/\p{M}/gu,'')
    .replace(/['’]/g,'').replace(/[^\p{L}\p{N}]+/gu,' ').trim();
}

// Only rank dishes that the caller has confirmed are on offer for this date.
export function mealPicks(items, profile, today, cap, charge, venueName, mode = 'personal') {
  const period = spendingPeriod(today,30);
  const dishes = new Map(), venues = new Map();
  function count(map, name) {
    const key = nameKey(name);
    if (key) map.set(key, (map.get(key) || 0) + 1);
  }
  if (mode === 'personal') {
    for (const meal of profile.entries || []) {
      if (meal.date < period.start || meal.date > today || !isDining(meal)) continue;
      if (hasDish(meal)) count(dishes, meal.name);
      count(venues, purchaseOutlet(meal.location).name);
    }
  }
  const ranked = [];
  for (const item of items) {
    if (!matchesFoodPreferences(item, profile)) continue;
    const cost = charge(item);
    if (!Number.isSafeInteger(cost) || cost < 0 || cost > cap) continue;
    const orders = dishes.get(nameKey(item.name)) || 0;
    const visits = venues.get(nameKey(venueName(item))) || 0;
    ranked.push({item, orders, visits, cost});
  }
  ranked.sort((a,b) => b.orders-a.orders || b.visits-a.visits || a.cost-b.cost || a.item.name.localeCompare(b.item.name));
  const seen = new Set();
  return ranked.filter(({item}) => {
    const key = nameKey(item.name);
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

export const nutrients = ['kcal','protein','carbs','fat'];
export const referenceURL = 'https://www.canada.ca/en/health-canada/services/food-nutrition/healthy-eating/nutrient-data/nutrient-value-some-common-foods-2008.html';
// Health Canada, Nutrient Value of Some Common Foods. Per listed portion, in kcal and grams.
export const portions = [
  ['Plain bagel · 71 g',195,7,38,1],
  ['Ham, egg & cheese bagel · 191 g',483,27,52,18],
  ['Blueberry muffin from mix · 54 g',149,3,24,5],
  ['Coffee latte · 250 mL',101,5,7,6],
  ['Chai latte · 250 mL',149,5,26,3],
  ['Bean & cheese burrito · 93 g',189,8,27,6],
  ['Chicken Caesar salad · 327 g',491,41,12,31],
  ['Homemade falafel · 1 ball, 17 g',57,2,5,3],
  ['French fries · 76 g',236,3,29,12],
  ['Poutine · 250 mL',380,13,25,26],
  ['Vegetarian samosas · 2, 100 g',306,5,32,18],
  ['Vegetarian lasagna · 256 g',355,19,46,11],
  ['Meat lasagna · 232 g',364,22,37,14]
];

export function nutritionTotals(entries, today, days) {
  const start = days === 1 ? today : spendingPeriod(today,days).start;
  const meals = entries.filter(row => row.date >= start && row.date <= today && isDining(row))
    .reverse().sort((a,b) => b.date.localeCompare(a.date));
  const totals = {kcal:0,protein:0,carbs:0,fat:0};
  let covered = 0;
  for (const meal of meals) {
    if (!meal.nutrition) continue;
    covered++;
    for (const key of nutrients) totals[key] += meal.nutrition[key];
  }
  for (const key of nutrients) totals[key] = Math.round(totals[key]*10)/10;
  return {meals,covered,totals};
}
