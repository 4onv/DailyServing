import { addMeal, rebaseMealBalance, withMealHistory } from './meal-history.js';
import { parseMoney } from './planner.js';
import { purchaseOutlet } from './purchase-analytics.js';

const MAX_ROWS = 1000;
const MAX_COLUMNS = 64;
const prefix = 'watcard-import:';
const aliases = {
  date: ['transaction date', 'date', 'posted date', 'posting date', 'date time', 'transaction date time', 'date and time', 'transaction date and time', 'datetime'],
  merchant: ['merchant', 'merchant name', 'location', 'terminal location', 'terminal', 'vendor', 'outlet', 'store', 'station'],
  amount: ['debit amount', 'debit', 'purchase amount', 'transaction amount', 'amount', 'charge'],
  fund: ['fund', 'fund name', 'fund type', 'purse', 'account type', 'account name', 'plan name', 'wallet', 'account'],
  type: ['transaction type', 'type', 'activity type', 'activity', 'transaction'],
  reference: ['transaction id', 'transaction number', 'transaction reference', 'reference number', 'reference', 'receipt number'],
};
const fields = Object.keys(aliases);
const words = value => String(value ?? '').normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();

// Look only at unquoted separators in the header. Pasted table cells may contain commas.
export function parseStatement(text) {
  if (typeof text !== 'string' || !text.trim()) throw new Error('Paste a table that includes its column headings.');
  if (text.length > 500000) throw new Error('Use a smaller selection of your statement (up to 500,000 characters).');
  const source = text.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n').replace(/^(?:[ ]*\n)+/, '');
  let inQuote = false;
  let delimiter = ',';
  for (const c of source) {
    if (c === '"') inQuote = !inQuote;
    if (!inQuote && c === '\n') break;
    if (!inQuote && c === '\t') { delimiter = '\t'; break; }
  }

  const records = [];
  let row = [], cell = '', quoted = false, closed = false;
  function finishCell() {
    row.push(cell.trim());
    if (row.length > MAX_COLUMNS) throw new Error('Use a table with 64 columns or fewer.');
    cell = '';
    closed = false;
  }
  for (let i = 0; i <= source.length; i++) {
    const c = source[i];
    if (quoted) {
      if (c === undefined) throw new Error('An opening quote in the statement is missing its closing quote.');
      if (c !== '"') cell += c;
      else if (source[i + 1] === '"') { cell += '"'; i++; }
      else { quoted = false; closed = true; }
    } else if (c === delimiter || c === '\n' || c === undefined) {
      finishCell();
      if (c !== delimiter) {
        if (row.some(Boolean)) records.push(row);
        if (records.length > MAX_ROWS + 1) throw new Error('Review up to 1,000 transactions at a time.');
        row = [];
      }
    } else if (c === '"' && !cell && !closed) {
      quoted = true;
    } else if ((closed && c !== ' ') || c === '"') {
      throw new Error('Check the quotation marks and separators in the pasted table.');
    } else {
      cell += c;
    }
  }
  const [headers, ...rows] = records;
  if (!headers || headers.length < 3 || !rows.length) throw new Error('Include a header and at least one row with a date, merchant and debit.');
  return {headers, rows};
}

export function suggestMapping(headers) {
  const labels = headers.map(header => words(header).replace(/\s+(?:cad|canadian dollars)$/, ''));
  return Object.fromEntries(fields.map(field => {
    const match = aliases[field].find(alias => labels.includes(alias));
    return [field, match ? labels.indexOf(match) : -1];
  }));
}

export function isWatCardHistory(headers) {
  const labels = headers.map(words);
  return ['date time','type','terminal','status','balance','units','amount'].every(label => labels.includes(label));
}

function purchaseDate(value, order) {
  const match = /^(\d{4}-\d{2}-\d{2}|\d{1,2}[/-]\d{1,2}[/-]\d{4})$/.exec(value);
  if (!match) return null;
  let date = match[1];
  if (!/^\d{4}-/.test(date)) {
    if (order !== 'MDY' && order !== 'DMY') return null;
    const [a, b, year] = date.split(/[/-]/);
    const [month, day] = order === 'MDY' ? [a, b] : [b, a];
    date = [year, month.padStart(2, '0'), day.padStart(2, '0')].join('-');
  }
  const parsed = new Date(date + 'T12:00:00Z');
  return !Number.isNaN(parsed.valueOf()) && parsed.toISOString().slice(0, 10) === date ? date : null;
}

