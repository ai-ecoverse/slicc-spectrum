import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import { launch } from './chrome.mjs';

const chrome = await launch();
after(() => chrome.close());

const path = '/workspace/harbor/src/lib/units.ts';
const held =
  "A program has /workspace/harbor/src/lib/units.ts open, so SLICC can't change it yet. Close that program, then try again.";

async function open(t) {
  const page = await chrome.page(t);
  await page.goto('/ui/?delay=5&color=light');
  await page.until(() => window.ready === true && window.app.dock.api.panels.length > 0);
  await page.evaluate((path) => {
    const { files } = window.model;
    const write = files.write.bind(files);
    window.writes = [];
    files.write = (at, text) =>
      new Promise((resolve, reject) => {
        window.writes.push({
          text,
          commit: () => write(at, text).then(resolve, reject),
          refuse: (message) => reject(new DOMException(message, 'NoModificationAllowedError')),
        });
      });
    window.part = (selector) =>
      window.app.dock.content(`file:${path}`)?.shadowRoot?.querySelector(selector) ?? null;
    window.action = (label) =>
      [
        ...window.app.dock
          .content(`file:${path}`)
          .shadowRoot.querySelectorAll('swc-action-button, swc-button'),
      ].find((node) => node.textContent.trim() === label) ?? null;
    window.line = () => window.part('[role=status][aria-live=polite]');
    window.app.open('file', path);
    return true;
  }, path);
  await page.until((path) => window.code(`file:${path}`).includes('toFahrenheit'), path);
  await page.until(() => window.action('Edit')?.disabled === false);
  return page;
}

async function edit(page, text) {
  await page.evaluate(() => window.action('Edit').click());
  await page.until(() => /slicc-file-view > textarea/.test(window.focused()));
  await retype(page, text);
}

async function retype(page, text) {
  await page.evaluate(() => {
    window.part('textarea').focus();
    window.part('textarea').select();
  });
  await page.send('Input.insertText', { text });
  await page.until((text) => window.part('textarea').value === text, text);
}

async function started(page, count) {
  await page.until((count) => window.writes.length === count, count);
}

const refuse = (page, index, message) =>
  page.evaluate(
    async (index, message) => {
      window.writes[index].refuse(message);
      await new Promise((resolve) => setTimeout(resolve, 100));
    },
    index,
    message
  );

const commit = (page, index) =>
  page.evaluate(async (index) => {
    await window.writes[index].commit();
    await new Promise((resolve) => setTimeout(resolve, 100));
  }, index);

const seen = (page) =>
  page.evaluate(() => ({
    error: window.line()?.textContent.trim() ?? null,
    draft: window.part('textarea')?.value ?? null,
    save: window.action('Save') ? !window.action('Save').disabled : null,
  }));

test('a refused save shows its reason above the draft, keeps the draft, and can be tried again', async (t) => {
  const page = await open(t);
  const text = 'export const knots = 12;\n';
  await edit(page, text);
  assert.equal(
    await page.evaluate(() => {
      window.region = window.line();
      return window.region?.textContent.trim();
    }),
    '',
    'the live region is there before any error'
  );

  await page.evaluate(() => window.action('Save').click());
  await started(page, 1);
  await page.until(() => window.action('Save').disabled);
  await refuse(page, 0, held);
  assert.deepEqual(await seen(page), { error: held, draft: text, save: true });
  assert.deepEqual(
    await page.evaluate(() => {
      const box = (node) => node.getBoundingClientRect();
      const line = box(window.line());
      return {
        same: window.line() === window.region,
        icon: !!window.line().querySelector('swc-icon-alert-diamond'),
        tall: line.height > 0,
        below: line.top >= box(window.part('.bar')).bottom,
        above: line.bottom <= box(window.part('textarea')).top,
        fits: window.line().scrollWidth <= window.line().clientWidth,
      };
    }),
    { same: true, icon: true, tall: true, below: true, above: true, fits: true }
  );

  await page.evaluate(() => window.part('textarea').focus());
  await page.press('s', 'ctrl');
  await started(page, 2);
  await page.until(() => window.line().textContent.trim() === '');
  const long = `A program has /home/${'tide_summary_'.repeat(8)}final.txt open.`;
  await refuse(page, 1, long);
  assert.deepEqual(await seen(page), { error: long, draft: text, save: true });
  assert.ok(
    await page.evaluate(() => window.line().scrollWidth <= window.line().clientWidth),
    'a long file name wraps instead of being cut off'
  );

  await page.evaluate(() => window.action('Save').click());
  await started(page, 3);
  await page.until(() => window.line().textContent.trim() === '');
  await commit(page, 2);
  await page.until((path) => window.code(`file:${path}`).includes('knots = 12'), path);
  assert.deepEqual(await seen(page), { error: '', draft: null, save: null });
  assert.deepEqual(page.errors, []);
});

