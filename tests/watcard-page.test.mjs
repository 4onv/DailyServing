import test from 'node:test';
import assert from 'node:assert/strict';
import { isWaterlooWatCard, readWatCardPage } from '../extension/watcard-page.js';

const portal = 'https://secure.touchnet.net/C22566_oneweb/';

test('only the Waterloo tenant on the official HTTPS host qualifies for an active-tab read', () => {
  assert.equal(isWaterlooWatCard(portal + 'activity'), true);
  for (const url of [undefined, 'http://secure.touchnet.net/C22566_oneweb/', portal.replace('C22566', 'C99999'),
    portal.replace('.net/', '.net.example/'), portal.replace('https://', 'https://user@'),
    'https://learn.uwaterloo.ca/d2l/home', 'https://secure.touchnet.net/C22566_oneweb_other/']) {
    assert.equal(isWaterlooWatCard(url), false);
  }
});

test('read only the selected Waterloo tab, propagate denial, and never present a missing balance as zero', async t => {
  const old = globalThis.chrome;
  t.after(() => { if (old === undefined) delete globalThis.chrome; else globalThis.chrome = old; });
  let allowed = false, url = portal, count = 0, balance = null;
  globalThis.chrome = {
    permissions:{request: async p => { assert.deepEqual(p,{permissions:['scripting']}); return allowed; }},
    tabs:{query: async q => { assert.deepEqual(q,{active:true,currentWindow:true}); return [{id:123,url}]; }},
    scripting:{executeScript: async s => {
      count++;
      assert.deepEqual(s.target,{tabId:123,frameIds:[0]});
      assert.deepEqual(s.args,['https://secure.touchnet.net','/C22566_oneweb/',true]);
      return [{result:{table:'', mealBalance:balance}}];
    }}
  };
  await assert.rejects(readWatCardPage(), /declined/);
  allowed = true;
  url = 'https://adfs.uwaterloo.ca/';
  await assert.rejects(readWatCardPage(), /Finish the university sign-in/);
  url = 'https://learn.uwaterloo.ca/d2l/home';
  await assert.rejects(readWatCardPage(), /Switch to your Waterloo WatCard/);
  url = undefined;
  await assert.rejects(readWatCardPage(), /allow this tab to be read/);
  assert.equal(count, 0);
  url = portal;
  await assert.rejects(readWatCardPage({balanceOnly:true}), /account balances/);
  balance = '0.00';
  assert.deepEqual(await readWatCardPage({balanceOnly:true}), {table:'',mealBalance:'0.00'});
});
