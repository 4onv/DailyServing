// Chrome serializes this function into an extension-owned, signed-in portal view.
// Keep helpers inside the function and all reads inside the two named tables.
export async function readWatCardView(kind, requestedRange) {
  const routes = {balance:'/c22566_oneweb/deposit', history:'/c22566_oneweb/transactionhistory/transactions'};
  const page = new URL(location.href);
  if (!Object.hasOwn(routes, kind) || page.origin !== 'https://secure.touchnet.net' || page.username || page.password ||
      page.pathname.toLowerCase().replace(/\/$/, '') !== routes[kind]) {
    return {error:'WatCard did not open the requested account screen.'};
  }

  const readText = el => (el?.textContent || '').replace(/\s+/g, ' ').trim();
  const normalize = value => value.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
  const query = selector => document.querySelector(selector);
  const byId = id => document.getElementById(id);
  const columns = table => Array.from(table?.tHead?.rows[0]?.cells ?? [], cell => normalize(readText(cell)));
  // The portal draws its tables after navigation and again on every page change.
  function until(check, timeout = 12000) {
    const immediate = check();
    if (immediate) return Promise.resolve(immediate);
    return new Promise(resolve => {
      const finish = result => {
        observer.disconnect();
        clearInterval(poll);
        clearTimeout(timer);
        resolve(result);
      };
      const checkAgain = () => {
        const result = check();
        if (result) finish(result);
      };
      const observer = new MutationObserver(checkAgain);
      // Some portal scripts populate the live value property without a DOM mutation.
      const poll = setInterval(checkAgain, 250);
      const timer = setTimeout(() => finish(null), timeout);
      observer.observe(document.documentElement, {childList:true, subtree:true, characterData:true, attributes:true});
    });
  }

  if (kind === 'balance') {
    const table = await until(() => {
      const heading = [...document.querySelectorAll('main h2')].find(el => /^available balances?$/i.test(readText(el)));
      return [...(heading?.closest('.oc-card')?.querySelectorAll('table') || [])].find(candidate => {
        const headers = columns(candidate);
        return headers.includes('name') && headers.includes('amount') &&
          [...(candidate.tBodies[0]?.rows || [])].some(row => row.cells.length === headers.length && readText(row.cells[headers.indexOf('name')]));
      });
    });
    if (!table) return {error:'WatCard’s Available Balance table could not be read.'};
    const headers = columns(table);
    const amounts = [];
    for (const row of table.tBodies[0].rows) {
      const name = normalize(readText(row.cells[headers.indexOf('name')]));
      if (/\b(?:flex(?:ible)?|credit|deposit|inactive|expired|unavailable|restricted|non|not)\b/.test(name)) continue;
      if (!/\bmeal ?(?:plan|funds|dollars)(?: [a-e])?(?: (?:dollars|funds))?$/.test(name)) continue;
      // Credit is a separate column alongside Amount. Keep missing and zero distinct.
      const amount = readText(row.cells[headers.indexOf('amount')]);
      const match = /^(?:CAD\s*)?\$\s*((?:\d+|\d{1,3}(?:,\d{3})+)\.\d{2})$/i.exec(amount);
      amounts.push(match ? match[1].replaceAll(',', '') : null);
    }
    const mealBalance = amounts.length === 1 ? amounts[0] : null;
    const warnings = mealBalance !== null ? [] : [amounts.length > 1
      ? 'WatCard lists several meal balances. Enter the meal funds you want to plan with.'
      : 'WatCard did not show a current meal-plan amount. You can still enter it yourself.'];
    return {mealBalance, table:'', warnings};
  }

  const datesSet = () => ['tran-search-from','tran-search-to'].every(id => byId(id)?.value?.trim());
  const view = await until(() => {
    const button = byId('tran-search-view-history-button');
    return button && !button.disabled && datesSet() && button;
  });
  if (!view) return {error:datesSet() ? 'WatCard’s View History control is unavailable.' : 'WatCard did not supply a default transaction date range.'};
  const warnings = [];
  function isoValue(field) {
    const value=field.value.trim();
    if (/^\d{4}-\d{2}-\d{2}$/.test(value)) return value;
    const us=/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(value);
    return us ? us[3]+'-'+us[1].padStart(2,'0')+'-'+us[2].padStart(2,'0') : null;
  }
  function setHistoryDate(field, date) {
    if (isoValue(field)===date) return;
    // On phones Flatpickr places a native date picker after its original input.
    const picker = field.nextElementSibling;
    if (picker?.matches('input.flatpickr-mobile[type="date"]')) {
      if (picker.disabled) return;
      picker.value = picker.min && date < picker.min ? picker.min :
        picker.max && date > picker.max ? picker.max : date;
      picker.dispatchEvent(new Event('change', {bubbles:true}));
      return;
    }
    const stamp=new Date(date+'T12:00:00Z');
    if (!field.readOnly) {
      const [year,month,day]=date.split('-');
      field.value=field.value.includes('/') ? month+'/'+day+'/'+year : date;
      field.dispatchEvent(new Event('input',{bubbles:true}));
      field.dispatchEvent(new Event('change',{bubbles:true}));
      return;
    }
    // OneWeb's flatpickr controls are read-only. Select an enabled day through
    // the calendar so both the displayed date and the portal's selected date change.
    field.click();
    const calendar=query('.flatpickr-calendar.open');
    if (!calendar) return;
    const label=stamp.toLocaleDateString('en-US',{timeZone:'UTC',year:'numeric',month:'long',day:'numeric'});
    for (let i=0;i<48;i++) {
      const day=[...calendar.querySelectorAll('.flatpickr-day')].find(el=>
        el.getAttribute('aria-label')===label && !el.classList.contains('flatpickr-disabled'));
      if (day) { day.click(); break; }
      const month=calendar.querySelector('.flatpickr-monthDropdown-months');
      const year=calendar.querySelector('.cur-year');
      const anchor=calendar.querySelector('.flatpickr-day:not(.prevMonthDay):not(.nextMonthDay)');
      const anchorDate=new Date(anchor?.getAttribute('aria-label') || '');
      const visibleMonth=month && year ? Number(year.value)*12+Number(month.value)
        : anchorDate.getFullYear()*12+anchorDate.getMonth();
      const difference=stamp.getUTCFullYear()*12+stamp.getUTCMonth()-visibleMonth;
      if (!Number.isFinite(difference) || !difference) break;
      const arrow=calendar.querySelector(difference<0 ? '.flatpickr-prev-month' : '.flatpickr-next-month');
      if (!arrow || arrow.classList.contains('flatpickr-disabled')) break;
      arrow.click();
    }
    if (calendar.classList.contains('open')) field.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true}));
  }
  const from=byId('tran-search-from'), to=byId('tran-search-to');
  if (requestedRange) {
    const valid=date=>typeof date==='string' && /^\d{4}-\d{2}-\d{2}$/.test(date) &&
      !Number.isNaN(Date.parse(date)) && new Date(date).toISOString().slice(0,10)===date;
    if (!valid(requestedRange.start) || !valid(requestedRange.end) || requestedRange.start>requestedRange.end)
      return {error:'Choose a valid history period.'};
    setHistoryDate(from,requestedRange.start);
    setHistoryDate(to,requestedRange.end);
    if (isoValue(from)!==requestedRange.start || isoValue(to)!==requestedRange.end)
      warnings.push('Waterloo limited the date range. Spending includes the dates the portal returned.');
  }
  const actualRange=isoValue(from) && isoValue(to) ? {start:isoValue(from),end:isoValue(to)} : null;
  view.click();
  const tableId = 'transaction-history-result-table';
  const getTable = () => {
    const table = byId(tableId);
    if (!table?.tHead?.rows.length || !table.tBodies[0]?.rows.length) return null;
    const placeholder = table.tBodies[0].rows[0].querySelector('.dataTables_empty, .dt-empty');
    return placeholder && /\b(?:loading|processing)\b/i.test(readText(placeholder)) ? null : table;
  };
  const table = await until(getTable);
  if (!table) return {error:'WatCard did not return a transaction history table.'};
  const labels = columns(table);
  const required = ['date time','type','terminal','status','amount'];
  if (required.some(label => !labels.includes(label))) {
    return {error:'WatCard changed its transaction columns. You can still enter meals manually.'};
  }

  const getPageMark = () => readText(byId(tableId + '_info')) ||
    readText(query('#' + tableId + '_paginate .current, #' + tableId + '_paginate .active'));
  const isDisabled = node => node.matches('.disabled, [aria-disabled="true"], :disabled') ||
    !!node.closest('li.disabled') || !!node.querySelector('[aria-disabled="true"], :disabled');
  const lines = [];
  let unreadableDebit = false;
  let unexpectedFormat = false;
  // History reports a numeric purse in Balance, with no meal-versus-Flex mapping.
  // Output eligible WatCard debits for selection, never an asserted meal-fund type.
  const quote = value => '"' + value.replaceAll('"', '""') + '"';
  const excluded = /\b(?:refund(?:ed)?|credit|deposit|reversal|return|void(?:ed)?|reload|top up|transfer|adjust(?:ment)?|withdrawal|fee)\b/i;
  function debitLine(row) {
    if (row.cells.length !== labels.length) {
      unexpectedFormat = true;
      return '';
    }
    const field = label => readText(row.cells[labels.indexOf(label)]);
    const type = normalize(field('type'));
    if (normalize(field('status')) !== 'approved' || !/\bfinancial\b/.test(type) || excluded.test(type)) return '';
    const amount = field('amount');
    const match = /^(?:\$\s*[-−]\s*|[-−]\s*\$\s*)((?:\d+|\d{1,3}(?:,\d{3})+)\.\d{2})$/.exec(amount);
    if (!match) {
      if (!/^(?:\+\s*)?\$\s*\+?\s*(?:\d+|\d{1,3}(?:,\d{3})+)\.\d{2}$/.test(amount)) unexpectedFormat = true;
      return '';
    }
    if (!Number(match[1].replaceAll(',', ''))) return '';
    const date = field('date time');
    const terminal = field('terminal');
    if (!/^\d{4}-\d{2}-\d{2}[ T]\d{2}:\d{2}(?::\d{2})?$/.test(date) || !terminal || terminal.length > 160) {
      unreadableDebit = true;
      return '';
    }
    return [date,terminal,match[1].replaceAll(',', '')].map(quote).join('\t');
  }

  const size = query('#' + tableId + '_length select');
  if (size && size.value !== '100' && [...size.options].some(option => option.value === '100')) {
    const priorMark = getPageMark();
    const priorRows = getTable()?.tBodies[0].rows.length;
    size.value = '100';
    size.dispatchEvent(new Event('change', {bubbles:true}));
    // A one-page result can redraw without changing its mark.
    if (byId(tableId + '_next') && !isDisabled(byId(tableId + '_next'))) {
      await until(() => getTable() && (getPageMark() !== priorMark || getTable().tBodies[0].rows.length !== priorRows), 1500);
    }
  }
  let scanned = 0;
  const deadline = Date.now() + 18000;
  while (true) {
    const current = getTable();
    if (!current) {
      warnings.push('WatCard stopped displaying transaction results. Only the pages received are shown.');
      break;
    }
    let moreOnThisPage = false;
    for (const row of current.tBodies[0].rows) {
      if (row.querySelector('.dataTables_empty, .dt-empty')) continue;
      if (scanned >= 1000) {
        moreOnThisPage = true;
        break;
      }
      scanned++;
      const line = debitLine(row);
      if (line) lines.push(line);
    }
    const next = byId(tableId + '_next');
    if (!moreOnThisPage && (!next || isDisabled(next))) break;
    if (scanned >= 1000 || Date.now() >= deadline) {
      warnings.push('More transactions are available. This preview includes only the pages already read.');
      break;
    }
    const previous = getPageMark();
    if (!previous) {
      warnings.push('WatCard could not confirm the next page. Only the pages received are shown.');
      break;
    }
    (next.querySelector('a,button') || next).click();
    const advanced = await until(() => getTable() && getPageMark() && getPageMark() !== previous, 3500);
    if (!advanced) {
      warnings.push('WatCard did not finish loading the next page. Only the pages received are shown.');
      break;
    }
  }
  if (unexpectedFormat) warnings.push('WatCard displayed a transaction row in an unfamiliar format. Only identifiable debits are shown.');
  if (unreadableDebit) warnings.push('A WatCard debit was missing a readable date or terminal. Only identifiable purchases are shown.');
  return {mealBalance:null, table:lines.length ? ['Date\tMerchant\tDebit amount', ...lines].join('\n') : '',
    historyComplete:warnings.length === 0, warnings,...(actualRange ? {historyRange:actualRange} : {})};
}
