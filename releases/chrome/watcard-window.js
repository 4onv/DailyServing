import {readWatCardView} from './watcard-page.js';

const portal = 'https://secure.touchnet.net/C22566_oneweb/';
const dashboard = portal + 'Account/Dashboard';
const viewUrls = {balance:portal + 'Deposit', history:portal + 'TransactionHistory/Transactions'};
const closed = 'The WatCard window closed. Connect again when you’re ready.';
export const access = {permissions:['scripting'], origins:['https://secure.touchnet.net/*']};

export function sameView(url, expected) {
  try {
    const page = new URL(url);
    const canonical = page.origin + page.pathname.replace(/\/$/, '');
    return !page.username && !page.password && canonical === expected;
  } catch { return false; }
}

function bounds(parent) {
  const width = Math.min(parent.width || 460, 460);
  const height = Math.min(parent.height || 700, 740);
  return {width, height, left:(parent.left ?? 0) + (parent.width || width) - width, top:parent.top ?? 0};
}

// Remove only the tab we created, and only if it is still in its original window.
export async function closeOwned(api, owned) {
  await Promise.all(owned.map(async ({tabId, windowId}) => {
    const tab = await api.tabs.get(tabId).catch(() => null);
    if (tab?.windowId === windowId) await api.tabs.remove(tabId).catch(() => {});
  }));
}

function observeTab(api, owner, signal, timeout, timeoutMessage, inspect) {
  return new Promise((resolve, reject) => {
    let done = false;
    const finish = (callback, value) => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      api.tabs.onUpdated.removeListener(updated);
      api.tabs.onRemoved.removeListener(removed);
      signal.removeEventListener('abort', aborted);
      callback(value);
    };
    const fail = message => finish(reject, new Error(message));
    const aborted = () => finish(reject, signal.reason);
    const removed = tabId => { if (tabId === owner.tabId) fail(closed); };
    const check = tab => {
      if (done) return;
      if (tab.windowId !== owner.windowId) return fail('The WatCard window moved. Connect again from the sidebar.');
      inspect(tab, () => finish(resolve), fail);
    };
    const updated = (tabId, change, tab) => {
      if (tabId === owner.tabId && (change.url || change.status)) check(tab);
    };
    const timer = setTimeout(() => fail(timeoutMessage), timeout);
    api.tabs.onUpdated.addListener(updated);
    api.tabs.onRemoved.addListener(removed);
    signal.addEventListener('abort', aborted, {once:true});
    if (signal.aborted) return aborted();
    api.tabs.get(owner.tabId).then(check, () => fail(closed));
  });
}

async function boundedRead(promise, signal) {
  let abort, timer;
  try {
    return await Promise.race([promise, new Promise((_, reject) => {
      abort = () => reject(signal.reason);
      timer = setTimeout(() => reject(new Error('WatCard took too long to prepare this view.')), 60000);
      signal.addEventListener('abort', abort, {once:true});
      if (signal.aborted) abort();
    })]);
  } finally {
    clearTimeout(timer);
    signal.removeEventListener('abort', abort);
  }
}

async function readView(api, owner, kind, signal, historyRange) {
  signal.throwIfAborted();
  const target = viewUrls[kind];
  const tab = await api.tabs.get(owner.tabId);
  if (tab.windowId !== owner.windowId) throw new Error(closed);
  await api.tabs.update(owner.tabId, {url:target});
  await observeTab(api, owner, signal, 25000, 'The WatCard page took too long to load.', (current, ready, fail) => {
    if (current.status !== 'complete' || current.pendingUrl) return;
    if (sameView(current.url, target)) ready();
    // tabs.update may resolve before the previous document begins navigating.
    else if (current.url && current.url === tab.url) return;
    else fail('WatCard did not open the requested account view. Connect again to refresh your sign-in.');
  });
  signal.throwIfAborted();
  const frames = await boundedRead(api.scripting.executeScript({
    target:{tabId:owner.tabId, frameIds:[0]}, func:readWatCardView, args:kind==='history' && historyRange ? [kind,historyRange] : [kind]
  }), signal);
  const data = frames[0]?.result;
  if (!data || data.error) throw new Error(data?.error || 'WatCard did not return this view.');
  return data;
}

