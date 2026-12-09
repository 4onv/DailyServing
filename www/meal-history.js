// A meal's cents are the actual debit or amount entered by the student.
// deduct tracks whether this entry still affects the current balance snapshot.
function validDate(date) {
  if (typeof date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(date)) return false;
  const stamp = new Date(date + 'T12:00:00Z');
  return !Number.isNaN(stamp.getTime()) && stamp.toISOString().slice(0, 10) === date;
}

const validCents = cents => Number.isSafeInteger(cents) && cents >= 0;

export function withMealHistory(profile) {
  if (Array.isArray(profile.entries) && Object.hasOwn(profile, 'legacyMeals')) {
    if (profile.entries.every(row => row.payment)) return profile;
    return {...profile, entries: profile.entries.map(row => row.payment ? row : {...row, payment: 'watcard'})};
  }
  const {spentDate, spent, purchases, ...rest} = profile;
  const legacy = validDate(spentDate) && validCents(spent) && Number.isSafeInteger(purchases) && purchases > 0
    ? {date: spentDate, cents: spent, count: purchases}
    : null;
  // Old builds saved only the last day's total. Its purchases already reduced the saved balance.
  return {...rest, entries: Array.isArray(profile.entries) ? profile.entries : [], legacyMeals: profile.legacyMeals ?? legacy};
}

function makeEntry(input, today, id, plan, term, payment = 'watcard') {
  const name = typeof input.name === 'string' ? input.name.trim() : '';
  const location = typeof input.location === 'string' ? input.location.trim() : '';
  if (!name) throw new Error('Enter what you ate.');
  if (name.length > 160 || location.length > 160) throw new Error('Keep meal and location names under 161 characters.');
  if (!validDate(input.date) || !validDate(today) || input.date > today) throw new Error('Choose today or an earlier meal date.');
  if (!validCents(input.cents)) throw new Error('Enter a valid amount of zero or more.');
  if (!['watcard', 'card', 'other'].includes(payment)) throw new Error('Choose how you paid for this meal.');
  if (payment === 'watcard' && typeof input.deduct !== 'boolean') throw new Error('Choose whether this meal should change your balance.');
  if (typeof id !== 'string' || !id.trim()) throw new Error('This meal needs an ID. Reopen the meal form and try again.');
  return {id, date: input.date, name, location, cents: input.cents, deduct: payment === 'watcard' && input.deduct, plan: payment === 'watcard' ? plan : null, term, payment,
    ...(input.time ? {time:input.time} : {}), ...(input.terminal ? {terminal:input.terminal} : {}),
    ...(input.nutrition ? {nutrition:input.nutrition} : {}),
    ...(typeof input.dining === 'boolean' ? {dining:input.dining} : {})};
}

function changeBalance(profile, difference) {
  const balance = profile.balance + difference;
  if (balance < 0) throw new Error('This meal costs more than your remaining WatCard balance.');
  if (!validCents(balance)) throw new Error('Check your meal balance and amount.');
  return balance;
}

export function addMeal(profile, input, today) {
  const state = withMealHistory(profile);
  // The active plan describes today's receipt. A backfill may predate this plan or term.
  const sameDay = input.date === today;
  const plan = input.plan === undefined ? (sameDay ? state.plan : null) : input.plan;
  const term = input.term === undefined ? (sameDay ? state.term : null) : input.term;
  const entry = makeEntry(input, today, input.id, plan, term, input.payment);
  const existing = state.entries.find(row => row.id === entry.id);
  if (existing) {
    // Repeating the same save after a retry must not debit the card twice.
    if (Object.keys(entry).every(key => key==='nutrition'
      ? JSON.stringify(existing[key])===JSON.stringify(entry[key]) : existing[key] === entry[key])) return state;
    throw new Error('Another meal already uses this ID. Reopen the meal form.');
  }
  const balance = changeBalance(state, entry.deduct ? -entry.cents : 0);
  return {...state, balance, entries: [...state.entries, entry]};
}

