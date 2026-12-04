const portalOrigin = 'https://secure.touchnet.net';
const tenantPath = '/C22566_oneweb/';
const toolbarHint = 'On the WatCard activity or balances tab, click DailyServing in the Chrome toolbar or Extensions menu to allow this tab to be read. Then try again here.';
const signInHint = 'Finish the university sign-in in this tab. When WatCard opens, select your balance or activity, click the DailyServing extension icon, then try again.';

export function isWaterlooWatCard(url) {
  try {
    const page = new URL(url);
    return page.origin === portalOrigin && !page.username && !page.password && page.pathname.startsWith(tenantPath);
  } catch {
    return false;
  }
}

// Chrome serializes this function into the active tab. Only read displayed ledger
// columns and unambiguous meal balances. Never follow links or read form values.
export function readVisibleStatement(origin, prefix, balanceOnly = false) {
  if (location.origin !== origin || !location.pathname.startsWith(prefix)) return null;
  const visible = el => el.getClientRects().length > 0 && getComputedStyle(el).visibility === 'visible';
  const formIsVisible = selector => [...document.querySelectorAll(selector)].some(visible);
  if (formIsVisible('input[type="password"], input[autocomplete="one-time-code"]')) {
    return {error:'Finish signing in to WatCard, then open your account balance or activity and try again.'};
  }
  if (formIsVisible('input[autocomplete^="cc-"]')) return {error:'Open your WatCard balance or activity to import it. This is a payment form.'};
  const text = el => (el.innerText || '').replace(/\s+/g, ' ').trim();
  const clean = value => value.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
  const dateHeader = /^(?:(?:trans(?:action)?|posting|posted|purchase|activity|business) )?(?:date|datetime)(?: (?:and )?time)?$/;
  const amountHeader = /^(?:(?:trans(?:action)?|purchase|sale|charged|paid|debit|credit|meal plan) )?amount(?: (?:cad|paid|charged))?$|^(?:credits?|debits?|charge|withdrawal|spent|price|total)(?: amount)?$/;
  const commonHeaders = new Set(['time','transaction time','purchase time','posted time','posting time','store','vendor','vendor name','outlet','site','station',
    'transaction','activity','wallet','plan','plan name','reference','transaction reference','dish','description','item','item name']);
  const otherHeader = /^(?:merchant(?: name| location)?|(?:dining |merchant |business |terminal )?location|terminal(?: name)?|account(?: name| type)?|purse(?: name| type)?|fund(?: name| type)?|tender(?: type)?|payment(?: method| type)?|(?:trans(?:action)? |activity |entry )?type|(?:transaction|item) description|(?:trans(?:action)?|reference|receipt) (?:id|number|no))$/;
  const balanceHeader = /^(?:(?:current|available|remaining|ending) )?balance(?: cad)?$/;
  const mealLabel = /^(?:(?:watcard|traditional|advantage) )?meal ?(?:plan|funds|dollars)(?: [a-e])?(?: (?:current |available |remaining )?balance)?$/;
  function balanceContext(element) {
    const label = [element.getAttribute('aria-label'), element.caption && text(element.caption),
      element.previousElementSibling?.matches('h1,h2,h3,h4,legend') && text(element.previousElementSibling)].filter(Boolean);
    return label.some(name => /^(?:(?:watcard|account|card|current|available|meal plan) )?balances?$/.test(clean(name)));
  }
  const balances = new Set();
  function rememberBalance(value) {
    if (!/^(?:(?:CAD\s*)?\$\s*|CAD\s+)?(?:\d+|\d{1,3}(?:,\d{3})+)(?:\.\d{2})?(?:\s+CAD)?$/i.test(value)) return;
    const amount = Number(value.replace(/CAD|[$,\s]/gi, ''));
    if (Number.isSafeInteger(Math.round(amount * 100))) balances.add(amount.toFixed(2));
  }
  const statements = [];
  const quote = value => '"' + value.replace(/"/g,'""') + '"';
  for (const table of document.querySelectorAll('table')) {
    if (!visible(table)) continue;
    const rows = Array.from(table.rows).filter(row => row.closest('table') === table && visible(row) && !row.querySelector('table'));
    const values = row => Array.from(row.cells).filter(visible).map(text);
    const headerRows = rows.filter(row => row.parentElement.tagName === 'THEAD' || row.querySelector('th[scope="col"]'));
    const candidates = headerRows.length ? headerRows : rows.slice(0, 4);
    const isActivity = candidates.some(row => {
      const headers = values(row).map(clean);
      return headers.some(label => dateHeader.test(label)) && headers.some(label => amountHeader.test(label));
    });
    if (isActivity && balanceOnly) continue;
    const isSummary = !isActivity && balanceContext(table);
    let ledger, balanceColumns;
    for (const row of rows) {
      const cells = values(row);
      const labels = cells.map(clean);
      if (!isActivity && cells.length === 2 && mealLabel.test(labels[0]) && (isSummary || / balance$/.test(labels[0]))) rememberBalance(cells[1]);
      const fundIndex = labels.findIndex(label => /^(?:account|purse|fund|plan|wallet)(?: name| type)?$/.test(label));
      const balanceIndex = labels.findIndex(label => balanceHeader.test(label));
      if (fundIndex >= 0 && balanceIndex >= 0) balanceColumns = {fundIndex, balanceIndex, width: cells.length};
      if (!isActivity && balanceColumns?.width === cells.length && mealLabel.test(labels[balanceColumns.fundIndex])) {
        rememberBalance(cells[balanceColumns.balanceIndex]);
      }
      if (labels.some(label => dateHeader.test(label)) && labels.some(label => amountHeader.test(label))) {
        const indices = labels.map((label, i) => dateHeader.test(label) || amountHeader.test(label) || commonHeaders.has(label) || otherHeader.test(label) ? i : -1).filter(i => i >= 0);
        if (!ledger) ledger = {width: cells.length, indices, lines:[indices.map(i => quote(cells[i])).join('\t')]};
        continue;
      }
      if (!ledger || cells.length !== ledger.width || !cells.some(Boolean) || row.querySelector('input, select, textarea, table')) continue;
      if (ledger.lines.length > 1000) return {error:'Select a shorter date range in WatCard, then try reading this page again.'};
      if (cells.some(c => c.length > 512)) continue;
      ledger.lines.push(ledger.indices.map(i => quote(cells[i])).join('\t'));
    }
    if (ledger?.lines.length > 1) statements.push(ledger.lines.join('\n'));
  }
  // Some account summaries use definition lists instead of a balance table.
  for (const label of document.querySelectorAll('dt')) {
    const value = label.nextElementSibling;
    const name = clean(text(label));
    if (visible(label) && value?.tagName === 'DD' && visible(value) && mealLabel.test(name) &&
        (/ balance$/.test(name) || balanceContext(label.parentElement))) rememberBalance(text(value));
  }
  if (statements.length > 1) return {error:'This page shows several transaction tables. Copy the meal-plan table and use Paste statement instead.'};
  return {table: statements[0] || '', mealBalance: balances.size === 1 ? [...balances][0] : null};
}

export async function readWatCardPage({balanceOnly = false} = {}) {
  const scripting = await chrome.permissions.request({permissions:['scripting']});
  if (!scripting) throw new Error('Page access was declined. You can paste the statement or enter a meal manually.');
  const [tab] = await chrome.tabs.query({active:true, currentWindow:true});
  if (!tab?.id || !tab.url) throw new Error(toolbarHint);
  if (!isWaterlooWatCard(tab.url)) {
    if (new URL(tab.url).origin === 'https://adfs.uwaterloo.ca') throw new Error(signInHint);
    throw new Error('Switch to your Waterloo WatCard activity or balances tab, click DailyServing in the Chrome toolbar or Extensions menu, then try again.');
  }
  let data;
  try {
    const [frame] = await chrome.scripting.executeScript({
      target:{tabId:tab.id, frameIds:[0]}, func:readVisibleStatement, args:[portalOrigin, tenantPath, balanceOnly]
    });
    data = frame?.result;
  } catch {
    throw new Error(toolbarHint);
  }
  if (data?.error) throw new Error(data.error);
  if (balanceOnly && data?.mealBalance == null) {
    throw new Error('Open the WatCard account balances page and try again, or enter your current meal funds by hand.');
  }
  if (!data?.table && data?.mealBalance == null) {
    throw new Error('No readable meal balance or transaction table on this page. Open account activity after signing in, or copy a table with its headings and paste it here.');
  }
  return data;
}
