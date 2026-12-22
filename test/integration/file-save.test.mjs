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

async function begin(page, text) {
  const index = await page.evaluate(
    (path, text) => {
      void window.model.files.write(path, text);
      return window.writes.length - 1;
    },
    path,
    text
  );
  await commit(page, index);
  await page.evaluate(() => window.action('Edit').click());
  await page.until(() => /slicc-file-view > textarea/.test(window.focused()));
  assert.equal((await seen(page)).draft, text.replace(/\r\n?/g, '\n'));
}

async function replace(page, from, to) {
  const wanted = await page.evaluate(
    (from, to) => {
      const area = window.part('textarea');
      const at = area.value.indexOf(from);
      area.focus();
      area.setSelectionRange(at, at + from.length);
      return area.value.replace(from, () => to);
    },
    from,
    to
  );
  if (to) await page.send('Input.insertText', { text: to });
  else await page.press('Backspace');
  await page.until((wanted) => window.part('textarea').value === wanted, wanted);
}

async function save(page) {
  const index = await page.evaluate(() => window.writes.length);
  await page.press('s', 'ctrl');
  await started(page, index + 1);
  return { index, text: await page.evaluate((index) => window.writes[index].text, index) };
}

async function close(page, index) {
  await commit(page, index);
  await page.until(() => !window.part('textarea'));
}

const onDisk = (page) => page.evaluate((path) => window.model.files.read(path), path);

test('a save keeps the line endings of every line that was not changed', async (t) => {
  const page = await open(t);
  const mixed = 'reef\r\nkelp\ntide\rmoor\r\nbuoy\n';
  const cases = [
    ['an edited line', 'reef\r\nkelp\r\ntide\r\n', 'kelp', 'cove', 'reef\r\ncove\r\ntide\r\n'],
    ['text after the last ending', 'reef\r\nkelp\r\n', 'kelp\n', 'kelp\nc', 'reef\r\nkelp\r\nc'],
    ['a line after an unended one', 'reef\r\nkelp', 'kelp', 'kelp\ncove', 'reef\r\nkelp\r\ncove'],
    ['mixed, one edited', mixed, 'moor', 'cove', 'reef\r\nkelp\ntide\rcove\rbuoy\n'],
    ['mixed, the first edited', mixed, 'reef', 'cove', 'cove\r\nkelp\ntide\rmoor\r\nbuoy\n'],
    [
      'mixed, lines added',
      mixed,
      'tide\n',
      'tide\nsand\nsilt\n',
      'reef\r\nkelp\ntide\rsand\rsilt\rmoor\r\nbuoy\n',
    ],
    ['mixed, lines removed', mixed, 'kelp\ntide\n', '', 'reef\r\nmoor\r\nbuoy\n'],
    ['the same line repeated', 'reef\r\nreef\n', 'reef\n', '', 'reef\r\n'],
    [
      'a lone CR before a blank LF line',
      'reef\rkelp\n\ntide',
      'kelp',
      'cove',
      'reef\rcove\r\n\ntide',
    ],
    [
      'a line split in two before a blank LF line',
      'reef\rkelp\n\ntide',
      'kelp',
      'cove\nsand',
      'reef\rcove\rsand\r\n\ntide',
    ],
    ['a line removed before a blank LF line', 'reef\rkelp\n\ntide', 'kelp\n', '', 'reef\r\n\ntide'],
    ['no ending to go by', 'reef', 'reef', 'reef\nkelp\n', 'reef\nkelp\n'],
  ];
  for (const [name, before, from, to, after] of cases) {
    await begin(page, before);
    await replace(page, from, to);
    const { index, text } = await save(page);
    assert.equal(text, after, name);
    await close(page, index);
    assert.equal(await onDisk(page), after, name);
  }
  assert.deepEqual(page.errors, []);
});

test('typing something and taking it back saves the original text exactly', async (t) => {
  const page = await open(t);
  const mixed = 'reef\r\nkelp\ntide\r\rmoor\r\n';
  await begin(page, mixed);
  await replace(page, 'kelp', 'kelp\nsand');
  await replace(page, '\nsand', '');
  const { index, text } = await save(page);
  assert.equal(text, mixed);
  await close(page, index);
  assert.deepEqual(page.errors, []);
});

test('a draft keeps the endings it started from, or those of its last save', async (t) => {
  const page = await open(t);
  await begin(page, 'reef\r\nkelp\r\ntide\r\n');
  await page.evaluate((path) => {
    void window.model.files.write(path, 'reef\nkelp\ntide\n');
  }, path);
  await commit(page, 1);
  await replace(page, 'kelp', 'cove');
  const first = await save(page);
  assert.equal(first.text, 'reef\r\ncove\r\ntide\r\n');
  await replace(page, 'tide\n', 'tide\nmoor\n');
  await commit(page, first.index);
  assert.equal((await seen(page)).draft, 'reef\ncove\ntide\nmoor\n', 'newer typing stays open');

  const second = await save(page);
  assert.equal(second.text, 'reef\r\ncove\r\ntide\r\nmoor\r\n');
  await close(page, second.index);

  await begin(page, 'reef\r\nkelp\ntide\n');
  await replace(page, 'kelp', 'cove');
  const third = await save(page);
  assert.equal(third.text, 'reef\r\ncove\r\ntide\n');
  await replace(page, 'tide', 'moor');
  await commit(page, third.index);
  const fourth = await save(page);
  assert.equal(fourth.text, 'reef\r\ncove\r\nmoor\r\n', 'the last save is the new start');
  await close(page, fourth.index);
  assert.deepEqual(page.errors, []);
});

test('a save that lands after Cancel does not change where the next draft started', async (t) => {
  const page = await open(t);
  await begin(page, 'reef\r\nkelp\ntide\r\n');
  await replace(page, 'kelp', 'cove');
  const late = await save(page);
  await page.press('Escape');
  await page.until(() => !window.part('textarea'));
  await page.evaluate(() => window.action('Edit').click());
  await page.until(() => /slicc-file-view > textarea/.test(window.focused()));
  await commit(page, late.index);
  await replace(page, 'tide', 'moor');
  const next = await save(page);
  assert.equal(next.text, 'reef\r\nkelp\nmoor\n');
  await close(page, next.index);
  assert.deepEqual(page.errors, []);
});
