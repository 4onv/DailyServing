import test from 'node:test';
import assert from 'node:assert/strict';
import {mealPicks,nutritionTotals} from '../www/meal-insights.js';
import {addMeal,editMeal,removeMeal,rebaseMealBalance} from '../www/meal-history.js';
import {nutritionView} from '../www/nutrition-view.js';

const today='2026-12-09';
const sandwich={name:'Tomato Grilled Cheese',price:400,venue:'Mudie’s',spice:'likely-mild'};
const bowl={name:'Bowl',price:350,venue:'Market',tags:['vegan'],spice:'mild'};
const profile={balance:24000,entries:[],legacyMeals:null};
const receipt={name:'Tomato grilled cheese',date:today,cents:400,location:'Mudies',deduct:true,id:'a'};
const picks=(items,entries,preferences={},mode='personal') =>
  mealPicks(items,{entries,...preferences},today,400,item=>item.price,item=>item.venue,mode);

test('history reorders only eligible menu items, respecting filters, cap and the 30-day boundary',()=>{
  const items=[bowl,sandwich,{...sandwich,price:401},{...sandwich,price:null}];
  assert.deepEqual(picks(items,[receipt]).map(p=>p.cost),[400,350]);
  assert.equal(picks(items,[receipt],{},'price')[0].item,bowl);
  assert.equal(picks(items,[receipt],{vegan:true}).length,1);
  assert.equal(picks(items,[{...receipt,date:'2026-11-09'}])[0].item,bowl);
  assert.equal(picks(items,[{...receipt,date:'2026-11-10'}])[0].item,sandwich);
  assert.equal(picks(items,[{...receipt,dining:false}])[0].item,bowl);
  assert.equal(picks([bowl],[receipt])[0].item,bowl);
});

test('an unnamed import can favour a restaurant without claiming a dish',()=>{
  const imported={...receipt,id:'watcard-import:x',name:'WatCard purchase',payment:'card',location:'POS-FS-V1 MUDIES-01'};
  const result=picks([bowl,{...sandwich,venue:'Market'},sandwich],[imported]);
  assert.equal(result.length,2);
  assert.equal(result[0].item,sandwich);
  assert.equal(result[0].orders,0);
  assert.equal(result[0].visits,1);
});

test('coverage counts only dining entries and preserves unrecorded meals',()=>{
  const nutrition={kcal:195,protein:7.1,carbs:38,fat:1};
  const rows=[receipt,{...receipt,nutrition},{...receipt,nutrition,date:'2026-12-03'},
    {...receipt,nutrition,date:'2026-12-02'},{...receipt,nutrition,dining:false}];
  const week=nutritionTotals(rows,today,7);
  assert.equal(week.covered,2);
  assert.equal(week.meals.length,3);
  assert.deepEqual(week.totals,{kcal:390,protein:14.2,carbs:76,fat:2});
  assert.equal(nutritionTotals(rows,today,1).covered,1);
  assert.equal(nutritionTotals(rows,today,30).covered,3);
  assert.match(nutritionView({...profile,entries:[receipt]},today,1),/0 of 1/);
});

test('nutrition edits and clearing survive a refreshed balance without a second debit',()=>{
  const nutrition={kcal:101,protein:5,carbs:7,fat:6};
  let state=addMeal(profile,{...receipt,nutrition},today);
  const retry=addMeal(state,{...receipt,nutrition:{...nutrition}},today);
  assert.equal(retry.balance,23600);
  state=rebaseMealBalance(retry,23000);
  state=editMeal(state,'a',{...state.entries[0],nutrition:null},today);
  assert.equal(state.entries[0].nutrition,undefined);
  assert.equal(state.balance,23000);
  assert.equal(removeMeal(state,'a').balance,23000);
});
