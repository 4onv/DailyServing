// Run after npm run extension. Requires Playwright with Chromium and WebKit installed.
// Use a new temporary browser profile. Never connect to a personal account.
const path = require('path'),
  fs = require('fs'),
  assert = require('assert/strict'),
  http = require('http');
const { chromium, webkit } = require('playwright');
const temp = fs.mkdtempSync(path.join(require('node:os').tmpdir(), 'dailyserving-test-'));
async function run(width, web) {
  const ext = path.resolve('releases/chrome');
  let server;
  let b;
  let p;
  const out = [];
  try {
    let href;
    if (web) {
      server = http.createServer((req, res) => {
        const file = path.resolve(ext, '.' + req.url.split('?')[0]);
        if (!file.startsWith(ext + path.sep) || !fs.existsSync(file)) {
          res.writeHead(404).end();
          return;
        }
        res.setHeader(
          'Content-Type',
          {
            '.js': 'application/javascript',
            '.css': 'text/css',
            '.html': 'text/html',
            '.webp': 'image/webp',
            '.svg': 'image/svg+xml',
            '.ttf': 'font/ttf',
          }[path.extname(file)] || 'application/octet-stream',
        );
        fs.createReadStream(file).pipe(res);
      });
      await new Promise((r) => server.listen(0, '127.0.0.1', r));
      href = 'http://127.0.0.1:' + server.address().port + '/index.html';
      b = await webkit.launch({});
      p = await b.newPage({
        viewport: { width, height: 785 },
        hasTouch: true,
        reducedMotion: 'reduce',
      });
    } else {
      b = await chromium.launchPersistentContext(
        fs.mkdtempSync(path.join(temp, 'daily10-')),
        {
          headless: true,
          args: ['--disable-extensions-except=' + ext, '--load-extension=' + ext],
          channel: 'chromium',
          viewport: { width, height: 810 },
          deviceScaleFactor: 2,
          reducedMotion: 'reduce',
        },
      );
      const worker = b.serviceWorkers()[0] || (await b.waitForEvent('serviceworker'));
      href = new URL('index.html', worker.url()).href;
      p = await b.newPage();
    }
    p.setDefaultTimeout(8000);
    p.on('pageerror', (e) => {
      console.log(e);
      out.push(e.message);
    });
    await p.clock.setFixedTime(new Date('2026-12-11T17:15:00Z'));
    await p.addInitScript(() => {
      window.fetch = () => Promise.reject(new Error('offline'));
    });
    const snap = async (n) => {
      await p.evaluate(async () => {
        await document.fonts.ready;
        await Promise.all(
          [...document.images]
            .filter((i) => i.loading !== 'lazy')
            .map((i) => i.decode().catch(() => {})),
        );
      });
      await p.screenshot({ path: path.join(temp, 'daily10-' + width + n + '.png') });
      assert(
        await p.evaluate(
          () =>
            document.documentElement.scrollWidth <= innerWidth &&
            (!document.querySelector('dialog').open ||
              document.querySelector('dialog').scrollWidth <=
                document.querySelector('dialog').clientWidth + 1),
        ),
        n + ' overflow',
      );
    };
    await p.goto(href);
    const click = async (s) => p.locator(s).first().click();
    const act = (a) => click('[data-act="' + a + '"]');
    const k = async (a) => {
      const selector = '[data-kitchen="' + a + '"]';
      await click(
        ((await p.locator('dialog[open] ' + selector).count()) ? 'dialog[open] ' : '') +
          selector,
      );
    };
    const fill = (s, v) => p.locator(s).fill(v);
    const btn = (t) => p.getByRole('button', { name: t, exact: true }).first().click();
    await act('demo');
    await click('[data-plan=C]');
    await act('balance');
    await fill('#balance', '144');
    await btn('See my daily serving');
    await snap('home');
    const hub = async (name) => {
      const scope = await p.locator('dialog[open]').count() ? 'dialog[open] ' : '';
      await click(`${scope}[data-hub="${name}"]`);
    };
    await hub('home');
    await snap('planner');
    await hub('build');
    await snap('build');
    await fill('#wpBuild [name=second]', '11:00');
    await btn('Preview week');
    await p.getByText(/Dinner must follow/).waitFor();
    await fill('#wpBuild [name=second]', '18:00');
    await fill('#wpBuild [name=limit]', '25');
    await btn('Preview week');
    await p.getByText(/6 meals ·/).waitFor();
    await snap('weekly');
    await hub('compareWeek');
    await snap('compare');
    await hub('capStep');
    await p.getByText(/8 meals ·/).waitFor();
    await hub('cycle');
    await hub('auto');
    await hub('skip');
    await p.getByText('Skipped by you').waitFor();
    await hub('saveWeek');
    await p.getByText('Week saved',{exact:true}).waitFor();
    await hub('undo');
    await hub('check');
    await p.getByText(/No upcoming meals/).waitFor();
    await hub('home');
    await hub('calendar');
    await hub('repeat');
    await p.selectOption('#wpRange [name=pattern]', 'weekends');
    await btn('Preview changes');
    await hub('hold');
    await fill('#wpHold [name=amount]', '145');
    await btn('Preview reserve');
    await p.getByText(/within your current balance/).waitFor();
    await fill('#wpHold [name=amount]', '24');
    await btn('Preview reserve');
    await p.selectOption('[data-calendar="2026-12-11"]', 'long');
    await snap('calendar');
    await hub('saveCalendar');
    await p.getByText(/set aside until/).first().waitFor({state:'attached'});
    await p.reload();
    await p.getByText(/set aside until/).first().waitFor();
    await hub('calendar');
    await hub('next');
    await hub('prev');
    await hub('resetCalendar');
    await hub('saveCalendar');
    await act('close');
    await p.locator('.budgetPanel .value').filter({hasText:'$12.00'}).waitFor();
    const gap = (action) => click('[data-break="' + action + '"]');
    const field = (name) => '#breakForm [name="' + name + '"]';
    const submitBreak = () => click('#breakForm .primary');
    await gap('open');
    await snap('classForm');
    await fill(field('end'), '12:20');
    await submitBreak();
    await p.getByText(/next class must start later/).waitFor();
    await fill(field('end'), '12:45');
    await submitBreak();
    await p.getByText(/closest fit needs/).waitFor();
    await gap('edit');
    await fill(field('end'), '13:05');
    await gap('reverse');
    assert.equal(await p.locator(field('from')).inputValue(), 'DC');
    await gap('reverse');
    await fill(field('reserve'), '10');
    await submitBreak();
    await snap('classTight');
    await gap('reduce');
    assert.equal(await p.locator('[data-break-choice]').count(), 1);
    await gap('edit');
    await fill(field('reserve'), '4');
    await gap('save');
    await fill('#saveBreakForm [name="name"]', 'Algorithms <lunch>');
    await click('#saveBreakForm .primary');
    await p.getByText('Algorithms <lunch>', { exact: true }).waitFor();
    await p.reload();
    await gap('open');
    await gap('library');
    await click('[data-break-load]');
    assert.equal(await p.locator(field('reserve')).inputValue(), '4.00');
    await submitBreak();
    await click('[data-break-sort="price"]');
    await snap('classResults');
    await gap('week');
    await snap('classWeek');
    assert.equal(await p.locator('[data-break-date]').count(), 7);
    await click('[data-break-date="2026-12-11"]');
    await p.locator('[data-break-choice="0"]').press('Enter');
    await p.getByText('13 min before class').waitFor();
    await snap('itinerary');
    await gap('add');
    await p.getByText('$8.50 left', { exact: true }).first().waitFor();
    await p.reload();
    await k('tray');
    await click('[data-break-timeline]');
    await p.getByText('13 min before class').waitFor();
    await k('returnDay');
    await click('[data-break-replan]');
    await fill(field('end'), '12:45');
    await submitBreak();
    await gap('day');
    assert.equal(await p.locator('.kPlanned').count(), 1);
    await click('[data-break-replan]');
    await submitBreak();
    await click('[data-break-choice="1"]');
    await gap('add');
    await p.locator('.kPlanned').filter({hasText:'Dill Slaw Fries'}).waitFor();
    assert.equal(await p.locator('.kPlanned').count(), 1);
    assert.match(await p.locator('.kPlanned').innerText(), /Dill Slaw Fries/);
    await click('.undoPlan');
    await p.locator('.kPlanned').filter({hasText:'Fattoush'}).waitFor();
    assert.match(await p.locator('.kPlanned').innerText(), /Fattoush/);
    await k('repeat');
    await click('[data-repeat-date="2026-12-14"]');
    await p.locator('[data-break-timeline]').waitFor();
    await click('.undoPlan');
    await click('[data-tray-day="2026-12-11"]');
    await click('[data-drop]');
    await act('close');
    await gap('open');
    await gap('library');
    await click('[data-break-remove]');
    await click('[data-break-remove]');
    await p.getByText(/No saved breaks yet/).waitFor();
    await act('close');
    await p.getByText('$144.00', { exact: true }).first().waitFor();
    await act('map');
    await fill('#campusMapSearch', 'Mudie');
    await click('[data-map-result]');
    assert.equal(
      await p.locator('dialog[open]').count(),
      0,
      'Map result opened a menu sheet',
    );
    await click('#mapStartHere');
    await p.locator('#mapOrigin').waitFor();
    assert.equal(await p.locator('#mapOrigin').inputValue(), 'V1');
    await snap('mapOrigin');
    await act('profile');
    await act('replay');
    await p.locator('#sampleBar').waitFor();
    await k('tray');
    await k('pairs');
    await fill('#pairReserve', '3');
    await btn('Compare pairs');
    await p.locator('.pairResult').first().waitFor();
    await snap('pairs');
    await click('[data-pair]');
    assert.equal(await p.locator('.kPlanned').count(), 2);
    await snap('firstPair');
    await click('[data-swap="0"]');
    await snap('swaps');
    await click('[data-replace="0"]');
    await p.getByText('$4.50 left', { exact: true }).first().waitFor();
    assert.match(await p.locator('.kPlanned').first().innerText(), /Dill Slaw Fries/);
    await k('repeat');
    await snap('repeat');
    await click('[data-alternate="2026-12-12"]');
    await p.locator('.pairResult').first().waitFor();
    assert.equal(await p.locator('#pairForm [name="first"]').inputValue(), '12:30');
    await click('[data-pair]');
    await click('[data-tray-day="2026-12-11"]');
    await k('forecast');
    await fill('#laterSpend', '13');
    await fill('#reserveSpend', '10');
    await snap('deficit');
    await click('#safeSpend');
    assert.equal(await p.locator('#laterSpend').inputValue(), '11.50');
    await fill('#firstSpend', '900');
    assert.equal(await p.locator('#safeSpend').count(), 0);
    await fill('#firstSpend', '7.50');
    await snap('covered');
    await k('returnDay');
    await k('single');
    await fill('#singleTime', '03:00');
    assert.equal(await p.locator('[data-single]').count(), 0);
    await fill('#singleTime', '13:00');
    await fill('#singleReserve', '0.50');
    await snap('oneMeal');
    await click('[data-single]');
    await p.locator('.kPlanned').nth(2).waitFor();
    assert.equal(await p.locator('.kPlanned').count(), 3);
    await click('[data-drop="1"]');
    await click('.undoPlan');
    await p.locator('.kPlanned').nth(2).waitFor();
    assert.equal(await p.locator('.kPlanned').count(), 3);
    await click('[data-drop="1"]');
    await k('repeat');
    await click('[data-repeat-date="2026-12-14"]');
    await p.locator('[data-tray-day="2026-12-11"]').waitFor();
    assert.equal(await p.locator('.kPlanned').count(), 2);
    await click('[data-tray-day="2026-12-11"]');
    await k('repeat');
    assert.ok(await p.locator('[data-repeat-date="2026-12-14"]').isDisabled());
    await k('returnDay');
    await k('week');
    await snap('week');
    await p.getByText('$22.50', { exact: true }).waitFor();
    await click('[data-tray-day="2026-12-14"]');
    await click('[data-swap="0"]');
    await click('[data-replace="0"]');
    await p.getByText('$5.00 left', { exact: true }).first().waitFor();
    await act('close');
    await click('#nav [data-act=menu]');
    await fill('#menuQuery', 'rev tofu');
    await click('.kHeart');
    await act('endSample');
    await p.locator('#sampleBar').waitFor({ state: 'hidden' });
    await p.getByText('$144.00', { exact: true }).first().waitFor();
    await click('#nav [data-act=menu]');
    await k('saved');
    await p.locator('.kEmpty').waitFor();
    await k('clear');
    await click('#nav [data-act=menu]');
    await snap('menu');
    await fill('#menuQuery', 'rev tofu');
    await click('.kHeart');
    await k('saved');
    await click('.kDish');
    await p.getByText('Soy, Sulphites', { exact: true }).waitFor();
    await snap('recipe');
    await k('plan');
    await fill('#kWhen', '12:30');
    await fill('#kPosted', '9.50');
    await snap('form');
    await btn('Save to my day');
    await p.getByText('$7.25 left', { exact: true }).waitFor();
    await k('browse');
    await fill('#menuQuery', 'v1 tomato');
    await click('.kDish');
    await k('plan');
    await fill('#kWhen', '18:00');
    await btn('Save to my day');
    await p.getByText('$3.25 left', { exact: true }).waitFor();
    await snap('day');
    await k('repeat');
    assert.equal(await p.locator('[data-repeat-date]:enabled').count(), 0);
    await k('returnDay');
    await click('[data-swap="0"]');
    await click('[data-replace="0"]');
    await p.getByText('$4.50 left', { exact: true }).first().waitFor();
    await p.reload();
    await k('tray');
    assert.match(await p.locator('.kPlanned').first().innerText(), /Breakfast Bagel/);
    await click('[data-finish="0"]');
    await fill('#kPaid', '4.50');
    await btn('Record and finish');
    await p.getByText('$139.50', { exact: true }).first().waitFor();
    await k('tray');
    assert.equal(await p.locator('.kPlanned').count(), 1);
    await click('[data-adjust]');
    await fill('#kWhen', '00:05');
    await btn('Save to my day');
    await p
      .locator('#kitchenError')
      .getByText(/Choose a time/)
      .waitFor();
    await fill('#kWhen', '18:30');
    await btn('Save to my day');
    await click('[data-drop]');
    await k('browse');
    await k('filters');
    await click('input[value=vegan]');
    await btn('Apply filters');
    await snap('vegan');
    await k('hours');
    await fill('#kTime', '03:00');
    await btn('Check this time');
    await p.locator('.kEmpty').waitFor();
    await k('clear');
    await k('saved');
    await k('library');
    await click('[data-unsave]');
    await act('close');
    await k('clear');
    await click('[data-menu-date="2026-12-14"]');
    await k('calendar');
    await fill('#menuDay', '2026-12-11');
    await btn('See this menu');
    await click('[data-outlet]');
    await snap('hours');
    await click('[data-outlet-day]');
    await act('spending');
    await p.getByText('Breakfast Bagel', { exact: true }).first().waitFor();
    await hub('prices');
    await fill('#wpPrices input','does not exist');
    await p.getByText(/Try another dish/).waitFor();
    await fill('#wpPrices input','Bagel');
    await hub('dish');
    await snap('receipt');
    await hub('pricesBack');
    await hub('trends');
    await p.selectOption('#wpTrends [name=length]', '30');
    await snap('analysis');
    await act('close');
    // Recreate a second plan for the already-logged bagel to simulate a sync.
    // Only the temporary test profile is touched.
    await p.evaluate(() => {
      const key = 'dailyserving.profile.v1';
      const state = JSON.parse(localStorage.getItem(key));
      const receipt = state.entries.find(row=>row.name==='Breakfast Bagel');
      state.tray.push({id:'planned-bagel',name:receipt.name,date:receipt.date,
        time:'12:45',venueId:'ev3rgreen-cafe',term:state.term,cents:350});
      localStorage.setItem(key,JSON.stringify(state));
    });
    await p.reload();
    await k('tray');
    await click('.kPlanned:has-text("Breakfast Bagel") [data-finish]');
    await hub('matches');
    await hub('compareReceipt');
    await snap('match');
    await hub('linkReceipt');
    await p.getByText('No new debit').waitFor();
    await hub('unlinkReceipt');
    await hub('todayMeals');
    await p.locator('.kPlanned').filter({hasText:'Breakfast Bagel'}).waitFor();
    await act('close');
    await p.getByText('$139.50', {exact:true}).first().waitFor();
    assert.deepEqual(out, []);
    console.log('PASS', width);
  } catch (e) {
    console.error(e.message);
    if (p) console.log((await p.locator('body').innerText()).slice(-1100));
    process.exitCode = 1;
  } finally {
    if (b) await b.close();
    if (server) server.close();
  }
}
Promise.all([run(390, false), run(320, true)]).catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
