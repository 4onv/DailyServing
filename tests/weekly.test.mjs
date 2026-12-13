import { test } from 'node:test';
import { coverageSteps, inspectCap, compareStrategies } from '../www/week-comparison.js';
import assert from 'node:assert/strict';
import { waterloo } from '../www/waterloo.js';
import { addDays, plansFor } from '../www/menu-engine.js';
import { allocate, diningDays } from '../www/planner.js';
import {
  activeTerm,
  applyCalendar,
  calendarDraft,
  calendarPreview,
  calendarStamp,
  changeDates,
  commitCalendar,
  diningBudget,
  reservedFunds,
  splitByWeight,
  todayTarget,
} from '../www/dining-calendar.js';
import {
  weeklyDefaults,
  previewWeek,
  saveWeek,
  undoWeek,
  pairKey,
  auditPlans,
  refreshEstimate,
} from '../www/weekly-builder.js';

const today = '2026-12-11';
const clock = { date: today, minute: 735 };
const profile = { term: 'fall-2026', plan: 'C', balance: 14400, entries: [], holidays: true };
const end = activeTerm(profile).end;
const draft = calendarDraft(profile, today);
const menu = () => waterloo.items;
const options = weeklyDefaults(today, clock);
const propose = (p = profile, updates = {}, edits = {}) =>
  previewWeek(p, { ...options, ...updates }, clock, menu, edits);
let id = 0;
const nextId = () => `planned-${++id}`;
const save = (proposal, p = profile) => saveWeek(p, proposal, clock, menu, nextId);

test('compare returns reachable thresholds without silently increasing the cap', () => {
  const base = propose(profile, { limit: 2500 });
  const thresholds = inspectCap(base);
  assert.equal(thresholds.remaining.days.length, 4);
  // Four weekdays can each fit a $7 pair. The weekend minimum is higher.
  assert.equal(thresholds.additional, 300);
  assert.equal(base.options.limit, 2500);
  for (const step of coverageSteps(base)) {
    const week = propose(profile, { limit: step.cents });
    assert.equal(week.covered, step.days.length);
    assert.ok(week.total <= step.cents);
  }
});

test('comparison respects skipped days and does not replace pinned pairs', () => {
  const initial = propose();
  const selected = initial.rows[3];
  const chosen = pairKey(selected.choices.at(-1));
  const base = propose(profile, { limit: 2500 }, { [today]: false, [selected.date]: chosen });
  const comparisons = compareStrategies(profile, base, clock, menu);
  assert.equal(comparisons.length, 3);
  for (const { week } of comparisons) {
    assert.equal(week.rows[0].skip, true);
    assert.equal(pairKey(week.rows[3].choice), chosen);
    assert.equal(week.options.limit, 2500);
  }
  for (const step of coverageSteps(base)) {
    assert.ok(!step.days.includes(today));
    assert.ok(step.days.includes(selected.date));
  }
});

test('comparison handles an empty week without promising additional days', () => {
  const week = propose(profile, { reserve: 4000 });
  const info = inspectCap(week);
  assert.equal(info.additional, null);
  assert.equal(info.unavailable, 7);
  assert.deepEqual(info.steps, []);
});
const sum = (rows) => rows.reduce((total, r) => total + r.cents, 0);

test('the usual schedule preserves the original split including the last few cents', () => {
  const p = {
    ...profile,
    balance: 13999,
    entries: [{ date: today, cents: 401, payment: 'watcard' }],
  };
  const days = diningDays(activeTerm(p), today, p);
  assert.deepEqual(diningBudget(p, today), allocate(p.balance, days, 401));
  assert.equal(todayTarget(p, today), 1200);
});

test('weighted days split exact cents and resolve ties in date order', () => {
  const distribution = splitByWeight(1001, [{ weight: 1 }, { weight: 2 }, { weight: 3 }]);
  assert.deepEqual(distribution, [167, 334, 500]);
  assert.deepEqual(splitByWeight(1, [{ weight: 2 }, { weight: 2 }]), [1, 0]);
  assert.throws(() => splitByWeight(100, [{ weight: 0 }]));
});

