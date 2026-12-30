import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import { press } from './approvals-page.mjs';
import { launch } from './chrome.mjs';

const chrome = await launch();
after(() => chrome.close());

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const unchecked = 'No check finds every secret, so look through the folder yourself first.';

async function start(t, query = {}, { width = 1280, height = 800 } = {}) {
  const page = await chrome.page(t);
  await page.send('Emulation.setDeviceMetricsOverride', {
    width,
    height,
    deviceScaleFactor: 1,
    mobile: false,
  });
  await page.goto(
    `/ui/?${new URLSearchParams({ delay: '1', color: 'light', guests: 'on', 'guest-files': 'share', ...query })}`
  );
  await page.until(() => window.ready === true && window.app.dock.api.panels.length > 0);
  await page.evaluate(() => {
    window.tidy = (text) =>
      text
        .replace(/[\u2068\u2069]/g, '')
        .replace(/\s+/g, ' ')
        .trim();
    window.root = {
      net: () => window.$('slicc-app', 'slicc-dock').content('network')?.shadowRoot,
      list: () => window.$('slicc-app', 'slicc-dock', 'slicc-guest-files')?.shadowRoot,
      file: () => window.deep('slicc-guest-file')?.shadowRoot,
      share: () => window.$('slicc-app', 'slicc-guest-share')?.shadowRoot,
      invite: () => window.$('slicc-app', 'slicc-guest-invite')?.shadowRoot,
      ask: () => window.$('slicc-app', 'slicc-confirm')?.shadowRoot,
    };
    window.at = (where, selector) => window.root[where]()?.querySelector(selector) ?? null;
    window.all = (where, selector) => [...(window.root[where]()?.querySelectorAll(selector) ?? [])];
    window.said = (where, selector) => {
      const node = window.at(where, selector);
      return node ? window.tidy(node.textContent) : null;
    };
    window.asked = () => {
      const dialog = window.at('ask', 'dialog[open]');
      return dialog
        ? ['#title', '#body', '[data-cancel]', '[data-action]'].map((part) =>
            window.tidy(dialog.querySelector(part).textContent)
          )
        : null;
    };
    window.calls = (...methods) =>
      window.model.guestFolders.calls
        .filter((call) => methods.includes(call.method))
        .map(({ method, args }) => [method, ...args]);
    window.preview = (extra = {}) => ({
      path: '/work/a',
      files: 3,
      bytes: 2048,
      ignored: 0,
      left: [],
      handle: 'p1',
      ...extra,
    });
    window.secret = (path, extra = {}) => ({ path, why: 'secret', found: 'key', ...extra });
    window.folder = (extra = {}) => ({
      id: 'f1',
      seat: { id: 'seat-mara', label: 'Mara', agentId: 'cone-sliccy', ended: null },
      path: '/work/docs',
      into: '/work/docs',
      state: 'ready',
      changes: [],
      ...extra,
    });
    window.change = (path, extra = {}) => ({
      path,
      status: 'modified',
      size: 12,
      version: 'v1',
      look: null,
      ...extra,
    });
    window.use = (answers = {}, folders = [], without = []) => {
      const listeners = new Set();
      const port = {
        calls: [],
        folders,
        answers,
        on: (_type, listener) => {
          listeners.add(listener);
          return () => listeners.delete(listener);
        },
        set: (next) => {
          port.folders = next;
          for (const listener of listeners) listener(next);
          return true;
        },
        list: () => port.folders,
        agrees: true,
        shares() {
          if (this.agrees === 'throws') throw new Error('Not now.');
          return this.agrees === 'promise' ? Promise.resolve(true) : this.agrees;
        },
        say: (agrees) => {
          port.agrees = agrees;
          return port.set(port.folders);
        },
      };
      if (without.includes('shares')) delete port.shares;
      const defaults = {
        offered: () => ['/work/a', '/work/b'],
        preview: (_agent, path) => window.preview({ path }),
        look: () => ({ version: 'v1', before: 'a\n', after: 'b\n', handle: 'h' }),
        accept: () => ({ failed: [] }),
        discard: () => ({ failed: [] }),
      };
      for (const method of [
        'offered',
        'preview',
        'add',
        'takeBack',
        'update',
        'look',
        'accept',
        'discard',
      ])
        if (!without.includes(method))
          port[method] = async (...args) => {
            port.calls.push({ method, args });
            return (port.answers[method] ?? defaults[method])?.(...args);
          };
      window.model = { ...window.model, guestFolders: port };
      window.app.model = window.model;
      return true;
    };
    window.later = () => {
      const { promise, resolve, reject } = Promise.withResolvers();
      return { promise, resolve, reject };
    };
    return true;
  });
  return page;
}

const click = (page, where, selector) =>
  page.until(
    (where, selector) => {
      const node = window.at(where, selector);
      if (!node || node.hasAttribute('disabled')) return false;
      node.click();
      return true;
    },
    where,
    selector
  );

const shown = (page, where, selector) =>
  page.until((where, selector) => !!window.at(where, selector), where, selector);

const gone = (page, where) => page.until((where) => !window.root[where](), where);

const text = (page, where, selector) =>
  page.evaluate((where, selector) => window.said(where, selector), where, selector);

const texts = (page, where, selector) =>
  page.evaluate(
    (where, selector) => window.all(where, selector).map((node) => window.tidy(node.textContent)),
    where,
    selector
  );

const calls = (page, ...methods) => page.evaluate((methods) => window.calls(...methods), methods);

async function network(page) {
  await page.evaluate(() => {
    window.app.show('network');
    return true;
  });
  await shown(page, 'net', '[data-seat=seat-mara]');
}

async function fromRow(page) {
  await network(page);
  await click(page, 'net', '[data-seat=seat-mara] [data-action=share-folder]');
  await shown(page, 'share', 'dialog[open] [data-step=choose]');
}

async function pick(page, where, path) {
  await click(page, where, `.pick[data-path="${path}"]`);
}

async function send(page, where) {
  await shown(page, where, '[data-action=share-send]:not([disabled])');
  await wait(600);
  await press(page, (where) => window.at(where, '[data-action=share-send]'), where);
}

async function fromInvite(page, name = 'Ines') {
  await network(page);
  await click(page, 'net', '[data-action=invite-guest]');
  await shown(page, 'invite', 'dialog[open]');
  await page.evaluate(() => {
    window.at('invite', '#guest-name').focus();
    return true;
  });
  await page.insert(name);
}

async function add(page, path) {
  await click(page, 'invite', '[data-action=choose-folder]');
  await pick(page, 'invite', path);
  await send(page, 'invite');
  await page.until(
    (path) =>
      window
        .all('invite', '[data-folders] li')
        .some((row) => window.tidy(row.textContent).startsWith(path)),
    path.slice(path.lastIndexOf('/') + 1)
  );
}

const onScreen = (page, selector) =>
  page.evaluate((selector) => {
    const box = window.at('share', selector).getBoundingClientRect();
    const hit = window.root
      .share()
      .elementFromPoint(box.left + box.width / 2, box.top + box.height / 2);
    return !!hit?.closest(selector);
  }, selector);

const turn = (page, where, path) =>
  click(page, where, `[data-secret="${path}"] [data-action=copy-secret]`);

const switches = (page, where) =>
  page.evaluate(
    (where) => window.all(where, '[data-action=copy-secret]').map((node) => node.checked),
    where
  );

async function confirmed(page) {
  await page.until(() => !!window.asked());
  await click(page, 'ask', '[data-action]');
  await gone(page, 'ask');
}

const parts = ['offered', 'preview', 'add', 'takeBack', 'update'];

const revoking = 'Their link stops working at once. To let them back in, invite them again.';

const allows = [
  ...parts.map((method) => [`${method} is missing`, { without: [method] }]),
  ['shares is missing', { without: ['shares'] }],
  ['shares() is false', { agrees: false }],
  ['shares() is 1', { agrees: 1 }],
  ['shares() is a promise', { agrees: 'promise' }],
  ['shares() throws', { agrees: 'throws' }],
  ['shares isn’t a function', { shares: true }],
];

for (const [name, { without = [], agrees = true, shares }] of allows) {
  const left = !parts.slice(0, 4).includes(without[0]);
  test(`nothing about sharing shows while ${name}${left ? ', but a copy that exists can be taken back' : ''}`, async (t) => {
    const page = await start(t);
    await page.evaluate(
      (without, agrees, shares) => {
        const changes = [window.change('a.md', { handle: 'h' })];
        window.use(
          {},
          [window.folder({ changes }), window.folder({ id: 'f2', state: 'copying' })],
          without
        );
        const port = window.model.guestFolders;
        if (shares) port.shares = shares;
        port.say(agrees);
        window.app.show('guest-files');
        return true;
      },
      without,
      agrees,
      shares ?? null
    );
    await shown(page, 'list', '[data-folder=f2]');
    assert.deepEqual(await texts(page, 'list', '.copy swc-button'), left ? ['Take back'] : []);
    await network(page);
    assert.equal(
      await page.evaluate(() => window.all('net', '[data-action=share-folder]').length),
      0
    );
    await click(page, 'net', '[data-seat=seat-mara] [data-action=revoke-guest]');
    await page.until(() => !!window.asked());
    assert.equal(
      (await page.evaluate(() => window.asked()))[1],
      left
        ? `${revoking} Changes in their copies of folders that you haven’t accepted are kept for 7 days.`
        : revoking
    );
    await click(page, 'ask', '[data-cancel]');
    await gone(page, 'ask');
    await fromInvite(page);
    assert.equal(await page.evaluate(() => !!window.at('invite', '[data-folders]')), false);
    await click(page, 'invite', '[data-action=create-guest-link]');
    await shown(page, 'invite', '[data-guest-invite=link]');
    assert.equal(await page.evaluate(() => !!window.at('invite', '[data-shared]')), false);
    assert.deepEqual(await calls(page, ...parts), []);
    if (left) {
      await page.evaluate(() => {
        window.app.show('guest-files');
        return true;
      });
      await click(page, 'list', '[data-folder=f1] [data-action=take-back]');
      await confirmed(page);
      await page.until(() => window.calls('takeBack').length === 1);
      assert.deepEqual(await calls(page, ...parts), [['takeBack', 'f1']]);
    }
    assert.deepEqual(page.errors, []);
  });
}

test('with all five and a yes from shares(), sharing, taking back and updating show', async (t) => {
  const page = await start(t);
  await page.evaluate(() => {
    window.use({}, [window.folder(), window.folder({ id: 'f2', state: 'copying' })]);
    window.app.show('guest-files');
    return true;
  });
  await page.until(() => window.all('list', '.copy swc-button').length === 3);
  assert.deepEqual(await texts(page, 'list', '.copy swc-button'), [
    'Update the copy',
    'Take back',
    'Cancel',
  ]);
  await network(page);
  assert.equal(
    await page.evaluate(() => window.all('net', '[data-action=share-folder]').length),
    2
  );
  await fromInvite(page);
  assert.equal(
    await text(page, 'invite', '[data-folders] sp-help-text'),
    'Optional. Your guest gets a copy of each folder you add.'
  );
  assert.deepEqual(page.errors, []);
});

test('what is offered follows shares() while the page is open', async (t) => {
  const page = await start(t);
  await page.evaluate(() => {
    window.use({}, [window.folder(), window.folder({ id: 'f2', state: 'copying' })]);
    window.app.show('guest-files');
    return true;
  });
  const say = (agrees) => page.evaluate((agrees) => window.model.guestFolders.say(agrees), agrees);
  const count = (where, selector, amount) =>
    page.until(
      (where, selector, amount) => window.all(where, selector).length === amount,
      where,
      selector,
      amount
    );
  await count('list', '.copy swc-button', 3);
  await say(false);
  await count('list', '.copy swc-button', 1);
  assert.deepEqual(await texts(page, 'list', '.copy swc-button'), ['Take back']);
  await say(true);
  await count('list', '.copy swc-button', 3);

  await network(page);
  const row = '[data-action=share-folder]';
  await count('net', row, 2);
  await say(false);
  await count('net', row, 0);
  await say(true);
  await count('net', row, 2);

  await fromRow(page);
  await pick(page, 'share', '/work/a');
  await shown(page, 'share', '[data-count]');
  await say(false);
  await gone(page, 'share');
  assert.deepEqual(await calls(page, 'add', 'update', 'takeBack'), []);
  assert.deepEqual(page.errors, []);
});

