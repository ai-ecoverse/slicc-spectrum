import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import { launch } from './chrome.mjs';

const chrome = await launch();
const narrow = await launch(['--window-size=430,1000']);
after(async () => {
  await chrome.close();
  await narrow.close();
});

async function open(t, notices, color = 'light', browser = chrome) {
  const page = await browser.page(t);
  await page.goto(`/ui/?${new URLSearchParams({ notices, color, delay: '20' })}`);
  await page.until(() => window.ready && window.app.dock.api.panels.length > 0);
  await page.until(() => !!window.$('slicc-app', 'slicc-dock', 'slicc-chat', 'slicc-notices'));
  await page.evaluate(() => {
    window.notice = (id, selector = '') =>
      window
        .$('slicc-app', 'slicc-dock', 'slicc-chat', 'slicc-notices')
        .shadowRoot.querySelector(`[data-notice=${id}] ${selector}`.trim());
    return true;
  });
  return page;
}

async function shot(page, name) {
  await page.evaluate(() => document.fonts.ready.then(() => true));
  await new Promise((resolve) => setTimeout(resolve, 150));
  await page.screenshot(new URL(`${name}.png`, page.dir));
}

for (const [name, color, browser] of [
  ['wide', 'light', chrome],
  ['wide', 'dark', chrome],
  ['narrow', 'light', narrow],
]) {
  test(`notices sit above the transcript and act, fail and dismiss in ${name} ${color}`, async (t) => {
    const page = await open(t, 'mixed', color, browser);
    await page.until(() => !!window.notice('storage'));
    assert.deepEqual(
      await page.evaluate(() => {
        const chat = window.$('slicc-app', 'slicc-dock', 'slicc-chat');
        const header = chat.shadowRoot.querySelector('header').getBoundingClientRect();
        const log = chat.shadowRoot.querySelector('.log').getBoundingClientRect();
        const box = window.notice('welcome').getBoundingClientRect();
        const storage = window.notice('storage');
        const edge = storage.getBoundingClientRect().right;
        return {
          order: window.notice('storage').getBoundingClientRect().top < box.top,
          between: storage.getBoundingClientRect().top >= header.bottom && box.bottom <= log.top,
          role: storage.getAttribute('role'),
          focus: chat.shadowRoot.activeElement?.tagName === 'SLICC-NOTICES',
          overflow: [...storage.querySelectorAll('swc-button, swc-close-button, p, .title')]
            .filter((node) => node.getBoundingClientRect().right > edge + 0.5)
            .map((node) => node.tagName),
          inside: edge <= chat.getBoundingClientRect().right + 0.5,
          bounded: getComputedStyle(chat.shadowRoot.querySelector('slicc-notices')).overflowY,
        };
      }),
      {
        order: true,
        between: true,
        role: 'status',
        focus: false,
        overflow: [],
        inside: true,
        bounded: 'auto',
      }
    );
    if (name === 'narrow') assert.equal(await page.evaluate(() => window.app.screen), 'phone');
    await shot(page, `notices-${name}-${color}`);

    await page.evaluate(() => window.notice('storage', 'swc-button[data-action=retry]').click());
    await page.until(() =>
      window.notice('storage', '[data-action=retry]')?.hasAttribute('pending')
    );
    await page.until(() => !window.notice('storage'));
    assert.deepEqual(
      await page.evaluate(() => window.model.notices.list().map((notice) => notice.id)),
      ['welcome']
    );
    await page.evaluate(() => window.notice('welcome', 'swc-close-button[data-dismiss]').click());
    await page.until(() => !window.notice('welcome'));
    assert.deepEqual(await page.evaluate(() => window.model.notices.list()), []);
    assert.deepEqual(page.errors, []);
  });
}