function localTime(text) {
  if (!text) return '';
  const parts = /^(\d{1,2}):([0-5]\d)(?::([0-5]\d))?\s*(am|pm)?$/i.exec(text);
  if (!parts) return null;
  let hour = Number(parts[1]);
  if (parts[4]) {
    if (hour < 1 || hour > 12) return null;
    hour = hour % 12 + (parts[4].toLowerCase() === 'pm' ? 12 : 0);
  }
  if (hour > 23) return null;
  return String(hour).padStart(2,'0')+':'+parts[2]+(parts[3] ? ':'+parts[3] : '');
}

// A date-only statement can cover any time that day. A minute can cover any
// second in that minute. Prior imports stored without time are date-only.
function timesOverlap(a = '', b = '') {
  return a.startsWith(b) || b.startsWith(a);
}

function signedCents(value) {
  let text = value.replace(/^CAD\s*|\s*CAD$/gi, '').replace(/^([$]?)\u2212/, '$1-').trim();
  const parentheses = /^\(.*\)$/.test(text);
  if (parentheses) text = text.slice(1,-1).trim();
  const parts = /^(?:([+-])\s*\$?|\$\s*([+-])?)?\s*(\d+|\d{1,3}(?:,\d{3})+)(\.\d{1,2})?$/.exec(text);
  if (!parts || (parentheses && (parts[1] || parts[2]))) return null;
  const cents = parseMoney(parts[3].replaceAll(',', '') + (parts[4] || ''));
  if (cents === null) return null;
  return parentheses || (parts[1] || parts[2]) === '-' ? -cents : cents;
}

const mealFunds = /^(?:(?:watcard|residence|traditional|advantage) )?meal(?:s| plan)?(?: [a-e])?(?: dollars| funds| account| money)?$/;
const purchases = /^(?:(?:meal|food|pos|point of sale|retail|card|watcard) )?(?:purchase|sale)(?: debit)?$|^point of sale$/;
const excludedActivity = /\b(?:refund(?:ed)?|credit|deposit|reversal|return|void(?:ed)?|reload|top up|transfer|adjustment|opening balance|flex(?:ible)?(?: dollars)?|cash advance|withdrawal|fee)\b/;

function readPurchase(cells, mapping, options, headers, index) {
  const read = key => cells[mapping[key]] ?? '';
  const dateParts = /^([^T\s,]+)(?:[T\s,]+(.+))?$/i.exec(read('date'));
  const date = dateParts && purchaseDate(dateParts[1],options.dateOrder);
  const inlineTime = localTime(dateParts?.[2]);
  const columnTime = localTime(read('time'));
  const merchant = read('merchant').replace(/\s+/g,' ').trim();
  const amount = signedCents(read('amount'));
  const portalHistory = mapping.portalStatus >= 0;
  const cents = amount === null ? null : (portalHistory || options.debits === 'negative' ? -amount : amount);
  const row = {index, date:date || '', merchant, cents, status:'excluded', reason:''};
  const exclude = reason => ({...row, reason});
  if (cells.length !== headers.length) return exclude('Row has a different number of columns than the header.');
  if (!date || date > options.today) return exclude('Check the date format and choose a date through today.');
  if (inlineTime === null || columnTime === null || !timesOverlap(inlineTime,columnTime)) return exclude('Transaction time is invalid or conflicts with the date column.');
  if (!merchant || merchant.length > 160) return exclude('Merchant is missing or too long.');
  if (cents === null || cents <= 0) return exclude('Amount is zero, invalid, or has the opposite debit sign.');
  if ((!read('fund') || !read('type')) && !options.mealPurchasesOnly) return exclude('Confirm that unlabelled rows are meal-fund purchases.');
  if (mapping.fund >= 0 && !mealFunds.test(words(read('fund')))) return exclude('Fund is missing or is not a recognized meal fund.');
  if (portalHistory) {
    if (words(read('portalStatus')) !== 'approved' || !/\bfinancial\b/.test(words(read('type')))) {
      return exclude('WatCard did not mark this entry as an approved financial transaction.');
    }
  } else if (mapping.type >= 0 && !purchases.test(words(read('type')))) return exclude('Activity is missing or is not a recognized purchase.');
  // A confirmation cannot override a contradictory label or a nonzero credit column.
  if (cells.some((cell, i) => i !== mapping.reference && !(options.cardHistory && i === mapping.merchant) && excludedActivity.test(words(cell)))) return exclude('Contains a credit, Flex, or other non-purchase label.');
  if (headers.some((h,i) => /^(?:credit|credits|credit amount)(?: cad)?$/.test(words(h)) && cells[i] && signedCents(cells[i]) !== 0)) return exclude('A separate credit is recorded on this row.');
  const ref = read('reference').trim();
  if (ref.length > 160) return exclude('Transaction reference is too long.');
  const match = [date, cents, words(merchant)].join('|');
  const time = inlineTime.length >= columnTime.length ? inlineTime : columnTime;
  const key = ref ? 'id:'+ref : 'row:'+match+(time ? '|'+time : '');
  return {...row, status:'ready', hasReference:!!ref, match, time, key:prefix+key};
}

