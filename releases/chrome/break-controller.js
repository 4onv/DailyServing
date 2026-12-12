import {
  initialBreak,
  validateBreak,
  breakOptions,
  breakWeek,
  savedBreaks,
  saveBreak,
  removeBreak,
  sortChoices,
  addBreakMeal,
  minuteOfDay,
  walkLeg,
  clockText,
} from './break-planner.js';
import {
  breakForm,
  minutesSummary,
  readOptions,
  resultsScreen,
  detailScreen,
  saveForm,
  libraryScreen,
  weekScreen,
  itinerary,
} from './break-view.js';
import { plansFor, planSummary, dropPlan } from './menu-engine.js';
import { venueBuildingCodes } from './campus-data.js';
import { campusClock } from './planner.js';

export function classBreaks(api, contextForDate, save, showDay) {
  const byId = (id) => document.getElementById(id);
  let date;
  let options;
  let result;
  let choices;
  let chosen;
  let previous;
  let library;
  let sort = 'walk';

  function context(day, profile = api.state()) {
    if (previous && day === previous.date) profile = dropPlan(profile, previous);
    return {
      ...contextForDate(profile, day),
      clock: api.sample() ? api.clock() : campusClock(),
    };
  }

  function report(message) {
    const target = byId('kitchenError');
    if (!target) return api.toast(message);
    target.textContent = message;
    target.scrollIntoView({ block: 'nearest' });
  }

  function edit() {
    const ctx = context(date);
    const summary = planSummary(plansFor(ctx.profile, date), ctx.allowance);
    api.sheet(
      'Between classes',
      breakForm(
        date,
        options,
        ctx.profile,
        ctx.clock.date,
        summary.remaining,
        summary.missing,
        previous,
      ),
    );
    const form = byId('breakForm');
    form.noValidate = true;
    form.onsubmit = (event) => {
      event.preventDefault();
      attempt(() => {
        options = readOptions(form);
        validateBreak(options);
        results();
      });
    };
    form.oninput = () => {
      const values = readOptions(form);
      byId('breakSettings').textContent = minutesSummary(values);
      byId('kitchenError').textContent = '';
    };
  }

  function results() {
    result = breakOptions(context(date), options);
    choices = sortChoices(result.choices, sort);
    chosen = null;
    api.sheet(
      'On the way',
      resultsScreen(date, options, result, choices, sort, api.photo, !!previous),
    );
  }

  function openLibrary() {
    library = savedBreaks(api.state());
    api.sheet('Saved breaks', libraryScreen(library));
  }

  function openSave() {
    api.sheet('Save this break', saveForm(options));
    const form = byId('saveBreakForm');
    form.onsubmit = (event) => {
      event.preventDefault();
      const name = form.elements.name.value;
      const snapshot = options;
      save(
        form.querySelector('.primary'),
        (p) => saveBreak(p, snapshot, name, api.id()),
        openLibrary,
      );
    };
  }

  function attempt(action) {
    try {
      action();
    } catch (error) {
      byId('breakForm')?.querySelector('details')?.setAttribute('open', '');
      report(error.message);
    }
  }

  function click(button) {
    const d = button.dataset;
    const action = d.break;
    if (action === 'open') {
      previous = null;
      date = api.date();
      options = initialBreak(date, context(date).clock);
      sort = 'walk';
      return edit();
    }
    const form = byId('breakForm');
    if (form && action === 'reverse') {
      const { from, to } = form.elements;
      [from.value, to.value] = [to.value, from.value];
      return;
    }
    if (form && ['week', 'save', 'library'].includes(action)) {
      const values = readOptions(form);
      if (action !== 'library') validateBreak(values);
      if (action !== 'library' || form.checkValidity()) options = values;
    }
    if (action === 'library') return openLibrary();
    if (action === 'save') return openSave();
    if (action === 'week') {
      const days = breakWeek(date, (day) => context(day), options, sort);
      if (!days.length) return report('Choose a date in the active term.');
      return api.sheet('This break all week', weekScreen(days, options));
    }
    if (action === 'edit') return edit();
    if (action === 'results') return results();
    if (action === 'day') return showDay(date);
    if (action === 'reduce') {
      options = { ...options, reserve: result.maxReserve };
      return results();
    }
    if (action === 'add' && chosen) {
      const day = date;
      const trip = chosen;
      const input = options;
      save(
        button,
        (p) => addBreakMeal(context(day, p), input, trip, api.id(), api.receiptDate()),
        () => showDay(day),
      );
      return;
    }
    if (d.breakLoad != null) {
      options = { ...library[Number(d.breakLoad)].options };
      return edit();
    }
    if (d.breakRemove != null) {
      const entry = library[Number(d.breakRemove)];
      if (button.dataset.confirm !== 'yes') {
        button.textContent = 'Confirm';
        button.setAttribute('aria-label', 'Confirm removal of ' + entry.name);
        button.dataset.confirm = 'yes';
        return;
      }
      return save(button, (p) => removeBreak(p, entry.id), openLibrary);
    }
    if (d.breakDate) {
      date = d.breakDate;
      return results();
    }
    if (d.breakSort) {
      sort = d.breakSort;
      results();
      byId('sheetBody').querySelector('[aria-pressed="true"]')?.focus();
      return;
    }
    if (d.breakChoice != null) {
      chosen = choices[Number(d.breakChoice)];
      return api.sheet(
        'Your lunch break',
        detailScreen(chosen, options, date, api.photo, !!previous),
      );
    }
  }

  function review(row) {
    attempt(() => {
      const settings = row.classBreak;
      const { start, end } = validateBreak(settings);
      const via = venueBuildingCodes[row.venueId];
      const second = walkLeg(via, settings.to, settings.pace);
      const order = minuteOfDay(row.time);
      const pickup = order + settings.queue;
      const leave = pickup + settings.eat;
      const arrival = leave + second.minutes;
      const trip = {
        depart: start,
        end,
        via,
        order,
        pickup,
        leave,
        arrival,
        second,
        first: walkLeg(settings.from, via, settings.pace),
      };
      api.sheet(
        'Planned timeline',
        '<div class="cb">' +
          itinerary(trip, settings, row.date) +
          '<button class="secondary" data-kitchen="returnDay">Back to my day</button></div>',
      );
    });
  }
  function replan(row) {
    attempt(() => {
      previous = row;
      date = row.date;
      options = { ...row.classBreak };
      edit();
    });
  }
  return { click: (button) => attempt(() => click(button)), review, replan };
}
