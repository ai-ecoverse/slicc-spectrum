import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import { launch } from './chrome.mjs';

const chrome = await launch();
after(() => chrome.close());

const url = '/ui/?delay=5&color=light&guests=on&guest-files=on';

async function sized(t, width, height) {
  const page = await chrome.page(t);
  await page.send('Emulation.setDeviceMetricsOverride', {
    width,
    height,
    deviceScaleFactor: 1,
    mobile: width < 640,
  });
  t.after(() => page.send('Emulation.clearDeviceMetricsOverride').catch(() => {}));
  return page;
}

async function cover(page) {
  const front = await page.tab();
  await front.send('Page.bringToFront');
  await page.until(() => document.visibilityState === 'hidden');
}

async function load(page) {
  await page.goto(url);
  await page.until(() => window.ready === true && window.app.dock.api.panels.length > 0);
}

const frames = () => {
  window.frames = 0;
  const count = () => {
    window.frames += 1;
    requestAnimationFrame(count);
  };
  requestAnimationFrame(count);
};

const fit = () => {
  const { dock, shadowRoot } = window.app;
  const box = (element) => {
    const { left, right, bottom } = element.getBoundingClientRect();
    return [left, right, bottom].map(Math.round);
  };
  const rail = (side) => shadowRoot.querySelector(`.rail.${side}:not(:empty)`);
  const start = rail('left')?.getBoundingClientRect().right ?? 0;
  const end = rail('right')?.getBoundingClientRect().left ?? innerWidth;
  const floor = rail('bottom')?.getBoundingClientRect().top ?? innerHeight;
  const groups = dock.api.groups
    .map((group) => ({ outer: box(group.element), panel: group.activePanel.id }))
    .sort((a, b) => a.outer[0] - b.outer[0]);
  return {
    columns: groups.map(({ outer }) => outer),
    contents: groups.map(({ panel }) => box(dock.content(panel))),
    room: [start, end, floor].map(Math.round),
  };
};

function fits({ columns, contents, room: [start, end, floor] }) {
  const shown = JSON.stringify({ columns, contents, room: [start, end, floor] });
  assert.equal(columns[0][0], start, shown);
  assert.equal(columns.at(-1)[1], end, shown);
  for (const [index, [left, right, bottom]] of columns.entries()) {
    assert.equal(bottom, floor, shown);
    assert.deepEqual(contents[index], [left, right, bottom], shown);
    if (index > 0) assert.equal(left, columns[index - 1][1], shown);
  }
}

for (const [screen, width, height, count] of [
  ['desktop', 1440, 900, 3],
  ['tablet', 860, 640, 2],
  ['phone', 420, 860, 1],
]) {
  test(`a ${screen} page that loads in a background tab has every panel inside its column before it is shown`, async (t) => {
    const page = await sized(t, width, height);
    await page.init(frames);
    await cover(page);
    await load(page);
    assert.equal(await page.evaluate(() => window.app.screen), screen);
    const hidden = await page.evaluate(fit);
    assert.equal(await page.evaluate(() => window.frames), 0);
    assert.equal(hidden.columns.length, count);
    fits(hidden);
    await page.send('Page.bringToFront');
    await page.until(() => window.frames > 5);
    assert.deepEqual(await page.evaluate(fit), hidden);
    assert.deepEqual(page.errors, []);
  });
}

test('a saved layout that is restored in a background tab keeps the widths that were set, each panel inside its column', async (t) => {
  const page = await sized(t, 1440, 900);
  await page.init(frames);
  await load(page);
  await page.evaluate(() => {
    window.app.show('guest-files');
    return true;
  });
  await page.until(() => window.app.dock.api.getPanel('guest-files')?.api.isVisible === true);
  await page.until(() => window.app.dock.api.width === window.app.dock.clientWidth);
  await page.evaluate(() => {
    window.app.dock.api.getPanel('guest-files').group.api.setSize({ width: 460 });
    return true;
  });
  const set = await page.evaluate(fit);
  fits(set);
  assert.equal(set.columns[2][1] - set.columns[2][0], 460);
  await page.until(
    () => localStorage.getItem(window.app.storageKey) === JSON.stringify(window.app.dock.toJSON())
  );
  await cover(page);
  await load(page);
  assert.equal(await page.evaluate(() => window.frames), 0);
  assert.deepEqual(await page.evaluate(fit), set);
  await page.send('Page.bringToFront');
  await page.until(() => window.frames > 5);
  assert.deepEqual(await page.evaluate(fit), set);
  assert.deepEqual(page.errors, []);
});

const painted = () => {
  window.painted = [];
  const channel = new MessageChannel();
  channel.port1.onmessage = () => {
    const dock = window.app?.dock;
    const groups = dock?.api.groups ?? [];
    if (groups.length > 0)
      window.painted.push([
        Math.round(dock.getBoundingClientRect().right),
        Math.round(Math.max(...groups.map((group) => group.element.getBoundingClientRect().right))),
      ]);
  };
  const frame = () => {
    channel.port2.postMessage(null);
    requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
};

test('no frame of a first load shows a panel wider than its column', async (t) => {
  const page = await sized(t, 1440, 900);
  await page.init(painted);
  await load(page);
  await page.until(() => window.painted.length > 5);
  const wide = await page.evaluate(() =>
    window.painted.filter(([dock, panels]) => panels !== dock)
  );
  assert.deepEqual(wide, []);
  assert.deepEqual(page.errors, []);
});