test('a share that was already sent is waited for when shares() changes', async (t) => {
  const page = await start(t);
  await page.evaluate(() => {
    window.adding = window.later();
    return window.use({ add: () => window.adding.promise });
  });
  await fromRow(page);
  await pick(page, 'share', '/work/a');
  await send(page, 'share');
  await shown(page, 'share', '[data-action=share-send][pending]');
  await page.evaluate(() => window.model.guestFolders.say(false));
  await wait(100);
  assert.equal(
    await page.evaluate(() => !!window.at('share', '[data-action=share-send][pending]')),
    true
  );
  await page.evaluate(() => {
    window.adding.reject(new Error('The disk is full.'));
    return true;
  });
  await shown(page, 'share', '[data-error=send]');
  assert.equal(await text(page, 'share', '[data-error=send]'), 'The disk is full.');
  assert.equal((await calls(page, 'add')).length, 1);
  await click(page, 'share', '[data-action=share-again]');
  await gone(page, 'share');
  assert.deepEqual(page.errors, []);
});

test('the invite follows shares() too, and says which folders weren’t shared', async (t) => {
  const page = await start(t);
  await page.evaluate(() => window.use());
  await fromInvite(page);
  await add(page, '/work/a');
  await click(page, 'invite', '[data-action=choose-folder]');
  await shown(page, 'invite', '.pick');
  const say = (agrees) => page.evaluate((agrees) => window.model.guestFolders.say(agrees), agrees);
  await say(false);
  await shown(page, 'invite', '#guest-name');
  assert.equal(await page.evaluate(() => !!window.at('invite', '[data-folders]')), false);
  assert.equal(await page.evaluate(() => window.at('invite', '#guest-name').value), 'Ines');
  await say(true);
  await shown(page, 'invite', '[data-folders="1"]');
  await say(false);
  await page.until(() => !window.at('invite', '[data-folders]'));
  await click(page, 'invite', '[data-action=create-guest-link]');
  await shown(page, 'invite', '[data-state=failed]');
  assert.equal(
    await text(page, 'invite', '[data-shared] li'),
    'a3 files (2 KB) Folders can’t be shared from this page right now.'
  );
  assert.match(
    await page.evaluate(() => window.at('invite', '[data-copy=guest-url]').value),
    /^https:/
  );
  assert.deepEqual(await calls(page, 'add'), []);
  await say(true);
  await click(page, 'invite', '[data-action=share-folder-again]');
  await send(page, 'invite');
  await shown(page, 'invite', '[data-state=started]');
  assert.equal((await calls(page, 'add')).length, 1);
  assert.deepEqual(page.errors, []);
});

test('a page that may only watch doesn’t offer to share, take back or update', async (t) => {
  const page = await start(t, { 'guest-files': 'copies', readonly: 'version' });
  await page.evaluate(() => {
    window.app.show('guest-files');
    return true;
  });
  await shown(page, 'list', '[data-folder=copy-harbor]');
  assert.deepEqual(await texts(page, 'list', '.copy swc-button'), []);
  await network(page);
  assert.equal(await page.evaluate(() => !!window.at('net', '[data-action=share-folder]')), false);
  await fromInvite(page);
  assert.equal(await page.evaluate(() => !!window.at('invite', '[data-folders]')), false);
  assert.deepEqual(page.errors, []);
});

test('the list leaves out folders the guest has, and those inside or around one, by whole names', async (t) => {
  const page = await start(t);
  await page.evaluate(() =>
    window.use(
      {
        offered: () => [
          '/work/docs',
          '/work/docs/plans',
          '/work',
          '/work/docs-old',
          '/work/kept',
          '/work/other',
          '/work/ole',
          7,
          '',
          '/work/other',
        ],
      },
      [
        window.folder(),
        window.folder({ id: 'f2', path: '/work/kept', state: 'kept' }),
        window.folder({ id: 'f3', path: null }),
        window.folder({ id: 'f4', path: '/work/ole', seat: { id: 'seat-ole', label: 'Ole' } }),
      ]
    )
  );
  await fromRow(page);
  assert.equal(await text(page, 'share', '#title'), 'Share a folder with Seat 1 (Mara)');
  await shown(page, 'share', '.pick');
  const paths = () => window.all('share', '.pick').map((row) => row.dataset.path);
  assert.deepEqual(await page.evaluate(paths), [
    '/work/docs-old',
    '/work/kept',
    '/work/other',
    '/work/ole',
  ]);
  assert.deepEqual(await calls(page, 'offered'), [['offered', 'cone-sliccy']]);
  await page.evaluate(() => window.model.guestFolders.set([window.folder({ path: '/work' })]));
  await shown(page, 'share', '[data-none]');
  assert.equal(await text(page, 'share', '[data-none]'), 'There are no other folders to share.');
  await click(page, 'share', '[data-action=share-back]');
  await gone(page, 'share');
  await page.evaluate(() => window.use({ offered: () => [] }));
  await fromRow(page);
  await shown(page, 'share', '[data-none]');
  assert.equal(await text(page, 'share', '[data-none]'), 'There are no folders to share.');
  assert.deepEqual(page.errors, []);
});

test('the preview says what is copied, what stays out and why, with secrets first', async (t) => {
  const page = await start(t);
  await page.evaluate(() =>
    window.use({
      preview: () =>
        window.preview({
          files: 1240,
          bytes: 5 * 1024 * 1024,
          ignored: 38,
          more: 1,
          left: [
            { path: 'latest', why: 'link' },
            window.secret('.env', { found: 'name', handle: 's1' }),
            { path: 'big.bin', why: 'large' },
            window.secret('run.sh', { handle: 's2' }),
            { path: 'a.sock', why: 'special' },
            window.secret('notes.md', { found: 'vault', handle: 's3' }),
            { path: '.cache', why: 'hidden' },
            { path: 'vendor/tides', why: 'repository' },
            window.secret('new.txt', { found: 'moon', handle: 's4' }),
            { path: 'closed.md', why: 'unreadable' },
            window.secret('.ssh', { found: undefined }),
            { path: 'odd', why: 'weather', handle: 's5' },
            { path: 'odder', why: 'weather' },
          ],
        }),
    })
  );
  await fromRow(page);
  await pick(page, 'share', '/work/a');
  await shown(page, 'share', '[data-count]');
  assert.equal(await text(page, 'share', '#title'), 'Share a copy of a');
  assert.equal(await text(page, 'share', '[data-folder-path]'), '/work/a');
  assert.equal(await text(page, 'share', '[data-count]'), '1,240 files (5.0 MB) are copied.');
  assert.deepEqual(
    await page.evaluate(() =>
      window
        .all('share', '[data-why]')
        .map((group) => [
          group.dataset.why,
          window.tidy(group.querySelector('h4, summary').textContent),
          [...group.querySelectorAll('li')].map((row) => window.tidy(row.textContent)),
        ])
    ),
    [
      [
        'secret',
        'Files and folders that may hold secrets (5)',
        [
          '.env Its name is one that files with secrets often have. Copy it anyway: .env',
          'run.sh Something in it looks like a key or a password. Copy it anyway: run.sh',
          'notes.md It has a secret from your vault in it. Copy it anyway: notes.md',
          'new.txt It may hold a secret. Copy it anyway: new.txt',
          '.ssh It may hold a secret. It’s never copied.',
        ].map((line) => line.replace(/^(\S+) /, '$1')),
      ],
      ['link', 'Links that lead out of the folder (1)', ['latest']],
      ['large', 'Files that are too large (1)', ['big.bin']],
      ['special', 'Files that aren’t ordinary files (1)', ['a.sock']],
      ['repository', 'Other repositories in the folder (1)', ['vendor/tides']],
      ['unreadable', 'Files that couldn’t be read (1)', ['closed.md']],
      ['hidden', 'Hidden files and folders (1)', ['.cache']],
      ['other', 'Other files (2)', ['odd', 'odder']],
    ]
  );
  assert.equal(await text(page, 'share', '[data-more]'), '1 more file stays out.');
  assert.equal(
    await text(page, 'share', '[data-ignored]'),
    '38 files and folders stay out because git ignores them or they hold installed packages.'
  );
  assert.equal(await text(page, 'share', '[data-fact=unchecked]'), unchecked);
  assert.equal(await onScreen(page, '[data-fact=unchecked]'), true, 'on screen without scrolling');
  assert.equal(await text(page, 'share', '[data-fact=stops]'), null, 'only when updating');
  assert.deepEqual(page.errors, []);
});

test('a folder that leads somewhere else shows both, and a linked one says the real files change', async (t) => {
  const page = await start(t);
  await fromRow(page);
  await pick(page, 'share', '/workspace/ferry-notes');
  await shown(page, 'share', '[data-count]');
  assert.equal(
    await text(page, 'share', '[data-folder-path]'),
    'You picked /workspace/ferry-notes. It leads to /workspace/archive/ferry-notes, so that folder is copied.'
  );
  assert.equal(await text(page, 'share', '[data-fact=linked]'), null);
  await click(page, 'share', '[data-action=share-back]');
  await pick(page, 'share', '/mnt/pier');
  await shown(page, 'share', '[data-count]');
  assert.equal(
    await text(page, 'share', '[data-fact=linked]'),
    'This folder is linked from outside SLICC. If you accept changes later, the real files there change.'
  );
  assert.deepEqual(page.errors, []);
});

for (const [name, answer, line] of [
  ['refused', { refused: 'Pick a smaller one.', left: [] }, 'Pick a smaller one.'],
  ['malformed', { files: 'many' }, 'This folder can’t be checked here.'],
  ['without its list', { left: 'none' }, 'This folder can’t be checked here.'],
  ['with a nameless entry', { left: [{ why: 'link' }] }, 'This folder can’t be checked here.'],
]) {
  test(`a preview that is ${name} shows only that, and can’t be shared`, async (t) => {
    const page = await start(t);
    await page.evaluate((answer) => window.use({ preview: () => window.preview(answer) }), answer);
    await fromRow(page);
    await pick(page, 'share', '/work/a');
    await shown(page, 'share', '[data-error=share]');
    assert.equal(await text(page, 'share', '[data-error=share]'), line);
    assert.deepEqual(
      await page.evaluate(() =>
        ['[data-count]', '[data-left]', '[data-fact]', '[data-action=share-send]'].map(
          (part) => !!window.at('share', part)
        )
      ),
      [false, false, false, false]
    );
    await page.evaluate(() => {
      window.model.guestFolders.answers.preview = () => window.preview();
      return true;
    });
    await click(page, 'share', '[data-action=share-again]');
    await shown(page, 'share', '[data-count="3"]');
    assert.deepEqual(page.errors, []);
  });
}

test('with nothing to copy it says so, and secrets alone wait until one is turned on', async (t) => {
  const page = await start(t);
  await fromRow(page);
  await pick(page, 'share', '/workspace/empty-dock');
  await shown(page, 'share', '[data-count]');
  assert.equal(
    await text(page, 'share', '[data-count]'),
    'There is nothing to copy in this folder.'
  );
  assert.equal(await page.evaluate(() => !!window.at('share', '[data-action=share-send]')), false);
  await click(page, 'share', '[data-action=share-back]');
  await pick(page, 'share', '/workspace/moorings');
  await shown(page, 'share', '[data-count]');
  assert.equal(
    await text(page, 'share', '[data-count]'),
    'There are only files here that may hold secrets. Turn one on to copy it.'
  );
  assert.equal(
    await page.evaluate(() => !!window.at('share', '[data-action=share-send][disabled]')),
    true
  );
  await turn(page, 'share', 'moorings.key');
  await confirmed(page);
  await shown(page, 'share', '[data-action=share-send]:not([disabled])');
  assert.deepEqual(page.errors, []);
});

