import test from 'node:test';
import assert from 'node:assert/strict';
import { addMeal, editMeal, removeMeal, spendingSummary } from '../www/meal-history.js';
import { parseStatement, suggestMapping, previewStatement, applyStatement } from '../www/watcard-import.js';

const today = '2026-12-03';
const fresh = () => ({balance:24000, plan:'advantage-E', term:'fall-2026'});
const options = {today, dateOrder:'ISO', debits:'positive', mealPurchasesOnly:false};
const header = 'Date,Merchant,Amount,Fund,Type,Transaction ID';
const first = '2026-12-03,Sample Café,4.00,Meal Plan,Purchase,A001';
const second = '2026-12-02,Example Hall,3.75,Meal Funds,POS Purchase,A002';
const manual = {id:'manual-lunch', name:'Soup', location:'Example Café', cents:400, date:today, deduct:true};
function preview(text, state = fresh(), overrides = {}) {
  const table = parseStatement(text);
  return previewStatement(table,suggestMapping(table.headers),{...options,...overrides},state);
}
const selectAll = result => ({selected:result.rows.filter(r => r.status === 'ready').map(r => r.index)});

test('interprets copied tables and CSV with quoted cells, BOM, embedded newlines and empty final columns', () => {
  const comma = '\ufeff\r\nDate,Merchant,Amount,Reference\r\n2026-12-02,"Hall, ""West""\nCounter",4.00,\r\n';
  assert.deepEqual(parseStatement(comma).rows,[['2026-12-02','Hall, "West"\nCounter','4.00','']]);
  const tab = 'Transaction Date\tMerchant Name\tDebit (CAD)\tReference\n2026-12-02\tHall, West\t-$4.00\t';
  const parsed = parseStatement(tab);
  assert.deepEqual(parsed.rows,[['2026-12-02','Hall, West','-$4.00','']]);
  assert.deepEqual(suggestMapping(parsed.headers),{date:0,merchant:1,amount:2,fund:-1,type:-1,reference:3});
  assert.throws(() => parseStatement('Date,Merchant,Debit\n2026-12-02,"Cafe,4.00'), /quote/i);
  assert.throws(() => parseStatement('Date,Merchant,Debit\n2026-12-02,"Cafe"oops,4.00'), /quote|quotation/i);
  assert.throws(() => parseStatement(header+'\n'+Array(1001).fill(first).join('\n')), /1,000/);
  const wrongWidth = preview(header+'\n'+first+',unexpected');
  assert.equal(wrongWidth.rows[0].status,'excluded');
});

test('only positive meal debits of the selected convention are eligible; labelled exceptions survive confirmation', () => {
  const text = [header+',Credit', first+',0.00', second+',',
    '2026-12-01,Sample Café,4.00,Flex Dollars,Sale,C,0',
    '2026-12-01,Sample Café,4.00,Meal Plan,Refund,D,0',
    '2026-12-01,Sample Café,4.00,Meal Plan,Deposit,E,0',
    '2026-12-01,Sample Café,4.00,Meal Plan,Adjustment,F,0',
    '2026-12-01,Sample Café,4.00,Meal Plan,Sale,G,4.00',
    '2026-12-01,Sample Café,-4.00,Meal Plan,Sale,H,0',
    '2026-12-01,Sample Café,4.00,Unknown fund,Sale,I,0',
    '2026-12-01,Sample Café,$0.00,Meal Plan,Sale,J,0',
    '2026-12-01,Sample Café,4.00,Meal Plan,Withdrawal,K,0'].join('\n');
  const result = preview(text);
  assert.deepEqual(result.rows.map(r => r.status),['ready','ready',...Array(9).fill('excluded')]);
  const table = parseStatement(text);
  const ignoreKnown = {...suggestMapping(table.headers),fund:-1,type:-1};
  const forced = previewStatement(table,ignoreKnown,{...options,mealPurchasesOnly:true},fresh());
  assert.deepEqual(forced.rows.map(r => r.status),result.rows.map(r => r.status));
  const negative = preview('Date,Location,Amount\n12/03/2026,Sample Café,($4.25)\n12/03/2026,Sample Café,$4.25',fresh(),
    {debits:'negative',dateOrder:'MDY',mealPurchasesOnly:true});
  assert.deepEqual(negative.rows.map(r => [r.status,r.cents]),[['ready',425],['excluded',-425]]);
  const unicodeMinus = preview(header+'\n'+first.replace('4.00','−$4.00'),fresh(),{debits:'negative'});
  assert.equal(unicodeMinus.rows[0].status,'ready');
  const creditTable = parseStatement('Date,Merchant,Credit (CAD)\n2026-12-01,Sample Café,4.00');
  assert.throws(() => previewStatement(creditTable,{...suggestMapping(creditTable.headers),amount:2},options,fresh()), /debit amount column/);
});

