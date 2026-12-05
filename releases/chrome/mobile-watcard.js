// The planner sends fixed commands. The separate portal view never gets a planner bridge.
export function connectWatCard({historyRange, signal, onProgress}, transport = window) {
  return new Promise((resolve, reject) => {
    const id = Array.from(crypto.getRandomValues(new Uint32Array(4)), n => n.toString(16).padStart(8, '0')).join('');
    const result = {mealBalance:null, table:'', warnings:[]};
    let phase = 'login', timer, received = false, done = false;
    function command(action) {
      const params = new URLSearchParams({id, action, start:historyRange.start, end:historyRange.end});
      transport.location.assign('/connect-watcard?' + params);
    }
    function finish(error) {
      if (done) return;
      done = true;
      clearTimeout(timer);
      transport.removeEventListener('dailyserving:watcard', onMessage);
      signal.removeEventListener('abort', cancel);
      command('close');
      if (error) reject(new Error(error)); else resolve(result);
    }
    function expire(ms) {
      clearTimeout(timer);
      timer = setTimeout(() => {
        if (phase === 'balance' || phase === 'history') onMessage({detail:{id,kind:phase}});
        else finish('WatCard sign-in timed out. Reconnect or use Open in browser.');
      },ms);
    }
    function read(kind) {
      phase = kind;
      expire(75000);
      onProgress(kind === 'balance' ? 'Reading meal funds…' : 'Reading WatCard purchases…');
      command(kind);
    }
    function onMessage({detail}) {
      if (detail?.id !== id) return;
      if (detail.kind === 'cancel') return cancel();
      if (detail.kind === 'failure') return finish('The Waterloo page could not open. Check your connection or use Open in browser.');
      if (phase === 'login' && detail.kind === 'ready') return read('balance');
      if (detail.kind !== phase || !['history','balance'].includes(phase)) return;
      const data = detail.data;
      if (!data || data.error) result.warnings.push(phase === 'balance' ? 'Meal funds could not be read.' : 'Transaction history could not be read.');
      else {
        if (phase === 'balance') { result.mealBalance = data.mealBalance; received = result.mealBalance != null; }
        else {
          result.table = data.table;
          result.historyRange = data.historyRange;
          result.historyComplete = data.historyComplete;
          received = true;
        }
        result.warnings.push(...(data.warnings || []));
      }
      if (phase === 'balance') return read('history');
      finish(received ? null : result.warnings.join(' '));
    }
    function cancel() { finish('WatCard connection cancelled.'); }
    if (signal.aborted) { reject(new Error('WatCard connection cancelled.')); return; }
    transport.addEventListener('dailyserving:watcard',onMessage);
    signal.addEventListener('abort',cancel,{once:true});
    expire(8 * 60000);
    command('open');
  });
}
