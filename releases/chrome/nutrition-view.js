import {dateLabel} from './planner.js';
import {hasDish,purchaseOutlet} from './purchase-analytics.js';
import {nutrients,nutritionTotals,portions,referenceURL} from './meal-insights.js';
import {icon} from './icons.js';

const labels = ['Energy (kcal)','Protein (g)','Carbs (g)','Fat (g)'];
const escape = value => String(value).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');

export function nutritionFields(source) {
  const saved = source?.nutrition;
  const options = portions.map(([label]) =>
    `<option ${saved?.portion===label?'selected':''} value="${escape(label)}">${escape(label)}</option>`).join('');
  const fields = nutrients.map((key,i) =>
    `<label>${labels[i]}<input name="${key}" class="input" inputmode="decimal" type="number" min="0" max="9999" step="0.1" value="${saved?.[key] ?? ''}" placeholder="—"></label>`).join('');
  return `<details id="mealNutrition">
    <summary>Nutrition${saved?' · '+saved.kcal+' kcal':' (optional)'}</summary>
    <label for="portion">Use a reference portion or enter your label</label>
    <select id="portion" name="portion"><option value="">My own values</option>${options}</select>
    <p class="fine">Reference portions use <a href="${referenceURL}" target="_blank" rel="noopener noreferrer">Health Canada</a> averages. Campus recipes and serving sizes vary.</p>
    <div class="nutritionInputs">${fields}</div>
    <button type="button" class="textBtn" data-act="clearNutrition">Clear nutrition</button>
  </details>`;
}

export function fillPortion(form) {
  const portion = portions.find(row => row[0] === form.elements.portion.value);
  nutrients.forEach((key,i) => { form.elements[key].value = portion ? portion[i+1] : ''; });
  form.querySelector('#mealNutrition summary').textContent = portion ? 'Nutrition · '+portion[1]+' kcal' : 'Nutrition (optional)';
}

export function readNutrition(form) {
  const values = nutrients.map(key => form.elements[key].value);
  if (values.every(value => !value)) return null;
  if (values.some(value => !value || !Number.isFinite(Number(value)) || Number(value)<0 || Number(value)>9999)) {
    form.querySelector('#mealNutrition').open = true;
    throw new Error('Complete all four nutrition fields or choose Clear nutrition.');
  }
  const nutrition = Object.fromEntries(nutrients.map((key,i) => [key,Number(values[i])]));
  if (form.elements.portion.value) nutrition.portion = form.elements.portion.value;
  return nutrition;
}

export function nutritionView(profile,today,range) {
  const {meals,covered,totals} = nutritionTotals(profile.entries,today,range);
  const controls = [1,7,30].map(n =>
    `<button data-nutrition-range="${n}" aria-pressed="${range===n}">${n===1?'Today':n+' days'}</button>`).join('');
  const macros = ['Protein','Carbs','Fat'].map(label =>
    `<div><dt>${label}</dt><dd>${covered?totals[label.toLowerCase()]+' g':'—'}</dd></div>`).join('');
  const highest = meals.reduce((max,entry) => Math.max(max,entry.nutrition?.kcal || 0),0);
  const rows = meals.map(entry => {
    const name = hasDish(entry) ? entry.name : purchaseOutlet(entry.location).name || 'WatCard purchase';
    const nutrition = entry.nutrition;
    const note = nutrition ? nutrition.portion || 'Your values' : 'Add nutrition';
    return `<button class="nutritionMeal" data-meal-id="${escape(entry.id)}">
      <span><strong>${escape(name)}</strong><small>${dateLabel(entry.date)} · ${escape(note)}</small></span>
      <b>${nutrition?nutrition.kcal+' kcal':icon('right',18)}</b>
      ${nutrition && highest ? `<i aria-hidden="true" style="width:${nutrition.kcal/highest*100}%"></i>` : ''}
    </button>`;
  }).join('');
  return `<div class="spendingHeading"><h1>Nutrition</h1><button class="primary addMealButton" data-act="addMeal">Log a meal</button></div>
    <section class="nutritionPanel">
      <div class="spendingRange" role="group" aria-label="Nutrition period">${controls}</div>
      <div class="nutritionTotal"><strong>${covered?totals.kcal.toLocaleString('en-CA'):'—'}</strong> kcal</div>
      <p>Nutrition recorded for ${covered} of ${meals.length} ${meals.length===1?'meal':'meals'}</p>
      <dl class="macroTotals">${macros}</dl>
    </section>
    <div class="section"><h2>${range===1?'Today’s meals':'Meals in this period'}</h2></div>
    <p class="fine">${meals.length?'Tap a meal to add or edit its nutrition.':'Log a meal or choose a longer period to see your meals.'} Totals include only recorded values.</p>
    ${rows}
    <p class="note">Use a package label or a comparable <a href="${referenceURL}" target="_blank" rel="noopener noreferrer">Health Canada portion</a>. WatCard transactions contain no nutrition facts.</p>`;
}
