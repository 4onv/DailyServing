import test from 'node:test';
import assert from 'node:assert/strict';
import {access, closeOwned, sameView, syncWatCard} from '../extension/watcard-window.js';
import {connectWatCard, disconnectWatCard, hasWatCardPermission} from '../extension/watcard-connection.js';

const root = 'https://secure.touchnet.net/C22566_oneweb/';
const dashboard = root + 'Account/Dashboard';
const parent = {id:5, left:-1200, top:30, width:1000, height:800};

function event() {
  const listeners = new Set();
  return {addListener:f=>listeners.add(f), removeListener:f=>listeners.delete(f),
    emit:(...args)=>listeners.forEach(f=>f(...args))};
}

function browser({signedIn = true, balance = '10.00', historyError, redirect, signedOutAction} = {}) {
  const tabs = new Map([[1,{id:1, windowId:5, active:true, url:'https://example.org/'}]]);
  const log = {created:[], updates:[], scripts:[], removed:[], stored:[], progress:[]};
  const onUpdated = event(), onRemoved = event();
  let next = 10;
  const api = {
    permissions:{contains: async p => {assert.deepEqual(p, access); return true;}},
    windows:{
      get:async id => {assert.equal(id, parent.id); return parent;},
      create:async opts => {
        assert.equal(opts.type,'popup');
        assert.equal(opts.state,'minimized');
        assert.equal(opts.focused,false);
        const windowId = next++, id = next++;
        let url = opts.url;
        if (url === root) url = signedIn ? dashboard : undefined; // No access to the SSO origin.
        const tab = {id,windowId,url,status:'complete'};
        tabs.set(id,tab);
        log.created.push(windowId);
        return {id:windowId,tabs:[tab]};
      },
      update:async (id,opts) => {
        log.updates.push({id,...opts});
        if (opts.state !== 'normal') return;
        const tab = [...tabs.values()].find(t=>t.windowId === id);
        if (signedOutAction === 'close') queueMicrotask(() => api.tabs.remove(tab.id));
        else if (signedOutAction !== 'wait') queueMicrotask(() => {
          Object.assign(tab,{url:dashboard,status:'loading'});
          onUpdated.emit(tab.id,{url:dashboard},tab);
          queueMicrotask(() => {
            tab.status = 'complete';
            onUpdated.emit(tab.id,{status:'complete'},tab);
          });
        });
      }
    },
    tabs:{onUpdated,onRemoved,
      get:async id=> {if (!tabs.has(id)) throw Error('missing'); return {...tabs.get(id)};},
      update:async (id,{url})=> {
        const tab = tabs.get(id);
        assert.notEqual(id,1);
        const destination = redirect && url.endsWith('/Deposit') ? redirect : url;
        Object.assign(tab,{url:destination,status:'complete'});
        onUpdated.emit(id,{status:'complete'},tab);
      },
      remove:async id=>{if (!tabs.delete(id)) throw Error('missing'); log.removed.push(id); onRemoved.emit(id);}
    },
    scripting:{executeScript:async ({target:{tabId,frameIds},args:[kind]})=>{
      assert.deepEqual(frameIds,[0]);
      const url = tabs.get(tabId)?.url;
      assert.equal(url,root+(kind === 'balance' ? 'Deposit':'TransactionHistory/Transactions'));
      log.scripts.push(kind);
      if (kind === 'balance') return [{result:{mealBalance:balance,table:''}}];
      return [{result:historyError ? {error:historyError} :
        {mealBalance:null,table:'normalized table',historyComplete:true,warnings:['history range']}}];
    }}
  };
  const options = {parentWindowId:5,balanceOnly:false,signal:new AbortController().signal,
    progress:msg=>log.progress.push(msg),remember:async owned=>log.stored.push(structuredClone(owned))};
  return {api,options,log,tabs};
}

test('an existing session stays minimized and both verified views return to the panel', async () => {
  const {api,options,log,tabs} = browser({balance:'0.00'});
  const result = await syncWatCard(api, options);
  assert.equal(result.mealBalance,'0.00');
  assert.equal(result.table,'normalized table');
  assert.deepEqual(result.warnings,['history range']);
  assert.equal(log.created.length,1);
  assert.deepEqual(log.updates,[]);
  assert.deepEqual(log.scripts,['balance','history']);
  assert.deepEqual([...tabs.keys()],[1]);
  assert.deepEqual(log.stored.at(-1),[]);
  assert.ok(log.stored.flat().every(o=>Object.keys(o).sort().join() === 'tabId,windowId'));
});

test('a signed-out user gets one narrow sign-in window and no reader on the login page', async () => {
  const {api,options,log,tabs} = browser({signedIn:false});
  const data = await syncWatCard(api,{...options,balanceOnly:true});
  assert.equal(data.mealBalance,'10.00');
  assert.deepEqual(log.scripts,['balance']);
  assert.deepEqual(log.updates.map(u=>u.state),['normal','minimized']);
  assert.equal(log.updates[0].left,parent.left + parent.width - 460);
  assert.equal(log.updates[0].focused,true);
  assert.deepEqual(log.created,[10]);
  assert.deepEqual(log.removed,[11]);
  assert.deepEqual([...tabs.keys()],[1]);
});

