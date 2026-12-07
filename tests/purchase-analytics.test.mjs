import test from 'node:test';
import assert from 'node:assert/strict';
import { purchaseOutlet, spendingPeriod, diningRankings } from '../www/purchase-analytics.js';
import { saveCardHistory } from '../www/watcard-import.js';
import { spendingSummary, editMeal, removeMeal } from '../www/meal-history.js';
import { spendingView, journalResults, mealForm } from '../www/spending-view.js';

const today='2026-12-04';
const initial={term:'fall-2026',plan:'C',balance:10000,entries:[],legacyMeals:null};
const result={historyComplete:true,historyRange:{start:'2026-09-01',end:today},warnings:[],
  table:['Date\tMerchant\tDebit amount','2026-12-04 13:00:01\t101 : POS-FS-V1 Mudies-1\t4.00',
    '2026-12-04 14:24:00\t102 : POS-FS-V1 Mudies-2\t5.00','2026-11-30 16:40:00\t201 : POS-FS-SLC Subway-1\t21.00',
    '2026-12-01 13:00:00\tLibrary print desk\t2.00','2026-09-03 07:12:00\tSubway\t3.00'].join('\n')};

test('period payment totals include older meal funds and keep unspecified debits separate',()=>{
  const profile={...initial,legacyMeals:{date:today,cents:300,count:1},entries:[
    {id:'a',date:today,name:'Tea',cents:200,payment:'other'},
    {id:'b',date:today,name:'Lunch',cents:400,payment:'card'},
    {id:'c',date:'2026-11-15',name:'Lunch',cents:500,payment:'other'}]};
  const week=spendingView(profile,today,7);
  for (const [label,sum] of [['Meal funds','3.00'],['WatCard · fund unspecified','4.00'],['Out of pocket','2.00']])
    assert.ok(week.includes('<dt>'+label+'</dt><dd>$'+sum+'</dd>'));
  assert.ok(spendingView(profile,today,30).includes('<dt>Out of pocket</dt><dd>$7.00</dd>'));
});

test('repeating a named imported meal creates a fresh draft and requires a payment choice',()=>{
  const old={id:'watcard-import:sample',date:'2026-12-01',name:'Soup',location:'Mudies',payment:'card',cents:425};
  const draft=mealForm(today,null,old);
  assert.ok(draft.includes('data-id=""') && draft.includes('value="Soup"') && draft.includes('value="4.25"'));
  assert.ok(draft.includes('value="'+today+'"') && draft.includes('Choose how you paid'));
  assert.ok(!draft.includes(old.id) && !draft.includes('Delete meal') && !draft.includes('Save changes'));
  assert.ok(!mealForm(today,{...old,name:'WatCard purchase'}).includes('Log this meal again'));
});

test('term includes move-in, excludes the next term and has no future purchases',()=>{
  assert.deepEqual(spendingPeriod(today,'term','fall-2026'),{start:'2026-09-01',end:today,days:95,label:'Fall 2026'});
  assert.equal(spendingPeriod('2027-01-10','term','fall-2026').end,'2026-12-31');
  assert.equal(spendingPeriod(today,'term','winter-2027').days,0);
  assert.equal(spendingPeriod(today,7).start,'2026-11-28');
  assert.equal(spendingPeriod(today,30).start,'2026-11-05');
});
test('registers resolve to outlets and separate chain branches without guessing ambiguous buildings',()=>{
  assert.equal(purchaseOutlet('101 : POS-FS-V1 MUDIES-01').name,purchaseOutlet('Mudie’s').name);
  assert.equal(purchaseOutlet('201 : POS-FS-SLC TIMS-1').name,'Tim Hortons · SLC');
  assert.equal(purchaseOutlet('202 : POS-FS-DC TIM HORTONS-4').name,'Tim Hortons · DC');
  assert.equal(purchaseOutlet('SLC').dining,false);
  assert.notEqual(purchaseOutlet('POS-FS-SLC-1').name,'Subway');
});
test('synced receipts populate Spending immediately, keep meal funds stable and retain local edits across syncs',()=>{
  let state=saveCardHistory(initial,result,today);
  assert.equal(state.entries.length,5);
  assert.equal(state.balance,initial.balance);
  assert.ok(state.entries.every(e=>e.payment==='card' && !e.deduct));
  let week=spendingSummary(state,today,7);
  let stats=diningRankings(week.entries);
  assert.equal(week.cents,3200);
  assert.deepEqual(stats.venues.map(v=>[v.name,v.count,v.cents]),[["Mudie's",2,900],['Subway',1,2100]]);
  assert.equal(stats.diningCents,3000);
  assert.equal(stats.highest.name,'Subway');
  assert.equal(stats.dishes.length,0);
  for (const receipt of state.entries.slice(0,2)) {
    state=editMeal(state,receipt.id,{...receipt,name:'Grilled cheese'},today);
  }
  state=saveCardHistory(state,result,today);
  assert.equal(state.watcardSync.added,0);
  stats=diningRankings(state.entries);
  assert.deepEqual(stats.dishes.map(d=>[d.name,d.count]),[['Grilled cheese',2]]);
  const period=spendingPeriod(today,7);
  const journal=journalResults(state,today,'mudies',period);
  assert.equal(journal.status,'2 purchases found');
  assert.ok(journal.html.indexOf('14:24') < journal.html.indexOf('13:00'));
  assert.match(spendingView(state,today,'term'),/Weekly spending/);
  assert.match(spendingView(state,today,30),/Daily spending/);
  assert.equal(journalResults(state,today,'Subway',period).status,'1 purchase found');
  assert.equal(journalResults(state,today,'Subway',spendingPeriod(today,'term','fall-2026')).status,'2 purchases found');
  state=removeMeal(state,state.entries[0].id);
  assert.equal(saveCardHistory(state,result,today).entries.length,4);
  const partial=saveCardHistory(state,{historyComplete:false,warnings:['Partial history']},today);
  assert.equal(partial.entries.length,4);
  assert.deepEqual(partial.watcardSync.warnings,['Partial history']);
});
