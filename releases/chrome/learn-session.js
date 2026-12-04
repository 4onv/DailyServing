const learnOrigin = 'https://learn.uwaterloo.ca';
const permission = {origins: [learnOrigin + '/*'], permissions: ['scripting']};
// Waterloo starts SSO at the site root. Direct requests to /d2l/home return
// HTTP 403 for a signed-out visitor instead of starting the sign-in flow.
const signInUrl = learnOrigin + '/';
const whoami = learnOrigin + '/d2l/api/lp/1.49/users/whoami';

export function hasLearnPermission() {
  return chrome.permissions.contains(permission);
}

export function openLearn() {
  return chrome.tabs.create({url: signInUrl});
}

// Chrome serializes this function into the isolated world of an open LEARN tab.
// Keep all checks inside it. Only the status leaves that tab.
async function readSession(endpoint) {
  if (location.origin !== new URL(endpoint).origin ||
      !/^\/d2l\/(?:home(?:\/|$)|le\/|lms\/)/.test(location.pathname)) return 'sign-in';
  try {
    const response = await fetch(endpoint, {
      method: 'GET', credentials: 'same-origin', cache: 'no-store', redirect: 'manual',
      referrerPolicy: 'no-referrer', headers: {Accept: 'application/json'},
      signal: AbortSignal.timeout(8000)
    });
    if (response.type === 'opaqueredirect' || response.status === 401) return 'sign-in';
    // Brightspace can deny the API independently of signing into the website.
    if (response.status === 403) return 'unverified';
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
    // Check only in a first-party LEARN tab in this window after SSO returns.
    // An extension-origin request may have a different cookie partition.
    const tabs = await chrome.tabs.query({currentWindow: true, url: [
      learnOrigin + '/d2l/home*', learnOrigin + '/d2l/le/*', learnOrigin + '/d2l/lms/*'
    ]});
    const tab = tabs.find(candidate => candidate.active) || tabs[0];
    if (!tab) return 'sign-in';
    const [frame] = await chrome.scripting.executeScript({
      target: {tabId: tab.id}, func: readSession, args: [whoami]
    });
    if (!await hasLearnPermission()) return 'disconnected';
    return frame?.result || 'unavailable';
  } catch {
    return 'unavailable';
  }
}

export async function connectLearn() {
  try {
    // The permissions prompt must start synchronously inside the user's click.
    if (!await chrome.permissions.request(permission)) return 'denied';
    // Opening the official sign-in must work even if the identity API is restricted.
    await openLearn();
    return 'sign-in';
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