// Only window/tab IDs go to storage.session; page results travel directly back to the panel.
export async function syncWatCard(api, {parentWindowId, balanceOnly, historyRange, signal, progress, remember}) {
  const owned = [];
  async function hiddenWindow(url, parent) {
    signal.throwIfAborted();
    const popup = await api.windows.create({type:'popup', url, state:'minimized', focused:false, incognito:!!parent.incognito});
    const [tab] = popup?.tabs?.length ? popup.tabs : await api.tabs.query({windowId:popup.id});
    if (!Number.isInteger(tab?.id) || !Number.isInteger(popup?.id)) throw new Error('Chrome could not open the WatCard window.');
    const entry = {windowId:popup.id, tabId:tab.id};
    owned.push(entry);
    await remember(owned);
    signal.throwIfAborted();
    return entry;
  }
  try {
    if (!await api.permissions.contains(access)) throw new Error('Allow WatCard access in Chrome and try again.');
    const parent = await api.windows.get(parentWindowId);
    progress('Checking your WatCard session…');
    const owner = await hiddenWindow(portal, parent);
    let shown = false;
    // Chrome exposes the URL of our permitted TouchNet host. An SSO page on another
    // origin stays opaque. Show it to the student without reading or modifying it.
    await observeTab(api, owner, signal, 8 * 60000, 'WatCard sign-in timed out. Connect again to continue.', (tab, ready, fail) => {
      if (sameView(tab.url, dashboard)) return ready();
      if (shown || tab.status !== 'complete' || tab.pendingUrl || tab.url === 'about:blank') return;
      shown = true;
      progress('Finish Waterloo sign-in in the small window.');
      api.windows.update(owner.windowId, {state:'normal', focused:true, ...bounds(parent)})
        .catch(() => fail('Chrome could not display the sign-in window. Try connecting again.'));
    });
    if (shown) await api.windows.update(owner.windowId, {state:'minimized'});
    // Allow Waterloo's return navigation to finish before repurposing the same
    // window for read-only views. The student's original tab stays active.
    await observeTab(api, owner, signal, 25000, 'WatCard did not finish opening your account.', (tab, ready) => {
      if (sameView(tab.url, dashboard) && tab.status === 'complete' && !tab.pendingUrl) ready();
    });
    const result = {mealBalance:null, table:'', warnings:[]};
    let successful = false;
    for (const kind of balanceOnly ? ['balance'] : ['balance','history']) {
      progress(kind === 'balance' ? 'Reading your meal-plan balance…' : 'Reading your recent WatCard activity…');
      try {
        const {warnings = [], ...data} = await readView(api, owner, kind, signal, historyRange);
        if (kind === 'balance') {
          if (data.mealBalance == null) throw new Error(warnings[0] || 'WatCard did not show a meal-plan balance.');
          result.mealBalance = data.mealBalance;
        } else {
          // An empty activity does not erase a separate, verified balance.
          delete data.mealBalance;
          Object.assign(result, data);
        }
        result.warnings.push(...warnings);
        successful = true;
      } catch (error) {
        signal.throwIfAborted();
        if (kind === 'history') result.historyComplete = false;
        // Chrome's execution errors can include a URL; keep diagnostic details out of the panel.
        const label = kind === 'balance' ? 'Meal balance' : 'Transaction history';
        const detail = /^(?:WatCard|The WatCard|Open |This |No |Only |Sign |We |Choose |Select )/.test(error.message)
          && !/https?:|chrome:|chrome-extension:/i.test(error.message) ? error.message : 'Could not read this view. Try connecting again.';
        result.warnings.push(label + ' — ' + detail);
      }
    }
    signal.throwIfAborted();
    if (!await api.permissions.contains(access)) throw new Error('WatCard access was removed.');
    if (!successful) throw new Error(result.warnings.join(' '));
    return result;
  } finally {
    await closeOwned(api, owned);
    await remember([]);
  }
}
