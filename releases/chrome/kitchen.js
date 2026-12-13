import { pairForm, pairOptions, readPair, pairResults, addPair } from './meal-pairs.js';
import {
  menuPage,
  resultsView,
  filterForm,
  dateForm,
  hoursForm,
  newFilters,
  libraryView,
  recipeView,
  planForm,
  logForm,
  trayView,
  outletView,
  dayButton,
} from './kitchen-view.js';
import {
  browseMenu,
  servingClock,
  plansFor,
  planSummary,
  nextListings,
  proposedMeal,
  savePlan,
  dropPlan,
  finishPlan,
  toggleFavourite,
  campusVenue,
  itemKey,
  addDays,
  suggestTime,
} from './menu-engine.js';
import { waterloo, mealFundDebit } from './waterloo.js';
import { money, parseMoney } from './planner.js';
import {
  replacements,
  replaceMeal,
  weekAhead,
  copyPreview,
  copyDay,
  oneMeal,
  addOne,
} from './week.js';
import { swapsView, weekView, repeatView, singleView, singleResults } from './week-view.js';
import { forecastForm, updateForecast } from './forecast.js';
import { classBreaks } from './break-controller.js';
import { createHub } from './hub-controller.js';
import { receiptOptions } from './receipt-match.js';
import { matchPrompt } from './match-view.js';

