import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readWatCardView } from '../extension/watcard-page.js';
import { parseStatement, suggestMapping, previewStatement } from '../www/watcard-import.js';

const portal = 'https://secure.touchnet.net/C22566_oneweb/';
const historyUrl = portal + 'TransactionHistory/Transactions';
const depositUrl = portal + 'Deposit';
const balanceHeaders = ['Name','Type','Amount','Credit'];
const historyHeaders = ['Date - Time','Type','Terminal','Status','Balance','Units','Amount'];
const first = ['2026-11-04 12:14:09','918 : FINANCIAL TRANSACTION','Sample Dining','Approved','19','1','$-3.00'];
const second = ['2026-11-04 12:16:02','918 : FINANCIAL TRANSACTION','Example Café','Approved','42','1','$-5.25'];
const row = texts => ({cells:texts.map(textContent => ({textContent})), querySelector:selector =>
  selector.includes('.dataTables_empty') && texts.length === 1 && texts[0] === 'No data available in table' ? {textContent:texts[0]} : null});
const table = (headers,rows) => ({tHead:{rows:[row(headers)]},tBodies:[{rows:rows.map(row)}]});

// Chrome injects the function without its module scope. Use only synthetic node data.
async function run(kind, url, document, range) {
  const context = {document, range, location:new URL(url), setTimeout:fn=>setTimeout(fn,75), clearTimeout,
    setInterval:fn=>setInterval(fn,2), clearInterval, kind, Event, KeyboardEvent:Event, URL,
    MutationObserver:class {observe() {} disconnect() {}}};
  const result = await vm.runInNewContext('(' + readWatCardView + ')(kind,range)', context);
  return JSON.parse(JSON.stringify(result));
}

function fundsPage(rows, headers = balanceHeaders) {
  const balances = table(headers, rows);
  const section = {querySelectorAll(selector) { assert.equal(selector, 'table'); return [balances]; }};
  return {
    querySelectorAll(selector) {
      assert.equal(selector, 'main h2');
      return [{textContent:'Available Balance', closest(selector) { assert.equal(selector, '.oc-card'); return section; }}];
    }
  };
}

function historyPage(pages, {withDates = true, withPageMark = true, headers = historyHeaders} = {}) {
  const tableId = 'transaction-history-result-table';
  const view = {disabled:false, click() { searched = true; }};
  let pageIndex = 0, searched = false;
  const pagination = {
    matches:() => pageIndex >= pages.length - 1, closest:() => null, querySelector:() => null,
    click() { assert.ok(searched); pageIndex++; }
  };
  return {
    getElementById(id) {
      if (id === 'tran-search-view-history-button') return view;
      if (id === 'tran-search-from' || id === 'tran-search-to') return {value:withDates ? 'date' : ''};
      if (!searched) return null;
      if (id === tableId) return table(headers, pages[pageIndex]);
      if (id === tableId + '_next') return pagination;
      if (id === tableId + '_info' && withPageMark) return {textContent:'Page ' + (pageIndex+1)};
      return null;
    },
    querySelector() { return null; }
  };
}

test('only the exact Waterloo Funds and Transaction History views can be read', async () => {
  for (const url of [depositUrl.replace('C22566', 'C99999'), depositUrl.replace('.net/', '.net.other/'),
    depositUrl.replace('https://', 'http://'), depositUrl.replace('https://','https://user@')]) {
    assert.ok((await run('balance',url,{})).error);
  }
  for (const [kind, url] of [['history',depositUrl],['balance',portal+'Account/Personal'],
    ['balance','https://adfs.uwaterloo.ca/adfs/ls/'],['history',historyUrl+'/another'],['unknown',historyUrl]]) {
    assert.ok((await run(kind,url,{})).error);
  }
});

test('selects the term start in the read-only portal calendar and reports a clamped range', async () => {
  const range={start:'2026-09-01',end:'2026-12-04'};
  for (const allowSeptember of [true,false]) {
    const doc=historyPage([[first]]);
    const getId=doc.getElementById.bind(doc), lookup=doc.querySelector.bind(doc);
    let open=false,month=11;
    const start={readOnly:true,value:'11/04/2026',click:()=>{open=true;},dispatchEvent:()=>{open=false;}};
    const end={value:'12/04/2026'};
    const cal={classList:{contains:()=>open},querySelectorAll:()=>month===8 && allowSeptember ?
      [{getAttribute:()=>'September 1, 2026',classList:{contains:()=>false},click:()=>{start.value='09/01/2026';open=false;}}] : [],
      querySelector:sel=>{
        if (sel.includes('Dropdown')) return {value:String(month)};
        if (sel.includes('cur-year')) return {value:'2026'};
        if (sel.includes('prev-month')) return {classList:{contains:()=>false},click:()=>month--};
        return null;
      }};
    doc.getElementById=id=>id==='tran-search-from'?start:id==='tran-search-to'?end:getId(id);
    doc.querySelector=sel=>sel==='.flatpickr-calendar.open' && open ? cal : lookup(sel);
    const data=await run('history',historyUrl,doc,range);
    assert.equal(data.historyComplete,allowSeptember);
    assert.equal(data.historyRange.start,allowSeptember?range.start:'2026-11-04');
    assert.equal(data.historyRange.end,range.end);
  }
});