test('Cancel and Escape clear a save error, and a save refused after them shows nothing', async (t) => {
  const page = await open(t);
  const leave = {
    Cancel: () => page.evaluate(() => window.action('Cancel').click()),
    Escape: () => page.press('Escape'),
  };
  let count = 0;
  for (const [name, away] of Object.entries(leave)) {
    await edit(page, `export const ${name} = 1;\n`);
    await page.press('s', 'ctrl');
    await started(page, ++count);
    await refuse(page, count - 1, held);
    assert.equal((await seen(page)).error, held, name);
    await away();
    await page.until(() => !window.part('textarea'));
    assert.equal((await seen(page)).error, '', name);

    await edit(page, `export const ${name} = 2;\n`);
    await page.press('s', 'ctrl');
    await started(page, ++count);
    await away();
    await page.until(() => !window.part('textarea'));
    await refuse(page, count - 1, held);
    assert.deepEqual(await seen(page), { error: '', draft: null, save: null }, name);

    await edit(page, `export const ${name} = 3;\n`);
    assert.deepEqual(
      await seen(page),
      { error: '', draft: `export const ${name} = 3;\n`, save: true },
      name
    );
    await away();
    await page.until(() => !window.part('textarea'));
  }
  assert.match(await page.evaluate((path) => window.code(`file:${path}`), path), /toFahrenheit/);
  assert.deepEqual(page.errors, []);
});

test('with two saves under way, only the newest one decides what the error line says', async (t) => {
  const page = await open(t);
  await edit(page, 'export const tide = 1;\n');
  await page.press('s', 'ctrl');
  await started(page, 1);
  await retype(page, 'export const tide = 2;\n');
  await page.press('s', 'ctrl');
  await started(page, 2);
  await refuse(page, 0, 'The first save was refused.');
  assert.deepEqual(await seen(page), {
    error: '',
    draft: 'export const tide = 2;\n',
    save: false,
  });
  await refuse(page, 1, held);
  assert.deepEqual(await seen(page), {
    error: held,
    draft: 'export const tide = 2;\n',
    save: true,
  });

  await page.press('s', 'ctrl');
  await started(page, 3);
  await retype(page, 'export const tide = 4;\n');
  await page.press('s', 'ctrl');
  await started(page, 4);
  await commit(page, 3);
  await page.until((path) => window.code(`file:${path}`).includes('tide = 4'), path);
  await refuse(page, 2, held);
  assert.deepEqual(await seen(page), { error: '', draft: null, save: null });

  await edit(page, 'export const tide = 5;\n');
  await page.press('s', 'ctrl');
  await started(page, 5);
  await page.press('s', 'ctrl');
  await started(page, 6);
  await commit(page, 4);
  await page.until((path) => window.code(`file:${path}`).includes('tide = 5'), path);
  await refuse(page, 5, held);
  assert.deepEqual(await seen(page), { error: '', draft: null, save: null });

  await edit(page, 'export const tide = 6;\n');
  await page.press('s', 'ctrl');
  await started(page, 7);
  await retype(page, 'export const tide = 7;\n');
  await page.press('s', 'ctrl');
  await started(page, 8);
  await refuse(page, 7, held);
  await commit(page, 6);
  assert.deepEqual(
    await seen(page),
    { error: held, draft: 'export const tide = 7;\n', save: true },
    'the newest text is still not saved'
  );
  assert.deepEqual(page.errors, []);
});
