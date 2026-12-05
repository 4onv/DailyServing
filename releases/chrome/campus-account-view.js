import { campusDate, money, parseMoney } from './planner.js';
import { rebaseMealBalance } from './meal-history.js';
import { parseStatement, suggestMapping, previewStatement, applyStatement, isWatCardHistory, saveCardHistory } from './watcard-import.js';

const extension = location.protocol === 'chrome-extension:';
const nativeShell = location.hostname === 'dailyserving.local';
const learnUrl = 'https://learn.uwaterloo.ca/';
const watcardUrl = 'https://secure.touchnet.net/C22566_oneweb/';
const safe = value => String(value ?? '').replace(/[&<>"']/g, char => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]));
const btn = (id, label, primary = false) => `<button type="button" id="${id}" class="${primary ? 'primary' : 'secondary'}">${label}</button>`;
const link = (url, label, primary = false) => `<a class="accountExternal${primary ? ' primary accountSignIn' : ''}" href="${url}" ${nativeShell ? '' : 'target="_blank"'} rel="noopener noreferrer">${label}<span aria-hidden="true">↗</span></a>`;

export const canSyncWatCard = extension || nativeShell;

export function setupWatCardAction() {
  return canSyncWatCard ? '<button type="button" class="textBtn" data-act="watcardBalance">Use my WatCard balance and history</button>' : link(watcardUrl,'Sign in to WatCard');
}

function connectionControls(setup = false) {
  return `<p id="connectHint">Connect to save your WatCard purchases in Spending on this device. ${nativeShell ? 'Complete Waterloo sign-in in the window that opens. It closes after the import.' : 'Waterloo may open a small sign-in window.'}</p>
    ${setup ? '' : '<label class="accountOption"><input type="checkbox" id="syncBalance" checked><span>Also update my meal-plan balance</span></label>'}
    <div class="accountActions"><button type="button" class="primary" id="connectWatcard" aria-describedby="connectHint" disabled>Connect WatCard</button>
      <button type="button" class="secondary" id="cancelWatcard" hidden>Cancel</button></div>
    <p id="readerStatus" class="fine" role="status" aria-live="polite"></p>`;
}

function bindConnection(root, {historyRange, onStart, onResult}) {
  const connect = root.querySelector('#connectWatcard'), cancel = root.querySelector('#cancelWatcard');
  const status = root.querySelector('#readerStatus'), forget = root.querySelector('#forgetWatcard');
  const active = () => connect.isConnected && root.closest('dialog')?.open;
  let controller;
  const stop = () => controller?.abort();
  cancel.onclick = stop;
  (extension ? import('./watcard-connection.js') : import('./mobile-watcard.js')).then(connection => {
    if (!active()) return;
    connect.disabled = false;
    async function updateAccess() {
      if (!forget || !active()) return;
      forget.hidden = !await connection.hasWatCardPermission().catch(() => false);
    }
    if (forget) {
      updateAccess();
      forget.onclick = async () => {
        if (controller || forget.disabled) return;
        forget.disabled = true;
        connect.disabled = true;
        try {
          await connection.disconnectWatCard();
          if (active()) status.textContent = 'WatCard access removed.';
        } catch {
          if (active()) status.textContent = 'Couldn’t remove WatCard access. Try again.';
        } finally {
          if (active()) { forget.disabled = false; connect.disabled = false; updateAccess(); connect.focus(); }
        }
      };
    }
    connect.onclick = async () => {
      if (controller) return;
      controller = new AbortController();
      const {signal} = controller;
      connect.disabled = true;
      cancel.hidden = false;
      cancel.focus({preventScroll:true});
      if (forget) forget.disabled = true;
      status.textContent = 'Opening WatCard…';
      try {
        onStart?.();
        const page = await connection.connectWatCard({historyRange, signal, onProgress(message) {
          if (active() && !signal.aborted) status.textContent = message;
        }});
        if (active() && !signal.aborted) await onResult(page);
      } catch (error) {
        if (active()) status.textContent = signal.aborted ? 'WatCard connection cancelled.' : error.message;
      } finally {
        controller = null;
        if (active()) {
          connect.disabled = false;
          cancel.hidden = true;
          if (forget) forget.disabled = false;
          connect.focus({preventScroll:true});
          updateAccess();
        }
      }
    };
  }).catch(() => { if (active()) status.textContent = 'WatCard connection is unavailable. You can still enter your balance by hand.'; });
  return stop;
}

export function openSetupWatCardBalance(root, historyRange, onBalance) {
  root.innerHTML = connectionControls(true) + (nativeShell ? link(watcardUrl,'Open in browser') : '');
  const stop = bindConnection(root,{historyRange,onResult(page) {
    const cents = parseMoney(page.mealBalance ?? '');
    if (cents === null && !page.table) throw new Error(page.warnings?.join(' ') || 'WatCard did not return a balance or purchases.');
    onBalance(cents,page);
  }});
  function discard() {
    stop();
    root.replaceChildren();
    window.removeEventListener('pagehide',discard);
  }
  root.closest('dialog').addEventListener('close',discard,{once:true});
  window.addEventListener('pagehide',discard,{once:true});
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

export function openCampusAccounts(root, {read, persistProfile, onSaved,historyRange}) {
  const dialog = root.closest('dialog');
  const title = dialog.querySelector('#sheetTitle');
  const find = id => root.querySelector('#' + id);
  const active = () => dialog.open && root.isConnected;
  let table, stopLearn, stopConnection, balanceAtRead;

  function screen(next, heading, html) {
    stopConnection?.();
    stopConnection = null;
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
    stopConnection?.();
    stopLearn?.();
    table = null;
    root.replaceChildren();
    window.removeEventListener('pagehide', discard);
  }
  dialog.addEventListener('close', discard, {once:true});
  window.addEventListener('pagehide', discard, {once:true});

  function home() {
    table = null;
    screen('home','WatCard account',`<section class="accountSection">
      ${canSyncWatCard ? connectionControls() + (extension ? '<button type="button" class="textBtn" id="forgetWatcard" hidden>Remove WatCard access</button>' : link(watcardUrl,'Open in browser')) : `<p>Sign in to Waterloo’s WatCard portal to see your meal funds and transaction history.</p>
      ${link(watcardUrl,'Sign in to WatCard',true)}
      <p class="fine">Return here to enter your balance or paste purchases from your statement.</p>`}
      </section>
      <section class="accountSection">${canSyncWatCard ? '<h3>Enter by hand</h3>' : ''}
      <div class="accountActions">${btn('enterWatcardBalance','Enter meal balance')}${btn('pasteRows','Paste statement rows')}</div></section>
      <details class="accountSection"><summary>Waterloo LEARN (courses)</summary>
      <p class="fine">Use Waterloo’s separate course sign-in to access your classes.</p>
      ${link(learnUrl,'Open Waterloo LEARN')}
      ${extension ? '<div class="accountActions" id="learnActions"></div><p id="learnStatus" class="fine" role="status"></p>' : ''}</details>`);
    find('pasteRows').onclick = () => paste();
    find('enterWatcardBalance').onclick = () => {
      balanceAtRead = baseline(read());
      balanceOnly();
    };
    if (!canSyncWatCard) return;
    stopConnection = bindConnection(root,{
      historyRange,
      onStart() { balanceAtRead = baseline(read()); },
      onResult: connectedResult
    });
    if (!extension) return;
    const learnPanel = find('learnActions');
    import('./learn-session.js').then(module => {
      if (learnPanel.isConnected && active()) stopLearn = showLearn(root, module);
    }).catch(() => {
      if (learnPanel.isConnected) find('learnStatus').textContent = 'The session check is unavailable. You can still open LEARN.';
    });
  }

  async function connectedResult(page) {
    const today=campusDate(), updateBalance=find('syncBalance').checked;
    const balance=parseMoney(page.mealBalance ?? '');
    let added=0;
    await persistProfile(profile=>{
      if (!active() || !find('syncBalance')) throw new Error('The connection was closed.');
      if (profile.plan!==balanceAtRead.plan || profile.term!==balanceAtRead.term) throw new Error('Your plan changed. Connect again to load its history.');
      let next=saveCardHistory(profile,page,today);
      added=next.watcardSync.added;
      if (updateBalance && balance!==null) {
        if (profile.balance===balanceAtRead.balance || profile.balance===balance) next=rebaseMealBalance(next,balance);
        else next.watcardSync.warnings.push('Your planner balance changed during sync. Its newer value was kept.');
      }
      return next;
    });
    if (active()) onSaved(added ? added+' new '+(added===1?'purchase':'purchases')+' in Spending.' : 'WatCard checked. See your history in Spending.');
  }

  function paste() {
    table = null;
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
    screen('balance','Enter meal balance',`<form id="watcardBalanceForm">
      <label for="cardFunds">Meal funds, excluding Flex (CAD)</label><input class="input" id="cardFunds" inputmode="decimal" type="text" autocomplete="off" placeholder="0.00" required>
      <p class="fine">Your planner currently shows ${money(balanceAtRead.balance)}. Updating it recalculates your allowance and keeps your meal log.</p>
      <div class="accountActions spaced">${btn('keepBalance','Keep current balance')}<button type="submit" class="primary" id="saveWatcardBalance">Use WatCard balance</button></div>
      <p id="balanceError" class="error" role="alert"></p></form>`);
    find('keepBalance').onclick = home;
    const save = find('saveWatcardBalance');
    find('watcardBalanceForm').onsubmit = async event => {
      event.preventDefault();
      if (save.disabled) return;
      const cents = parseMoney(find('cardFunds').value);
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
    mappingForm(suggestMapping(table.headers), {dateOrder:'ISO',debits:isWatCardHistory(table.headers) ? 'negative' : 'positive',mealPurchasesOnly:false});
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
    const purchases = ready.map(row => `<li><label class="accountOption"><input type="checkbox" name="purchase" value="${row.index}" aria-describedby="debit-${row.index}" checked>
      <span>${labels(row)}</span></label><b id="debit-${row.index}">${money(row.cents)}</b></li>`).join('');
    const skippedItems = skipped.map(row => `<li><div>${labels(row)}<small>${safe(row.reason)}</small></div>${Number.isSafeInteger(row.cents) && row.cents > 0 ? `<b>${money(row.cents)}</b>` : ''}</li>`).join('');
    screen('review','Review purchases',`<form id="purchaseReview">
      ${ready.length ? `<p>Choose purchases to add to your meal log.</p><ul class="accountRows">${purchases}</ul>` : '<p>No new purchases to import with these settings.</p>'}
      ${skipped.length ? `<details><summary>${skipped.length} skipped ${skipped.length === 1 ? 'row' : 'rows'}</summary><ul class="accountRows">${skippedItems}</ul></details>` : ''}
      <p class="fine">Importing adds to your log. To update the allowance too, use your current meal-fund balance from WatCard.</p>
      <label class="accountOption"><input id="useStatementBalance" type="checkbox"><span>Also update my meal-fund balance</span></label>
      <div id="snapshotField" hidden><label for="statementBalance">Current meal funds, excluding Flex (CAD)</label>
        <input id="statementBalance" class="input" inputmode="decimal" type="text" autocomplete="off">
        <p class="fine">Replaces the planner balance of ${money(balanceAtRead.balance)}.</p></div>
      <p id="reviewError" class="error" role="alert"></p>
      <button type="submit" class="primary" id="importPurchases">Save selected purchases</button>
      ${btn('adjustColumns','Adjust statement settings')}</form>`);
    const form = find('purchaseReview'), save = find('importPurchases'), include = find('useStatementBalance');
    const selected = () => Array.from(form.querySelectorAll('[name=purchase]:checked'),box => Number(box.value));
    function update() {
      const count = selected().length;
      const updateBalance = !!include?.checked;
      find('snapshotField').hidden = !updateBalance;
      save.disabled = !count && !updateBalance;
      const purchases = `${count} ${count === 1 ? 'purchase' : 'purchases'}`;
      save.textContent = count ? (updateBalance ? 'Save balance and ' : 'Save ') + purchases : 'Save balance';
    }
    form.onchange = update;
    update();
    find('adjustColumns').onclick = () => mappingForm(mapping,settings);
    form.onsubmit = async event => {
      event.preventDefault();
      if (save.disabled) return;
      const indices = selected();
      const balanceCents = include?.checked ? parseMoney(find('statementBalance').value) : null;
      if (include?.checked && balanceCents === null) {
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
          if (balanceCents !== null && !indices.length) onSaved('WatCard meal balance updated.','today');
          else onSaved(balanceCents === null ? result : result + ' Balance updated.');
        }
      } catch (error) {
        if (form.isConnected) find('reviewError').textContent = error.message;
      } finally { if (form.isConnected) update(); }
    };
  }
  home();
}