test('day weights and spend never create or lose cents', () => {
  for (const balance of [0, 1, 5, 99, 600, 16439]) {
    for (const spent of [0, 100, 4000, 50000]) {
      const p = {
        ...profile,
        balance,
        entries: [{ date: today, cents: spent, payment: 'watcard' }],
      };
      for (const mode of ['away', 'long', 'light', 'auto']) {
        const adjusted = applyCalendar(p, today, changeDates(draft, today, today, mode));
        const days = diningBudget(adjusted, today);
        assert.equal(sum(days), balance);
        assert.ok(days.every((d) => Number.isSafeInteger(d.cents) && d.cents >= 0));
        if (mode !== 'away')
          assert.equal(days[0].cents, Math.max(0, todayTarget(adjusted, today) - spent));
      }
    }
  }
});

test('today still reports overspending after its allowance hits zero', () => {
  const p = {
    ...profile,
    balance: 12000,
    entries: [{ date: today, cents: 2400, payment: 'watcard' }],
  };
  assert.equal(diningBudget(p, today)[0].cents, 0);
  assert.equal(todayTarget(p, today), 1200);
});

test('weekly repeats only touch the selected weekday', () => {
  const next = changeDates(draft, today, end, 'light', 'weekly');
  assert.deepEqual(Object.keys(next.dates), [today, '2026-12-18']);
  assert.deepEqual(draft.dates, {});
  const restored = changeDates(next, today, end, 'auto');
  assert.deepEqual(restored, draft);
});

test('explicit campus days can override global weekend exclusions', () => {
  const saturday = addDays(today, 1);
  const p = { ...profile, weekends: true };
  const next = changeDates(draft, today, end, 'campus', 'weekends');
  const { prior, projected } = calendarPreview(p, today, next);
  assert.equal(
    prior.some((d) => d.date === saturday),
    false,
  );
  assert.equal(
    projected.some((d) => d.date === saturday),
    true,
  );
  assert.throws(() => changeDates(draft, end, today, 'long'), /dates in order/);
});

test('reserve rolls back into normal funds on release day without writing a credit', () => {
  const until = addDays(today, 4);
  const p = applyCalendar(profile, today, { ...draft, hold: { until, cents: 2400 } });
  assert.equal(sum(diningBudget(p, today)), 12000);
  assert.equal(reservedFunds(p, addDays(until, -1)), 2400);
  assert.equal(sum(diningBudget(p, until)), 14400);
  assert.equal(calendarDraft(p, until).hold, null);
  assert.equal(p.balance, profile.balance);
});

test('editing remains possible after a sync lowers the balance below the reserve', () => {
  const p = applyCalendar(profile, today, { ...draft, hold: { until: end, cents: 2400 } });
  const synced = { ...p, balance: 350 };
  assert.equal(calendarPreview(synced, today, calendarDraft(synced, today)).held, 350);
  assert.equal(sum(diningBudget(synced, today)), 0);
});

test('no empty calendar, stale save, past release or stranded reserve', () => {
  const empty = changeDates(draft, today, end, 'away');
  const stamp = calendarStamp(profile, today);
  assert.throws(() => commitCalendar(profile, today, empty, stamp), /campus day/);
  assert.throws(
    () => commitCalendar({ ...profile, balance: 22 }, today, draft, stamp),
    /changed/,
  );
  assert.throws(
    () => applyCalendar(profile, today, { ...draft, hold: { until: today, cents: 1 } }),
    /release date/,
  );
  assert.throws(
    () => applyCalendar(profile, today, { ...empty, hold: { until: end, cents: 1 } }),
    /dining day/,
  );
});

test('calendar choices are scoped to the selected term', () => {
  const p = applyCalendar(profile, today, changeDates(draft, today, end, 'long'));
  const winter = { ...p, term: 'winter-2027' };
  assert.deepEqual(calendarDraft(winter, today).dates, {});
  assert.equal(diningBudget(winter, today)[0].date, activeTerm(winter).start);
});

test('sample week covers seven days with two different dishes each', () => {
  const week = propose();
  assert.equal(week.covered, 7);
  assert.equal(week.total, 5200);
  assert.ok(week.distinct >= 4);
  for (const { choice } of week.rows) {
    assert.notEqual(choice.items[0].name, choice.items[1].name);
    assert.ok(choice.left >= 300);
  }
});