test('an answer that comes late never shows for another folder', async (t) => {
  const page = await start(t);
  await page.evaluate(() => {
    window.waiting = {};
    return window.use({
      preview: (_agent, path) => {
        window.waiting[path] = window.later();
        return window.waiting[path].promise;
      },
    });
  });
  await fromRow(page);
  await pick(page, 'share', '/work/a');
  await shown(page, 'share', '[data-wait]');
  assert.equal(
    await text(page, 'share', '[data-wait]'),
    'Checking what’s in the folder. This can take a while.'
  );
  await click(page, 'share', '[data-action=share-back]');
  await pick(page, 'share', '/work/b');
  await page.until(() => !!window.waiting['/work/b']);
  await page.evaluate(() => {
    window.waiting['/work/a'].resolve(window.preview({ files: 99, handle: 'late' }));
    return true;
  });
  await wait(100);
  assert.equal(await text(page, 'share', '[data-count]'), null);
  assert.equal(await text(page, 'share', '#title'), 'Share a copy of b');
  await page.evaluate(() => {
    window.waiting['/work/b'].resolve(window.preview({ path: '/work/b', files: 2, handle: 'b' }));
    return true;
  });
  await shown(page, 'share', '[data-count="2"]');
  await send(page, 'share');
  await gone(page, 'share');
  assert.deepEqual(await calls(page, 'add'), [['add', 'seat-mara', { preview: 'b', secrets: [] }]]);
  assert.deepEqual(page.errors, []);
});

test('one yes turns on exactly one secret, and only what is on is sent', async (t) => {
  const page = await start(t);
  await page.evaluate(() =>
    window.use({
      preview: () =>
        window.preview({
          left: [
            window.secret('.env', { handle: 's1' }),
            window.secret('b.pem', { handle: 's2' }),
            window.secret('c.key', { handle: 's3' }),
            window.secret('twice', { handle: 'same' }),
            window.secret('again', { handle: 'same' }),
            window.secret('.ssh', { handle: 9 }),
          ],
        }),
    })
  );
  await fromRow(page);
  await pick(page, 'share', '/work/a');
  await shown(page, 'share', '[data-count]');
  assert.deepEqual(await switches(page, 'share'), [false, false, false]);

  await turn(page, 'share', '.env');
  await page.until(() => !!window.asked());
  assert.deepEqual(await page.evaluate(() => window.asked()), [
    'Copy .env too?',
    'Seat 1 (Mara) can read /work/a/.env and take it along. What’s in it can also reach the model’s provider.',
    'Leave it out',
    'Copy it too',
  ]);
  assert.deepEqual(await switches(page, 'share'), [false, false, false], 'not before a yes');
  await click(page, 'ask', '[data-cancel]');
  await gone(page, 'ask');
  assert.deepEqual(await switches(page, 'share'), [false, false, false]);
  assert.equal(await text(page, 'share', '[data-secrets-on]'), '');

  await turn(page, 'share', 'b.pem');
  await confirmed(page);
  await shown(page, 'share', '[data-secrets-on="1"]');
  assert.deepEqual(await switches(page, 'share'), [false, true, false]);
  assert.equal(
    await text(page, 'share', '[data-secrets-on]'),
    'You turned on 1 secret. It’s copied too.'
  );
  await turn(page, 'share', 'c.key');
  await confirmed(page);
  await shown(page, 'share', '[data-secrets-on="2"]');
  assert.equal(
    await text(page, 'share', '[data-secrets-on]'),
    'You turned on 2 secrets. They’re copied too.'
  );
  await turn(page, 'share', 'b.pem');
  await shown(page, 'share', '[data-secrets-on="1"]');
  assert.equal(await page.evaluate(() => window.asked()), null, 'turning it off asks nothing');
  assert.deepEqual(await switches(page, 'share'), [false, false, true]);
  await send(page, 'share');
  await gone(page, 'share');
  assert.deepEqual(await calls(page, 'add'), [
    ['add', 'seat-mara', { preview: 'p1', secrets: ['s3'] }],
  ]);
  assert.deepEqual(page.errors, []);
});

test('choosing a folder again turns every secret off', async (t) => {
  const page = await start(t);
  await fromRow(page);
  await pick(page, 'share', '/workspace/harbor');
  await shown(page, 'share', '[data-count]');
  await turn(page, 'share', '.env.local');
  await confirmed(page);
  await shown(page, 'share', '[data-secrets-on="1"]');
  await click(page, 'share', '[data-action=share-back]');
  await pick(page, 'share', '/workspace/harbor');
  await shown(page, 'share', '[data-count]');
  assert.deepEqual(await switches(page, 'share'), [false, false, false]);
  assert.equal(await page.evaluate(() => !!window.at('share', '[data-secrets-on="0"]')), true);
  assert.deepEqual(page.errors, []);
});

test('a click right after the preview comes doesn’t share yet', async (t) => {
  const page = await start(t);
  await page.evaluate(() => window.use());
  await fromRow(page);
  await pick(page, 'share', '/work/a');
  await page.until(() => {
    const button = window.at('share', '[data-action=share-send]:not([disabled])');
    button?.click();
    return !!button;
  });
  await wait(100);
  assert.deepEqual(await calls(page, 'add'), []);
  await send(page, 'share');
  await gone(page, 'share');
  assert.equal((await calls(page, 'add')).length, 1);
  assert.deepEqual(page.errors, []);
});

test('a refused share says why, loads a new preview and turns the secrets off', async (t) => {
  const page = await start(t);
  await page.evaluate(() => {
    let count = 0;
    return window.use({
      preview: () => {
        count += 1;
        return window.preview({
          handle: `p${count}`,
          left: [window.secret('.env', { handle: `s${count}` })],
        });
      },
      add: (_seat, { preview }) => {
        if (preview === 'p1') throw new Error('Too long ago.');
      },
    });
  });
  await fromRow(page);
  await pick(page, 'share', '/work/a');
  await shown(page, 'share', '[data-count]');
  await turn(page, 'share', '.env');
  await confirmed(page);
  await send(page, 'share');
  await shown(page, 'share', '[data-error=send]');
  await shown(page, 'share', '[data-count]');
  assert.equal(
    await text(page, 'share', '[data-error=send]'),
    'Too long ago. The secrets you turned on are off again.'
  );
  assert.deepEqual(await switches(page, 'share'), [false]);
  await send(page, 'share');
  await gone(page, 'share');
  assert.deepEqual(await calls(page, 'preview', 'add'), [
    ['preview', 'cone-sliccy', '/work/a'],
    ['add', 'seat-mara', { preview: 'p1', secrets: ['s1'] }],
    ['preview', 'cone-sliccy', '/work/a'],
    ['add', 'seat-mara', { preview: 'p2', secrets: [] }],
  ]);
  assert.deepEqual(page.errors, []);
});

test('with the vault locked it offers to unlock it, and asks again once it is', async (t) => {
  const page = await start(t, { vault: 'locked' });
  await page.evaluate(() => {
    window.model.approvals = undefined;
    const locked = () => window.model.vault.status().locked;
    return window.use({
      offered: () => {
        if (locked()) throw new Error('Unlock the vault first.');
        return ['/work/a'];
      },
      preview: () =>
        locked()
          ? window.preview({ handle: undefined, refused: 'It locked again.', locked: true })
          : window.preview(),
    });
  });
  const unlock = () =>
    page.evaluate(() => {
      void window.model.vault.answer({ kind: 'unlock' });
      return true;
    });
  await fromRow(page);
  await shown(page, 'share', 'slicc-vault-button');
  assert.equal(await text(page, 'share', '[data-error=share]'), 'Unlock the vault first.');
  assert.equal(await page.evaluate(() => !!window.at('share', '[data-action=share-again]')), false);
  await unlock();
  await shown(page, 'share', '.pick');
  await page.evaluate(() => window.model.vault.lock());
  await page.until(() => window.model.vault.status().locked);
  await pick(page, 'share', '/work/a');
  await shown(page, 'share', 'slicc-vault-button');
  assert.equal(await text(page, 'share', '[data-error=share]'), 'It locked again.');
  await unlock();
  await shown(page, 'share', '[data-count="3"]');
  assert.deepEqual(await calls(page, 'offered', 'preview'), [
    ['offered', 'cone-sliccy'],
    ['offered', 'cone-sliccy'],
    ['preview', 'cone-sliccy', '/work/a'],
    ['preview', 'cone-sliccy', '/work/a'],
  ]);
  assert.deepEqual(page.errors, []);
});

test('names are marked, and paths and handles go back exactly as they came', async (t) => {
  const page = await start(t);
  const path = '/work/ a\u00a0b\u202e"q"\u200b ';
  const inner = 'd\u202e/e\u200bf.env';
  await page.evaluate(
    (path, inner) =>
      window.use({
        offered: () => [path],
        preview: () =>
          window.preview({
            path,
            handle: ' p\u200b1 ',
            left: [window.secret(inner, { handle: ' s\u202e1 ' })],
          }),
      }),
    path,
    inner
  );
  await fromRow(page);
  await shown(page, 'share', '.pick');
  assert.equal(
    await text(page, 'share', '.pick'),
    'aU+00A0bU+202E"q"U+200B /work/ aU+00A0bU+202E"q"U+200B'
  );
  await page.evaluate(() => {
    window.at('share', '.pick').click();
    return true;
  });
  await shown(page, 'share', '[data-count]');
  assert.equal(await text(page, 'share', '#title'), 'Share a copy of aU+00A0bU+202E"q"U+200B');
  await page.evaluate(() => {
    window.at('share', '[data-action=copy-secret]').click();
    return true;
  });
  await page.until(() => !!window.asked());
  assert.deepEqual((await page.evaluate(() => window.asked())).slice(0, 2), [
    'Copy eU+200Bf.env too?',
    'Seat 1 (Mara) can read /work/ aU+00A0bU+202E"q"U+200B /dU+202E/eU+200Bf.env and take it along. What’s in it can also reach the model’s provider.',
  ]);
  await confirmed(page);
  await send(page, 'share');
  await gone(page, 'share');
  assert.deepEqual(await calls(page, 'preview', 'add'), [
    ['preview', 'cone-sliccy', path],
    ['add', 'seat-mara', { preview: ' p\u200b1 ', secrets: [' s\u202e1 '] }],
  ]);
  assert.deepEqual(page.errors, []);
});