test('uses the mobile date picker and reports the dates Waterloo accepts', async () => {
  const range={start:'2026-09-01',end:'2026-12-04'};
  for (const min of ['2026-09-01','2026-10-01']) {
    const doc=historyPage([[first]]), get=doc.getElementById.bind(doc);
    const from={value:'11/04/2026',readOnly:true};
    const picker={min,matches:()=>true,dispatchEvent(event) {
      assert.equal(event.type,'change');
      from.value=this.value;
    }};
    from.nextElementSibling=picker;
    doc.getElementById=id=>id==='tran-search-from'?from:id==='tran-search-to'?{value:'12/04/2026'}:get(id);
    const result=await run('history',historyUrl,doc,range);
    assert.equal(result.historyRange.start,min);
    assert.equal(result.historyComplete,min===range.start);
  }
});

test('reads only the meal Amount in Available Balance, independent of column order, Credit and Flex', async () => {
  const data = [
    ['Example Meal Plan','Value','$0.00','$100.00'], ['Flex','Value','$124.07','$18.00'],
    ['Meal Plan Credit','Value','$80.06','$100.00'], ['Restricted Meal Plan','Value','$80.06','$100.00']
  ];
  const zero = await run('balance',depositUrl+'/',fundsPage(data));
  assert.deepEqual(zero,{mealBalance:'0.00',table:'',warnings:[]});
  const reordered = await run('balance',depositUrl,fundsPage([['$5.00','Meal Funds','$1,234.50','Value']],['Credit','Name','Amount','Type']));
  assert.equal(reordered.mealBalance,'1234.50');
  for (const rows of [[data[1]], [data[0],data[0]], [['Meal Plan','Value','Unavailable','$8.99']]]) {
    const result = await run('balance',depositUrl,fundsPage(rows));
    assert.equal(result.mealBalance,null);
    assert.equal(result.warnings.length,1);
  }
});

test('reads paginated approved negative financial debits, keeping private IDs, other activities and balances out', async () => {
  const rows = [first, [...first.slice(0,-1),'$3.00'], first.map((v,i)=>i===3?'Declined':v),
    first.map((v,i)=>i===1?'017 : Door event':v),first.map((v,i)=>i===1?'910 : Financial Refund':v),
    first.map((v,i)=>i===6?'$-0.00':v)];
  const result = await run('history',historyUrl,historyPage([rows, [second]]));
  assert.equal(result.historyComplete,true);
  assert.deepEqual(result.warnings,[]);
  assert.equal(result.mealBalance,null);
  const t = parseStatement(result.table);
  assert.deepEqual(t.rows,[[first[0],first[2],'3.00'],[second[0],second[2],'5.25']]);
  const profile = {balance:27000,plan:'A',term:'fall-2026'};
  const config = {today:'2026-12-04',dateOrder:'ISO',debits:'positive',mealPurchasesOnly:true};
  const preview = previewStatement(t,suggestMapping(t.headers),config,profile);
  assert.deepEqual(preview.rows.map(r=>[r.status,r.time,r.cents]),[['ready','12:14:09',300],['ready','12:16:02',525]]);
});

test('distinguishes empty history, unavailable search and partial results', async () => {
  const empty = await run('history',historyUrl,historyPage([[['No data available in table']]]));
  assert.deepEqual(empty,{mealBalance:null,table:'',historyComplete:true,warnings:[]});
  const partial = await run('history',historyUrl,historyPage([[first],[second]],{withPageMark:false}));
  assert.equal(partial.historyComplete,false);
  assert.equal(parseStatement(partial.table).rows.length,1);
  assert.match(partial.warnings[0],/pages received/);
  const missingTerminal = await run('history',historyUrl,historyPage([[first.map((v,i)=>i===2?'':v)]]));
  assert.equal(missingTerminal.historyComplete,false);
  assert.match(missingTerminal.warnings[0],/terminal/);
  for (const rows of [[['Portal error']], [first.map((v,i)=>i===6?'unknown':v)]]) {
    const unreadable = await run('history',historyUrl,historyPage([rows]));
    assert.equal(unreadable.historyComplete,false);
    assert.match(unreadable.warnings[0],/unfamiliar format/);
  }
  const unsetDates = await run('history',historyUrl,historyPage([[first]],{withDates:false}));
  assert.match(unsetDates.error,/date range/);
  const changed = await run('history',historyUrl,historyPage([[first]],{headers:historyHeaders.map(h=>h==='Amount'?'Balance':h)}));
  assert.match(changed.error,/changed/);
});

test('waits for the portal to enable View History and fill date values after rendering the controls', async () => {
  const fixture = historyPage([[first]]), get = fixture.getElementById.bind(fixture);
  let ready = false;
  fixture.getElementById = id => {
    if (!ready && id === 'tran-search-view-history-button') return {disabled:true,click:()=>assert.fail('premature search')};
    if (!ready && id === 'tran-search-from') return {value:''};
    return get(id);
  };
  setTimeout(() => { ready = true; }, 9);
  const result = await run('history',historyUrl,fixture);
  assert.deepEqual(parseStatement(result.table).rows,[[first[0],first[2],'3.00']]);
});