function classify(row, imports, legacy) {
  const known = imports.keys.get(row.key);
  if (known) {
    if (known.match !== row.match || !timesOverlap(known.time,row.time)) return ['review','The saved reference has different transaction details.'];
    return ['duplicate','Previously imported, including edited or removed entries.'];
  }
  if (imports.groups.get(row.match)?.some(old => !(row.hasReference && old.hasReference) && timesOverlap(row.time,old.time))) {
    return ['review','An imported purchase matches the date, merchant and amount. Time or reference is missing from one version.'];
  }
  const manual=imports.manual.get(row.date+'|'+row.cents) || [];
  if (manual.length && (!imports.cardHistory || manual.some(entry=>{
    const location=purchaseOutlet(entry.location);
    const other=purchaseOutlet(row.merchant);
    return !location.dining || !other.dining || words(location.name)===words(other.name);
  }))) return ['review','A manual WatCard entry may match this purchase. Check it in Spending.'];
  if (legacy?.date === row.date && legacy.count > 0) return ['review','Earlier WatCard purchases are already logged for this day without item details.'];
  return ['ready',''];
}

function groupMatches(rows) {
  const groups = new Map();
  for (const row of rows) {
    if (!groups.has(row.match)) groups.set(row.match,[]);
    groups.get(row.match).push(row);
  }
  return groups;
}

function importIndex(profile, cardHistory = false) {
  const ledger = profile.watcardImports ?? [];
  const keys = new Map(ledger.map(row => [row.key,row]));
  const manual = new Map();
  for (const row of profile.entries.filter(row=>row.payment==='watcard' && !keys.has(row.id))) {
    const key=row.date+'|'+row.cents;
    if (!manual.has(key)) manual.set(key,[]);
    manual.get(key).push(row);
  }
  return {keys, groups:groupMatches(ledger), manual,cardHistory};
}

export function previewStatement(table, mapping, options, profile) {
  const {headers, rows} = table;
  for (const key of fields) {
    const column = mapping[key];
    const minimum = ['date','merchant','amount'].includes(key) ? 0 : -1;
    if (!Number.isInteger(column) || column < minimum || column >= headers.length) throw new Error('Choose valid columns for date, merchant and debit.');
  }
  const assigned = Object.values(mapping).filter(i => i >= 0);
  if (new Set(assigned).size !== assigned.length) throw new Error('Choose a different column for each field.');
  if (/\b(?:credits?|refunds?|deposits?|balance|tax)\b/.test(words(headers[mapping.amount]))) throw new Error('Choose the purchase or debit amount column.');
  if (!options.today || purchaseDate(options.today, 'ISO') !== options.today || !['ISO','MDY','DMY'].includes(options.dateOrder) || !['positive','negative'].includes(options.debits)) throw new Error('Check the statement date format and debit sign.');
  const state = withMealHistory(profile);
  const imports = importIndex(state,options.cardHistory);
  // Keep a clearly labelled fund or activity column in the eligibility check even
  // when the student left that mapping blank and confirmed a filtered statement.
  const labelled = suggestMapping(headers);
  const timeColumns = headers.map((h,i) => /^(?:(?:transaction|purchase|posted|posting) )?time$/.test(words(h)) ? i : -1).filter(i => i >= 0);
  const effective = {...mapping,
    fund:mapping.fund === -1 ? labelled.fund : mapping.fund,
    type:mapping.type === -1 ? labelled.type : mapping.type,
    time:timeColumns.length === 1 ? timeColumns[0] : -1,
    portalStatus:isWatCardHistory(headers) ? headers.map(words).indexOf('status') : -1
  };
  const parsed = rows.map((cells, index) => readPurchase(cells, effective, options, headers, index));
  const candidates = parsed.filter(row => row.status === 'ready');
  const referenceDetails = new Map(), conflicts = new Set(), groups = groupMatches(candidates);
  for (const row of candidates.filter(row => row.hasReference)) {
    const prior = referenceDetails.get(row.key);
    if (prior && (prior.match !== row.match || !timesOverlap(prior.time,row.time))) conflicts.add(row.key);
    if (!prior || prior.time.length < row.time.length) referenceDetails.set(row.key,row);
  }
  const seen = new Set();
  for (const row of candidates) {
    if (conflicts.has(row.key)) [row.status,row.reason] = ['review','Reference appears with conflicting transaction details.'];
    else if (seen.has(row.key) && !row.hasReference) [row.status,row.reason] = ['review','Same date, merchant, amount and available time. Check your receipts for a second purchase.'];
    else if (seen.has(row.key)) [row.status,row.reason] = ['duplicate','Matching reference already appears in this statement.'];
    else if (!row.hasReference && groups.get(row.match).some(other => (other.hasReference || other.time.length > row.time.length) && timesOverlap(other.time,row.time))) {
      [row.status,row.reason] = ['review','Another statement row matches and has a more precise time or transaction reference.'];
    }
    else [row.status,row.reason] = classify(row, imports, state.legacyMeals);
    seen.add(row.key);
  }
  return {rows:parsed, today:options.today, balanceBefore:state.balance, plan:state.plan, term:state.term};
}