test('Create link makes the link first and then adds one folder after the other', async (t) => {
  const page = await start(t);
  await page.evaluate(() => {
    window.adding = [];
    window.use({
      offered: () => ['/work/a', '/work/a/inner', '/work', '/work/b', '/work/ab'],
      preview: (_agent, path) =>
        window.preview({
          path,
          handle: `p:${path}`,
          left: [window.secret('.env', { handle: `s:${path}` })],
        }),
      add: () => {
        const next = window.later();
        window.adding.push(next);
        return next.promise;
      },
    });
    const { guests, guestFolders } = window.model;
    const mint = guests.mint.bind(guests);
    guests.mint = async (...args) => {
      guestFolders.calls.push({ method: 'mint', args: [args[0]] });
      const made = await mint(...args);
      window.seat = made.seat.id;
      return made;
    };
    return true;
  });
  await fromInvite(page);
  await add(page, '/work/a');
  await click(page, 'invite', '[data-action=choose-folder]');
  await shown(page, 'invite', '.pick');
  assert.deepEqual(
    await page.evaluate(() => window.all('invite', '.pick').map((row) => row.dataset.path)),
    ['/work/b', '/work/ab']
  );
  await pick(page, 'invite', '/work/b');
  await shown(page, 'invite', '[data-count]');
  await turn(page, 'invite', '.env');
  await page.until(() => !!window.asked());
  assert.match((await page.evaluate(() => window.asked()))[1], /^Ines can read \/work\/b\/\.env /);
  await confirmed(page);
  await send(page, 'invite');
  await shown(page, 'invite', '[data-folders="2"]');
  assert.deepEqual(await texts(page, 'invite', '[data-folders] li .two'), [
    'a3 files (2 KB)',
    'b3 files (2 KB) and 1 secret',
  ]);
  assert.equal(await page.evaluate(() => window.at('invite', '#guest-name').value), 'Ines');
  assert.deepEqual(await calls(page, 'mint', 'add'), []);

  await click(page, 'invite', '[data-action=create-guest-link]');
  await page.until(() => window.adding.length === 1);
  const states = () => window.all('invite', '[data-shared] li').map((row) => row.dataset.state);
  assert.match(
    await page.evaluate(() => window.at('invite', '[data-copy=guest-url]').value),
    /^https:/
  );
  assert.deepEqual(await page.evaluate(states), ['sending', 'waiting']);
  assert.equal(
    await page.evaluate(() => !!window.at('invite', '[data-action=done-guest][disabled]')),
    true
  );
  await wait(100);
  assert.equal(await page.evaluate(() => window.adding.length), 1, 'one at a time');
  await page.evaluate(() => {
    window.adding[0].resolve();
    return true;
  });
  await page.until(() => window.adding.length === 2);
  assert.deepEqual(await page.evaluate(states), ['started', 'sending']);
  await page.evaluate(() => {
    window.adding[1].resolve();
    return true;
  });
  await shown(page, 'invite', '[data-action=done-guest]:not([disabled])');
  assert.deepEqual(await texts(page, 'invite', '[data-shared] li [role=status]'), [
    'Copying started',
    'Copying started',
  ]);
  const seat = await page.evaluate(() => window.seat);
  assert.deepEqual(await calls(page, 'mint', 'add'), [
    ['mint', 'cone-sliccy'],
    ['add', seat, { preview: 'p:/work/a', secrets: [] }],
    ['add', seat, { preview: 'p:/work/b', secrets: ['s:/work/b'] }],
  ]);
  assert.deepEqual(page.errors, []);
});

test('a folder that fails leaves the link in place and can be tried again on its own', async (t) => {
  const page = await start(t);
  await page.evaluate(() => {
    let count = 0;
    window.use({
      preview: (_agent, path) => {
        count += 1;
        return window.preview({
          path,
          handle: `p${count}`,
          left: [window.secret('.env', { handle: `s${count}` })],
        });
      },
      add: (_seat, { preview }) => {
        if (preview === 'p1') throw new Error('Too long ago.');
      },
    });
    return true;
  });
  await fromInvite(page);
  await click(page, 'invite', '[data-action=choose-folder]');
  await pick(page, 'invite', '/work/a');
  await shown(page, 'invite', '[data-count]');
  await turn(page, 'invite', '.env');
  await confirmed(page);
  await send(page, 'invite');
  await add(page, '/work/b');
  await click(page, 'invite', '[data-action=create-guest-link]');
  await shown(page, 'invite', '[data-state=failed]');
  await shown(page, 'invite', '[data-state=started]');
  const url = await page.evaluate(() => window.at('invite', '[data-copy=guest-url]').value);
  assert.match(url, /^https:/);
  assert.deepEqual(
    await page.evaluate(() =>
      window
        .all('invite', '[data-shared] li')
        .map((row) => [row.dataset.path, row.dataset.state, window.tidy(row.textContent)])
    ),
    [
      ['/work/a', 'failed', 'a3 files (2 KB) and 1 secret Try again Too long ago.'],
      ['/work/b', 'started', 'b3 files (2 KB) Copying started'],
    ]
  );

  await click(page, 'invite', '[data-action=share-folder-again]');
  await shown(page, 'invite', '[data-count]');
  assert.deepEqual(await switches(page, 'invite'), [false]);
  await click(page, 'invite', '[data-action=share-back]');
  await shown(page, 'invite', '[data-copy=guest-url]');
  assert.equal(await page.evaluate(() => window.at('invite', '[data-copy=guest-url]').value), url);
  await click(page, 'invite', '[data-action=share-folder-again]');
  await send(page, 'invite');
  await page.until(() => window.all('invite', '[data-state=started]').length === 2);
  assert.equal(await page.evaluate(() => window.at('invite', '[data-copy=guest-url]').value), url);
  assert.deepEqual(
    (await calls(page, 'add')).map(([, , folder]) => folder),
    [
      { preview: 'p1', secrets: ['s1'] },
      { preview: 'p2', secrets: [] },
      { preview: 'p4', secrets: [] },
    ]
  );
  assert.equal(
    await text(page, 'invite', '[data-shared] li .two'),
    'a3 files (2 KB)',
    'counts what was sent in the end'
  );
  assert.deepEqual(page.errors, []);
});

const silent = 'SLICC didn’t answer. Try again.';

const minuteTakes = (page, ms) =>
  page.evaluate((ms) => {
    const real = window.setTimeout.bind(window);
    window.setTimeout = (run, after, ...args) => real(run, after === 60_000 ? ms : after, ...args);
    return true;
  }, ms);

const answer = (page, index, how = 'resolve', value) =>
  page.evaluate(
    (index, how, value) => {
      window.adding[index][how](how === 'reject' ? new Error(value) : value);
      return true;
    },
    index,
    how,
    value ?? null
  );

const rows = (page) =>
  page.evaluate(() =>
    window
      .all('invite', '[data-shared] li')
      .map((row) => [
        row.dataset.path,
        row.dataset.state,
        window.said('invite', `[data-shared] li[data-path="${row.dataset.path}"] [data-error]`),
      ])
  );

const holdAdds = (page) =>
  page.evaluate(() => {
    window.adding = [];
    let count = 0;
    return window.use({
      preview: (_agent, path) => {
        count += 1;
        return window.preview({ path, handle: `p${count}` });
      },
      ...Object.fromEntries(
        ['add', 'update'].map((method) => [
          method,
          () => {
            const next = window.later();
            window.adding.push(next);
            return next.promise;
          },
        ])
      ),
    });
  });

test('a folder that gets no answer for a minute counts as failed, and the invite can be closed', async (t) => {
  const page = await start(t);
  await holdAdds(page);
  await fromInvite(page);
  await add(page, '/work/a');
  await add(page, '/work/b');
  await minuteTakes(page, 700);
  await click(page, 'invite', '[data-action=create-guest-link]');
  await shown(page, 'invite', '[data-state=sending]');
  await page.press('Escape');
  assert.deepEqual(await rows(page), [
    ['/work/a', 'sending', null],
    ['/work/b', 'waiting', null],
  ]);
  await shown(page, 'invite', '[data-action=done-guest]:not([disabled])');
  assert.deepEqual(await rows(page), [
    ['/work/a', 'failed', silent],
    ['/work/b', 'failed', silent],
  ]);
  assert.equal((await calls(page, 'add')).length, 1, 'the next one isn’t sent meanwhile');

  await answer(page, 0);
  await shown(page, 'invite', '[data-state=started]');
  assert.deepEqual(await rows(page), [
    ['/work/a', 'started', null],
    ['/work/b', 'failed', silent],
  ]);
  await click(page, 'invite', '[data-action=share-folder-again]');
  await send(page, 'invite');
  await page.until(() => window.adding.length === 2);
  await answer(page, 1);
  await page.until(() => window.all('invite', '[data-state=started]').length === 2);
  await page.press('Escape');
  await gone(page, 'invite');
  assert.deepEqual(page.errors, []);
});

test('a late refusal says why, and a late answer ends the steps that would send the folder again', async (t) => {
  const page = await start(t);
  await holdAdds(page);
  await fromInvite(page);
  await add(page, '/work/a');
  await minuteTakes(page, 300);
  await click(page, 'invite', '[data-action=create-guest-link]');
  await shown(page, 'invite', '[data-state=failed]');
  await answer(page, 0, 'reject', 'The disk is full.');
  await page.until(
    () => window.said('invite', '[data-shared] [data-error]') === 'The disk is full.'
  );

  await click(page, 'invite', '[data-action=share-folder-again]');
  await send(page, 'invite');
  await shown(page, 'invite', '[data-error=send]');
  assert.equal(await text(page, 'invite', '[data-error=send]'), silent);
  await shown(page, 'invite', '[data-count]');
  await answer(page, 1);
  await shown(page, 'invite', '[data-state=started]');
  assert.deepEqual(
    (await calls(page, 'add')).map(([, , { preview }]) => preview),
    ['p1', 'p2']
  );

  assert.deepEqual(page.errors, []);
});

test('a second try that is refused because the first one worked after all isn’t an error', async (t) => {
  const page = await start(t);
  await holdAdds(page);
  await fromInvite(page);
  await add(page, '/work/a');
  await minuteTakes(page, 2000);
  await click(page, 'invite', '[data-action=create-guest-link]');
  await shown(page, 'invite', '[data-state=failed]');
  await click(page, 'invite', '[data-action=share-folder-again]');
  await send(page, 'invite');
  await page.until(() => window.adding.length === 2);
  await answer(page, 0);
  await answer(page, 1, 'reject', 'The guest already has this folder.');
  await shown(page, 'invite', '[data-state=started]');
  assert.deepEqual(await rows(page), [['/work/a', 'started', null]]);
  assert.deepEqual(page.errors, []);
});

const fromPanel = async (page) => {
  await page.evaluate(() => {
    window.model.guestFolders.set([window.folder({ path: '/work/a', into: '/work/a' })]);
    window.app.show('guest-files');
    return true;
  });
  await click(page, 'list', '[data-action=update-copy]');
};

const pickFromRow = async (page) => {
  await fromRow(page);
  await pick(page, 'share', '/work/a');
};

for (const [name, method, begin] of [
  ['sharing from the guest’s row', 'add', pickFromRow],
  ['updating a copy', 'update', fromPanel],
]) {
  test(`${name} waits a minute for an answer, and a late one still counts`, async (t) => {
    const page = await start(t);
    await holdAdds(page);
    await begin(page);
    await shown(page, 'share', '[data-count]');
    await minuteTakes(page, 700);
    await send(page, 'share');
    await shown(page, 'share', '[data-action=share-send][pending]');
    await page.press('Escape');
    assert.equal(await page.evaluate(() => !!window.at('share', '[pending]')), true);
    await shown(page, 'share', '[data-error=send]');
    assert.equal(await text(page, 'share', '[data-error=send]'), silent);
    assert.equal(
      await page.evaluate(() =>
        window.at('share', '[data-action=share-back]').hasAttribute('disabled')
      ),
      false
    );
    await answer(page, 0, 'reject', 'The disk is full.');
    await page.until(() => window.said('share', '[data-error=send]') === 'The disk is full.');

    await send(page, 'share');
    await page.until(() => window.said('share', '[data-error=send]') === null);
    await shown(page, 'share', '[data-error=send]');
    await answer(page, 1);
    await gone(page, 'share');
    assert.deepEqual(
      (await calls(page, method)).map(([, , { preview }]) => preview),
      ['p1', 'p2']
    );
    if (method === 'add') await shown(page, 'list', '.bar');
    assert.deepEqual(page.errors, []);
  });

  test(`${name} can be left after a minute, and isn’t an error if the first try worked after all`, async (t) => {
    const page = await start(t);
    await holdAdds(page);
    await begin(page);
    await minuteTakes(page, 2000);
    await send(page, 'share');
    await shown(page, 'share', '[data-error=send]');
    await send(page, 'share');
    await page.until(() => window.adding.length === 2);
    await answer(page, 0);
    await answer(page, 1, 'reject', 'That was done already.');
    await gone(page, 'share');

    await minuteTakes(page, 300);
    await begin(page);
    await send(page, 'share');
    await shown(page, 'share', '[data-error=send]');
    await page.press('Escape');
    await gone(page, 'share');
    await answer(page, 2);
    await wait(100);
    assert.equal(await page.evaluate(() => !!window.root.share()), false);
    assert.deepEqual(page.errors, []);
  });
}

