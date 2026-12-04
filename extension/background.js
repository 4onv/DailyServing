import {access, closeOwned, syncWatCard} from './watcard-window.js';

chrome.action.onClicked.addListener(tab => {
  chrome.sidePanel.open({windowId:tab.windowId}).catch(console.error);
});

chrome.runtime.onInstalled.addListener(() => {
  chrome.sidePanel.setPanelBehavior({openPanelOnActionClick:false}).catch(console.error);
});

const ownerKey = 'watcardOwnedTabs';
const expiry = 'watcard-window-expiry';
let active;

async function remember(owned) {
  if (owned.length) await chrome.storage.session.set({[ownerKey]:owned});
  else await chrome.storage.session.remove(ownerKey);
}

// A stopped worker loses its Port. On its next wake, discard only that interrupted
// job's windows; the original sidebar can start a fresh request.
async function recover() {
  const stored = await chrome.storage.session.get(ownerKey);
  if (stored[ownerKey]?.length) {
    await closeOwned(chrome, stored[ownerKey]);
    await remember([]);
  }
  await chrome.alarms.clear(expiry);
}
const recovered = recover();

chrome.alarms.onAlarm.addListener(alarm => {
  if (alarm.name === expiry) active?.abort(new Error('WatCard sign-in timed out. Connect again.'));
});

chrome.permissions.onRemoved.addListener(change => {
  if (change.origins?.includes(access.origins[0]) || change.permissions?.includes('scripting')) {
    active?.abort(new Error('WatCard access was removed.'));
  }
});

chrome.runtime.onConnect.addListener(port => {
  if (port.name !== 'watcard-sync' || port.sender?.id !== chrome.runtime.id ||
      port.sender?.url?.split(/[?#]/)[0] !== chrome.runtime.getURL('index.html')) return;
  let connected = true, started = false;
  const controller = new AbortController();
  const send = message => { if (connected) port.postMessage(message); };
  port.onDisconnect.addListener(() => {
    connected = false;
    controller.abort(new Error('WatCard connection cancelled.'));
  });
  port.onMessage.addListener(async message => {
    if (message.type !== 'start' || started || !Number.isInteger(message.parentWindowId)) return;
    started = true;
    if (active) {
      send({type:'error', text:'A WatCard connection is already in progress. Finish it before starting another.'});
      return;
    }
    active = controller;
    try {
      await recovered;
      controller.signal.throwIfAborted();
      // Gives interrupted workers a wake-up even if Chrome has no other extension events.
      await chrome.alarms.create(expiry, {when:Date.now() + 12 * 60000});
      const data = await syncWatCard(chrome, {
        parentWindowId:message.parentWindowId, balanceOnly:message.balanceOnly === true,historyRange:message.historyRange,
        signal:controller.signal, progress:text => send({type:'progress',text}), remember
      });
      send({type:'result', data});
    } catch (error) {
      const text = /https?:|chrome:|chrome-extension:/.test(error.message) ?
        'WatCard could not be opened. Connect again to retry.' : error.message;
      send({type:'error', text});
    } finally {
      await chrome.alarms.clear(expiry);
      active = null;
    }
  });
});