export function kitchen(api) {
  const $ = (id) => document.getElementById(id);
  let filters = newFilters();
  let sheetDay = '';
  let rowList = [];
  let library = [];
  let draft;
  let finishing;
  let comparison;
  let swapping;
  let repeats;
  let single;
  const breaks = classBreaks(api, pairContext, save, showDay);
  const hub = createHub(api, showDay, visit);
  function refreshSingle() {
    single = null;
    const options = {
      time: $('singleTime').value,
      reserve: parseMoney($('singleReserve').value || '0'),
    };
    const holder = $('singleResults');
    $('kitchenError').textContent = '';
    try {
      const choices = oneMeal(pairContext(api.state()), options.time, options.reserve);
      single = { options, choices };
      holder.innerHTML = singleResults(choices, api.photo);
    } catch (err) {
      holder.textContent = err.message;
    }
  }
  function pairContext(profile, date = sheetDay) {
    return {
      profile,
      plan: waterloo.plans.find((plan) => plan.id === profile.plan),
      date,
      items: available(date),
      allowance: api.allowanceFor(profile, date),
    };
  }
  function compare(event) {
    event.preventDefault();
    comparison = null;
    const form = event.currentTarget;
    const holder = $('pairResults');
    holder.innerHTML = '';
    $('kitchenError').textContent = '';
    try {
      const options = readPair(form);
      const context = pairContext(api.state());
      const result = pairOptions(context, options);
      comparison = { options, result };
      holder.innerHTML = pairResults(options, result, context.plan);
      holder.scrollIntoView({ block: 'nearest' });
    } catch (err) {
      error(err.message);
    }
  }
  const lastDate = () => [api.today(), waterloo.terms.at(-1).end].sort().at(-1);
  const allowance = (date) => api.budget().find((d) => d.date === date)?.cents;
  const available = (date) => api.cards(date, null);
  const upcoming = (item, day) => nextListings(item, day, addDays(day, 20), available);
  const error = (message) => {
    if ($('kitchenError') && $('sheet').open) $('kitchenError').textContent = message;
    else api.toast(message);
  };
  function results(date) {
    const profile = api.state();
    const at = servingClock(date, filters.time, api.clock());
    const venue = api.venue();
    const list = browseMenu(
      api.cards(date, at),
      { ...filters, query: api.query(), venue },
      profile,
      api.plan(),
    );
    return resultsView(list, {
      date,
      clock: api.clock(),
      at,
      profile,
      filters,
      venue,
      addItem: api.addItem,
      charge: api.charge,
      photo: api.photo,
      feed: api.feed(date),
    });
  }
  function view() {
    const date = api.date();
    return menuPage({
      date,
      today: api.today(),
      clock: api.clock(),
      profile: api.state(),
      filters,
      venue: api.venue(),
      query: api.query(),
      results: results(date),
      feed: api.feed(date),
      last: lastDate(),
    });
  }
  function showDay(date) {
    swapping = repeats = null;
    sheetDay = date;
    const profile = api.state();
    rowList = plansFor(profile, date);
    api.sheet(
      'My day',
      trayView({
        profile,
        date,
        today: api.today(),
        available: available(date),
        allowance: allowance(date),
      }),
    );
  }
  function showLibrary() {
    library = api.state().favourites || [];
    api.sheet(
      'Saved dishes',
      libraryView(
        library,
        library.map((item) => upcoming(item, api.today())),
      ),
    );
  }
  function projection() {
    const { date, previous, item } = draft;
    const rows = plansFor(api.state(), date).filter((row) => row.id !== previous?.id);
    const cents =
      api.charge(item) ?? mealFundDebit(api.plan(), parseMoney($('kPosted')?.value || ''));
    const { remaining, missing } = planSummary([...rows, { cents }], allowance(date));
    const message =
      remaining == null
        ? 'Outside dining days'
        : remaining < 0
          ? money(-remaining) + ' over budget'
          : money(remaining) + ' left';
    $('kProjection').textContent =
      (cents === null ? 'Price unknown' : money(cents) + ' estimated debit') +
      ' · ' +
      message +
      (missing ? ' before missing prices' : '');
  }
  function showPlan(item, date, previous = null) {
    const posted = previous?.entered
      ? (previous.posted ?? ((previous.cents * 2) / 100).toFixed(2))
      : $('posted')?.value || '';
    const time =
      previous?.time ||
      (api.stage() === 'menu' && filters.time.includes(':')
        ? filters.time
        : suggestTime(item, date, api.clock()));
    draft = { item, date, previous, id: previous?.id || api.id(), plan: api.plan() };
    api.sheet(
      previous ? 'Edit planned meal' : 'Plan this meal',
      planForm(item, date, time, posted, api.charge(item)),
    );
    projection();
  }
  function update(change) {
    filters = { ...filters, ...change };
    $('sheet').close();
    api.render();
  }
  function visit(date, venue = '', query = '') {
    filters = newFilters();
    api.visit(date, venue, query);
  }
  function save(control, change, done) {
    // Retain only the affected day's plans, never roll back receipts or balances.
    let undo;
    api.save(
      control,
      (current) => {
        const next = change(current);
        if (next.tray !== current.tray && current.entries === next.entries) {
          const touched =
            (next.tray || []).find((r) => !(current.tray || []).includes(r)) ||
            (current.tray || []).find((r) => !(next.tray || []).includes(r));
          if (touched) {
            const date = touched.date;
            undo = {
              date,
              term: current.term,
              plan: current.plan,
              before: plansFor(current, date),
              after: plansFor(next, date),
            };
          }
        }
        return next;
      },
      () => {
        api.render();
        done();
        if (
          undo &&
          $('sheet').open &&
          sheetDay === undo.date &&
          $('sheetBody').querySelector('.weekNav')
        ) {
          const button = document.createElement('button');
          button.className = 'textBtn undoPlan';
          button.textContent = 'Undo plan change';
          button.onclick = () =>
            api.save(
              button,
              (p) => {
                if (
                  p.term !== undo.term ||
                  p.plan !== undo.plan ||
                  undo.date < api.receiptDate() ||
                  JSON.stringify(plansFor(p, undo.date)) !== JSON.stringify(undo.after)
                )
                  throw Error('The plan changed. Reopen your day to review it.');
                const other = (p.tray || []).filter(
                  (r) => r.date !== undo.date || r.term !== p.term,
                );
                return { ...p, tray: [...other, ...undo.before] };
              },
              () => {
                api.render();
                showDay(undo.date);
              },
              $('kitchenError'),
            );
          $('sheetBody').querySelector('.kContext').append(button);
        }
      },
      $('sheet').open ? $('kitchenError') : null,
    );
  }

  function click(node) {
    const d = node.dataset;
    if (d.hub) return hub.click(node);
    if (d.breakReplan != null) return breaks.replan(rowList[Number(d.breakReplan)]);
    if (d.breakTimeline != null) return breaks.review(rowList[Number(d.breakTimeline)]);
    if (Object.keys(d).some((key) => key.startsWith('break'))) return breaks.click(node);
    if (d.single !== undefined && single) {
      const { options, choices } = single;
      const choice = choices[Number(d.single)];
      const date = sheetDay;
      save(
        node,
        (p) => addOne(pairContext(p, date), options, choice, api.id(), api.receiptDate()),
        () => showDay(date),
      );
      return;
    }
    if (d.alternate && repeats) {
      const option = repeats.find((r) => r.date === d.alternate)?.alternative;
      if (!option) return;
      sheetDay = d.alternate;
      showPairs(option);
      return;
    }
    if (d.swap !== undefined) {
      const row = rowList[Number(d.swap)];
      const context = pairContext(api.state());
      const choices = replacements(context, row);
      swapping = { row, choices };
      api.sheet(
        'Swap a meal',
        swapsView(
          row,
          choices,
          api.photo,
          rowList.some((r) => r.id !== row.id && r.cents == null),
        ),
      );
      return;
    }
    if (d.replace !== undefined && swapping) {
      const { row, choices } = swapping;
      const choice = choices[Number(d.replace)];
      save(
        node,
        (p) => replaceMeal(pairContext(p, row.date), row, choice, api.receiptDate()),
        () => showDay(row.date),
      );
      return;
    }
    if (d.repeatDate && repeats) {
      const { date, preview } = repeats.find((day) => day.date === d.repeatDate);
      const source = rowList;
      const ids = source.map(() => api.id());
      save(
        node,
        (p) => copyDay(pairContext(p, date), source, preview, ids, api.receiptDate()),
        () => showDay(date),
      );
      return;
    }
    if (d.pair !== undefined && comparison) {
      const { options, result } = comparison;
      const choice = result.choices[Number(d.pair)];
      const ids = [api.id(), api.id()];
      save(
        node,
        (p) => addPair(pairContext(p), options, choice, ids, api.receiptDate()),
        () => showDay(sheetDay),
      );
      return;
    }
    if (d.menuDate) {
      if ($('sheet').open && api.active() && node.closest('.kRecipe'))
        visit(d.menuDate, api.active().venueId, api.active().name);
      else {
        if (filters.time === 'now' && d.menuDate !== api.today()) filters.time = 'any';
        api.visit(d.menuDate, api.venue(), api.query());
      }
      return;
    }
    if (d.outletDay) {
      visit(d.outletDay, d.id);
      return;
    }
    if (d.trayDay) {
      showDay(d.trayDay);
      return;
    }
    if (d.outlet && node.closest('.kGroupHead')) {
      const outlet = campusVenue(d.outlet);
      api.sheet(outlet.name, outletView(outlet, api.date()));
      return;
    }
    if (d.favourite !== undefined || d.unsave !== undefined) {
      const remove = d.unsave !== undefined;
      const item = remove ? library[Number(d.unsave)] : api.item(Number(d.favourite));
      if (!item) return;
      const expected = remove || node.getAttribute('aria-pressed') === 'true';
      save(
        node,
        (p) => {
          const saved = (p.favourites || []).some((f) => itemKey(f) === itemKey(item));
          return saved === expected ? toggleFavourite(p, item) : p;
        },
        () => {
          if (remove) showLibrary();
          else api.toast(expected ? 'Removed from saved.' : 'Dish saved.');
        },
      );
      return;
    }
    if (d.finish !== undefined) {
      finishing = rowList[Number(d.finish)];
      const possible = receiptOptions(api.state(), finishing, api.today());
      api.sheet('Log receipt', matchPrompt(possible.length) + logForm(finishing));
      return;
    }
    if (d.adjust !== undefined) {
      const row = rowList[Number(d.adjust)];
      const item = available(row.date).find((i) => itemKey(i) === itemKey(row));
      if (!item) return error('This dish has left the menu.');
      showPlan(item, row.date, row);
      return;
    }
    if (d.drop !== undefined) {
      const row = rowList[Number(d.drop)];
      save(
        node,
        (p) => dropPlan(p, row),
        () => showDay(sheetDay),
      );
      return;
    }
    switch (d.kitchen) {
      case 'forecast': {
        if (!$('sheet').open) sheetDay = api.date();
        const days = api.budget();
        const profile = api.state();
        api.sheet('Term forecast', forecastForm(profile, days, api.today()));
        const form = $('forecastForm');
        if (form) {
          form.onsubmit = (event) => event.preventDefault();
          form.oninput = () => updateForecast(form, profile.balance, days);
          updateForecast(form, profile.balance, days);
        }
        break;
      }
      case 'single': {
        const time = rowList.some((r) => r.time < '16:00') ? '18:00' : '12:30';
        api.sheet('Find one meal', singleView(sheetDay, time));
        $('singleForm').onsubmit = (event) => event.preventDefault();
        $('singleForm').oninput = refreshSingle;
        refreshSingle();
        break;
      }
      case 'week': {
        if (!$('sheet').open) sheetDay = api.date();
        const days = weekAhead(api.state(), sheetDay, api.budget(), available);
        api.sheet('Week ahead', weekView(days));
        break;
      }
      case 'repeat': {
        const profile = api.state();
        const term = waterloo.terms.find((t) => t.id === profile.term);
        repeats = [];
        for (let i = 1; i <= 7; i++) {
          const date = addDays(sheetDay, i);
          if (date > term.end) break;
          const context = pairContext(profile, date);
          const preview = copyPreview(context, rowList);
          const entry = { date, preview };
          if (
            preview.reason &&
            !rowList.some((r) => r.classBreak) &&
            rowList.length === 2 &&
            rowList[0].time < rowList[1].time &&
            context.allowance > 0 &&
            !plansFor(profile, date).length
          ) {
            const options = {
              first: rowList[0].time,
              second: rowList[1].time,
              reserve: 0,
              sameBuilding: false,
            };
            if (pairOptions(context, options).choices.length) entry.alternative = options;
          }
          repeats.push(entry);
        }
        api.sheet('Repeat this day', repeatView(rowList, repeats));
        break;
      }
      case 'pairs': {
        showPairs();
        break;
      }
      case 'returnDay':
        showDay(sheetDay);
        break;
      case 'tray':
        showDay(api.date());
        break;
      case 'library':
        showLibrary();
        break;
      case 'plan':
        showPlan(api.active(), api.date());
        break;
      case 'browse':
        visit(sheetDay);
        break;
      case 'calendar':
        api.sheet('Pick a date', dateForm(api.date(), api.today(), lastDate()));
        break;
      case 'filters':
        api.sheet('Filter dishes', filterForm(filters));
        break;
      case 'resetFilters':
        update({ ...newFilters(), time: filters.time, saved: filters.saved });
        break;
      case 'backToday':
        visit(api.today());
        break;
      case 'clear':
        visit(api.date());
        break;
      case 'hours':
        api.sheet('Outlet hours', hoursForm(filters.time, api.date() === api.today()));
        break;
      case 'now':
      case 'any':
        update({ time: d.kitchen });
        break;
      case 'saved':
        update({ saved: !filters.saved });
        break;
    }
  }
  function showPairs(options) {
    comparison = null;
    api.sheet('Find two meals', pairForm(sheetDay));
    const form = $('pairForm');
    form.onsubmit = compare;
    form.oninput = () => {
      comparison = null;
      $('pairResults').innerHTML = '';
      $('kitchenError').textContent = '';
    };
    if (options) {
      form.elements.first.value = options.first;
      form.elements.second.value = options.second;
      form.requestSubmit();
    }
  }
  document.addEventListener('click', (event) => {
    const node = event.target.closest('button');
    if (node) click(node);
  });
  document.addEventListener('input', (event) => {
    if (event.target.id === 'kPosted') projection();
  });
  document.addEventListener('submit', (event) => {
    const form = event.target;
    if (!['kDate', 'kHours', 'kFilters', 'kPlan', 'kLog'].includes(form.id)) return;
    event.preventDefault();
    const control = event.submitter || form.querySelector('button.primary');
    if (form.id === 'kDate') {
      visit($('menuDay').value, api.venue(), api.query());
    } else if (form.id === 'kHours') {
      update({ time: $('kTime').value });
    } else if (form.id === 'kFilters') {
      const data = new FormData(form);
      const limit = data.get('limit').trim();
      if (limit && parseMoney(limit) === null) return error('Use an amount such as 4.50.');
      update({
        labels: data.getAll('labels'),
        limit,
        priced: data.has('priced'),
        dated: data.has('dated'),
      });
    } else if (form.id === 'kPlan') {
      const args = { ...draft, time: $('kWhen').value, posted: $('kPosted')?.value.trim() };
      save(
        control,
        (p) => {
          const today = api.receiptDate();
          const item = available(args.date).find(
            (row) => itemKey(row) === itemKey(args.item),
          );
          if (!item) throw Error('The listing changed. Check the menu again.');
          const row = proposedMeal({ ...args, item, profile: p, today });
          return savePlan(p, row, today, args.previous);
        },
        () => showDay(args.date),
      );
    } else {
      const row = finishing;
      const receipt = {
        cents: parseMoney($('kPaid').value),
        payment: $('kMethod').value,
        id: api.id(),
      };
      save(
        control,
        (p) => finishPlan(p, row, receipt, api.receiptDate()),
        () => {
          $('sheet').close();
          api.toast(money(receipt.cents) + ' added to Spending.');
        },
      );
    }
  });
  function isPlanned(item, date) {
    return plansFor(api.state(), date).some((row) => itemKey(row) === itemKey(item));
  }
  return {
    view,
    results,
    visit,
    showDay,
    isPlanned,
    reset() {
      filters = newFilters();
    },
    detail(item, date) {
      const term = waterloo.terms.find((t) => t.id === api.state().term);
      return recipeView(
        item,
        upcoming(item, addDays(date, 1)),
        date >= term.start && date <= term.end,
        isPlanned(item, date),
      );
    },
    dayButton: (date) => dayButton(api.state(), date, allowance(date)),
  };
}