test('a late answer about one folder doesn’t close the preview of another', async (t) => {
  const page = await start(t);
  await holdAdds(page);
  await pickFromRow(page);
  await minuteTakes(page, 300);
  await send(page, 'share');
  await shown(page, 'share', '[data-error=send]');
  await click(page, 'share', '[data-action=share-back]');
  await pick(page, 'share', '/work/b');
  await shown(page, 'share', '[data-count]');
  await answer(page, 0);
  await wait(100);
  assert.equal(await text(page, 'share', '#title'), 'Share a copy of b');
  assert.deepEqual(page.errors, []);
});

for (const [name, sent] of [
  ['are open again', false],
  ['send the folder once more', true],
]) {
  test(`an earlier second try that works after all also ends the steps when they ${name}`, async (t) => {
    const page = await start(t);
    await holdAdds(page);
    await fromInvite(page);
    await add(page, '/work/a');
    await minuteTakes(page, 900);
    await click(page, 'invite', '[data-action=create-guest-link]');
    await shown(page, 'invite', '[data-state=failed]');
    await click(page, 'invite', '[data-action=share-folder-again]');
    await send(page, 'invite');
    await shown(page, 'invite', '[data-error=send]');
    await click(page, 'invite', '[data-action=share-back]');
    await click(page, 'invite', '[data-action=share-folder-again]');
    await shown(page, 'invite', '[data-count]');
    if (sent) {
      await send(page, 'invite');
      await page.until(() => window.adding.length === 3);
    }
    await answer(page, 1);
    if (sent) await answer(page, 2, 'reject', 'The guest already has this folder.');
    await page.within(5000, () => !!window.at('invite', '[data-state=started]'));
    assert.deepEqual(await rows(page), [['/work/a', 'started', null]]);
    assert.equal((await calls(page, 'add')).length, sent ? 3 : 2);
    assert.deepEqual(page.errors, []);
  });
}

test('a preview has no limit: it can be left while it is checked, and shows whenever it comes', async (t) => {
  const page = await start(t);
  await page.evaluate(() => {
    window.checks = [];
    return window.use({
      preview: () => {
        const next = window.later();
        window.checks.push(next);
        return next.promise;
      },
    });
  });
  await minuteTakes(page, 50);
  await pickFromRow(page);
  await shown(page, 'share', '[data-wait]');
  const waiting = async () => {
    await wait(300);
    assert.equal(
      await text(page, 'share', '[data-wait]'),
      'Checking what’s in the folder. This can take a while.'
    );
    assert.equal(await page.evaluate(() => !!window.at('share', '[data-error]')), false);
  };
  await waiting();
  await click(page, 'share', '[data-action=share-back]');
  await pick(page, 'share', '/work/b');
  await shown(page, 'share', '[data-wait]');
  await waiting();
  await page.evaluate(() => {
    window.checks[1].resolve({ path: '/work/b', refused: 'It took too long. Pick a smaller one.' });
    return true;
  });
  await shown(page, 'share', '[data-error=share]');
  assert.equal(
    await text(page, 'share', '[data-error=share]'),
    'It took too long. Pick a smaller one.'
  );
  await click(page, 'share', '[data-action=share-again]');
  await shown(page, 'share', '[data-wait]');
  await waiting();
  await page.evaluate(() => {
    window.checks[2].resolve(window.preview({ path: '/work/b', files: 2 }));
    return true;
  });
  await shown(page, 'share', '[data-count="2"]');
  await click(page, 'share', '[data-action=share-back]');
  await pick(page, 'share', '/work/a');
  await shown(page, 'share', '[data-wait]');
  await page.press('Escape');
  await gone(page, 'share');
  assert.deepEqual(page.errors, []);
});

const holdMints = (page) =>
  page.evaluate(() => {
    window.minting = [];
    window.model.guests.mint = (agentId, { label }) => {
      const next = window.later();
      window.minting.push({
        ...next,
        made: {
          url: `https://www.example.com/guest/${window.minting.length}`,
          seat: { id: `late-${window.minting.length}`, label, agentId },
        },
      });
      return next.promise;
    };
    window.mint = (index) => {
      window.minting[index].resolve(window.minting[index].made);
      return true;
    };
    return true;
  });

const linkShown = (page) =>
  page.evaluate(() => window.at('invite', '[data-copy=guest-url]')?.value ?? null);

test('a link that isn’t made within a minute can be tried again, and still shows if it comes late', async (t) => {
  const page = await start(t);
  await page.evaluate(() => window.use());
  await holdMints(page);
  await fromInvite(page);
  await add(page, '/work/a');
  await minuteTakes(page, 300);
  await click(page, 'invite', '[data-action=create-guest-link]');
  await shown(page, 'invite', '[data-error=guest]');
  assert.equal(await text(page, 'invite', '[data-error=guest]'), silent);
  assert.equal(
    await page.evaluate(
      () =>
        window.all('invite', '[slot=button][disabled], [slot=button][pending]').length +
        window.all('invite', '#guest-name[field-status=readonly]').length
    ),
    0
  );
  await click(page, 'invite', '[data-action=choose-folder]');
  await shown(page, 'invite', '.pick');
  await page.evaluate(() => window.mint(0));
  await shown(page, 'invite', '[data-guest-invite=link]');
  await shown(page, 'invite', '[data-shared]');
  assert.equal(await linkShown(page), 'https://www.example.com/guest/0');
  assert.deepEqual(await rows(page), [['/work/a', 'failed', silent]]);
  assert.deepEqual(await calls(page, 'add'), [], 'nothing is shared without another look');
  await click(page, 'invite', '[data-action=share-folder-again]');
  await send(page, 'invite');
  await shown(page, 'invite', '[data-state=started]');
  assert.equal((await calls(page, 'add'))[0][1], 'late-0');
  assert.deepEqual(page.errors, []);
});

test('a late link waits for the newer one, and never replaces a link that is shown', async (t) => {
  const page = await start(t);
  await holdMints(page);
  await fromInvite(page);
  await minuteTakes(page, 600);
  await click(page, 'invite', '[data-action=create-guest-link]');
  await shown(page, 'invite', '[data-error=guest]');
  await click(page, 'invite', '[data-action=create-guest-link]');
  await page.until(() => window.minting.length === 2);
  await page.evaluate(() => window.mint(0));
  await wait(100);
  assert.equal(await linkShown(page), null);
  await page.evaluate(() => window.mint(1));
  await shown(page, 'invite', '[data-guest-invite=link]');
  await wait(100);
  assert.equal(await linkShown(page), 'https://www.example.com/guest/1');
  await click(page, 'invite', '[data-action=done-guest]');
  await gone(page, 'invite');
  assert.deepEqual(page.errors, []);
});

test('a late link shows when the newer one fails, without folders of another cone', async (t) => {
  const page = await start(t);
  await page.evaluate(() => window.use());
  await holdMints(page);
  await fromInvite(page);
  await minuteTakes(page, 600);
  await click(page, 'invite', '[data-action=create-guest-link]');
  await shown(page, 'invite', '[data-error=guest]');
  await page.evaluate(() => {
    const picker = window.at('invite', '#guest-cone');
    picker.value = 'cone-harbor';
    picker.dispatchEvent(new Event('change', { bubbles: true }));
    return true;
  });
  await add(page, '/work/b');
  await click(page, 'invite', '[data-action=create-guest-link]');
  await page.until(() => window.minting.length === 2);
  await page.evaluate(() => {
    window.mint(0);
    window.minting[1].reject(new Error('The hub is gone.'));
    return true;
  });
  await shown(page, 'invite', '[data-guest-invite=link]');
  assert.equal(await linkShown(page), 'https://www.example.com/guest/0');
  assert.deepEqual(await rows(page), []);
  assert.deepEqual(page.errors, []);
});

test('after a minute without a link the invite can be closed, and a late link opens nothing', async (t) => {
  const page = await start(t);
  await holdMints(page);
  await fromInvite(page);
  await minuteTakes(page, 300);
  await click(page, 'invite', '[data-action=create-guest-link]');
  await shown(page, 'invite', '[data-error=guest]');
  await page.press('Escape');
  await gone(page, 'invite');
  await page.evaluate(() => window.mint(0));
  await wait(100);
  assert.equal(await page.evaluate(() => !!window.root.invite()), false);
  assert.deepEqual(page.errors, []);
});

test('another cone drops the chosen folders and says so', async (t) => {
  const page = await start(t);
  await page.evaluate(() => window.use());
  await fromInvite(page);
  const cone = (id) =>
    page.evaluate((id) => {
      const picker = window.at('invite', '#guest-cone');
      picker.value = id;
      picker.dispatchEvent(new Event('change', { bubbles: true }));
      return true;
    }, id);
  await cone('cone-harbor');
  await page.until(() => window.$('slicc-app', 'slicc-guest-invite').cone === 'cone-harbor');
  assert.equal(await text(page, 'invite', '[data-dropped]'), null);
  await cone('cone-sliccy');
  await add(page, '/work/a');
  await cone('cone-harbor');
  await shown(page, 'invite', '[data-dropped]');
  assert.equal(
    await text(page, 'invite', '[data-dropped]'),
    'The folders you chose were removed because they belong to sliccy.'
  );
  assert.equal(await page.evaluate(() => !!window.at('invite', '[data-folders="0"]')), true);
  await add(page, '/work/b');
  assert.equal(await text(page, 'invite', '[data-dropped]'), null);
  await click(page, 'invite', '[data-action=drop-folder]');
  await shown(page, 'invite', '[data-folders="0"]');
  assert.deepEqual(await calls(page, 'offered', 'preview'), [
    ['offered', 'cone-sliccy'],
    ['preview', 'cone-sliccy', '/work/a'],
    ['offered', 'cone-harbor'],
    ['preview', 'cone-harbor', '/work/b'],
  ]);
  await click(page, 'invite', '[data-action=create-guest-link]');
  await shown(page, 'invite', '[data-guest-invite=link]');
  assert.deepEqual(await calls(page, 'add'), []);
  assert.deepEqual(page.errors, []);
});

test('Escape in a folder’s steps goes back to the invite, with everything still filled in', async (t) => {
  const page = await start(t);
  await fromInvite(page);
  await click(page, 'invite', '[data-action=choose-folder]');
  await pick(page, 'invite', '/workspace/harbor-site');
  await shown(page, 'invite', '[data-count]');
  await page.press('Escape');
  await shown(page, 'invite', '[data-step=choose]');
  await page.press('Escape');
  await shown(page, 'invite', '[data-folders="0"]');
  assert.equal(await page.evaluate(() => window.at('invite', '#guest-name').value), 'Ines');
  await page.press('Escape');
  await gone(page, 'invite');
  assert.deepEqual(page.errors, []);
});

test('a copy without changes shows with its note, and doesn’t count on the panel’s button', async (t) => {
  const page = await start(t, { 'guest-files': 'shared' });
  await page.evaluate(() => {
    window.app.show('guest-files');
    return true;
  });
  await shown(page, 'list', '[data-folder=copy-harbor]');
  assert.deepEqual(
    await page.evaluate(() => [
      window.said('list', '.summary'),
      window.said('list', '[data-line]'),
      window.said('list', '[data-note]'),
      window.app.shadowRoot
        .querySelector('.rail [data-surface=guest-files]')
        .getAttribute('accessible-label'),
    ]),
    [
      '0 files waiting',
      'No changes are waiting.',
      'These files changed while the folder was copied, so they stayed out: src/lib/cache.ts, src/lib/units.ts.',
      'Guest files, shown',
    ]
  );
  assert.deepEqual(page.errors, []);
});