test('the sample cap covers three days and prioritizes a pinned pair', () => {
  const week = propose(profile, { limit: 2500 });
  assert.equal(week.covered, 3);
  assert.equal(week.total, 2200);
  const last = week.rows.at(-1);
  const pin = pairKey(last.choices[0]);
  const revised = propose(profile, { limit: 2500 }, { [today]: false, [last.date]: pin });
  assert.ok(revised.total <= 2500);
  assert.equal(revised.rows[0].choice, undefined);
  assert.equal(pairKey(revised.rows.at(-1).choice), pin);
});

test('weekly builder observes schedule overrides, passed slots and term end', () => {
  const away = applyCalendar(profile, today, changeDates(draft, today, today, 'away'));
  const week = propose(away, { weekdays: true });
  assert.equal(week.rows[0].reason, 'Day off');
  assert.equal(week.rows[1].reason, 'Weekend skipped');
  assert.equal(propose(profile, { first: '12:10' }).rows[0].reason, 'Lunch time passed');
  assert.equal(propose(profile, { start: end }).rows.length, 1);
  assert.throws(() => propose(profile, { second: '10:00' }), /Dinner/);
  assert.throws(() => propose(profile, { start: addDays(end, 1) }), /start date/);
});

test('too little money, no listings or no pair produces no fake plan', () => {
  assert.throws(() => save(propose(profile, { limit: 5 })), /Include/);
  const blank = previewWeek(profile, options, clock, () => []);
  assert.equal(blank.covered, 0);
  assert.ok(blank.rows.every((row) => row.reason === 'No priced lunch'));
  assert.equal(propose(profile, { reserve: 1200 }).covered, 0);
});

test('batch save is atomic, skips existing days and supports targeted undo', () => {
  const first = save(propose(profile, { limit: 700 }));
  const second = save(propose(first.profile), first.profile);
  assert.equal(first.profile.tray.length, 2);
  assert.equal(second.profile.tray.length, 14);
  assert.equal(second.profile.balance, profile.balance);
  assert.deepEqual(second.profile.entries, []);
  assert.equal(plansFor(second.profile, today).length, 2);
  assert.deepEqual(undoWeek(second.profile, second.receipt), first.profile);
  assert.throws(
    () =>
      undoWeek({ ...second.profile, tray: second.profile.tray.slice(0, -1) }, second.receipt),
    /changed/,
  );
});

test('stale menu, new purchase and time passing invalidate the preview', () => {
  const week = propose();
  assert.throws(() => saveWeek(profile, week, clock, () => [], nextId), /changed/);
  assert.throws(
    () => saveWeek(profile, week, { ...clock, minute: 760 }, menu, nextId),
    /changed/,
  );
  assert.throws(() => save(week, { ...profile, balance: 9000 }), /changed/);
  assert.equal(profile.tray, undefined);
});

test('plan check catches removed listings, passed times, skipped days and new prices', () => {
  const { profile: p } = save(propose(profile, { limit: 700 }));
  assert.equal(auditPlans(p, clock, menu)[0].attention, false);
  const away = changeDates(draft, today, today, 'away');
  assert.equal(calendarPreview(p, today, away).warnings.length, 1);
  const updated = applyCalendar(p, today, away);
  const [missing] = auditPlans(updated, { ...clock, minute: 770 }, () => []);
  assert.ok(missing.issues.includes('Day off'));
  assert.deepEqual(missing.checked[0].flags, ['Listing changed', 'Time passed']);
  const changed = () =>
    waterloo.items.map((item) =>
      item.name === p.tray[0].name ? { ...item, price: 22 } : item,
    );
  const [day] = auditPlans(p, clock, changed);
  assert.ok(day.issues.includes('Over budget'));
  assert.equal(day.checked[0].updated, 1100);
  const accepted = refreshEstimate(p, day.checked[0], clock, changed);
  assert.equal(plansFor(accepted, today)[0].cents, 1100);
  assert.equal(accepted.balance, p.balance);
  assert.throws(() => refreshEstimate(p, day.checked[0], clock, menu), /changed/);
});
