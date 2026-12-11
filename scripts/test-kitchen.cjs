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
      b = await chromium.launchPersistentContext(fs.mkdtempSync(path.join(temp, 'daily10-')), {
        headless: true,
        args: ['--disable-extensions-except=' + ext, '--load-extension=' + ext],
        channel: 'chromium',
        viewport: { width, height: 810 },
        deviceScaleFactor: 2,
        reducedMotion: 'reduce',
      });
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
    const k = (a) => click('[data-kitchen="' + a + '"]');
    const fill = (s, v) => p.locator(s).fill(v);
    const btn = (t) => p.getByRole('button', { name: t, exact: true }).first().click();
    await act('demo');
    await click('[data-plan=C]');
    await act('balance');
    await fill('#balance', '144');
    await btn('See my daily serving');
    await snap('home');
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
    await p.reload();
    await k('tray');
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
    await p.getByText('Lemon Pepper Tofu', { exact: true }).first().waitFor();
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
