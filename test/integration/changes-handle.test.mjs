import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import { launch } from './chrome.mjs';

const chrome = await launch();
after(() => chrome.close());

const cache = '/workspace/harbor/src/lib/cache.ts';
const retry = '/workspace/harbor/src/lib/retry.ts';
const forecast = '/workspace/harbor/src/routes/forecast.ts';
const radar = '/workspace/harbor/static/radar.png';
const skill = '/workspace/skills/release-notes/SKILL.md';

async function open(t, options = {}) {
  const page = await chrome.page(t);
  await page.goto(`/ui/?${new URLSearchParams({ delay: '5', ...options })}`);
  await page.until(() => window.ready && window.app.dock.api.panels.length > 0);
  await page.evaluate(() => {
    window.list = () => window.$('slicc-app', 'slicc-dock', 'slicc-changes');
    window.row = (path) => window.list()?.shadowRoot.querySelector(`li[data-path="${path}"]`);
    window.button = (path, label) =>
      window.row(path)?.querySelector(`swc-action-button[title="${label}"]`);
    window.port = () => window.model.changes ?? window.model.files;
    window.shown = () =>
      window
        .port()
        .changes()
        .map((change) => [change.path, change.handle]);
    window.handleOf = (path) =>
      window
        .port()
        .changes()
        .find((change) => change.path === path)?.handle;
    window.received = () =>
      window.model.files.received.map(({ action, path, handle }) => [
        action,
        path,
        handle === undefined ? 'none' : handle,
      ]);
    window.answer = () =>
      window.$('slicc-app', 'slicc-confirm').shadowRoot.querySelector('[data-action]').click();
    window.asked = () =>
      !!window.$('slicc-app', 'slicc-confirm')?.shadowRoot.querySelector('dialog')?.open;
    return true;
  });
  await page.until(() => window.list()?.shadowRoot.querySelectorAll('li[data-path]').length > 0);
  return page;
}

async function confirmed(page) {
  await page.until(() => window.asked());
  await page.evaluate(() => {
    window.answer();
    return true;
  });
}

test('Accept on a row passes the handle that row showed, not another row’s', async (t) => {
  const page = await open(t);
  const [retryHandle, cacheHandle] = await page.evaluate(
    (paths) => paths.map((path) => window.handleOf(path)),
    [retry, cache]
  );
  assert.equal(typeof retryHandle, 'string');
  assert.equal(typeof cacheHandle, 'string');
  assert.notEqual(retryHandle, cacheHandle);

  await page.evaluate((path) => {
    window.button(path, 'Accept').click();
    return true;
  }, retry);
  await page.until((path) => !window.row(path), retry);
  assert.deepEqual(await page.evaluate(() => window.received()), [['accept', retry, retryHandle]]);

  await page.evaluate((path) => {
    window.button(path, 'Accept').click();
    return true;
  }, cache);
  await page.until((path) => !window.row(path), cache);
  assert.deepEqual(await page.evaluate(() => window.received()), [
    ['accept', retry, retryHandle],
    ['accept', cache, cacheHandle],
  ]);
  assert.deepEqual(page.errors, []);
});

test('a rewritten file’s row passes its new handle once it shows', async (t) => {
  const page = await open(t);
  const before = await page.evaluate((path) => window.handleOf(path), cache);
  const rewritten = await page.evaluate(async (path) => {
    await window.model.files.write(path, 'export const ttl = 90;\n', 'scoop-otter');
    await window.list().updateComplete;
    return window.handleOf(path);
  }, cache);
  assert.equal(typeof rewritten, 'string');
  assert.notEqual(rewritten, before);

  await page.evaluate((path) => {
    window.button(path, 'Accept').click();
    return true;
  }, cache);
  await page.until((path) => !window.row(path), cache);
  assert.deepEqual(await page.evaluate(() => window.received()), [['accept', cache, rewritten]]);
  assert.deepEqual(page.errors, []);
});

test('Revert on a row, and Accept and Revert in the diff, pass the row’s handle', async (t) => {
  const page = await open(t);
  const [retryHandle, cacheHandle, forecastHandle] = await page.evaluate(
    (paths) => paths.map((path) => window.handleOf(path)),
    [retry, cache, forecast]
  );

  await page.evaluate((path) => {
    window.button(path, 'Revert').click();
    return true;
  }, retry);
  await confirmed(page);
  await page.until((path) => !window.row(path), retry);

  for (const [path, action] of [
    [cache, 'accept'],
    [forecast, 'revert'],
  ]) {
    await page.evaluate((at) => {
      window.app.open('diff', at);
      return true;
    }, path);
    await page.until(
      (at, name) =>
        !!window
          .$('slicc-app', 'slicc-dock')
          .content(`diff:${at}`)
          ?.shadowRoot.querySelector(`[data-action=${name}]`),
      path,
      action
    );
    await page.evaluate(
      (at, name) => {
        window
          .$('slicc-app', 'slicc-dock')
          .content(`diff:${at}`)
          .shadowRoot.querySelector(`[data-action=${name}]`)
          .click();
        return true;
      },
      path,
      action
    );
    if (action === 'revert') await confirmed(page);
    await page.until((at) => !window.row(at), path);
  }

  assert.deepEqual(await page.evaluate(() => window.received()), [
    ['revert', retry, retryHandle],
    ['accept', cache, cacheHandle],
    ['revert', forecast, forecastHandle],
  ]);
  assert.deepEqual(page.errors, []);
});

for (const action of ['accept', 'revert']) {
  test(`${action === 'accept' ? 'Accept all' : 'Revert all'} passes each row’s own handle`, async (t) => {
    const page = await open(t);
    const shown = await page.evaluate(() => window.shown());
    assert.equal(shown.length, 5);
    assert.equal(shown.filter(([, handle]) => typeof handle === 'string').length, 4);
    assert.equal(new Set(shown.map(([, handle]) => handle)).size, 5);

    await page.evaluate((name) => {
      window.list().shadowRoot.querySelector(`[data-action=${name}-all]`).click();
      return true;
    }, action);
    if (action === 'revert') await confirmed(page);
    await page.until(() => window.port().changes().length === 0);
    assert.deepEqual(
      await page.evaluate(() => window.received()),
      shown.map(([path, handle]) => [action, path, handle ?? 'none'])
    );
    assert.deepEqual(page.errors, []);
  });
}

test('a row without a handle passes undefined, as before', async (t) => {
  const page = await open(t);
  assert.equal(await page.evaluate((path) => window.handleOf(path) === undefined, radar), true);
  await page.evaluate((path) => {
    window.button(path, 'Accept').click();
    return true;
  }, radar);
  await page.until((path) => !window.row(path), radar);
  assert.deepEqual(await page.evaluate(() => window.received()), [['accept', radar, 'none']]);
  assert.deepEqual(page.errors, []);
});

test('the git changes port gets the row’s handle too', async (t) => {
  const page = await open(t, { changes: 'git' });
  const handle = await page.evaluate((path) => window.handleOf(path), skill);
  assert.equal(typeof handle, 'string');
  await page.evaluate((path) => {
    window.button(path, 'Accept').click();
    return true;
  }, skill);
  await page.until((path) => !window.row(path), skill);
  assert.deepEqual(await page.evaluate(() => window.received()), [['accept', skill, handle]]);
  assert.deepEqual(page.errors, []);
});
