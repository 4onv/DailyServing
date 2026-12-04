const access = {permissions:['scripting'], origins:['https://secure.touchnet.net/*']};

export function hasWatCardPermission() {
  return chrome.permissions.contains(access);
}

export async function disconnectWatCard() {
  await chrome.permissions.remove({origins:access.origins});
  if (await hasWatCardPermission()) throw new Error('Chrome kept WatCard access. Try removing it again.');
}

// Called directly from a sidebar button so Chrome can display the permission prompt.
export async function connectWatCard({balanceOnly = false, historyRange, onProgress, signal} = {}) {
  signal?.throwIfAborted();
  if (!await chrome.permissions.request(access)) {
    throw new Error('WatCard access was declined. You can still enter a meal balance or paste purchases.');
  }
  const parent = await chrome.windows.getCurrent();
  signal?.throwIfAborted();
  const port = chrome.runtime.connect({name:'watcard-sync'});
  return new Promise((resolve, reject) => {
    // Sending a message keeps a Manifest V3 worker awake while the user completes Duo.
    const heartbeat = setInterval(() => port.postMessage({type:'waiting'}), 20000);
    let done = false;
    function finish(callback, value) {
      if (done) return;
      done = true;
      clearInterval(heartbeat);
      signal?.removeEventListener('abort', cancel);
      port.disconnect();
      callback(value);
    }
    const cancel = () => finish(reject, new Error('WatCard connection cancelled.'));
    signal?.addEventListener('abort', cancel, {once:true});
    port.onMessage.addListener(message => {
      if (message.type === 'progress') onProgress?.(message.text);
      if (message.type === 'result') finish(resolve, message.data);
      if (message.type === 'error') finish(reject, new Error(message.text));
    });
    port.onDisconnect.addListener(() => {
      void chrome.runtime.lastError;
      finish(reject, new Error('Chrome interrupted the WatCard connection. Connect again to retry.'));
    });
    port.postMessage({type:'start', parentWindowId:parent.id, balanceOnly,...(historyRange ? {historyRange} : {})});
  });
}
