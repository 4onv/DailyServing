import {test} from 'node:test';
import assert from 'node:assert/strict';
import {connectLearn, checkLearn, disconnectLearn} from '../extension/learn-session.js';

const home = 'https://learn.uwaterloo.ca/d2l/home';
const whoami = 'https://learn.uwaterloo.ca/d2l/api/lp/1.49/users/whoami';

function browser(t, options = {}) {
  let allowed = options.granted ?? false;
  const requests = [], opened = [];
  const permissions = {
    contains: async () => allowed,
    request: async () => (allowed = options.allowPrompt ?? true),
    remove: async () => { allowed = false; return true; }
  };
  t.mock.method(globalThis, 'fetch', async (url, init) => {
    requests.push({url, init});
    return options.respond();
  });
  const previous = globalThis.chrome;
  globalThis.chrome = {permissions, scripting: options.scripting, tabs: {
    query: async () => options.tabs || [],
    create: async ({url}) => { opened.push(url); }
  }};
  t.after(() => { if (previous) globalThis.chrome = previous; else delete globalThis.chrome; });
  return {requests, opened, permissions};
}

test('guest checks and declined access leave sessions and LEARN tabs alone', async t => {
  const {requests, opened} = browser(t, {allowPrompt: false});
  assert.equal(await checkLearn(), 'disconnected');
  assert.equal(await connectLearn(), 'denied');
  assert.equal(requests.length, 0);
  assert.equal(opened.length, 0);
});

test('connect opens Waterloo after a sign-in redirect; the later check returns only a status', async t => {
  let signedIn = false;
  const {requests, opened} = browser(t, {respond: () => signedIn
    ? Response.json({Identifier: '1234', UniqueName: 'testuser', DisplayName: 'Sample Student'})
    : {type: 'opaqueredirect', status: 0}});
  assert.equal(await connectLearn(), 'sign-in');
  assert.deepEqual(opened, [home]);
  signedIn = true;
  assert.equal(await checkLearn(), 'connected');
  assert.deepEqual(opened, [home]);
  for (const {url, init} of requests) {
    assert.equal(url, whoami);
    assert.equal(init.method, 'GET');
    assert.equal(init.redirect, 'manual');
    assert.equal(init.cache, 'no-store');
    assert.equal(init.credentials, 'include');
    assert.ok(init.signal instanceof AbortSignal);
  }
  assert.equal(await disconnectLearn(), 'disconnected');
  assert.equal(await checkLearn(), 'disconnected');
  assert.equal(requests.length, 2);
});

test('an open LEARN tab checks its own origin and discards identity fields in the tab', async t => {
  const scripting = {executeScript: async ({target, func, args}) => {
    assert.deepEqual(target, {tabId: 9});
    assert.deepEqual(args, [whoami, true]);
    return [{result: await func(...args)}];
  }};
  const previous = globalThis.location;
  globalThis.location = new URL(home);
  t.after(() => {if (previous) globalThis.location = previous; else delete globalThis.location;});
  const {requests} = browser(t, {granted: true, tabs: [{id: 9, active: true}], scripting,
    respond: () => Response.json({Identifier: '42', UniqueName: 'example'})});
  assert.equal(await checkLearn(), 'connected');
  globalThis.location = new URL('https://adfs.uwaterloo.ca/');
  assert.equal(await checkLearn(), 'unavailable');
  assert.equal(requests.length, 1);
});

test('expired, restricted, offline and malformed responses cannot mark the panel connected', async t => {
  let response;
  const {opened} = browser(t, {granted: true, respond: () => response()});
  for (const [status, produce] of [
    ['sign-in', () => new Response(null, {status: 401})],
    ['sign-in', () => new Response('<html></html>', {headers: {'Content-Type': 'text/html'}})],
    ['restricted', () => new Response(null, {status: 403})],
    ['unavailable', () => Response.json({Identifier: '0', UniqueName: 'guest'})],
    ['unavailable', () => Response.json({Errors: [{Message:'Sign in'}]})],
    ['unavailable', () => new Response(null, {status: 429})],
    ['unavailable', () => { throw new DOMException('timeout', 'TimeoutError'); }]
  ]) {
    response = produce;
    assert.equal(await checkLearn(), status);
  }
  assert.deepEqual(opened, []);
});