test('a folder being copied says how far it is, and Cancel takes it back without asking', async (t) => {
  const page = await start(t);
  await page.evaluate(() => {
    window.taking = window.later();
    window.use({ takeBack: () => window.taking.promise }, [
      window.folder({
        state: 'copying',
        progress: { done: 1, total: 4 },
        note: 'It waits for the \u202evault.',
      }),
    ]);
    window.app.show('guest-files');
    return true;
  });
  await shown(page, 'list', '[data-action=cancel-copy]');
  assert.deepEqual(await texts(page, 'list', '.line'), [
    'Copying the folder: 25%.',
    'It waits for the U+202Evault.',
  ]);
  await click(page, 'list', '[data-action=cancel-copy]');
  await shown(page, 'list', '[data-action=cancel-copy][pending]');
  assert.equal(await page.evaluate(() => window.asked()), null);
  assert.deepEqual(await calls(page, 'takeBack'), [['takeBack', 'f1']]);
  await page.evaluate(() => {
    window.taking.reject(new Error('That didn’t work.'));
    return true;
  });
  await shown(page, 'list', '[data-error=group]');
  assert.equal(await text(page, 'list', '[data-error=group]'), 'That didn’t work.');
  await shown(page, 'list', '[data-action=cancel-copy]:not([pending])');
  assert.deepEqual(page.errors, []);
});

test('a folder being copied can be cancelled only when copies can be updated too', async (t) => {
  const page = await start(t);
  const seen = [];
  for (const without of [['update'], []]) {
    await page.evaluate((without) => {
      window.use(
        {},
        [
          window.folder({ state: 'copying', progress: { done: 1, total: 4 } }),
          window.folder({ id: 'f2', state: 'failed' }),
          window.folder({ id: without.length ? 'f3' : 'f4' }),
        ],
        without
      );
      window.app.show('guest-files');
      return true;
    }, without);
    await shown(page, 'list', `[data-folder=${without.length ? 'f3' : 'f4'}]`);
    seen.push([
      await text(page, 'list', '[data-folder=f1] [data-line]'),
      await texts(page, 'list', '[data-folder=f1] swc-button'),
      await texts(page, 'list', '[data-folder=f2] swc-button'),
    ]);
  }
  assert.deepEqual(seen, [
    ['Copying the folder: 25%.', [], ['Take back']],
    ['Copying the folder: 25%.', ['Cancel'], ['Take back']],
  ]);
  assert.deepEqual(page.errors, []);
});

test('while a copy is updated nothing can be cancelled, taken back, accepted or discarded', async (t) => {
  const page = await start(t);
  await page.evaluate(() => {
    window.use({}, [
      window.folder({
        state: 'updating',
        progress: { done: 1, total: 2 },
        note: 'Almost there.',
        changes: [
          window.change('a.md', { handle: 'h' }),
          window.change('run.sh', { look: 'runs' }),
          window.change('mine.md', { blocked: 'not-copied' }),
          window.change('old.md', { status: 'deleted', handle: 'h' }),
        ],
      }),
    ]);
    window.app.show('guest-files');
    return true;
  });
  await shown(page, 'list', 'li[data-path="a.md"]');
  assert.deepEqual(await texts(page, 'list', '.line'), [
    'Updating the copy: 50%. Until it’s done, files can be opened but not accepted.',
    'Almost there.',
  ]);
  assert.deepEqual(
    await page.evaluate(() =>
      window.all('list', '[data-action]').map((button) => button.dataset.action)
    ),
    ['open-guest-file', 'open-guest-file', 'open-guest-file', 'open-guest-file']
  );
  assert.equal(await text(page, 'list', '.summary'), '4 files waiting');
  assert.equal(
    await text(page, 'list', '[data-blocked=not-copied] [data-why]'),
    'You have a file with this name that wasn’t copied, so this one can’t be accepted.'
  );
  await click(page, 'list', 'li[data-path="a.md"] .open');
  await shown(page, 'file', '[data-fact=place]');
  assert.deepEqual(await page.evaluate(() => window.all('file', '.foot [data-action]').length), 0);
  assert.equal(
    await text(page, 'file', '[data-refusal]'),
    'The copy is being updated. Until it’s done you can read this file, but not accept or discard it.'
  );
  assert.deepEqual(page.errors, []);
});

test('an opened file stays open while its copy is updated, and loads again afterwards', async (t) => {
  const page = await start(t);
  await page.evaluate(() => {
    const changes = [window.change('run.sh', { look: 'runs' })];
    window.going = (state, listed = true) =>
      window.model.guestFolders.set([window.folder({ state, changes: listed ? changes : [] })]);
    window.use({}, [window.folder({ changes })]);
    window.app.show('guest-files');
    return true;
  });
  await click(page, 'list', 'li[data-path="run.sh"] .open');
  await shown(page, 'file', '[data-action=accept]:not([disabled])');
  await wait(600);

  await page.evaluate(() => window.going('updating'));
  await shown(page, 'file', '[data-refusal]');
  assert.equal(await page.evaluate(() => !!window.at('file', '[data-fact=place]')), true);
  assert.equal(await page.evaluate(() => !!window.at('file', '[data-action=accept]')), false);
  assert.equal((await calls(page, 'look')).length, 1);

  await page.evaluate(() => window.going('updating', false));
  await shown(page, 'file', '[data-going]');
  assert.equal(
    await text(page, 'file', '[data-going]'),
    'The copy is being updated. If this file is still waiting afterwards, it shows here again.'
  );
  await page.evaluate(() => window.going('copying', false));
  await page.until(() => window.said('file', '[data-going]')?.startsWith('The folder'));
  assert.equal(
    await text(page, 'file', '[data-going]'),
    'The folder is being copied. If this file is still waiting afterwards, it shows here again.'
  );
  await page.evaluate(() => window.going('ready'));
  await shown(page, 'file', '[data-action=accept]:not([disabled])');
  assert.equal((await calls(page, 'look')).length, 2);

  await page.evaluate(() => window.going('updating'));
  await shown(page, 'file', '[data-refusal]');
  await page.evaluate(() => window.going('ready'));
  await shown(page, 'file', '[data-action=accept]:not([disabled])');
  assert.equal((await calls(page, 'look')).length, 3, 'also when nothing about it changed');
  await page.evaluate(() => window.going('ready', false));
  await shown(page, 'file', '[data-gone]');
  assert.deepEqual(page.errors, []);
});

test('Take back asks first, stays pending until it is done, and then says so', async (t) => {
  const page = await start(t, { 'guest-files': 'copies', delay: '10' });
  await page.evaluate(() => {
    window.app.show('guest-files');
    return true;
  });
  await click(page, 'list', '[data-action=take-back]');
  await page.until(() => !!window.asked());
  assert.deepEqual(await page.evaluate(() => window.asked()), [
    'Take back the copy of harbor?',
    'The programs that Mara is running stop, and the copy goes away. Changes you haven’t accepted are kept for 7 days.',
    'Cancel',
    'Take back',
  ]);
  await click(page, 'ask', '[data-cancel]');
  await gone(page, 'ask');
  assert.equal(await page.evaluate(() => !!window.at('list', '[pending]')), false);
  await click(page, 'list', '[data-action=take-back]');
  await confirmed(page);
  await shown(page, 'list', '[data-action=take-back][pending]');
  await shown(page, 'list', '[data-folder=copy-harbor][data-state=kept]');
  assert.match(
    await text(page, 'list', '[data-folder=copy-harbor] [data-line]'),
    /^You took this copy back\. The changes you haven’t accepted are kept until \d{1,2} [A-Z][a-z]+\.$/
  );
  assert.deepEqual(await texts(page, 'list', '[data-folder=copy-harbor] .copy swc-button'), []);
  assert.equal(
    await page.evaluate(
      () => !!window.at('list', '[data-folder=copy-harbor] [data-action=accept-all]')
    ),
    true
  );
  assert.deepEqual(page.errors, []);
});

test('taking back a copy that failed says that programs may stop, and takes it back', async (t) => {
  const page = await start(t);
  await page.evaluate(() => {
    window.use({ takeBack: () => window.model.guestFolders.set([]) }, [
      window.folder({ state: 'failed', note: 'The disk is full.' }),
    ]);
    window.app.show('guest-files');
    return true;
  });
  await click(page, 'list', '[data-action=take-back]');
  await page.until(() => !!window.asked());
  assert.deepEqual((await page.evaluate(() => window.asked())).slice(0, 2), [
    'Take back the copy of docs?',
    'The programs that Mara is running may stop, and the copy goes away. Changes you haven’t accepted are kept for 7 days.',
  ]);
  await confirmed(page);
  await shown(page, 'list', '[data-empty]');
  assert.deepEqual(await calls(page, 'takeBack'), [['takeBack', 'f1']]);
  assert.deepEqual(page.errors, []);
});

test('changes a guest made before a copy was cancelled stay, and can be accepted', async (t) => {
  const page = await start(t);
  await page.evaluate(() => {
    const kept = window.folder({
      state: 'kept',
      until: Date.UTC(2027, 0, 4, 12),
      changes: [window.change('a.md', { handle: 'h' })],
    });
    window.use({ takeBack: () => window.model.guestFolders.set([kept]) }, [
      window.folder({ state: 'copying' }),
    ]);
    window.app.show('guest-files');
    return true;
  });
  await click(page, 'list', '[data-action=cancel-copy]');
  await shown(page, 'list', '[data-state=kept]');
  assert.deepEqual(await texts(page, 'list', '.line'), [
    'You took this copy back. The changes you haven’t accepted are kept until 4 January.',
  ]);
  assert.deepEqual(await texts(page, 'list', '.copy swc-button'), []);
  await click(page, 'list', 'li[data-path="a.md"] [data-action=accept]');
  await page.until(() => window.calls('accept').length === 1);
  assert.deepEqual(page.errors, []);
});

test('updating a copy shows what is newer first, and sends the confirmed secrets', async (t) => {
  const page = await start(t);
  await page.evaluate(() => {
    window.use(
      {
        preview: () =>
          window.preview({
            path: '/work/docs',
            newer: [
              { path: 'plans/a.md', status: 'modified' },
              { path: 'b.md', status: 'added' },
              { path: 'c.md', status: 'deleted' },
              { path: 'd.md', status: 'moved' },
            ],
            moreNewer: 6,
            left: [
              window.secret('.env', { handle: 's1' }),
              window.secret('b.pem', { handle: 's2' }),
            ],
          }),
      },
      [window.folder()]
    );
    window.app.show('guest-files');
    return true;
  });
  await click(page, 'list', '[data-action=update-copy]');
  await shown(page, 'share', '[data-count]');
  assert.deepEqual(await texts(page, 'share', '#title, h3, h4, [data-newer] li, [data-count]'), [
    'Update the copy of docs',
    'Newer in your folder',
    'a.mdChanged · plans',
    'b.mdAdded',
    'c.mdDeleted',
    'd.mdUnknown change',
    '3 files (2 KB) are copied.',
    'What stays out',
    'Files and folders that may hold secrets (2)',
  ]);
  assert.equal(
    await text(page, 'share', '[data-newer] p'),
    'If Mara changed one of these files too, it isn’t replaced. Your version is put beside it.'
  );
  assert.equal(await text(page, 'share', '[data-more-newer]'), 'and 6 more');
  assert.equal(await text(page, 'share', '[data-fact=unchecked]'), unchecked);
  assert.equal(
    await text(page, 'share', '[data-fact=stops]'),
    'The programs that Mara is running stop.'
  );
  assert.equal(
    await onScreen(page, '[data-fact=stops]'),
    true,
    'on screen without scrolling, before the click'
  );
  assert.deepEqual(await switches(page, 'share'), [false, false]);
  await turn(page, 'share', 'b.pem');
  await confirmed(page);
  await send(page, 'share');
  await gone(page, 'share');
  assert.deepEqual(await calls(page, 'offered', 'preview', 'add', 'update'), [
    ['preview', 'cone-sliccy', '/work/docs', 'f1'],
    ['update', 'f1', { preview: 'p1', secrets: ['s2'] }],
  ]);

  await page.evaluate(() => {
    window.model.guestFolders.answers.preview = () =>
      window.preview({ files: 0, bytes: 0, handle: undefined });
    return true;
  });
  await click(page, 'list', '[data-action=update-copy]');
  await shown(page, 'share', '[data-count]');
  assert.equal(
    await text(page, 'share', '[data-count]'),
    'Nothing in your folder is newer than the copy.'
  );
  assert.equal(await text(page, 'share', '[data-fact=stops]'), null);
  assert.equal(await page.evaluate(() => !!window.at('share', '[data-action=share-send]')), false);
  assert.deepEqual(page.errors, []);
});

