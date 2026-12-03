// The native shells proxy three read-only public pages from the app's own origin.
// Chrome grants the side panel read access to Waterloo's public site in its manifest.
window.fetchWaterlooPage = function fetchWaterlooPage(input, options = {}) {
  const url = new URL(input);
  const menu = url.pathname === '/food-services/daily-menu' && /^\?date=\d{4}-\d{2}-\d{2}$/.test(url.search);
  const reference = ['/food-services/locations-and-hours', '/important-dates/undergraduate/2026-2027/final-examinations-end'].includes(url.pathname) && !url.search;
  if (url.origin !== 'https://uwaterloo.ca' || (!menu && !reference)) {
    return Promise.reject(new TypeError('Unrecognized menu URL'));
  }
  const nativeShell = location.hostname === 'dailyserving.local' &&
    ['dailyserving:', 'https:'].includes(location.protocol);
  return fetch(nativeShell ? '/waterloo' + url.pathname + url.search : url.href, {
    method: 'GET', credentials: 'omit', cache: 'no-store', signal: options.signal
  });
};