function entryIndex(state, id) {
  const index = state.entries.findIndex(row => row.id === id);
  if (index < 0) throw new Error('This meal is no longer in your log.');
  return index;
}

export function editMeal(profile, id, input, today) {
  const state = withMealHistory(profile);
  const index = entryIndex(state, id);
  const old = state.entries[index];
  const plan = input.plan === undefined ? old.plan : input.plan;
  const term = input.term === undefined ? old.term : input.term;
  const updated = makeEntry({nutrition:old.nutrition,...input,time:input.date === old.date ? old.time : '',terminal:old.terminal,dining:input.dining ?? old.dining}, today, old.id, plan, term, input.payment ?? old.payment);
  const difference = (old.deduct ? old.cents : 0) - (updated.deduct ? updated.cents : 0);
  const balance = changeBalance(state, difference);
  const entries = state.entries.slice();
  entries[index] = updated;
  return {...state, balance, entries};
}

export function removeMeal(profile, id) {
  const state = withMealHistory(profile);
  const entry = state.entries[entryIndex(state, id)];
  const balance = changeBalance(state, entry.deduct ? entry.cents : 0);
  return {...state, balance, entries: state.entries.filter(row => row.id !== id)};
}

export function rebaseMealBalance(profile, balance) {
  if (!validCents(balance)) throw new Error('Enter a valid WatCard balance.');
  const state = withMealHistory(profile);
  // After a student supplies a new balance, deleting an older meal must not refund it again.
  return {...state, balance, entries: state.entries.map(row => row.deduct ? {...row, deduct: false} : row)};
}

export function daySpending(profile, date, payment) {
  const {entries, legacyMeals} = withMealHistory(profile);
  const legacy = legacyMeals?.date === date && (!payment || payment === 'watcard') ? legacyMeals : null;
  let cents = legacy?.cents ?? 0;
  let count = legacy?.count ?? 0;
  for (const row of entries) {
    if (row.date === date && (!payment || (row.payment ?? 'watcard') === payment)) {
      cents += row.cents;
      count++;
    }
  }
  return {date, cents, count};
}

export function spendingSummary(profile, today, windowDays) {
  if (!validDate(today) || !Number.isSafeInteger(windowDays) || windowDays < 1) throw new Error('Choose a valid spending period.');
  const state = withMealHistory(profile);
  const cursor = new Date(today + 'T12:00:00Z');
  cursor.setUTCDate(cursor.getUTCDate() - windowDays + 1);
  const days = [];
  for (let i = 0; i < windowDays; i++) {
    days.push({date: cursor.toISOString().slice(0, 10), cents: 0, count: 0});
    cursor.setUTCDate(cursor.getUTCDate() + 1);
  }
  const byDate = new Map(days.map(day => [day.date, day]));
  const legacy = state.legacyMeals && byDate.has(state.legacyMeals.date) ? state.legacyMeals : null;
  if (legacy) Object.assign(byDate.get(legacy.date), {cents: legacy.cents, count: legacy.count});

  // Stable sorting on the reversed log keeps the latest entry first within each day.
  const entries = state.entries.filter(row => byDate.has(row.date)).reverse().sort((a, b) => b.date.localeCompare(a.date));
  const locations = new Map();
  for (const entry of entries) {
    const day = byDate.get(entry.date);
    day.cents += entry.cents;
    day.count++;
    if (entry.location) {
      const key = entry.location.toLocaleLowerCase('en-CA');
      const place = locations.get(key) ?? {name: entry.location, cents: 0, count: 0};
      place.cents += entry.cents;
      place.count++;
      locations.set(key, place);
    }
  }
  const cents = days.reduce((total, day) => total + day.cents, 0);
  const count = entries.length + (legacy?.count ?? 0);
  const topLocation = [...locations.values()].sort((a, b) => b.cents - a.cents || b.count - a.count || a.name.localeCompare(b.name))[0] ?? null;
  return {
    days, entries, legacy, cents, count, average: count ? Math.round(cents / count) : 0,
    activeDays: days.filter(day => day.count > 0).length, topLocation
  };
}