test('requires an explicit food-only selection when labels are unavailable and an explicit slash date order', () => {
  const text = 'Date,Vendor,Amount\n03/12/2026,Sample Café,4.25';
  assert.equal(preview(text).rows[0].status,'excluded');
  assert.equal(preview(text,fresh(),{dateOrder:'DMY'}).rows[0].status,'excluded');
  assert.equal(preview(text,fresh(),{dateOrder:'DMY',mealPurchasesOnly:true}).rows[0].date,today);
  assert.equal(preview(text,fresh(),{dateOrder:'MDY',mealPurchasesOnly:true}).rows[0].date,'2026-03-12');
  const invalids = ['2026-02-30','2026-12-04','2025-13-09'];
  for (const date of invalids) assert.equal(preview(header+'\n'+first.replace(today,date)).rows[0].status,'excluded');
});

test('selected imports affect the history, accept an independent balance, and survive edit, delete and retry', () => {
  const text = [header,first,second].join('\n');
  const before = fresh();
  const result = preview(text,before);
  const one = applyStatement(before,result,{selected:[0]});
  assert.equal(one.balance,24000);
  assert.deepEqual(one.entries.map(e => [e.name,e.location,e.cents,e.deduct]),[['WatCard purchase','Sample Café',400,false]]);
  const full = applyStatement(one,result,{...selectAll(result),balanceCents:23111});
  assert.equal(full.balance,23111);
  assert.equal(spendingSummary(full,today,7).cents,775);
  const edited = editMeal(full,full.entries[0].id,{...full.entries[0],name:'Soup',cents:350},today);
  const deleted = removeMeal(edited,edited.entries[1].id);
  assert.equal(deleted.balance,23111);
  assert.deepEqual(preview(text,deleted).rows.map(r => r.status),['duplicate','duplicate']);
  const retried = applyStatement(deleted,result,selectAll(result));
  assert.deepEqual(retried,deleted);
  assert.equal(before.entries,undefined);
});

test('handles overlapping pages, two distinct references for otherwise identical meals, and conflicting details', () => {
  const a = [header, first, first.replace('A001','A002'),first.replace('A001',''),first].join('\n');
  const result = preview(a);
  assert.deepEqual(result.rows.map(r => r.status),['ready','ready','review','duplicate']);
  const saved = applyStatement(fresh(),result,selectAll(result));
  assert.equal(saved.entries.length,2);
  assert.equal(preview(header+'\n'+first.replace('4.00','4.25'),saved).rows[0].status,'review');
  const conflicting = preview(header+'\n'+first+'\n'+first.replace('4.00','4.25'));
  assert.deepEqual(conflicting.rows.map(r => r.status),['review','review']);
  const blank = preview(header+'\n'+first.replace('A001',''));
  const noRef = applyStatement(fresh(),blank,selectAll(blank));
  assert.equal(preview(header+'\n'+first,noRef).rows[0].status,'review');
  assert.deepEqual(preview([header,first,second].join('\n'),saved).rows.map(r => r.status),['duplicate','review']);
});

