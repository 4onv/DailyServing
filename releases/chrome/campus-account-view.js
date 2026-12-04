import { campusDate, dateLabel, money, parseMoney } from './planner.js';
import { rebaseMealBalance } from './meal-history.js';
import { parseStatement, suggestMapping, previewStatement, applyStatement } from './watcard-import.js';

const extension = location.protocol === 'chrome-extension:';
const nativeShell = location.hostname === 'dailyserving.local';
const learnUrl = 'https://learn.uwaterloo.ca/';
const watcardUrl = 'https://secure.touchnet.net/C22566_oneweb/';
const safe = value => String(value ?? '').replace(/[&<>"']/g, char => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]));
const btn = (id, label, primary = false) => `<button type="button" id="${id}" class="${primary ? 'primary' : 'secondary'}">${label}</button>`;
const link = (url, label, primary = false) => `<a class="accountExternal${primary ? ' primary accountSignIn' : ''}" href="${url}" ${nativeShell ? '' : 'target="_blank"'} rel="noopener noreferrer">${label}<span aria-hidden="true">↗</span></a>`;
const tabHint = 'On the WatCard tab, click DailyServing in Chrome’s toolbar or Extensions menu. Then read that tab below.';

export function setupWatCardAction() {
  return extension ? '<button type="button" class="textBtn" data-act="watcardBalance">Use my WatCard balance</button>' : link(watcardUrl,'Sign in to WatCard');
}

function bindReader(root, options, onResult, onStart = () => {}) {
  const reader = root.querySelector('#readWatcard'), status = root.querySelector('#readerStatus');
  const active = () => reader.isConnected && root.closest('dialog')?.open;
  reader.disabled = true;
  import('./watcard-page.js').then(module => {
    if (!active()) return;
    reader.disabled = false;
    reader.onclick = async () => {
      reader.disabled = true;
      status.textContent = 'Reading the WatCard tab…';
      onStart();
      try {
        const result = await module.readWatCardPage(options);
        if (active()) onResult(result);
      } catch (error) {
        if (active()) status.textContent = error.message;
      } finally { reader.disabled = false; }
    };
  }).catch(() => { if (active()) status.textContent = 'Tab reading is unavailable. You can enter your details yourself.'; });
}

export function openSetupWatCardBalance(root, onBalance) {
  root.innerHTML = `<p>Open the WatCard account summary to find your current meal funds.</p>
    ${link(watcardUrl,'Sign in to WatCard',true)}<p class="fine">${tabHint}</p>
    <div class="accountActions spaced">${btn('readWatcard','Read meal-fund balance',true)}</div>
    <p id="readerStatus" class="fine" role="status"></p>`;
  bindReader(root,{balanceOnly:true},page => {
    const cents = parseMoney(page.mealBalance ?? '');
    if (cents === null) throw new Error('Open the WatCard account summary showing your current meal-fund balance, or enter it in the planner.');
    onBalance(cents);
  });
  root.closest('dialog').addEventListener('close',() => root.replaceChildren(),{once:true});
}

const learnMessages = {
  connected: 'Verified. You’re signed in to Waterloo LEARN in this browser.',
  'sign-in': 'Finish signing in on the LEARN tab, then check the session here.',
  disconnected: 'DailyServing has no access to your LEARN session.',
  denied: 'Site access was declined. You can try again or use the guest planner.',
  unverified: 'LEARN is open. Check the account menu there. DailyServing couldn’t verify the session.',
  unavailable: 'Couldn’t verify the session. Open LEARN in this browser and try again.'
};

function showLearn(root, learn) {
  const actions = root.querySelector('#learnActions');
  const status = root.querySelector('#learnStatus');
  const connected = btn('learnCheck','Check LEARN session') + btn('learnDisconnect','Remove LEARN access');
  const disconnected = btn('learnConnect','Connect to LEARN');
  const isOpen = () => root.isConnected && root.closest('dialog')?.open && actions.isConnected;
  const origins = globalThis.chrome?.permissions?.onRemoved;
  let checking = false;

  async function update(message = '') {
    const permitted = await learn.hasLearnPermission().catch(() => false);
    if (!isOpen()) return;
    actions.innerHTML = permitted ? connected : disconnected;
    status.textContent = message || (permitted ? 'Site access is on. Check your current session.' : learnMessages.disconnected);
  }
  actions.onclick = async event => {
    const button = event.target.closest('button');
    if (!button || checking) return;
    const operation = {learnConnect: learn.connectLearn, learnCheck: learn.checkLearn, learnDisconnect: learn.disconnectLearn}[button.id];
    if (!operation) return;
    checking = true;
    for (const control of actions.querySelectorAll('button')) control.disabled = true;
    status.textContent = button.id === 'learnDisconnect' ? 'Removing access…' : 'Checking LEARN…';
    try {
      const outcome = await operation();
      await update(learnMessages[outcome] || learnMessages.unavailable);
    } catch {
      await update(learnMessages.unavailable);
    } finally {
      checking = false;
      if (isOpen()) actions.querySelector('button')?.focus({preventScroll:true});
    }
  };
  const removed = change => {
    if (change.origins?.includes('https://learn.uwaterloo.ca/*')) update();
  };
  origins?.addListener(removed);
  update();
  return () => origins?.removeListener(removed);
}

export function openCampusAccounts(root, {read, persistProfile, onSaved}) {
  const dialog = root.closest('dialog');
  const title = dialog.querySelector('#sheetTitle');
  const find = id => root.querySelector('#' + id);
  const active = () => dialog.open && root.isConnected;
  let table, stopLearn, balanceAtRead, suggestedBalance;

  function screen(next, heading, html) {
    stopLearn?.();
    stopLearn = null;
    title.textContent = heading;
    root.innerHTML = html;
    dialog.scrollTop = 0;
    if (next !== 'home') {
      title.tabIndex = -1;
      title.focus({preventScroll:true});
    }
  }
  function discard() {
    stopLearn?.();
    table = null;
    root.replaceChildren();
    window.removeEventListener('pagehide', discard);
  }
  dialog.addEventListener('close', discard, {once:true});
  window.addEventListener('pagehide', discard, {once:true});

  function home() {
    table = null;
    suggestedBalance = null;
    screen('home','WatCard account',`<section class="accountSection">
      <p>Sign in to Waterloo’s WatCard portal to see your meal funds and transaction history.</p>
      ${link(watcardUrl,'Sign in to WatCard',true)}
      <h3>After signing in</h3>
      <p class="fine">${extension ? tabHint : 'Return to DailyServing to enter the meal-fund balance you see, or paste purchases from your statement.'}</p>
      <div class="accountActions">${extension ? btn('readWatcard','Read WatCard tab') : btn('enterWatcardBalance','Enter meal balance')}${btn('pasteRows','Paste statement rows')}</div>
      <p id="readerStatus" class="fine" role="status"></p></section>
      <details class="accountSection"><summary>Waterloo LEARN (courses)</summary>
      <p class="fine">Use Waterloo’s separate course sign-in to access your classes.</p>
      ${link(learnUrl,'Open Waterloo LEARN')}
      ${extension ? '<div class="accountActions" id="learnActions"></div><p id="learnStatus" class="fine" role="status"></p>' : ''}</details>`);
    find('pasteRows').onclick = () => paste();
    if (!extension) {
      find('enterWatcardBalance').onclick = () => {
        balanceAtRead = baseline(read());
        balanceOnly();
      };
      return;
    }
    bindReader(root,{},page => {
      suggestedBalance = parseMoney(page.mealBalance ?? '');
      if (page.table?.trim()) parse(page.table);
      else if (suggestedBalance !== null) balanceOnly();
      else throw new Error('Open your WatCard balance or transaction history, then try again.');
    },() => { balanceAtRead = baseline(read()); });
    const learnPanel = find('learnActions');
    import('./learn-session.js').then(module => {
      if (learnPanel.isConnected && active()) stopLearn = showLearn(root, module);
    }).catch(() => {
      if (learnPanel.isConnected) find('learnStatus').textContent = 'The session check is unavailable. You can still open LEARN.';
    });
  }

  function paste() {
    table = null;
    suggestedBalance = null;
    balanceAtRead = baseline(read());
    screen('paste','Paste WatCard transactions',`<form id="statementForm">
      <label for="statementText">Statement rows</label>
      <p class="fine" id="pasteHint">Copy the column headings and purchases from your transaction history. Paste a table or CSV here.</p>
      <textarea id="statementText" class="input statementText" required maxlength="500000" rows="5" aria-describedby="pasteHint" spellcheck="false" autocomplete="off" placeholder="Date, Merchant, Amount…"></textarea>
      <p class="fine">Only the purchases you confirm are saved on this device.</p>
      <p id="pasteError" class="error" role="alert"></p>
      <button class="primary" type="submit">Read rows</button>${btn('backToWatCard','Back to WatCard')}</form>`);
    find('backToWatCard').onclick = home;
    find('statementForm').onsubmit = event => {
      event.preventDefault();
      try { parse(find('statementText').value); }
      catch (error) { find('pasteError').textContent = error.message; }
    };
  }

  function baseline(profile) {
    return {plan:profile.plan, term:profile.term, balance:profile.balance};
  }
  function checkBalance(profile) {
    if (Object.keys(balanceAtRead).some(key => profile[key] !== balanceAtRead[key])) {
      throw new Error('Your plan or balance has changed. Close this preview and check your current WatCard balance again.');
    }
  }
  function balanceOnly() {
    const manual = suggestedBalance === null;
    screen('balance',manual ? 'Enter meal balance' : 'Use WatCard balance?',`<form id="watcardBalanceForm">
      ${manual ? '<label for="cardFunds">Meal funds, excluding Flex (CAD)</label><input class="input" id="cardFunds" inputmode="decimal" type="text" autocomplete="off" placeholder="0.00" required>' : `<p>WatCard meal funds</p><div class="accountAmount">${money(suggestedBalance)}</div>`}
      <p class="fine">Your planner currently shows ${money(balanceAtRead.balance)}. Updating it recalculates your allowance and keeps your meal log.</p>
      <div class="accountActions spaced">${btn('keepBalance','Keep current balance')}<button type="submit" class="primary" id="saveWatcardBalance">Use WatCard balance</button></div>
      <p id="balanceError" class="error" role="alert"></p></form>`);
    find('keepBalance').onclick = home;
    const save = find('saveWatcardBalance');
    find('watcardBalanceForm').onsubmit = async event => {
      event.preventDefault();
      if (save.disabled) return;
      const cents = manual ? parseMoney(find('cardFunds').value) : suggestedBalance;
      if (cents === null) {
        find('balanceError').textContent = 'Enter a balance of zero or more, with up to two decimal places.';
        find('cardFunds').focus();
        return;
      }
      save.disabled = true;
      try {
        await persistProfile(profile => {
          if (!save.isConnected || !active()) throw new Error('This preview has closed.');
          checkBalance(profile);
          return rebaseMealBalance(profile,cents);
        });
        if (active()) onSaved('WatCard meal balance updated.','today');
      } catch (error) {
        if (save.isConnected) find('balanceError').textContent = error.message;
      } finally { save.disabled = false; }
    };
  }

  function parse(text) {
    table = parseStatement(text);
    mappingForm(suggestMapping(table.headers), {dateOrder:'ISO',debits:'positive',mealPurchasesOnly:false});
  }

  function mappingForm(mapping, options) {
    const columns = {date:'Purchase date', merchant:'Merchant or outlet', amount:'Purchase amount', fund:'Fund or account', type:'Transaction type', reference:'Transaction ID'};
    const fields = Object.entries(columns).map(([key,label]) => {
      const optional = !['date','merchant','amount'].includes(key);
      const choices = table.headers.map((head,index) => `<option value="${index}" ${index === mapping[key] ? 'selected' : ''}>${safe(head)}</option>`).join('');
      return `<label>${label}${optional ? ' (optional)' : ''}<select name="${key}">
        <option value="-1">${optional ? 'Not in table' : 'Choose a column'}</option>${choices}</select></label>`;
    }).join('');
    const missingColumns = ['date','merchant','amount'].some(key => mapping[key] < 0);
    screen('map','Check statement columns',`<form id="mappingForm">
      <p>${table.rows.length} ${table.rows.length === 1 ? 'row' : 'rows'} in your statement.</p>
      <details ${missingColumns ? 'open' : ''}><summary>Match column headings</summary><div class="accountMappings">${fields}</div></details>
      <div class="accountMappings">
        <label>Date format<select name="dateOrder"><option value="ISO">Year, month, day (2026-12-03)</option><option value="MDY">Month, day, year (12/03/2026)</option><option value="DMY">Day, month, year (03/12/2026)</option></select></label>
        <label>Purchases appear as<select name="debits"><option value="positive">Positive amounts (4.00)</option><option value="negative">Negative amounts (−4.00)</option></select></label>
      </div>
      <label id="confirmMealRows" class="accountOption"><input type="checkbox" name="mealPurchasesOnly"><span>I selected only meal-fund purchases. The table excludes Flex, deposits and refunds.</span></label>
      <p id="mappingError" role="alert" class="error"></p><button class="primary" type="submit">Preview purchases</button>
      ${btn('changeStatement','Choose another statement')}</form>`);
    const form = find('mappingForm');
    const field = key => form.elements.namedItem(key);
    field('dateOrder').value = options.dateOrder;
    field('debits').value = options.debits;
    field('mealPurchasesOnly').checked = options.mealPurchasesOnly;
    function updateConfirmation() {
      const needed = Number(field('fund').value) < 0 || Number(field('type').value) < 0;
      find('confirmMealRows').hidden = !needed;
      field('mealPurchasesOnly').required = needed;
      if (!needed) field('mealPurchasesOnly').checked = false;
    }
    form.onchange = updateConfirmation;
    updateConfirmation();
    find('changeStatement').onclick = home;
    form.onsubmit = event => {
      event.preventDefault();
      const picked = Object.fromEntries(Object.keys(columns).map(key => [key,Number(field(key).value)]));
      const settings = {today:campusDate(),dateOrder:field('dateOrder').value,debits:field('debits').value,mealPurchasesOnly:field('mealPurchasesOnly').checked};
      try {
        purchaseReview(previewStatement(table,picked,settings,read()),picked,settings);
      } catch (error) {
        form.querySelector('details').open = true;
        find('mappingError').textContent = error.message;
      }
    };
  }

  function purchaseReview(preview, mapping, settings) {
    const ready = preview.rows.filter(row => row.status === 'ready');
    const skipped = preview.rows.filter(row => row.status !== 'ready');
    const labels = row => `<strong>${safe(row.merchant || 'Statement row ' + (row.index + 1))}</strong>
      <small>${safe([row.date,row.time].filter(Boolean).join(' · '))}</small>`;
    const purchases = ready.map(row => `<li><label class="accountOption"><input type="checkbox" name="purchase" value="${row.index}" checked>
      <span>${labels(row)}</span></label><b>${money(row.cents)}</b></li>`).join('');
    const skippedItems = skipped.map(row => `<li><div>${labels(row)}<small>${safe(row.reason)}</small></div></li>`).join('');
    screen('review','Review purchases',`<form id="purchaseReview">
      ${ready.length ? `<p>Choose purchases to add to your meal log.</p><ul class="accountRows">${purchases}</ul>` : '<p>No new purchases to import with these settings.</p>'}
      ${skipped.length ? `<details><summary>${skipped.length} skipped ${skipped.length === 1 ? 'row' : 'rows'}</summary><ul class="accountRows">${skippedItems}</ul></details>` : ''}
      <p class="fine">Importing adds to your log. To update the allowance too, use your current meal-fund balance from WatCard.</p>
      <label class="accountOption"><input id="useStatementBalance" type="checkbox"><span>Also update my meal-fund balance${suggestedBalance !== null ? ' to ' + money(suggestedBalance) : ''}</span></label>
      <div id="snapshotField" hidden><label for="statementBalance">Current meal funds, excluding Flex (CAD)</label>
        <input id="statementBalance" class="input" inputmode="decimal" type="text" autocomplete="off" value="${suggestedBalance === null ? '' : (suggestedBalance/100).toFixed(2)}">
        <p class="fine">Replaces the planner balance of ${money(balanceAtRead.balance)}.</p></div>
      <p id="reviewError" class="error" role="alert"></p>
      <button type="submit" class="primary" id="importPurchases">Save selected purchases</button>
      ${btn('adjustColumns','Adjust statement settings')}</form>`);
    const form = find('purchaseReview'), save = find('importPurchases'), include = find('useStatementBalance');
    const selected = () => Array.from(form.querySelectorAll('[name=purchase]:checked'),box => Number(box.value));
    function update() {
      const count = selected().length;
      find('snapshotField').hidden = !include.checked;
      save.disabled = !count && !include.checked;
      save.textContent = count ? `Save ${count} ${count === 1 ? 'purchase' : 'purchases'}` : 'Save balance';
    }
    form.onchange = update;
    update();
    find('adjustColumns').onclick = () => mappingForm(mapping,settings);
    form.onsubmit = async event => {
      event.preventDefault();
      if (save.disabled) return;
      const indices = selected();
      const balanceCents = include.checked ? parseMoney(find('statementBalance').value) : null;
      if (include.checked && balanceCents === null) {
        find('reviewError').textContent = 'Enter a balance of zero or more, with up to two decimal places.';
        find('statementBalance').focus();
        return;
      }
      save.disabled = true;
      let added = 0;
      try {
        await persistProfile(profile => {
          if (!form.isConnected || !active()) throw new Error('This preview has closed.');
          if (campusDate() !== settings.today || profile.plan !== balanceAtRead.plan || profile.term !== balanceAtRead.term) {
            throw new Error('Your plan or date changed. Close this preview and read the statement again.');
          }
          if (balanceCents !== null) checkBalance(profile);
          const next = applyStatement(profile,preview,{selected:indices,balanceCents});
          added = next.entries.length - profile.entries.length;
          return next;
        });
        if (active()) {
          const result = added ? `${added} ${added === 1 ? 'purchase' : 'purchases'} added.` : 'No new purchases added.';
          onSaved(balanceCents === null ? result : result + ' Balance updated.');
        }
      } catch (error) {
        if (form.isConnected) find('reviewError').textContent = error.message;
      } finally { if (form.isConnected) update(); }
    };
  }
  home();
}
