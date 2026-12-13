import { campusClock, parseMoney } from './planner.js';
import { compareStrategies, compareView, capPrompt } from './week-comparison.js';
import { matchList, confirmReceipt, revertReceipt } from './receipt-match.js';
import { matchPrompt, matchesView, comparisonView, linkedView } from './match-view.js';
import {
  activeTerm,
  calendarSettings,
  calendarStamp,
  calendarDraft,
  changeDates,
  commitCalendar,
  calendarPreview,
  reservedFunds,
} from './dining-calendar.js';
import {
  previewWeek,
  weeklyDefaults,
  pairKey,
  saveWeek,
  undoWeek,
  auditPlans,
  refreshEstimate,
} from './weekly-builder.js';
import {
  hubHome,
  buildForm,
  weekPreview,
  savedWeek,
  checkView,
  scheduleView,
  rangeForm,
  holdForm,
  button,
} from './hub-view.js';
import { receiptBook, compareWindows, onMenu } from './receipt-book.js';
import {
  pricesForm,
  priceList,
  dishView,
  trendControls,
  trendsView,
} from './receipt-view.js';

const byId = (id) => document.getElementById(id);
const data = (form) => Object.fromEntries(new FormData(form));
const moneyField = (value) => parseMoney(value.trim());

export function createHub(api, showDay, visit) {
  let week, receipt, checks;
  let onlyIssues = false;
  let draft, stamp, preview, offset;
  let book, page, selected, matches, listingDate, limit;
  let filter = {},
    comparison = {};
  const clock = () => (api.sample() ? api.clock() : campusClock());
  const available = (date) => api.cards(date, null);
  const inspect = () => auditPlans(api.state(), clock(), available);

  function screen(title, html) {
    api.sheet(title, `<div class="wp">${html}</div>`);
  }
  function report(error) {
    const field = byId('wpError');
    if (!field) {
      api.toast(error.message);
      return;
    }
    field.textContent = error.message;
    field.focus();
  }
  function handleForm(id, submit) {
    const form = byId(id);
    form.onsubmit = (event) => {
      event.preventDefault();
      try {
        submit(data(form));
      } catch (error) {
        report(error);
      }
    };
  }
  function change(control, update, after) {
    api.save(
      control,
      update,
      () => {
        api.render();
        after();
      },
      byId('wpError'),
    );
  }
  function home() {
    const state = api.state();
    const days = api.budget();
    if (!days.length) {
      screen(
        'Weekly planner',
        `<p>Choose a dining day first.</p>${button('calendar', 'Dining calendar', 'primary')}`,
      );
      return;
    }
    const hold = calendarSettings(state).hold;
    screen(
      'Weekly planner',
      hubHome(days, inspect(), reservedFunds(state, api.today()), hold?.until),
    );
  }

  function build(opt) {
    const term = activeTerm(api.state());
    const now = clock();
    const days = api.budget();
    if (!days.length) return home();
    const min = now.date > term.start ? now.date : term.start;
    const defaults = weeklyDefaults(days[0].date, now);
    defaults.start = days.find((d) => d.date >= defaults.start)?.date || days[0].date;
    screen('Build my week', buildForm(opt || defaults, min, term.end));
    handleForm('wpBuild', (fields) => {
      const { start, first, second, style } = fields;
      const limit = fields.limit.trim() ? moneyField(fields.limit) : null;
      if (fields.limit.trim() && limit === null) throw Error('Use a week cap like 35.50.');
      showWeek({
        start,
        first,
        second,
        style,
        limit,
        reserve: moneyField(fields.reserve),
        sameBuilding: !!fields.sameBuilding,
        weekdays: !!fields.weekdays,
      });
    });
  }
  function showWeek(options, edits = {}, anchor) {
    week = previewWeek(api.state(), options, clock(), available, edits);
    screen('Week preview', weekPreview(week, api.photo, api.plan(), capPrompt(week)));
    if (anchor) {
      const target = document.querySelector(`.wp [data-date="${anchor}"]`);
      target?.closest('.wpCard')?.scrollIntoView({ block: 'center' });
      target?.focus({ preventScroll: true });
    }
  }
  function revise(action, date) {
    const edits = { ...week.edits };
    const row = week.rows.find((day) => day.date === date);
    if (action === 'auto') delete edits[date];
    if (action === 'pin') edits[date] = pairKey(row.choice);
    if (action === 'skip') edits[date] = false;
    if (action === 'cycle') {
      const index = row.choices.indexOf(row.choice || row.pin);
      edits[date] = pairKey(row.choices[(index + 1) % row.choices.length]);
    }
    showWeek(week.options, edits, date);
  }
  function save(control) {
    const snapshot = week;
    change(
      control,
      (state) => {
        const result = saveWeek(state, snapshot, clock(), available, api.id);
        receipt = result.receipt;
        return result.profile;
      },
      () => screen('Week saved', savedWeek(receipt, snapshot.total)),
    );
  }
  function check(issues = false) {
    onlyIssues = issues;
    checks = inspect();
    const relevant = matchList(api.state(), api.today());
    screen(
      'Plan check',
      matchPrompt(relevant.reduce((sum, g) => sum + g.options.length, 0)) +
        checkView(checks, onlyIssues),
    );
  }
  function acceptPrice(control, date, index) {
    const entry = checks.find((d) => d.date === date).checked[index];
    change(
      control,
      (p) => refreshEstimate(p, entry, clock(), available),
      () => check(onlyIssues),
    );
  }

  function calendar() {
    const state = api.state();
    if (activeTerm(state).end < api.today()) {
      screen(
        'Dining calendar',
        '<p>Choose a new term in My plan to schedule dining days.</p>',
      );
      return;
    }
    stamp = calendarStamp(state, api.today());
    draft = calendarDraft(state, api.today());
    offset = 0;
    schedule(draft);
  }
  function schedule(next, anchor) {
    const state = api.state();
    if (calendarStamp(state, api.today()) !== stamp)
      throw Error('Funds or plans changed. Reopen the calendar.');
    preview = calendarPreview(state, api.today(), next);
    draft = next;
    screen('Dining calendar', scheduleView(preview, offset, draft));
    for (const field of document.querySelectorAll('[data-calendar]')) {
      const date = field.dataset.calendar;
      if (date === anchor) field.focus();
      field.onchange = () => {
        try {
          schedule(changeDates(draft, date, date, field.value), date);
        } catch (error) {
          field.value = draft.dates[date] || 'auto';
          report(error);
        }
      };
    }
  }
  function repeat() {
    screen('Edit a range', rangeForm(preview.changes, offset));
    handleForm('wpRange', ({ start, end, mode, pattern }) => {
      const next = changeDates(draft, start, end, mode, pattern);
      const index = preview.changes.findIndex((day) => day.date === start);
      if (index < 0) throw Error('Choose a date from today onward.');
      offset = Math.floor(index / 7) * 7;
      schedule(next);
    });
  }
  function hold() {
    screen('Reserve funds', holdForm(preview, draft, api.today()));
    if (byId('wpHold'))
      handleForm('wpHold', ({ amount, until }) => {
        schedule({ ...draft, hold: { until, cents: moneyField(amount) } });
      });
  }
  function saveCalendar(control) {
    const warnings = preview.warnings.length;
    change(
      control,
      (p) => commitCalendar(p, clock().date, draft, stamp),
      () => {
        if (warnings) check(true);
        else home();
        api.toast('Calendar saved.');
      },
    );
  }

  function prices(restore = false) {
    if (!restore) {
      filter = { range: 'term', query: '', order: 'recent', payment: '' };
      page = 0;
    }
    screen('My price book', pricesForm(filter));
    const form = byId('wpPrices');
    form.onsubmit = (e) => e.preventDefault();
    form.oninput = () => {
      filter = data(form);
      page = 0;
      list();
    };
    list();
  }
  function list() {
    book = receiptBook(api.state(), api.today(), filter);
    page = Math.max(0, Math.min(page, Math.ceil(book.dishes.length / 10) - 1));
    byId('wpPriceList').innerHTML = priceList(book, page);
  }
  function detail(i, length = 10) {
    selected = i;
    limit = length;
    const dish = book.dishes[i];
    listingDate = api.budget()[0]?.date || api.today();
    matches = onMenu(dish, available(listingDate), api.state(), api.plan());
    screen(dish.name, dishView(dish, matches, listingDate, limit));
  }
  function trends() {
    comparison = { length: 7, payment: '' };
    screen('Spending trends', trendControls(comparison));
    const form = byId('wpTrends');
    form.onsubmit = (e) => e.preventDefault();
    function analyze() {
      const fields = data(form);
      const info = compareWindows(
        api.state(),
        api.today(),
        Number(fields.length),
        fields.payment,
      );
      byId('wpAnalysis').innerHTML = trendsView(info);
    }
    form.onchange = analyze;
    analyze();
  }

  let groups, choice, undo;
  function matchReceipts() {
    groups = matchList(api.state(), clock().date);
    screen('Today’s receipts', matchesView(groups));
  }
  function link(control) {
    const snapshot = choice;
    change(
      control,
      (state) => {
        const result = confirmReceipt(state, snapshot, clock().date);
        undo = result.undo;
        return result.profile;
      },
      () => screen('Receipt matched', linkedView(undo)),
    );
  }
  let strategies;
  function compareWeek() {
    strategies = compareStrategies(api.state(), week, clock(), available);
    screen('Compare weeks', compareView(week, strategies));
  }
  function click(control) {
    const { hub: action, date, index } = control.dataset;
    try {
      switch (action) {
        case 'matches':
          return matchReceipts();
        case 'compareReceipt':
          choice = groups[Number(control.dataset.group)].options[Number(index)];
          return screen('Same purchase?', comparisonView(choice));
        case 'todayMeals':
          return showDay(api.today());
        case 'linkReceipt':
          return link(control);
        case 'unlinkReceipt':
          return change(
            control,
            (state) => revertReceipt(state, undo, clock().date),
            matchReceipts,
          );
        case 'home':
          return home();
        case 'build':
          return build();
        case 'adjust':
          return build(week.options);
        case 'compareWeek':
          return compareWeek();
        case 'backWeek':
          return showWeek(week.options, week.edits);
        case 'pickStrategy':
          return showWeek(strategies[Number(index)].week.options, week.edits);
        case 'capStep':
          return showWeek(
            { ...week.options, limit: Number(control.dataset.cents) },
            week.edits,
          );
        case 'auto':
        case 'skip':
        case 'pin':
        case 'cycle':
          return revise(action, date);
        case 'saveWeek':
          return save(control);
        case 'undo':
          return change(
            control,
            (p) => undoWeek(p, receipt),
            () => {
              home();
              api.toast('Batch removed.');
            },
          );
        case 'check':
          return check();
        case 'toggleIssues':
          return check(!onlyIssues);
        case 'refresh':
          return acceptPrice(control, date, Number(index));
        case 'day':
          return showDay(date);
        case 'calendar':
          return calendar();
        case 'resume':
          return schedule(draft);
        case 'prev':
        case 'next':
          offset += action === 'prev' ? -7 : 7;
          return schedule(draft);
        case 'repeat':
          return repeat();
        case 'hold':
          return hold();
        case 'clearHold':
          return schedule({ ...draft, hold: null });
        case 'resetCalendar':
          return schedule({ ...draft, dates: {}, hold: null });
        case 'saveCalendar':
          return saveCalendar(control);
        case 'prices':
          return prices();
        case 'pricesBack':
          return prices(true);
        case 'less':
        case 'more':
          page += action === 'more' ? 1 : -1;
          list();
          byId('wpPriceList').scrollIntoView({ block: 'start' });
          return;
        case 'dish':
          return detail(Number(index));
        case 'longer':
          return detail(selected, limit + 20);
        case 'listing': {
          const { item } = matches[Number(index)];
          return visit(listingDate, item.venueId, item.name);
        }
        case 'trends':
          return trends();
      }
    } catch (error) {
      report(error);
    }
  }
  return { click };
}
