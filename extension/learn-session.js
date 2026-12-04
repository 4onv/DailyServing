const learnOrigin = 'https://learn.uwaterloo.ca';
const permission = {origins: [learnOrigin + '/*'], permissions: ['scripting']};
const home = learnOrigin + '/d2l/home';
const whoami = learnOrigin + '/d2l/api/lp/1.49/users/whoami';

export function hasLearnPermission() {
  return chrome.permissions.contains(permission);
}

export function openLearn() {
  return chrome.tabs.create({url: home});
}

// Chrome serializes this function into the isolated world of an open LEARN tab.
// Keep all checks inside it. Only the status leaves that tab.
async function readSession(endpoint, inLearnTab) {
  if (inLearnTab && (location.origin !== new URL(endpoint).origin ||
      !/^\/d2l\/(?:home(?:\/|$)|le\/)/.test(location.pathname))) return 'unavailable';
  try {
    const response = await fetch(endpoint, {
      method: 'GET', credentials: 'include', cache: 'no-store', redirect: 'manual',
      referrerPolicy: 'no-referrer', headers: {Accept: 'application/json'},
      signal: AbortSignal.timeout(8000)
    });
    if (response.type === 'opaqueredirect' || response.status === 401) return 'sign-in';
    if (response.status === 403) return 'restricted';
    if (!response.ok) return 'unavailable';
    const type = response.headers.get('content-type') || '';
    if (type.toLowerCase().startsWith('text/html')) return 'sign-in';
    if (!/^application\/json(?:\s*;|$)/i.test(type)) return 'unavailable';
    const identity = await response.json();
    return typeof identity?.Identifier === 'string' && /^[1-9]\d*$/.test(identity.Identifier) &&
      typeof identity.UniqueName === 'string' && identity.UniqueName.trim().length > 0
      ? 'connected' : 'unavailable';
  } catch {
    return 'unavailable';
  }
}

export async function checkLearn() {
  try {
    if (!await hasLearnPermission()) return 'disconnected';
    // Use a first-party request when possible: browser cookie settings can prevent
    // an extension-origin request from sharing the student's existing session.
    const tabs = await chrome.tabs.query({url: [home, home + '/*', learnOrigin + '/d2l/le/*']});
    const tab = tabs.find(candidate => candidate.active) || tabs[0];
    let status;
    if (tab) {
      try {
        const [frame] = await chrome.scripting.executeScript({
          target: {tabId: tab.id}, func: readSession, args: [whoami, true]
        });
        status = frame?.result;
      } catch {
        // A tab can navigate or close between query and execution.
      }
    }
    if (!status) status = await readSession(whoami, false);
    return await hasLearnPermission() ? status : 'disconnected';
  } catch {
    return 'unavailable';
  }
}

export async function connectLearn() {
  try {
    // The permissions prompt must start synchronously inside the user's click.
    if (!await chrome.permissions.request(permission)) return 'denied';
    const status = await checkLearn();
    if (['sign-in', 'restricted', 'unavailable'].includes(status)) await openLearn();
    return status;
  } catch {
    return 'unavailable';
  }
}

export async function disconnectLearn() {
  try {
    // The WatCard statement reader also uses scripting after a separate user action.
    await chrome.permissions.remove({origins: permission.origins});
    return await hasLearnPermission() ? 'unavailable' : 'disconnected';
  } catch {
    return 'unavailable';
  }
}
