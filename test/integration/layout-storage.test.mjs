import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import { launch } from './chrome.mjs';

const chrome = await launch();
after(() => chrome.close());

const key = 'slicc-ui.layout.v2.desktop';

function fill() {
  const prefix = 'slicc-test.fill';
  if (window !== window.top || localStorage.getItem(`${prefix}.0`) !== null) return null;
  let size = 1 << 20;
  let count = 0;
  while (size > 0) {
    try {
      localStorage.setItem(`${prefix}.${count}`, 'x'.repeat(size));
      count += 1;
    } catch {
      size = Math.floor(size / 2);
    }
  }
  return count;
}

const filled = () =>
  Object.keys(localStorage).filter((name) => name.startsWith('slicc-test.fill.')).length;

const laidOut = async () => {
  await window.app.updateComplete;
  const { dock } = window.app;
  const box = dock.getBoundingClientRect();
  return (
    box.width > 0 &&
    box.right <= innerWidth &&
    Math.abs(dock.api.width - box.width) < 1 &&
    Math.abs(dock.api.height - box.height) < 1
  );
};

const saved = (key, id, kept = true) =>
  id in (JSON.parse(localStorage.getItem(key) ?? '{}').panels ?? {}) === kept;

const refused = () => {
  try {
    localStorage.setItem('slicc-test.fill.probe', 'x');
    return null;
  } catch (error) {
    return error.name;
  }
};

const rail = (id) => window.app.shadowRoot.querySelector(`.rail [data-surface="${id}"]`).click();

async function desktop(t) {
  const page = await chrome.page(t);
  await page.send('Emulation.setDeviceMetricsOverride', {
    width: 1440,
    height: 900,
    deviceScaleFactor: 1,
    mobile: false,
  });
  t.after(() => page.send('Emulation.clearDeviceMetricsOverride').catch(() => {}));
  return page;
}

async function opened(page) {
  await page.until(() => window.ready === true);
  await page.until(() => window.app.screen === 'desktop' && window.app.dock.api.panels.length > 0);
  await page.until(laidOut);
}

test('a healthy localStorage saves the layout of each change under the screen key', async (t) => {
  const page = await desktop(t);
  await page.goto('/ui/?delay=5');
  await opened(page);
  assert.equal(await page.evaluate(() => window.app.storageKey), key);
  await page.until(saved, key, 'chat:cone-sliccy');
  await page.evaluate(rail, 'files');
  await page.until(saved, key, 'files');
  await page.evaluate(() => window.app.dock.close('agents'));
  await page.until(saved, key, 'agents', false);
  await page.reload();
  await opened(page);
  const panels = await page.evaluate(() => window.app.dock.api.panels.map((panel) => panel.id));
  assert.ok(panels.includes('files'), panels.join());
  assert.ok(!panels.includes('agents'), panels.join());
  assert.deepEqual(page.errors, []);
});

test('the shell lays out on a full localStorage and its panels still open and close', async (t) => {
  const page = await desktop(t);
  await page.init(fill);
  await page.goto('/ui/?delay=5');
  await opened(page);
  const count = await page.evaluate(filled);
  assert.ok(count > 0);
  assert.equal(await page.evaluate(refused), 'QuotaExceededError');
  await page.evaluate(rail, 'terminal');
  await page.until(() => window.screen().includes('$'));
  await page.evaluate(rail, 'files');
  await page.until(() => window.app.dock.has('files'));
  await page.evaluate(() => window.app.dock.close('agents'));
  await page.until(() => !window.app.dock.has('agents'));
  await page.until(laidOut);
  assert.equal(await page.evaluate((key) => localStorage.getItem(key), key), null);
  assert.equal(await page.evaluate(filled), count);
  assert.deepEqual(page.errors, []);
});

test('a layout saved before localStorage filled up stays as it was', async (t) => {
  const page = await desktop(t);
  await page.goto('/ui/?delay=5');
  await opened(page);
  await page.evaluate(rail, 'files');
  await page.until(saved, key, 'files');
  const before = await page.evaluate((key) => localStorage.getItem(key), key);
  const count = await page.evaluate(fill);
  assert.equal(await page.evaluate(refused), 'QuotaExceededError');
  await page.evaluate(rail, 'memory');
  await page.until(() => window.app.dock.has('memory'));
  await page.evaluate(rail, 'terminal');
  await page.until(() => window.screen().includes('$'));
  await page.until(laidOut);
  assert.equal(await page.evaluate((key) => localStorage.getItem(key), key), before);
  assert.deepEqual(page.errors, []);
  await page.reload();
  await opened(page);
  const panels = await page.evaluate(() => window.app.dock.api.panels.map((panel) => panel.id));
  assert.ok(panels.includes('files') && panels.includes('agents'), panels.join());
  assert.ok(!panels.some((id) => id === 'memory' || id.startsWith('terminal')), panels.join());
  assert.equal(await page.evaluate(filled), count);
  assert.deepEqual(page.errors, []);
});

test('a dip opens as a panel and goes back to the chat on a full localStorage', async (t) => {
  const page = await desktop(t);
  await page.goto('/ui/?delay=5');
  await opened(page);
  await page.evaluate(() => {
    window.dip = () =>
      window.app.dock
        .content('chat:cone-sliccy')
        ?.shadowRoot.querySelector('slicc-sprinkle[inline]');
    return true;
  });
  await page.until(
    () => !!window.dip()?.shadowRoot.querySelector('.handle [data-action=detach-sprinkle]')
  );
  const count = await page.evaluate(fill);
  assert.equal(await page.evaluate(refused), 'QuotaExceededError');
  await page.evaluate(() => {
    window.dip().shadowRoot.querySelector('.handle [data-action=detach-sprinkle]').click();
    return true;
  });
  await page.until(() => window.app.dock.has('sprinkle:welcome'));
  await page.until(() => !!window.dip()?.shadowRoot.querySelector('.moved'));
  await page.evaluate(() => window.app.dock.close('sprinkle:welcome'));
  await page.until(
    () =>
      !window.app.dock.has('sprinkle:welcome') &&
      !!window.dip()?.shadowRoot.querySelector('.handle') &&
      !window.dip().shadowRoot.querySelector('.moved')
  );
  assert.equal(await page.evaluate(() => localStorage.getItem('slicc-ui.dips')), null);
  assert.equal(await page.evaluate(filled), count);
  assert.deepEqual(page.errors, []);
});