test('a failed action shows inline and keeps the notice', async (t) => {
  const page = await open(t, 'fail');
  await page.until(() => !!window.notice('storage'));
  await page.evaluate(() => window.notice('storage', 'swc-button[data-action=retry]').focus());
  await page.evaluate(() => window.notice('storage', 'swc-button[data-action=retry]').click());
  await page.until(() => !!window.notice('storage', '[data-error]'));
  assert.match(
    await page.evaluate(() => window.notice('storage', '[data-error]').textContent),
    /declined again/
  );
  assert.equal(
    await page.evaluate(
      () =>
        window.$('slicc-app', 'slicc-dock', 'slicc-chat', 'slicc-notices').shadowRoot.activeElement
          ?.dataset.action
    ),
    'retry'
  );
  await shot(page, 'notices-failed');
  assert.deepEqual(page.errors, []);
});

for (const color of ['light', 'dark']) {
  test(`a failure line reads in the notice text colour with a tone icon in ${color}`, async (t) => {
    const page = await open(t, 'fail', color);
    await page.until(() => !!window.notice('storage') && !!window.notice('backup'));
    await page.evaluate(() => {
      window.notice('storage', 'swc-button[data-action=retry]').click();
      window.notice('backup', 'swc-button[data-action=download]').click();
      return true;
    });
    await page.until(
      () => !!window.notice('storage', '[data-error]') && !!window.notice('backup', '[data-error]')
    );
    await page.until(
      () =>
        !!window
          .notice('storage', '[data-error] swc-icon-alert-triangle')
          ?.shadowRoot?.querySelector('svg') &&
        !!window
          .notice('backup', '[data-error] swc-icon-alert-triangle')
          ?.shadowRoot?.querySelector('svg')
    );
    const lines = await page.evaluate(() =>
      ['storage', 'backup'].map((id) => {
        const notice = window.notice(id);
        const probe = document.createElement('span');
        probe.style.color = 'var(--swc-negative-content-color-default)';
        notice.append(probe);
        const negative = getComputedStyle(probe).color;
        probe.remove();
        const fill = (icon) => getComputedStyle(icon.shadowRoot.querySelector('svg')).fill;
        const line = notice.querySelector('[data-error]');
        const text = getComputedStyle(line.querySelector('span')).color;
        return {
          id,
          tone: notice.dataset.tone,
          text: text === getComputedStyle(notice.querySelector('p')).color,
          negative: text === negative,
          icon:
            fill(line.querySelector('swc-icon-alert-triangle')) === fill(notice.firstElementChild),
          iconNegative: fill(line.querySelector('swc-icon-alert-triangle')) === negative,
          words: line.textContent.trim().length > 0,
        };
      })
    );
    assert.deepEqual(lines, [
      {
        id: 'storage',
        tone: 'warning',
        text: true,
        negative: false,
        icon: true,
        iconNegative: false,
        words: true,
      },
      {
        id: 'backup',
        tone: 'info',
        text: true,
        negative: false,
        icon: true,
        iconNegative: false,
        words: true,
      },
    ]);
    await shot(page, `notices-failure-tone-${color}`);
    assert.deepEqual(page.errors, []);
  });
}

async function words(page, ids) {
  await page.until((last) => !!window.notice(last), ids.at(-1));
  return page.evaluate(
    (list) =>
      list.flatMap((id) => [
        window.notice(id, '.title').textContent.trim(),
        window.notice(id, 'p').textContent.trim(),
      ]),
    ids
  );
}

test('the storage and welcome notices call the product SLICC', async (t) => {
  assert.deepEqual(await words(await open(t, 'mixed'), ['storage', 'welcome']), [
    'Your files may be cleared',
    'This browser may clear SLICC’s files and chats when the disk runs low on space. Bookmarking this page makes that less likely.',
    'Come back to SLICC in this browser',
    'Your files and chats aren’t in other browsers or on other computers. Clearing this browser’s data deletes them.',
  ]);
});

test('the backup notice calls the product SLICC', async (t) => {
  assert.deepEqual(await words(await open(t, 'fail'), ['backup']), [
    'A backup of your chats is ready',
    'SLICC saved a copy of your files and chats. Download it to keep one outside this browser.',
  ]);
});

test('the starting notice calls the product SLICC', async (t) => {
  assert.equal(
    (await words(await open(t, 'starting'), ['starting']))[0],
    'SLICC is installing its agent'
  );
});
