import test from 'node:test';
import assert from 'node:assert/strict';
import {connectWatCard} from '../www/mobile-watcard.js';

function session() {
  const transport = new EventTarget(), commands = [];
  transport.location = {assign(path) { commands.push(new URL(path,'https://dailyserving.local')); }};
  const controller = new AbortController();
  const range = {start:'2026-09-01',end:'2026-12-04'};
  const result = connectWatCard({historyRange:range, signal:controller.signal,onProgress(){}},transport);
  const id = commands[0].searchParams.get('id');
  function message(kind,data,key=id) { transport.dispatchEvent(new CustomEvent('dailyserving:watcard',{detail:{id:key,kind,data}})); }
  return {commands, result, message, cancel:()=>controller.abort(), range, actions:()=>commands.map(url=>url.searchParams.get('action'))};
}
test('mobile sign-in reads both views in order and returns local purchase data',async()=>{
  const s=session();
  s.message('ready',null,'previous-session');
  s.message('history',{table:'stale'});
  assert.deepEqual(s.actions(),['open']);
  s.message('ready');
  s.message('balance',{mealBalance:'0.00'});
  s.message('history',{table:'synthetic history',historyComplete:true,historyRange:s.range});
  assert.deepEqual(s.actions(),['open','balance','history','close']);
  assert.deepEqual(await s.result,{mealBalance:'0.00',table:'synthetic history',warnings:[],historyComplete:true,historyRange:s.range});
  assert.equal(s.commands[2].searchParams.get('start'),s.range.start);
});
test('a history error preserves verified meal funds and reports limited coverage',async()=>{
  const s=session();
  s.message('ready');
  s.message('balance',{mealBalance:'23.50'});
  s.message('history',{error:true});
  const result=await s.result;
  assert.equal(result.mealBalance,'23.50');
  assert.match(result.warnings.join(' '),/history/);
});
test('missing balance still imports history, and cancellation discards late results',async()=>{
  const s=session();
  s.message('ready');
  s.message('balance',{error:true});
  s.message('history',{table:'two purchases',historyComplete:true});
  assert.equal((await s.result).table,'two purchases');
  for(const trigger of [t=>t.cancel(), t=>t.message('cancel')]) {
    const t=session();
    trigger(t);
    t.message('ready');
    await assert.rejects(t.result,/cancelled/);
    assert.deepEqual(t.actions(),['open','close']);
  }
});