test('keeps two coffee swipes apart by local time and recognizes a later paste of the same two purchases', () => {
  const text = 'Date,Merchant,Amount,Fund,Type,Time\n'
    +'2026-12-02,Sample Café,2.75,Meal Plan,Purchase,9:00 AM\n'
    +'2026-12-02,Sample Café,2.75,Meal Plan,Purchase,02:00 PM';
  const p = preview(text);
  assert.deepEqual(p.rows.map(row=>[row.time,row.status]),[['09:00','ready'],['14:00','ready']]);
  const saved = applyStatement(fresh(),p,selectAll(p));
  assert.equal(saved.entries.length,2);
  assert.equal(spendingSummary(saved,today,7).cents,550);
  assert.deepEqual(preview(text,saved).rows.map(r=>r.status),['duplicate','duplicate']);
  const combined = 'Date,Merchant,Amount,Fund,Type\n'
    +'2026-12-02T14:00,Sample Café,2.75,Meal Plan,Purchase\n'
    +'2026-12-02 09:00,Sample Café,2.75,Meal Plan,Purchase';
  assert.deepEqual(preview(combined,saved).rows.map(r=>r.status),['duplicate','duplicate']);
  const withReferences = text.replace(',Type,Time',',Type,Transaction ID,Time')
    .replace(',9:00 AM',',A001,9:00 AM').replace(',02:00 PM',',A002,02:00 PM');
  const claimed = preview(withReferences,saved);
  assert.deepEqual(claimed.rows.map(r=>r.status),['review','review']);
});

test('coarse times overlap precise swipes conservatively, including tombstones from date-only imports', () => {
  const original = first.replace('A001','');
  const morning = original.replace(today,today+' 09:00');
  const nine01 = original.replace(today,today+' 09:00:01');
  const nine42 = original.replace(today,today+' 09:00:42');
  const rows = [header,original,morning,nine01,nine42].join('\n');
  const p = preview(rows);
  assert.deepEqual(p.rows.map(r=>r.status),['review','review','ready','ready']);
  const precise = applyStatement(fresh(),p,selectAll(p));
  assert.deepEqual(preview(rows,precise).rows.map(r=>r.status),['review','review','duplicate','duplicate']);
  const coarse = preview([header,original,original].join('\n'));
  assert.deepEqual(coarse.rows.map(r=>r.status),['ready','review']);
  const old = applyStatement(fresh(),coarse,selectAll(coarse));
  delete old.watcardImports[0].time;
  const removed = removeMeal(old,old.entries[0].id);
  assert.deepEqual(preview(rows,removed).rows.map(r=>r.status),['review','review','review','review']);
  assert.equal(preview(header+'\n'+original,removed).rows[0].status,'duplicate');
  const invalid = preview(header+'\n'+original.replace(today,today+' 28:77'));
  assert.equal(invalid.rows[0].status,'excluded');
});

test('checks the latest manual history, balance and plan before one atomic save', () => {
  const before = fresh(), result = preview([header,second,first].join('\n'),before);
  const logged = addMeal(before,manual,today);
  assert.deepEqual(preview(header+'\n'+first,logged).rows.map(r=>r.status),['review']);
  assert.throws(() => applyStatement(logged,result,selectAll(result)), /log changed/);
  assert.equal(logged.entries.length,1);
  assert.throws(() => applyStatement(logged,result,{selected:[],balanceCents:22000}), /balance changed/);
  assert.throws(() => applyStatement({...before,plan:'C'},result,selectAll(result)), /plan changed/);
  const rechecked = preview(header+'\n'+first,logged);
  assert.throws(() => applyStatement(logged,rechecked,{selected:[0]}), /only purchases/);
  const snapshot = applyStatement(logged,rechecked,{selected:[],balanceCents:23600});
  assert.equal(snapshot.entries[0].deduct,false);
  assert.equal(removeMeal(snapshot,manual.id).balance,23600);
  const cash = addMeal(before,{...manual,payment:'other'},today);
  assert.equal(preview(header+'\n'+first,cash).rows[0].status,'ready');
});

test('understands Waterloo’s pasted history and requires confirmation that an unidentified purse paid for food', () => {
  const columns = 'Date - Time,Type,Terminal,Status,Balance,Units,Amount';
  const sample = '2026-12-02 09:52:17,923 : FINANCIAL TRANSACTION,Sample Cafe,Approved,19,0,$-4.25';
  const text = [columns,sample,sample.replace('$-4.25','$4.25'),sample.replace('Approved','Declined'),
    sample.replace('FINANCIAL TRANSACTION','FINANCIAL REFUND'),sample.replace('FINANCIAL TRANSACTION','Building Access')].join('\n');
  assert.equal(preview(text).rows[0].status,'excluded');
  const result = preview(text,fresh(),{mealPurchasesOnly:true});
  assert.deepEqual(result.rows.map(r=>r.status),['ready','excluded','excluded','excluded','excluded']);
  assert.equal(result.rows[0].cents,425);
  assert.equal(result.rows[0].time,'09:52:17');
});