export function applyStatement(profile, preview, {selected, balanceCents = null, cardHistory = false}) {
  let state = withMealHistory(profile);
  if (state.plan !== preview.plan || state.term !== preview.term) throw new Error('Your plan changed. Review the statement again.');
  if (!Array.isArray(selected)) throw new Error('Select the purchases to import.');
  const indices = new Set(selected);
  if ([...indices].some(i => !Number.isInteger(i) || preview.rows[i]?.status !== 'ready')) throw new Error('Select only purchases marked ready.');
  if (balanceCents !== null) {
    if (!Number.isSafeInteger(balanceCents) || balanceCents < 0 || balanceCents > 999999999) throw new Error('Enter a valid current meal-fund balance.');
    if (state.balance !== preview.balanceBefore && state.balance !== balanceCents) throw new Error('Your balance changed. Review the statement again.');
    state = rebaseMealBalance(state,balanceCents);
  }
  const imports = importIndex(state,cardHistory);
  const receipts = [];
  for (const index of indices) {
    const row = preview.rows[index];
    const [status] = classify(row,imports,state.legacyMeals);
    if (status === 'duplicate') continue;
    if (status !== 'ready') throw new Error('Your meal log changed. Review possible matches again.');
    state = addMeal(state,{id:row.key,date:row.date,time:row.time,name:'WatCard purchase',location:row.merchant,terminal:row.merchant,cents:row.cents,deduct:false,payment:cardHistory ? 'card' : 'watcard'},preview.today);
    receipts.push({key:row.key,match:row.match,hasReference:row.hasReference,time:row.time});
  }
  return receipts.length ? {...state,watcardImports:[...(state.watcardImports ?? []),...receipts]} : state;
}

// A posted debit may use Flex or meal funds. It can be recorded without changing the planner balance.
export function saveCardHistory(profile, page, today) {
  const state = withMealHistory(profile);
  const warnings = [...(page.warnings || [])];
  let next = state;
  if (page.table) {
    const table = parseStatement(page.table);
    const preview = previewStatement(table,suggestMapping(table.headers),
      {today,dateOrder:'ISO',debits:'positive',mealPurchasesOnly:true,cardHistory:true},state);
    const selected = preview.rows.filter(row=>row.status==='ready').map(row=>row.index);
    next = applyStatement(state,preview,{selected,cardHistory:true});
    const review = preview.rows.filter(row=>row.status==='review' || row.status==='excluded').length;
    if (review) warnings.push(review+' '+(review===1?'row was':'rows were')+' left out because the details were incomplete or matched another receipt.');
  }
  return {...next,watcardSync:{date:today,range:page.historyRange || null,complete:page.historyComplete===true,
    warnings,added:next.entries.length-state.entries.length}};
}