test('closing sign-in or cancelling the sidebar cleans up without reading a page', async () => {
  for (const signedOutAction of ['close','wait']) {
    const {api,options,log,tabs} = browser({signedIn:false,signedOutAction});
    const cancel = new AbortController();
    options.signal = cancel.signal;
    options.progress = msg => {
      if (signedOutAction === 'wait' && /small window/.test(msg)) queueMicrotask(()=>cancel.abort(Error('Cancelled')));
    };
    await assert.rejects(syncWatCard(api,options),/closed|Cancelled/);
    assert.deepEqual(log.scripts,[]);
    assert.deepEqual([...tabs.keys()],[1]);
    assert.deepEqual(log.stored.at(-1),[]);
  }
});

test('expiry or missing views return partial data and never execute on lookalike pages', async () => {
  const other = 'https://secure.touchnet.net/C12345_oneweb/Deposit';
  assert.equal(sameView(other,root+'Deposit'),false);
  assert.equal(sameView('https://evil.example/Account/Dashboard',dashboard),false);
  assert.equal(sameView(root+'Account/DashboardPlus',dashboard),false);
  assert.equal(sameView(dashboard+'/?lang=en',dashboard),true);
  const redirected = browser({redirect:other});
  const result = await syncWatCard(redirected.api,redirected.options);
  assert.equal(result.mealBalance,null);
  assert.deepEqual(redirected.log.scripts,['history']);
  assert.match(result.warnings[0],/^Meal balance/);
  const partial = browser({historyError:'WatCard did not return history.'});
  const withBalance = await syncWatCard(partial.api,partial.options);
  assert.equal(withBalance.mealBalance,'10.00');
  assert.equal(withBalance.historyComplete,false);
  assert.match(withBalance.warnings[0],/^Transaction history/);
  const unavailable = browser({balance:null, historyError:'No history.'});
  await assert.rejects(syncWatCard(unavailable.api,unavailable.options),/Meal balance.*Transaction history/);
});

test('cleanup leaves tabs the student moved into a different window alone', async () => {
  const {api,tabs} = browser();
  await closeOwned(api,[{windowId:999,tabId:1}]);
  assert.ok(tabs.has(1));
});

test('user-initiated permission, cancellation and removal are limited to WatCard', async t => {
  const previous = globalThis.chrome;
  t.after(()=>{if (previous) globalThis.chrome = previous; else delete globalThis.chrome;});
  let permitted = false, port, disconnected = 0;
  let sawStart;
  const started = new Promise(resolve=>{ sawStart = resolve; });
  globalThis.chrome = {
    permissions:{
      request:async value=>{assert.deepEqual(value,access); return permitted;},
      contains:async value=>{assert.deepEqual(value,access); return permitted;},
      remove:async value=>{assert.deepEqual(value,{origins:access.origins}); permitted = false;}
    },
    windows:{getCurrent:async ()=>parent},
    runtime:{connect:({name})=>{
      assert.equal(name,'watcard-sync');
      port = {onMessage:event(),onDisconnect:event(),disconnect:()=>disconnected++,postMessage:sawStart};
      return port;
    }}
  };
  await assert.rejects(connectWatCard(),/declined/);
  assert.equal(port,undefined);
  permitted = true;
  const controller = new AbortController();
  const connecting = connectWatCard({balanceOnly:true,signal:controller.signal});
  assert.deepEqual(await started,{type:'start',parentWindowId:parent.id,balanceOnly:true});
  controller.abort();
  await assert.rejects(connecting,/cancelled/);
  assert.equal(disconnected,1);
  assert.equal(await hasWatCardPermission(),true);
  await disconnectWatCard();
  assert.equal(await hasWatCardPermission(),false);
});

test('worker rejects other documents, cleans stale ownership and returns data only to its sidebar', async t => {
  const previous = globalThis.chrome;
  t.after(()=>{if (previous) globalThis.chrome = previous; else delete globalThis.chrome;});
  const {api,log,tabs} = browser();
  tabs.set(97,{id:97,windowId:96});
  const memory = {watcardOwnedTabs:[{windowId:96,tabId:97}]};
  const extensionId = 'example-dailyserving';
  const panelURL = 'chrome-extension://'+extensionId+'/index.html';
  Object.assign(api,{
    runtime:{onInstalled:event(),onConnect:event(),id:extensionId,getURL:()=>panelURL},
    action:{onClicked:event()}, alarms:{clear:async()=>{},create:async()=>{},onAlarm:event()},
    storage:{session:{get:async key=>({[key]:memory[key]}),set:async v=>Object.assign(memory,v),remove:async key=>delete memory[key]}}
  });
  api.permissions.onRemoved = event();
  globalThis.chrome = api;
  await import('../extension/background.js');
  let receive;
  const gotResult = new Promise((resolve,reject)=>{ receive = m => {
    if (m.type === 'result') resolve(m.data);
    if (m.type === 'error') reject(Error(m.text));
  }; });
  const port = {name:'watcard-sync',sender:{id:extensionId,url:'https://example.org/'},
    onDisconnect:event(),onMessage:event(),
    postMessage:receive};
  const start = {type:'start',parentWindowId:parent.id,balanceOnly:true};
  api.runtime.onConnect.emit(port);
  port.onMessage.emit(start);
  assert.equal(log.created.length,0);
  port.sender.url = panelURL;
  api.runtime.onConnect.emit(port);
  port.onMessage.emit(start);
  assert.equal((await gotResult).mealBalance,'10.00');
  assert.equal(tabs.has(97),false);
  assert.deepEqual(memory,{});
  assert.deepEqual([...tabs.keys()],[1]);
});