test('sharing, updating and taking back work in the demo from start to end', async (t) => {
  const page = await start(t);
  await fromRow(page);
  await pick(page, 'share', '/workspace/harbor-site');
  await send(page, 'share');
  await gone(page, 'share');
  await shown(page, 'list', '[data-folder][data-state=copying]');
  await shown(page, 'list', '[data-folder][data-state=ready]');
  const id = await page.evaluate(() => window.at('list', '[data-folder]').dataset.folder);
  await page.evaluate((id) => {
    window.model.guestFolders.edit(id, 'docs/plan.md', 'Mara’s plan\n', { before: 'plan\n' });
    window.model.guestFolders.edit(id, 'docs/new.md', 'new\n');
    return true;
  }, id);
  await click(page, 'list', '[data-action=update-copy]');
  await send(page, 'share');
  await gone(page, 'share');
  await shown(page, 'list', '[data-state=updating]');
  await shown(page, 'list', '[data-state=ready] [data-blocked=owner-changed]');
  await click(page, 'list', '[data-action=take-back]');
  await confirmed(page);
  await shown(page, 'list', '[data-state=kept]');
  assert.deepEqual(
    await page.evaluate(() => window.all('list', 'li[data-path]').map((row) => row.dataset.path)),
    ['docs/plan.md', 'docs/new.md']
  );
  assert.deepEqual(page.errors, []);
});

for (const [doing, state, begin] of [
  [
    'being updated',
    'updating',
    async (port) => {
      const { handle } = await port.preview('cone-sliccy', '/workspace/harbor', 'copy-harbor');
      await port.update('copy-harbor', { preview: handle });
      return 'copy-harbor';
    },
  ],
  [
    'being made',
    'copying',
    async (port) => {
      const { handle } = await port.preview('cone-sliccy', '/workspace/harbor-site');
      await port.add('seat-mara', { preview: handle });
      const { id } = port.list().find((folder) => folder.state === 'copying');
      port.edit(id, 'docs/new.md', 'new\n');
      return id;
    },
  ],
]) {
  test(`in the demo, a copy that was ${doing} when its guest was revoked stays kept`, async (t) => {
    const page = await start(t, { 'guest-files': 'copies' });
    const seen = await page.evaluate(
      async (begin, state) => {
        const { guests, guestFolders: port } = window.model;
        const id = await new Function(`return (${begin})`)()(port);
        const folder = () => port.list().find((one) => one.id === id);
        const states = [folder().state];
        port.on('folders', () => states.push(folder().state));
        await guests.revoke('seat-mara');
        await new Promise((resolve) => setTimeout(resolve, 300));
        const { ended } = folder().seat;
        return {
          before: states[0] === state,
          after: [...new Set(states.slice(states.indexOf('kept')))],
          ended: typeof ended,
          progress: folder().progress ?? null,
        };
      },
      String(begin),
      state
    );
    assert.deepEqual(seen, { before: true, after: ['kept'], ended: 'number', progress: null });
    assert.deepEqual(page.errors, []);
  });
}

for (const [name, folder, kept] of [
  ['a copy with changes', { changes: ['a.md'] }, true],
  ['a copy without changes', {}, false],
  ['only their own folder', { path: null, changes: ['a.md'] }, false],
  ['a copy taken back before', { state: 'kept', changes: ['a.md'] }, false],
]) {
  test(`revoking a guest with ${name} ${kept ? 'says' : 'doesn’t say'} that changes are kept`, async (t) => {
    const page = await start(t);
    await page.evaluate((folder) => {
      const changes = (folder.changes ?? []).map((path) => window.change(path));
      return window.use({}, [window.folder({ ...folder, changes })]);
    }, folder);
    await network(page);
    await click(page, 'net', '[data-seat=seat-mara] [data-action=revoke-guest]');
    await page.until(() => !!window.asked());
    assert.equal(
      (await page.evaluate(() => window.asked()))[1],
      `Their link stops working at once. To let them back in, invite them again.${kept ? ' Changes in their copies of folders that you haven’t accepted are kept for 7 days.' : ''}`
    );
    assert.deepEqual(page.errors, []);
  });
}

test('a notice about guest files opens the panel, and offers it only while there is one', async (t) => {
  const page = await start(t, { 'guest-files': 'taken-back', notices: 'guest-files' });
  const notice = (selector) =>
    page.until((selector) => {
      const node = window.$('slicc-app', 'slicc-dock', 'slicc-chat', 'slicc-notices', selector);
      node?.click();
      return !!node;
    }, selector);
  await notice('[data-notice^="guest-files:"] [data-action=open-guest-files]');
  await shown(page, 'list', '[data-folder=copy-harbor]');
  await page.evaluate(() => {
    const { guestFolders: _, ...rest } = window.model;
    window.app.model = rest;
    return true;
  });
  await page.until(() => !window.root.list());
  await page.until(() => !window.deep('[data-action=open-guest-files]'));
  assert.deepEqual(page.errors, []);
});

test('other notices don’t offer the panel', async (t) => {
  const page = await start(t, { notices: 'storage' });
  await page.until(
    () => !!window.$('slicc-app', 'slicc-dock', 'slicc-chat', 'slicc-notices', '[data-notice]')
  );
  assert.equal(await page.evaluate(() => !!window.deep('[data-action=open-guest-files]')), false);
  assert.deepEqual(page.errors, []);
});

for (const forced of ['none', 'active']) {
  test(`the steps fit a phone, with the buttons in reach (forced colours ${forced})`, async (t) => {
    const page = await start(t, {}, { width: 420, height: 860 });
    await page.send('Emulation.setEmulatedMedia', {
      features: [{ name: 'forced-colors', value: forced }],
    });
    t.after(() => page.send('Emulation.setEmulatedMedia', { features: [] }).catch(() => {}));
    await page.until(() => window.app.screen === 'phone');
    const fits = () => {
      const root = window.root.share();
      const dialog = root.querySelector('dialog');
      const alert = root.querySelector('sp-alert-dialog');
      const frame = dialog.getBoundingClientRect();
      const boxes = [...root.querySelectorAll('.last, [slot=button]')].map((node) =>
        node.getBoundingClientRect()
      );
      return {
        framed: frame.top >= 0 && frame.left >= 0 && frame.bottom <= innerHeight,
        inside: boxes.every((box) => box.bottom <= frame.bottom && box.right <= frame.right),
        wide: [dialog, alert, ...alert.shadowRoot.querySelectorAll('*')]
          .filter((node) => node.scrollWidth > node.clientWidth && node.clientWidth > 0)
          .map((node) => node.localName),
      };
    };
    const good = { framed: true, inside: true, wide: [] };
    await fromRow(page);
    await shown(page, 'share', '.pick');
    assert.deepEqual(await page.evaluate(fits), good);
    await pick(page, 'share', '/workspace/harbor');
    await shown(page, 'share', '[data-count]');
    await turn(page, 'share', '.env.local');
    await confirmed(page);
    await shown(page, 'share', '[data-secrets-on="1"]');
    assert.deepEqual(await page.evaluate(fits), good);
    assert.deepEqual(page.errors, []);
  });
}

async function openInvite(page) {
  await network(page);
  await click(page, 'net', '[data-action=invite-guest]');
  await page.until(() => {
    const root = window.root.invite();
    const dialog = root?.querySelector('dialog[open]');
    return (
      !!dialog &&
      dialog.getAnimations().length === 0 &&
      dialog.getBoundingClientRect().right <= innerWidth &&
      root.activeElement?.id === 'guest-name' &&
      root.querySelector('#guest-tools').shadowRoot.querySelector('#label')?.clientWidth > 0
    );
  });
}

const fields = (page) =>
  page.evaluate(() => {
    const box = (selector) => {
      const { left, top, right, bottom } = window.at('invite', selector).getBoundingClientRect();
      return { left, top, right, bottom };
    };
    return {
      name: box('#guest-name'),
      cone: box('#guest-cone'),
      expiry: box('#guest-expiry'),
      messages: box('#guest-messages'),
      tools: box('#guest-tools'),
    };
  });

const beside = (left, right) => left.top === right.top && right.left > left.right;

const oneColumn = ({ name, ...others }) => {
  let above = name;
  for (const field of Object.values(others)) {
    assert.ok(field.top >= above.bottom);
    above = field;
    assert.ok(Math.abs(field.left - name.left) < 1);
    assert.ok(Math.abs(field.right - name.right) < 1);
  }
};

test('at 1280 × 800 the invite opens with everything in view, down to what a guest will see', async (t) => {
  const page = await start(t, { guests: 'work' });
  await page.evaluate(() => {
    window.model.guests.fromInvite = () => true;
    return true;
  });
  await openInvite(page);
  assert.equal(
    await page.evaluate(() => window.at('invite', '[data-action=guest-work]').checked),
    true
  );
  const view = await page.evaluate(() => {
    const content = window.at('invite', 'sp-alert-dialog').shadowRoot.querySelector('.content');
    const frame = content.getBoundingClientRect();
    return {
      scrolled: content.scrollTop,
      hidden: [
        '#guest-name',
        '#guest-work-text',
        '#guest-folders',
        '[data-action=choose-folder]',
        '[data-from-invite]',
      ].filter((selector) => {
        const box = window.at('invite', selector).getBoundingClientRect();
        return box.height === 0 || box.top < frame.top || box.bottom > frame.bottom;
      }),
    };
  });
  assert.deepEqual(view, { scrolled: 0, hidden: [] });
  const { cone, expiry, messages, tools } = await fields(page);
  assert.ok(beside(cone, expiry), 'Link expires is beside Cone');
  assert.ok(beside(messages, tools), 'Their tool calls is beside Their messages');
  assert.deepEqual(page.errors, []);
});

test('side by side, the review lists have room for their longest option', async (t) => {
  const page = await start(t, { guests: 'work' });
  await openInvite(page);
  const automaticCheckDecides = 164;
  const { messages, tools } = await fields(page);
  assert.ok(beside(messages, tools));
  for (const id of ['guest-messages', 'guest-tools'])
    assert.ok(
      (await page.evaluate(
        (id) => window.at('invite', `#${id}`).shadowRoot.querySelector('#label').clientWidth,
        id
      )) >= automaticCheckDecides
    );
  assert.deepEqual(page.errors, []);
});

test('the invite has one column at 420', async (t) => {
  const page = await start(t, { guests: 'work' }, { width: 420, height: 860 });
  await page.until(() => window.app.screen === 'phone');
  await openInvite(page);
  oneColumn(await fields(page));
  assert.deepEqual(page.errors, []);
});

