// Cache public dated menus separately from the student's profile.
const key = 'dailyserving.menu.v1';
const memory = new Map();

function valid(rows, date) {
  return (
    Array.isArray(rows) &&
    rows.length <= 500 &&
    rows.every(
      (row) =>
        row?.date === date &&
        typeof row.name === 'string' &&
        typeof row.station === 'string' &&
        typeof row.venueId === 'string' &&
        Array.isArray(row.tags) &&
        row.tags.every((t) => typeof t === 'string') &&
        row.price === null &&
        /^https:\/\/uwaterloo\.ca\/food-services\/daily-menu(?:[/?]|$)/.test(row.source),
    )
  );
}

function read(storage) {
  try {
    const parsed = JSON.parse((storage || globalThis.localStorage)?.getItem(key));
    if (Array.isArray(parsed))
      return parsed.filter((entry) => entry && valid(entry.rows, entry.date));
  } catch {}
  return [];
}

export function cachedMenu(date, storage) {
  if (!storage && memory.has(date)) return memory.get(date);
  const rows = read(storage).find((entry) => entry.date === date)?.rows;
  if (!storage && rows) memory.set(date, rows);
  return rows;
}

export function cacheMenu(date, rows, today, storage) {
  if (!valid(rows, date)) return false;
  if (!storage) memory.set(date, rows);
  const entries = read(storage).filter((entry) => entry.date !== date && entry.date >= today);
  entries.unshift({ date, rows });
  try {
    (storage || globalThis.localStorage).setItem(key, JSON.stringify(entries.slice(0, 14)));
    return true;
  } catch {
    return false;
  }
}