test('the invite has one column in a narrow dialog on a wide screen', async (t) => {
  const page = await start(t, { guests: 'work' });
  await openInvite(page);
  await page.evaluate(() => {
    window
      .at('invite', 'sp-alert-dialog')
      .style.setProperty('--mod-alert-dialog-max-width', '400px');
    return true;
  });
  await page.until(
    () => window.at('invite', 'dialog').getBoundingClientRect().width <= 400 && innerWidth === 1280
  );
  oneColumn(await fields(page));
  assert.deepEqual(page.errors, []);
});

test('Tab goes through the invite in the order it shows', async (t) => {
  const page = await start(t, { guests: 'work' });
  await openInvite(page);
  const visited = [];
  for (let step = 0; step < 9; step++) {
    visited.push(await page.evaluate(() => window.root.invite().activeElement?.dataset.action));
    await page.press('Tab');
  }
  assert.deepEqual(visited, [
    'guest-name',
    'guest-cone',
    'guest-expiry',
    'guest-messages',
    'guest-tools',
    'guest-work',
    'choose-folder',
    'cancel-guest',
    'create-guest-link',
  ]);
  const spots = await page.evaluate(
    (visited) =>
      visited.map((action) => {
        const { left, top } = window
          .at('invite', `[data-action=${action}]`)
          .getBoundingClientRect();
        return [Math.round(top), Math.round(left)];
      }),
    visited
  );
  assert.deepEqual(
    spots,
    spots.toSorted((a, b) => a[0] - b[0] || a[1] - b[1])
  );
  assert.deepEqual(page.errors, []);
});

test('a very long cone name is cut in the invite and widens nothing', async (t) => {
  const page = await start(t, { guests: 'work' });
  await openInvite(page);
  const width = () => window.at('invite', 'dialog').getBoundingClientRect().width;
  const before = { width: await page.evaluate(width), ...(await fields(page)) };
  await click(page, 'invite', '[data-action=cancel-guest]');
  await gone(page, 'invite');
  await page.evaluate(() => {
    const list = window.model.agent.list.bind(window.model.agent);
    window.model.agent.list = () =>
      list().map((agent) =>
        agent.id === 'cone-sliccy' ? { ...agent, name: 'harbor-forecast-'.repeat(12) } : agent
      );
    return true;
  });
  await openInvite(page);
  await page.until(() =>
    window.at('invite', '#guest-cone').shadowRoot.textContent.includes('harbor-forecast-')
  );
  assert.deepEqual({ width: await page.evaluate(width), ...(await fields(page)) }, before);
  assert.deepEqual(
    await page.evaluate(() => {
      const label = window.at('invite', '#guest-cone').shadowRoot.querySelector('#label');
      return [getComputedStyle(label).textOverflow, label.scrollWidth > label.clientWidth];
    }),
    ['ellipsis', true]
  );
  assert.deepEqual(page.errors, []);
});

test('hidden characters in cone and scoop names are marked in the invite, and the real names are sent', async (t) => {
  const page = await start(t, { guests: 'work' });
  const twin = 'sli\u200bccy';
  const scoop = 'tidal\u00a0wr\u202een\u200d';
  await page.evaluate(
    (twin, scoop) => {
      const list = window.model.agent.list.bind(window.model.agent);
      window.model.agent.list = () => [
        ...list().map((agent) => (agent.id === 'cone-harbor' ? { ...agent, name: twin } : agent)),
        ...['tidal wren', scoop].map((name, index) => ({
          ...list().find((agent) => agent.kind === 'scoop'),
          id: `scoop-twin-${index}`,
          name,
          parentId: 'cone-harbor',
        })),
      ];
      window.minted = [];
      const mint = window.model.guests.mint.bind(window.model.guests);
      window.model.guests.mint = (agentId, draft) => {
        window.minted.push([agentId, draft.gates]);
        return mint(agentId, draft);
      };
      window.options = (id) =>
        [...window.at('invite', id).querySelectorAll('sp-menu-item')].map((item) => [
          item.getAttribute('value'),
          ...[...item.childNodes]
            .filter((node) => node.nodeType !== Node.COMMENT_NODE)
            .map((node) => node.textContent.trim())
            .filter(Boolean),
        ]);
      window.picked = (id) =>
        window.at('invite', id).shadowRoot.querySelector('#label')?.textContent.trim();
      window.pick = (id, value) => {
        const picker = window.at('invite', id);
        picker.value = value;
        picker.dispatchEvent(new Event('change', { bubbles: true }));
        return true;
      };
      return true;
    },
    twin,
    scoop
  );
  await openInvite(page);
  const cones = await page.evaluate(() => window.options('#guest-cone'));
  assert.deepEqual(
    cones.filter(([id]) => ['cone-sliccy', 'cone-harbor'].includes(id)),
    [
      ['cone-sliccy', 'sliccy'],
      ['cone-harbor', 'sliU+200Bccy'],
    ]
  );
  await page.until(() => window.picked('#guest-cone') === 'sliccy');
  await page.evaluate(() => window.pick('#guest-cone', 'cone-harbor'));
  await page.until(() => window.picked('#guest-cone') === 'sliU+200Bccy');
  const marked = 'tidalU+00A0wrU+202EenU+200D';
  const scoops = [
    ['scoop:tidal wren', 'tidal wren decides', 'The scoop tidal wren decides.'],
    [`scoop:${scoop}`, `${marked} decides`, `The scoop ${marked} decides.`],
  ];
  for (const id of ['#guest-messages', '#guest-tools'])
    assert.deepEqual(
      (await page.evaluate((id) => window.options(id), id)).filter(([value]) =>
        scoops.some(([known]) => known === value)
      ),
      scoops
    );
  assert.deepEqual(
    (await page.evaluate(() => window.options('#guest-messages'))).find(
      ([value]) => value === 'cone'
    ),
    ['cone', 'sliU+200Bccy decides', 'The shared cone itself decides.']
  );
  await page.evaluate((scoop) => {
    window.pick('#guest-messages', 'cone');
    return window.pick('#guest-tools', `scoop:${scoop}`);
  }, scoop);
  await page.until(
    (marked) =>
      window.picked('#guest-messages') === 'sliU+200Bccy decides' &&
      window.picked('#guest-tools') === `${marked} decides` &&
      window.said('invite', '[data-help=tools]') === `The scoop ${marked} decides.`,
    marked
  );
  const { nodes } = await page.send('Accessibility.getFullAXTree');
  const spoken = nodes
    .filter((node) => !node.ignored && node.role?.value === 'button')
    .map((node) => node.name?.value ?? '');
  for (const name of ['sliU+200Bccy', 'sliU+200Bccy decides', `${marked} decides`])
    assert.ok(
      spoken.some((text) => text.startsWith(name)),
      `${name} in ${JSON.stringify(spoken)}`
    );
  await page.evaluate(() => window.at('invite', '#guest-name').focus());
  await page.send('Input.insertText', { text: 'Ines' });
  await click(page, 'invite', '[data-action=create-guest-link]');
  await shown(page, 'invite', '[data-guest-invite=link]');
  assert.deepEqual(await page.evaluate(() => window.minted), [
    ['cone-harbor', { messages: 'cone', tools: `scoop:${scoop}` }],
  ]);
  assert.deepEqual(page.errors, []);
});

test('emoji in cone and scoop names stay whole in the invite, and a joiner between letters is marked', async (t) => {
  const page = await start(t, { guests: 'work' });
  const names = [
    ['\u{1F469}\u200d\u{1F4BB} dev', '\u{1F469}\u200d\u{1F4BB} dev'],
    ['\u2764\ufe0f care', '\u2764\ufe0f care'],
    ['har\u200dbor', 'harU+200Dbor'],
    ['har\tbor\n', 'har\u2409bor\u240a'],
  ];
  await page.evaluate((names) => {
    const list = window.model.agent.list.bind(window.model.agent);
    window.model.agent.list = () => {
      const agents = list();
      const cone = agents.find((agent) => agent.id === 'cone-harbor');
      const scoop = agents.find((agent) => agent.kind === 'scoop');
      return [
        ...agents,
        ...names.flatMap(([name], index) => [
          { ...cone, id: `cone-${index}`, name },
          { ...scoop, id: `scoop-${index}`, name, parentId: `cone-${index}` },
        ]),
      ];
    };
    window.option = (id, value) => {
      const item = [...window.at('invite', id).querySelectorAll('sp-menu-item')].find(
        (item) => item.getAttribute('value') === value
      );
      return (
        item && [
          item.itemText.trim(),
          item.querySelector('[slot=description]')?.textContent.trim() ?? null,
        ]
      );
    };
    window.picked = (id) =>
      window.at('invite', id).shadowRoot.querySelector('#label')?.textContent.trim();
    window.pick = (id, value) => {
      const picker = window.at('invite', id);
      picker.value = value;
      picker.dispatchEvent(new Event('change', { bubbles: true }));
      return true;
    };
    return true;
  }, names);
  await openInvite(page);
  for (const [index, [name, label]] of names.entries()) {
    const scoop = `scoop:${name}`;
    assert.deepEqual(
      await page.evaluate((id) => window.option('#guest-cone', id), `cone-${index}`),
      [label, null]
    );
    await page.evaluate((id) => window.pick('#guest-cone', id), `cone-${index}`);
    await page.until((label) => window.picked('#guest-cone') === label, label);
    await page.until((scoop) => !!window.option('#guest-tools', scoop), scoop);
    assert.deepEqual(await page.evaluate((scoop) => window.option('#guest-tools', scoop), scoop), [
      `${label} decides`,
      `The scoop ${label} decides.`,
    ]);
    await page.evaluate((scoop) => {
      window.pick('#guest-messages', 'cone');
      return window.pick('#guest-tools', scoop);
    }, scoop);
    await page.until(
      (label) =>
        window.picked('#guest-messages') === `${label} decides` &&
        window.picked('#guest-tools') === `${label} decides`,
      label
    );
    const { nodes } = await page.send('Accessibility.getFullAXTree');
    const spoken = nodes
      .filter((node) => !node.ignored && node.role?.value === 'button')
      .map((node) => node.name?.value ?? '');
    assert.ok(
      spoken.some((text) => text.startsWith(label) && !text.startsWith(`${label} decides`)),
      `${label} in ${JSON.stringify(spoken)}`
    );
    assert.equal(spoken.filter((text) => text.startsWith(`${label} decides`)).length, 2);
  }
  assert.deepEqual(page.errors, []);
});

test('the lists of Cone and Link expires open at their own field', async (t) => {
  const page = await start(t, { guests: 'work' });
  await openInvite(page);
  for (const id of ['guest-cone', 'guest-expiry']) {
    await page.evaluate((id) => {
      window.opened = false;
      window.at('invite', `#${id}`).addEventListener(
        'sp-opened',
        () => {
          window.opened = true;
        },
        { once: true }
      );
      return true;
    }, id);
    await press(page, (id) => window.at('invite', `#${id}`), id);
    await page.until(() => window.opened);
    await page.until((id) => {
      const picker = window.at('invite', `#${id}`);
      const items = [...picker.querySelectorAll('sp-menu-item')].map((item) =>
        item.getBoundingClientRect()
      );
      const field = picker.getBoundingClientRect();
      return (
        picker.open &&
        items.length > 0 &&
        items.every(
          ({ width, left, right }) => width > 0 && left < field.right && right > field.left
        ) &&
        Math.abs(items[0].top - field.bottom) < 32
      );
    }, id);
    await press(page, (id) => window.at('invite', `#${id} sp-menu-item:nth-of-type(2)`), id);
    await page.until((id) => {
      const picker = window.at('invite', `#${id}`);
      return !picker.open && picker.value === picker.querySelectorAll('sp-menu-item')[1].value;
    }, id);
  }
  assert.deepEqual(page.errors, []);
});
