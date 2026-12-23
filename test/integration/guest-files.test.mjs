import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import { press } from './approvals-page.mjs';
import { launch } from './chrome.mjs';

const chrome = await launch();
after(() => chrome.close());

const own = 'own-mara';
const copy = 'copy-harbor';
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function start(t, query = {}, { width = 1280, height = 800 } = {}) {
  const page = await chrome.page(t);
  await page.send('Emulation.setDeviceMetricsOverride', {
    width,
    height,
    deviceScaleFactor: 1,
    mobile: false,
  });
  await page.goto(`/ui/?${new URLSearchParams({ delay: '1', color: 'light', ...query })}`);
  await page.until(() => window.ready === true && window.app.dock.api.panels.length > 0);
  await page.evaluate(() => {
    const tidy = (text) =>
      text
        .replace(/[\u2068\u2069]/g, '')
        .replace(/\s+/g, ' ')
        .trim();
    window.tidy = tidy;
    window.list = () => window.$('slicc-app', 'slicc-dock', 'slicc-guest-files')?.shadowRoot;
    window.item = (path, selector) => {
      const row = [...(window.list()?.querySelectorAll('li[data-path]') ?? [])].find(
        (item) => item.dataset.path === path
      );
      return selector ? row?.querySelector(selector) : row;
    };
    window.section = (name) => window.list()?.querySelector(`[data-section="${name}"]`);
    window.file = () => window.deep('slicc-guest-file')?.shadowRoot;
    window.said = (selector) => {
      const node = window.file()?.querySelector(selector);
      return node ? tidy(node.textContent) : null;
    };
    window.compared = () =>
      window.file()?.querySelector('slicc-diff-view')?.shadowRoot.querySelector('diffs-container')
        ?.shadowRoot;
    window.lines = (type) =>
      [...(window.compared()?.querySelectorAll(`[data-line][data-line-type="${type}"]`) ?? [])].map(
        (line) => line.textContent
      );
    window.question = () => window.$('slicc-app', 'slicc-confirm')?.shadowRoot;
    window.asked = () => {
      const dialog = window.question()?.querySelector('dialog[open]');
      return dialog
        ? [
            tidy(dialog.querySelector('#title').textContent),
            tidy(dialog.querySelector('#body').textContent),
          ]
        : null;
    };
    window.calls = (method) =>
      window.model.guestFolders.calls
        .filter((call) => !method || call.method === method)
        .map(({ id, items }) => [id, items]);
    window.accepts = () => {
      const button = window.file()?.querySelector('[data-action=accept]');
      return button ? !button.hasAttribute('disabled') : null;
    };
    window.use = (folders, looks = {}) => {
      const listeners = new Set();
      const port = {
        calls: [],
        folders,
        looks,
        on: (_type, listener) => {
          listeners.add(listener);
          return () => listeners.delete(listener);
        },
        emit: () => {
          for (const listener of listeners) listener(port.folders);
        },
        list: () => port.folders,
        look: async (id, path) => {
          port.calls.push({ method: 'look', id, items: [{ path }] });
          const look = port.looks[path];
          return typeof look === 'function' ? look() : look;
        },
        accept: async (id, items) => {
          port.calls.push({ method: 'accept', id, items });
          return port.answer?.() ?? { failed: [] };
        },
        discard: async (id, items) => {
          port.calls.push({ method: 'discard', id, items });
          return port.answer?.() ?? { failed: [] };
        },
        place: async () => {},
      };
      window.model = { ...window.model, guestFolders: port };
      window.app.model = window.model;
      return true;
    };
    window.folder = (changes, extra = {}) => ({
      id: 'f1',
      seat: { id: 's1', label: 'Ole', agentId: 'cone-sliccy', ended: null },
      path: null,
      into: '/workspace/docs',
      state: 'ready',
      changes,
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
    window.openFile = (path) => window.item(path, '.open').click();
    return true;
  });
  return page;
}

async function open(t, scenario, options, extra = {}) {
  const page = await start(t, { 'guest-files': scenario, ...extra }, options);
  await page.evaluate(() => window.app.show('guest-files'));
  await page.until(() => !!window.list()?.querySelector('.bar'));
  return page;
}

async function openFile(page, path) {
  await page.until((path) => !!window.item(path, '.open'), path);
  await page.evaluate((path) => {
    window.openFile(path);
    return true;
  }, path);
  await page.until(() => !!window.file()?.querySelector('[data-fact=place], [data-gone]'));
}

const inFile = (page, selector) =>
  press(page, (selector) => window.file()?.querySelector(selector), selector);

async function ready(page) {
  await page.until(() => window.accepts() === true);
  await wait(650);
}

async function confirmed(page) {
  await page.until(() => !!window.asked());
  await page.evaluate(() => {
    window.question().querySelector('[data-action]').click();
    return true;
  });
}

const rails = () => ({
  rail: window.app.shadowRoot
    .querySelector('.rail [data-surface=guest-files]')
    ?.getAttribute('accessible-label'),
  menus: [...window.app.shadowRoot.querySelectorAll('sp-menu-item[value=guest-files]')].length,
});

test('without the port there is no trace of the panel', async (t) => {
  const page = await start(t);
  assert.deepEqual(await page.evaluate(rails), { menus: 0 });
  assert.deepEqual(
    await page.evaluate(async () => {
      const { panelCommand } = await import('/dist/slicc-ui.js');
      const caller = { agentId: null };
      const listed = await panelCommand(window.app, ['panel', 'list'], caller);
      const opened = await panelCommand(window.app, ['panel', 'open', 'guest-files'], caller);
      window.app.show('guest-files');
      return [
        listed.stdout.includes('guest-files'),
        opened.code,
        !!window.deep('slicc-guest-files'),
      ];
    }),
    [false, 1, false]
  );
  await page.evaluate(() => {
    window.app.style.width = '390px';
    return true;
  });
  await page.until(() => window.app.screen === 'phone');
  assert.deepEqual(await page.evaluate(rails), { menus: 0 });
  assert.deepEqual(page.errors, []);
});

test('a model without the port closes the panel and its opened files', async (t) => {
  const page = await open(t, 'on');
  await openFile(page, 'AGENTS.md');
  await page.evaluate(() => {
    const { guestFolders: _, ...rest } = window.model;
    window.app.model = rest;
    return true;
  });
  await page.until(() => !window.deep('slicc-guest-files') && !window.deep('slicc-guest-file'));
  assert.deepEqual(await page.evaluate(rails), { menus: 0 });
  assert.deepEqual(page.errors, []);
});

test('the panel starts closed on the right, with the waiting files counted on its button', async (t) => {
  const page = await start(t, { 'guest-files': 'many' });
  assert.equal(await page.evaluate(() => !!window.deep('slicc-guest-files')), false);
  assert.equal(
    (await page.evaluate(rails)).rail,
    'Open Guest files, 44 guest files',
    'counts the files that aren’t listed yet too'
  );
  assert.equal(
    await page.evaluate(
      () => !!window.app.shadowRoot.querySelector('.rail.right [data-surface=guest-files]')
    ),
    true
  );
  await page.evaluate(() => {
    window.app.style.width = '390px';
    return true;
  });
  await page.until(() => window.app.screen === 'phone');
  assert.equal(
    await page.evaluate(() =>
      window.app.shadowRoot.querySelector('.rail.bottom sp-action-menu').getAttribute('label')
    ),
    'More panels, 44 guest files'
  );
  assert.deepEqual(page.errors, []);
});

test('files are grouped into those that guide the agent, those that run, and the rest', async (t) => {
  const page = await open(t, 'on');
  const shown = await page.evaluate(() => ({
    bar: window.tidy(window.list().querySelector('.summary').textContent),
    guest: window.tidy(window.list().querySelector('.who').textContent),
    parts: [...window.list().querySelectorAll('[data-section]')].map((part) => [
      part.dataset.section,
      part.querySelector('h4').textContent,
      [...part.querySelectorAll('.open')].map((row) => window.tidy(row.textContent)),
      [...part.querySelectorAll('[data-action=accept]')].length,
      !!part.querySelector('[data-action=accept-all]'),
    ]),
  }));
  assert.deepEqual(shown, {
    bar: '8 files waiting',
    guest: 'Mara Their own folder',
    parts: [
      [
        'steers',
        'Files that guide the agent',
        ['AGENTS.md Changed · 421 B', 'SKILL.md Added · skills/tide-tables · 255 B'],
        0,
        false,
      ],
      [
        'runs',
        'Files that run, or change what runs',
        ['package-lock.json Changed · 3.2 MB', 'deploy.sh Changed · scripts · 86 B'],
        0,
        false,
      ],
      [
        'rest',
        'Other files',
        [
          'plan.md Added · docs · 71 B',
          'ferry.md Added · docs · 39 B',
          'tides.ts Changed · src/lib · 92 B',
          'pier.png Added · static · 240 KB',
        ],
        3,
        true,
      ],
    ],
  });
  assert.deepEqual(page.errors, []);
});

test('one guest can have several folders, each with its own group and answers', async (t) => {
  const page = await open(t, 'copies');
  assert.deepEqual(
    await page.evaluate(() =>
      [...window.list().querySelectorAll('.folder')].map((group) => [
        group.dataset.folder,
        window.tidy(group.querySelector('.who').textContent),
        !!group.querySelector('[data-place]'),
        [...group.querySelectorAll('[data-section]')].map((part) => part.dataset.section),
      ])
    ),
    [
      [copy, 'Mara Copy of /workspace/harbor', false, ['steers', 'runs', 'rest', 'deleted']],
      [own, 'Mara Their own folder', true, ['steers', 'rest']],
    ]
  );
  await press(page, () =>
    window.list().querySelector('[data-folder=copy-harbor] [data-action=discard]')
  );
  await page.until(() => window.calls('discard').length === 1);
  assert.equal((await page.evaluate(() => window.calls('discard')))[0][0], copy);
  assert.deepEqual(page.errors, []);
});

for (const [scenario, line] of [
  ['failed', /^Mara’s folder can’t be reached right now\. Try again in a minute\.$/],
  ['copying', /^Copying the folder: 25%\.$/],
  ['kept', /^Mara’s access has ended\. Their files are kept until \d{1,2} [A-Z][a-z]+\.$/],
]) {
  test(`a folder that is ${scenario} says so`, async (t) => {
    const page = await open(t, scenario);
    assert.match(
      await page.evaluate(() =>
        window.tidy(window.list().querySelector('[data-line]').textContent)
      ),
      line
    );
    assert.equal(
      await page.evaluate(() => !!window.list().querySelector('[data-section]')),
      scenario === 'kept'
    );
    assert.deepEqual(page.errors, []);
  });
}

test('with nothing waiting, the panel says what shows up there', async (t) => {
  const page = await open(t, 'none');
  assert.deepEqual(
    await page.evaluate(() => [
      window.tidy(window.list().querySelector('.summary').textContent),
      window.tidy(window.list().querySelector('[data-empty]').textContent),
    ]),
    [
      '0 files waiting',
      'No files are waiting. When a guest makes files, they show up here for you to accept or discard.',
    ]
  );
  assert.deepEqual(page.errors, []);
});

test('nothing can be accepted before a folder is chosen, and a refused one says why', async (t) => {
  const page = await open(t, 'place');
  const buttons = () => window.list().querySelectorAll('[data-action^=accept]').length;
  assert.equal(await page.evaluate(buttons), 0);
  assert.deepEqual(
    await page.evaluate(() => [
      ...new Set(
        [...window.list().querySelectorAll('.status')].map((status) => status.textContent)
      ),
    ]),
    ['Added']
  );
  assert.equal(
    await page.evaluate(() => window.tidy(window.list().querySelector('[data-first]').textContent)),
    'Choose a folder first. Until then you can open and read these files, but not accept them.'
  );

  await openFile(page, 'docs/plan.md');
  await page.until(() => window.lines('change-addition').length > 0);
  assert.equal(await page.evaluate(() => window.accepts()), null);
  assert.equal(
    await page.evaluate(() => window.said('[data-fact=place]')),
    'Choose a folder for accepted files first. Until then you can read this file, but not accept it.'
  );

  const field = () => window.list().querySelector('swc-text-field');
  const fill = async (text) => {
    await page.evaluate(
      (find, text) => {
        const field = new Function(`return (${find})`)()();
        field.value = text;
        field.dispatchEvent(new Event('input', { bubbles: true, composed: true }));
        return true;
      },
      String(field),
      text
    );
    await press(page, () => window.list().querySelector('[data-action=place]'));
  };
  await fill('harbor');
  await page.until(() => !!window.list().querySelector('swc-text-field [data-place-error]'));
  assert.equal(
    await page.evaluate(() => window.list().querySelector('[data-place-error]').textContent),
    'Use a full path that starts with / or ~/.'
  );
  assert.equal(await page.evaluate(buttons), 0);

  await fill('~/from-mara');
  await page.until(() => !!window.list().querySelector('[data-action=change-place]'));
  assert.deepEqual(await page.evaluate(() => window.calls('place').map(([, items]) => items[0])), [
    { into: 'harbor' },
    { into: '~/from-mara' },
  ]);
  assert.equal(
    await page.evaluate(() =>
      window.tidy(window.list().querySelector('[data-place] span').textContent)
    ),
    'Accepted files go to /home/user/from-mara'
  );
  assert.equal(await page.evaluate(buttons), 4);
  await page.until(
    () =>
      window.said('[data-fact=place]') ===
      'Accepting this makes a new file: /home/user/from-mara/docs/plan.md'
  );
  await page.until(() => window.accepts() === true);

  await press(page, () => window.list().querySelector('[data-action=change-place]'));
  await page.until(
    () => window.list().querySelector('swc-text-field')?.value === '/home/user/from-mara'
  );
  await press(page, () => window.list().querySelector('[data-action=cancel-place]'));
  await page.until(() => !!window.list().querySelector('[data-action=change-place]'));
  assert.deepEqual(page.errors, []);
});

test('a blocked file says why, and can only be discarded', async (t) => {
  const page = await open(t, 'blocked');
  assert.deepEqual(
    await page.evaluate(() =>
      [...window.list().querySelectorAll('li[data-blocked]')].map((row) => [
        row.dataset.blocked,
        window.tidy(row.querySelector('[data-why]').textContent),
        [...row.querySelectorAll('.actions [data-action]')].map((button) => button.dataset.action),
      ])
    ),
    [
      [
        'owner-changed',
        'You’ve changed your own file since, so this version can’t be accepted.',
        ['discard'],
      ],
      [
        'not-copied',
        'You have a file with this name that wasn’t copied, so this one can’t be accepted.',
        ['discard'],
      ],
      ['link', 'It’s a link to another file or folder, so it can’t be accepted.', ['discard']],
      ['special', 'It isn’t an ordinary file, so it can’t be accepted.', ['discard']],
      ['git', 'It’s part of a .git folder, so it can’t be accepted.', ['discard']],
      ['name', 'Its name isn’t allowed, so it can’t be accepted.', ['discard']],
      [
        'clash',
        'Another file or folder there has this name, or differs only in upper and lower case, so it can’t be accepted.',
        ['discard'],
      ],
      ['large', 'It’s over 25 MB, so it can’t be accepted.', ['discard']],
      ['unreadable', 'It couldn’t be read, so it can’t be accepted.', ['discard']],
    ]
  );
  await openFile(page, 'src/routes/forecast.ts');
  await page.until(() => window.lines('change-addition').length > 0);
  await page.until(() => !!window.said('[data-refusal]'));
  assert.equal(
    await page.evaluate(() => window.said('[data-refusal]')),
    'You’ve changed your own file since, so this version can’t be accepted.'
  );
  assert.equal(await page.evaluate(() => window.accepts()), null);
  assert.deepEqual(page.errors, []);
});

test('values it doesn’t know, and entries that don’t fit, never become acceptable', async (t) => {
  const page = await open(t, 'none');
  await page.evaluate(() =>
    window.use(
      [
        window.folder(
          [
            window.change('new-look', { look: 'paints', handle: 'h' }),
            window.change('no-look', { look: undefined, handle: 'h' }),
            window.change('guides', { look: 'steers', handle: 'h' }),
            window.change('new-block', { blocked: 'moon', handle: 'h' }),
            window.change('no-status', { status: 'moved', handle: 'h' }),
            window.change('no-version', { version: 7, handle: 'h' }),
            window.change('no-size', { size: 'big', handle: 'h' }),
            window.change('no-handle', { handle: 5 }),
            window.change('fine', { handle: 'h' }),
            window.change('mystery', { look: 'runs' }),
            window.change('broken', { look: 'runs' }),
            { path: 9 },
            null,
          ],
          { more: { rest: -4, runs: 'x' } }
        ),
        { id: 4 },
        null,
        window.folder([window.change('later', { handle: 'h' })], { id: 'f2', state: 'dreaming' }),
      ],
      {
        mystery: { version: 'v1', before: null, after: null, problem: 'smells', handle: 'h' },
        broken: { version: 'v1', before: 'a\n', after: 'b\n', executable: 'yes', handle: 'h' },
      }
    )
  );
  await page.until(() => !!window.item('fine'));
  const shown = await page.evaluate(() => ({
    rows: [...window.list().querySelectorAll('li[data-path]')].map((row) => [
      row.dataset.path,
      row.closest('[data-section]').dataset.section,
      row.dataset.blocked ?? '',
      [...row.querySelectorAll('.actions [data-action]')].map((button) => button.dataset.action),
    ]),
    odd: window.tidy(window.list().querySelector('[data-odd]').textContent),
    state: window.tidy(window.list().querySelector('[data-folder=f2] [data-line]').textContent),
  }));
  assert.deepEqual(shown, {
    rows: [
      ['guides', 'steers', '', ['discard']],
      ['new-look', 'runs', '', ['discard']],
      ['no-look', 'runs', '', ['discard']],
      ['mystery', 'runs', '', ['discard']],
      ['broken', 'runs', '', ['discard']],
      ['new-block', 'rest', 'unknown', ['discard']],
      ['no-status', 'rest', 'unknown', ['discard']],
      ['no-version', 'rest', 'unknown', []],
      ['no-size', 'rest', 'unknown', ['discard']],
      ['no-handle', 'rest', '', ['discard']],
      ['fine', 'rest', '', ['accept', 'discard']],
    ],
    odd: '2 files can’t be shown here.',
    state: 'This folder can’t be shown here.',
  });

  await openFile(page, 'mystery');
  await page.until(() => !!window.said('[data-problem]'));
  assert.equal(
    await page.evaluate(() => window.said('[data-problem]')),
    'This file can’t be shown here (12 B).'
  );
  await ready(page);
  await inFile(page, '[data-action=accept]');
  await page.until(() => !!window.asked());
  await page.evaluate(() => {
    window.question().querySelector('[data-cancel]').click();
    window.dock().close(window.dock().api.activePanel.id);
    return true;
  });
  await page.until(() => !window.file());

  await openFile(page, 'broken');
  await page.until(() => !!window.said('[data-problem]'));
  await page.until(() => window.said('[data-refusal]') === 'This file can’t be accepted as it is.');
  assert.equal(await page.evaluate(() => window.accepts()), null);
  assert.equal(await page.evaluate(() => window.calls('accept').length), 0);
  assert.deepEqual(page.errors, []);
});

test('Accept sends the listed handle, and a deletion asks first and names the file', async (t) => {
  const page = await open(t, 'copies');
  await press(page, () => window.item('docs/plan.md', '[data-action=accept]'));
  await page.until(() => !window.item('docs/plan.md'));
  assert.equal(
    await page.evaluate(() => window.model.files.read('/workspace/harbor/docs/plan.md')),
    '# Plan\n\n1. Tide times on every forecast page.\n2. A page for the ferry.\n'
  );

  await press(page, () => window.item('docs/winter-notes.md', '[data-action=accept]'));
  await page.until(() => !!window.asked());
  assert.deepEqual(await page.evaluate(() => window.asked()), [
    'Delete winter-notes.md?',
    'Accepting this deletes your file /workspace/harbor/docs/winter-notes.md.',
  ]);
  await page.evaluate(() => {
    window.question().querySelector('[data-cancel]').click();
    return true;
  });
  await page.until(() => !window.question());
  assert.equal(await page.evaluate(() => window.calls('accept').length), 1);

  await press(page, () => window.item('docs/winter-notes.md', '[data-action=accept]'));
  await confirmed(page);
  await page.until(() => !window.item('docs/winter-notes.md'));
  assert.deepEqual(await page.evaluate(() => window.calls('accept')), [
    [copy, [{ path: 'docs/plan.md', handle: 'handle-3-/workspace/harbor' }]],
    [copy, [{ path: 'docs/winter-notes.md', handle: 'handle-4-/workspace/harbor' }]],
  ]);
  assert.deepEqual(page.errors, []);
});

test('Accept all takes what was listed when it asked, and only files with a handle', async (t) => {
  const page = await open(t, 'copies');
  await press(page, () => window.section('rest').querySelector('[data-action=accept-all]'));
  await page.until(() => !!window.asked());
  assert.deepEqual(await page.evaluate(() => window.asked()), [
    'Accept 2 files?',
    'In /workspace/harbor, 1 file is added and 1 is changed. 1 more file has to be opened first, so it stays here.',
  ]);
  await page.evaluate((id) => {
    window.model.guestFolders.edit(id, 'docs/late.md', 'late\n');
    window.model.guestFolders.edit(id, 'docs/plan.md', 'another plan\n');
    return true;
  }, copy);
  await page.until(() => !!window.item('docs/late.md'));
  await confirmed(page);
  await page.until(() => !window.item('src/lib/tides.ts'));
  assert.deepEqual(await page.evaluate(() => window.calls('accept')), [
    [
      copy,
      [
        { path: 'docs/plan.md', handle: 'handle-3-/workspace/harbor' },
        { path: 'src/lib/tides.ts', handle: 'handle-5-/workspace/harbor' },
      ],
    ],
  ]);
  await page.until(() => !!window.item('docs/plan.md', '[data-error]'));
  assert.equal(
    await page.evaluate(() => window.item('docs/plan.md', '[data-error]').textContent.trim()),
    'Mara changed this file in the meantime, so it wasn’t accepted.'
  );
  assert.deepEqual(
    await page.evaluate(() =>
      ['docs/late.md', 'docs/winter-notes.md'].map((path) => !!window.item(path))
    ),
    [true, true]
  );
  assert.deepEqual(page.errors, []);
});

const listed = () => ({
  sections: [...window.list().querySelectorAll('[data-section]')].map((part) => [
    part.dataset.section,
    part.querySelector('h4').textContent,
    [...part.querySelectorAll('li')].map((row) => row.dataset.path),
    [...part.querySelectorAll('.part-head [data-action]')].map((button) => [
      button.dataset.action,
      window.tidy(button.textContent),
    ]),
  ]),
});

const items = () =>
  [...window.question().querySelectorAll('.items li')].map((row) => window.tidy(row.textContent));

test('deleted files have a section and a button of their own, and are never sent with anything else', async (t) => {
  const page = await open(t, 'none');
  await page.evaluate(() => {
    const gone = (path, extra = {}) => window.change(path, { status: 'deleted', ...extra });
    window.use([
      window.folder([
        gone('AGENTS.md', { look: 'steers' }),
        gone('run.sh', { look: 'runs' }),
        gone('a.md', { handle: 'ha' }),
        window.change('new.md', { status: 'added', handle: 'hn' }),
        gone('blocked.md', { blocked: 'owner-changed', handle: 'hb' }),
        gone('unlisted.png'),
        window.change('b.md', { handle: 'hm' }),
        gone('c.md', { handle: 'hc' }),
      ]),
    ]);
    return true;
  });
  await page.until(() => !!window.section('deleted'));
  assert.deepEqual(await page.evaluate(listed), {
    sections: [
      ['steers', 'Files that guide the agent', ['AGENTS.md'], []],
      ['runs', 'Files that run, or change what runs', ['run.sh'], []],
      ['rest', 'Other files', ['new.md', 'b.md'], [['accept-all', 'Accept all']]],
      [
        'deleted',
        'Deleted files',
        ['a.md', 'blocked.md', 'unlisted.png', 'c.md'],
        [['delete-files', 'Delete 2 files']],
      ],
    ],
  });
  assert.equal(
    await page.evaluate(() => window.tidy(window.item('unlisted.png', '[data-opens]').textContent)),
    'Open it to accept it.'
  );

  await press(page, () => window.list().querySelector('[data-action=delete-files]'));
  await page.until(() => !!window.asked());
  assert.deepEqual(await page.evaluate(() => window.asked()), [
    'Delete 2 files?',
    'Accepting this deletes these files in /workspace/docs.',
  ]);
  assert.deepEqual(await page.evaluate(items), ['a.md', 'c.md']);
  assert.deepEqual(
    await page.evaluate(() => {
      const button = window.question().querySelector('[data-action]');
      return [
        window.tidy(button.textContent),
        button.getAttribute('variant'),
        window.question().activeElement?.hasAttribute('data-cancel'),
      ];
    }),
    ['Delete 2 files', 'negative', true]
  );
  await page.evaluate(() => {
    window.question().querySelector('[data-cancel]').click();
    return true;
  });
  await page.until(() => !window.question());
  assert.deepEqual(await page.evaluate(() => window.calls('accept')), []);

  await press(page, () => window.list().querySelector('[data-action=delete-files]'));
  await page.until(() => !!window.asked());
  await page.evaluate(() => {
    const port = window.model.guestFolders;
    port.folders = [
      {
        ...port.folders[0],
        changes: [
          ...port.folders[0].changes,
          window.change('late.md', { status: 'deleted', handle: 'hl' }),
        ],
      },
    ];
    port.emit();
    return true;
  });
  await page.until(() => !!window.item('late.md'));
  await confirmed(page);
  await page.until(() => window.calls('accept').length === 1);
  await press(page, () => window.list().querySelector('[data-action=accept-all]'));
  await page.until(() => !!window.asked());
  assert.deepEqual(await page.evaluate(() => window.asked()), [
    'Accept 2 files?',
    'In /workspace/docs, 1 file is added and 1 is changed.',
  ]);
  await confirmed(page);
  await page.until(() => window.calls('accept').length === 2);
  assert.deepEqual(await page.evaluate(() => window.calls('accept')), [
    [
      'f1',
      [
        { path: 'a.md', handle: 'ha' },
        { path: 'c.md', handle: 'hc' },
      ],
    ],
    [
      'f1',
      [
        { path: 'new.md', handle: 'hn' },
        { path: 'b.md', handle: 'hm' },
      ],
    ],
  ]);
  assert.deepEqual(page.errors, []);
});

test('the number on the button is the number that is deleted, also for one file', async (t) => {
  const page = await open(t, 'none');
  const show = (count) =>
    page.evaluate((count) => {
      const changes = Array.from({ length: count }, (_, index) =>
        window.change(`old/${index}.md`, { status: 'deleted', handle: `h${index}` })
      );
      return window.use([window.folder(changes)]);
    }, count);
  for (const [count, label, body] of [
    [1, 'Delete 1 file', 'Accepting this deletes this file in /workspace/docs.'],
    [60, 'Delete 60 files', 'Accepting this deletes these files in /workspace/docs.'],
  ]) {
    await show(count);
    await page.until(
      (count) => window.section('deleted')?.querySelectorAll('li').length === count,
      count
    );
    assert.equal(
      await page.evaluate(() =>
        window.tidy(window.list().querySelector('[data-action=delete-files]').textContent)
      ),
      label
    );
    await press(page, () => window.list().querySelector('[data-action=delete-files]'));
    await page.until(() => !!window.asked());
    assert.deepEqual(await page.evaluate(() => window.asked()), [`${label}?`, body]);
    const seen = await page.evaluate(() => {
      const box = window.question().querySelector('.items');
      const dialog = window.question().querySelector('dialog').getBoundingClientRect();
      const button = window.question().querySelector('[data-action]').getBoundingClientRect();
      return {
        rows: box.querySelectorAll('li').length,
        scrolls: box.scrollHeight > box.clientHeight,
        inside: dialog.bottom <= innerHeight && button.bottom <= dialog.bottom,
      };
    });
    assert.deepEqual(seen, { rows: count, scrolls: count > 1, inside: true });
    await confirmed(page);
    await page.until(() => window.calls('accept').length === 1);
    assert.equal(await page.evaluate(() => window.calls('accept')[0][1].length), count);
  }
  assert.deepEqual(page.errors, []);
});

test('deletions that didn’t fit are counted in their section only when the port counts them', async (t) => {
  const page = await open(t, 'none');
  const more = (more) =>
    page.evaluate((more) => {
      window.use([window.folder([window.change('a.md', { handle: 'h' })], { more })]);
      return true;
    }, more);
  const shown = () =>
    [...window.list().querySelectorAll('[data-more]')].map((line) => [
      line.closest('[data-section]').dataset.section,
      line.textContent,
    ]);
  await more({ steers: 0, runs: 0, rest: 7 });
  await page.until(() => !!window.list().querySelector('[data-more="7"]'));
  assert.deepEqual(await page.evaluate(shown), [
    ['rest', 'and 7 more. They show once you’ve answered some of these.'],
  ]);
  await more({ steers: 0, runs: 0, rest: 7, deleted: 1200 });
  await page.until(() => !!window.section('deleted'));
  assert.deepEqual(await page.evaluate(shown), [
    ['rest', 'and 7 more. They show once you’ve answered some of these.'],
    ['deleted', '1,200 files. They show once you’ve answered some of the others.'],
  ]);
  assert.equal(
    await page.evaluate(() => window.tidy(window.list().querySelector('.summary').textContent)),
    '1,208 files waiting'
  );
  assert.equal(
    await page.evaluate(() => !!window.list().querySelector('[data-action=delete-files]')),
    false
  );
  assert.deepEqual(page.errors, []);
});

const moved = 'The new file is only in your folder once you’ve accepted it.';

test('moved files say where to and where from, and deleting one warns until the new file has arrived', async (t) => {
  const page = await open(t, 'deletions');
  const lines = () =>
    [...window.list().querySelectorAll('[data-moved]')].map((line) => [
      line.closest('li').dataset.path,
      window.tidy(line.textContent),
    ]);
  assert.deepEqual(await page.evaluate(lines), [
    ['notes/pier.md', 'Moved from docs/pier.md'],
    ['docs/pier.md', 'Moved to notes/pier.md'],
    ['docs/lighthouse.md', 'Moved to notes/lighthouse.md, which is already in your folder'],
  ]);
  const ask = async (path) => {
    await press(page, (path) => window.item(path, '[data-action=accept]'), path);
    await page.until(() => !!window.asked());
    const [, body] = await page.evaluate(() => window.asked());
    await page.evaluate(() => {
      window.question().querySelector('[data-cancel]').click();
      return true;
    });
    await page.until(() => !window.question());
    return body;
  };
  assert.equal(
    await ask('docs/pier.md'),
    `Accepting this deletes your file /workspace/harbor/docs/pier.md. It was moved to notes/pier.md. ${moved}`
  );
  assert.equal(
    await ask('docs/lighthouse.md'),
    'Accepting this deletes your file /workspace/harbor/docs/lighthouse.md.'
  );

  await press(page, () => window.list().querySelector('[data-action=delete-files]'));
  await page.until(() => !!window.asked());
  assert.deepEqual(await page.evaluate(() => window.asked()), [
    'Delete 12 files?',
    `Accepting this deletes these files in /workspace/harbor. One of these files was moved. ${moved}`,
  ]);
  assert.deepEqual((await page.evaluate(items)).slice(0, 3), [
    'docs/pier.mdMoved to notes/pier.md',
    'docs/lighthouse.md',
    'docs/winter-notes.md',
  ]);
  await page.evaluate(() => {
    window.question().querySelector('[data-cancel]').click();
    return true;
  });
  await page.until(() => !window.question());

  await openFile(page, 'docs/pier.md');
  assert.equal(
    await page.evaluate(() => window.said('[data-fact=moved]')),
    'Moved to notes/pier.md'
  );
  await press(page, () => window.item('notes/pier.md', '[data-action=accept]'));
  await page.until(() => !window.item('notes/pier.md'));
  await page.until(
    () =>
      window.said('[data-fact=moved]') === 'Moved to notes/pier.md, which is already in your folder'
  );
  assert.equal(
    await ask('docs/pier.md'),
    'Accepting this deletes your file /workspace/harbor/docs/pier.md.'
  );
  await ready(page);
  await inFile(page, '[data-action=accept]');
  await page.until(() => !!window.asked());
  assert.deepEqual(await page.evaluate(() => window.asked()), [
    'Delete pier.md?',
    'Accepting this deletes your file /workspace/harbor/docs/pier.md.',
  ]);
  await confirmed(page);
  await page.until(() => !!window.said('[data-done=deleted]'));
  assert.deepEqual(page.errors, []);
});

test('what a port says about moves is marked, checked for its shape and changes nothing that is sent', async (t) => {
  const page = await open(t, 'none');
  await page.evaluate(() => {
    const gone = (path, extra) =>
      window.change(path, { status: 'deleted', handle: `h:${path}`, ...extra });
    window.use([
      window.folder(
        [
          window.change('n1', { status: 'added', handle: 'h', movedFrom: 'o\u202e1' }),
          window.change('n2', { status: 'added', handle: 'h', movedFrom: 5 }),
          window.change('n3', { status: 'added', handle: 'h', movedTo: 'x' }),
          window.change('n4', { handle: 'h', movedFrom: 'x' }),
          gone('d1', { movedTo: 'n\u200b1' }),
          gone('d2', { movedTo: '', arrived: true }),
          gone('d3', { movedTo: { path: 'x' } }),
          gone('d4', { movedFrom: 'x' }),
          gone('d5', { movedTo: 'n5', arrived: 'yes' }),
          gone('d6', { movedTo: 'n6', arrived: true }),
        ],
        { into: '/mnt' }
      ),
    ]);
    return window.model.files.attach('/mnt/d5', '/Users/you/d5', {}).then(() => true);
  });
  await page.until(() => !!window.list().querySelector('[data-linked]'));
  assert.deepEqual(
    await page.evaluate(() =>
      [...window.list().querySelectorAll('[data-moved]')].map((line) => [
        line.closest('li').dataset.path,
        window.tidy(line.textContent),
      ])
    ),
    [
      ['n1', 'Moved from oU+202E1'],
      ['d1', 'Moved to nU+200B1'],
      ['d5', 'Moved to n5'],
      ['d6', 'Moved to n6, which is already in your folder'],
    ]
  );
  await press(page, () => window.list().querySelector('[data-action=delete-files]'));
  await page.until(() => !!window.asked());
  assert.deepEqual(await page.evaluate(() => window.asked()), [
    'Delete 6 files?',
    'Accepting this deletes these files in /mnt. Some of these files are in a folder that is linked from outside SLICC. Accepting changes the real files there. 2 of these files were moved. The new files are only in your folder once you’ve accepted them.',
  ]);
  assert.deepEqual(await page.evaluate(items), [
    'd1Moved to nU+200B1',
    'd5Moved to n5',
    'd2',
    'd3',
    'd4',
    'd6',
  ]);
  await confirmed(page);
  await page.until(() => window.calls('accept').length === 1);
  assert.deepEqual(await page.evaluate(() => window.calls('accept')), [
    ['f1', ['d1', 'd2', 'd3', 'd4', 'd5', 'd6'].map((path) => ({ path, handle: `h:${path}` }))],
  ]);
  assert.deepEqual(page.errors, []);
});

test('a guest’s own folder says that hidden files at its top aren’t listed', async (t) => {
  const page = await open(t, 'copies');
  assert.deepEqual(
    await page.evaluate(() =>
      [...window.list().querySelectorAll('.folder')].map((group) => [
        group.dataset.folder,
        group.querySelector('[data-hidden-files]')?.textContent ?? null,
      ])
    ),
    [
      [copy, null],
      [own, 'Hidden files at the top of their folder aren’t listed.'],
    ]
  );
  assert.deepEqual(page.errors, []);
});

const outside = 'This folder is linked from outside SLICC. Accepting changes the real files there.';

test('a destination linked from outside SLICC says so in the list, the opened file and before Accept all', async (t) => {
  const page = await open(t, 'linked');
  await page.until(() => window.model.files.mounts?.().includes('/mnt/harbor'));
  await page.until(() => !!window.list().querySelector('[data-linked]'));
  assert.equal(
    await page.evaluate(() =>
      window.tidy(window.list().querySelector('[data-linked]').textContent)
    ),
    outside
  );
  await openFile(page, 'src/lib/tides.ts');
  assert.deepEqual(
    await page.evaluate(() => [
      window.said('[data-fact=place]'),
      window.said('[data-fact=linked]'),
    ]),
    ['Accepting this replaces your file: /mnt/harbor/src/lib/tides.ts', outside]
  );
  await press(page, () => window.section('rest').querySelector('[data-action=accept-all]'));
  await page.until(() => !!window.asked());
  assert.deepEqual(await page.evaluate(() => window.asked()), [
    'Accept 3 files?',
    `In /mnt/harbor, 2 files are added and 1 is changed. ${outside} 1 more file has to be opened first, so it stays here.`,
  ]);
  await page.evaluate(() => {
    window.question().querySelector('[data-cancel]').click();
    void window.model.files.eject('/mnt/harbor');
    return true;
  });
  await page.until(
    () =>
      window.said('[data-fact=linked]') === null && !window.list().querySelector('[data-linked]')
  );
  assert.deepEqual(page.errors, []);
});

for (const [into, path, inFile, inQuestion] of [
  ['/mnt/harbor', 'a.md', outside, outside],
  ['/mnt/harbor/docs/', 'a.md', outside, outside],
  ['/mnt/harbor-2', 'a.md', null, null],
  ['/mnt', 'harbor-2/a.md', null, null],
  [
    '/mnt',
    'harbor/a.md',
    outside,
    'Some of these files go to a folder that is linked from outside SLICC. Accepting changes the real files there.',
  ],
]) {
  test(`with /mnt/harbor linked, ${path} for ${into} ${inFile ? 'is' : 'isn’t'} outside`, async (t) => {
    const page = await open(t, 'none');
    await page.evaluate(
      async (into, path) => {
        await window.model.files.attach('/mnt/harbor', '/Users/you/harbor', { 'pier.md': 'pier' });
        const changes = [path, 'other.md'].map((at) => window.change(at, { handle: 'h' }));
        const copy = window.folder(changes, { id: 'f2', path: into, into });
        return window.use([window.folder(changes, { into }), copy], {
          [path]: { version: 'v1', before: 'a\n', after: 'b\n', handle: 'h' },
        });
      },
      into,
      path
    );
    await openFile(page, path);
    assert.deepEqual(
      await page.evaluate(() =>
        ['[data-folder=f1] .place', '[data-folder=f2] .who'].map((place) => {
          const line = window.list().querySelector(`${place} [data-linked]`);
          return line ? window.tidy(line.textContent) : null;
        })
      ),
      [inQuestion, inQuestion]
    );
    assert.equal(await page.evaluate(() => window.said('[data-fact=linked]')), inFile);
    await press(page, () => window.list().querySelector('[data-action=accept-all]'));
    await page.until(() => !!window.asked());
    assert.equal(
      (await page.evaluate(() => window.asked()))[1],
      [`In ${into}, 2 files are changed.`, inQuestion].filter(Boolean).join(' ')
    );
    assert.deepEqual(page.errors, []);
  });
}

test('files that didn’t fit are counted per section and never accepted along', async (t) => {
  const page = await open(t, 'many');
  assert.deepEqual(
    await page.evaluate(() => ({
      listed: window.section('rest').querySelectorAll('li').length,
      more: [...window.list().querySelectorAll('[data-more]')].map((line) => [
        line.closest('[data-section]').dataset.section,
        line.textContent,
      ]),
    })),
    { listed: 12, more: [['rest', 'and 28 more. They show once you’ve answered some of these.']] }
  );
  await press(page, () => window.section('rest').querySelector('[data-action=accept-all]'));
  await page.until(() => !!window.asked());
  assert.deepEqual(await page.evaluate(() => window.asked()), [
    'Accept 12 files?',
    'In /workspace/harbor, 12 files are added.',
  ]);
  await confirmed(page);
  await page.until(() => window.calls('accept').length === 1);
  assert.deepEqual(
    await page.evaluate(() => window.calls('accept')[0][1].map(({ path }) => path)),
    Array.from(
      { length: 12 },
      (_, i) => `data/stations/station-${String(i + 1).padStart(2, '0')}.json`
    )
  );
  await page.until(() => !!window.item('data/stations/station-13.json'));

  await page.evaluate(() =>
    window.use([window.folder([window.change('a')], { more: { steers: 1, runs: 0, rest: 0 } })])
  );
  await page.until(() => !!window.section('steers'));
  assert.equal(
    await page.evaluate(() => window.section('steers').querySelector('[data-more]').textContent),
    '1 file. They show once you’ve answered some of the others.'
  );
  assert.deepEqual(page.errors, []);
});

test('a refused file says why on its row, and a refused call says so once for the folder', async (t) => {
  const page = await open(t, 'refused');
  await press(page, () => window.section('rest').querySelector('[data-action=accept-all]'));
  await confirmed(page);
  await page.until(() => window.list().querySelectorAll('li [data-error]').length === 3);
  assert.deepEqual(
    await page.evaluate(() =>
      [...window.list().querySelectorAll('[data-error]')].map((line) => [
        line.closest('li')?.dataset.path ?? 'folder',
        line.textContent.trim(),
      ])
    ),
    ['docs/plan.md', 'docs/ferry.md', 'src/lib/tides.ts'].map((path) => [
      path,
      'Your own file changed after you looked. Open it again.',
    ])
  );
  await press(page, () => window.item('docs/plan.md', '[data-action=discard]'));
  await page.until(() => !!window.list().querySelector('[data-error=group]'));
  assert.deepEqual(
    await page.evaluate(() =>
      [...window.list().querySelectorAll('[data-error]')].map((line) => line.textContent.trim())
    ),
    ['Mara’s folder can’t be reached right now. Try again in a minute.']
  );
  assert.equal(await page.evaluate(() => !!window.item('docs/plan.md')), true);
  assert.equal(await page.evaluate(() => !!window.list().querySelector('[data-told]')), false);
  assert.deepEqual(page.errors, []);
});

test('an answer about a file that is gone from the list still shows, at the folder', async (t) => {
  const page = await open(t, 'none');
  await page.evaluate(() => {
    window.use([window.folder([window.change('docs/a.md', { handle: 'h' })])]);
    const port = window.model.guestFolders;
    port.answer = () => {
      port.folders = [window.folder([])];
      port.emit();
      return { failed: [{ path: 'docs/a.md', why: 'It was removed.' }] };
    };
    return true;
  });
  await press(page, () => window.item('docs/a.md', '[data-action=accept]'));
  await page.until(() => !!window.list().querySelector('[data-error=group]'));
  assert.equal(
    await page.evaluate(() =>
      window.tidy(window.list().querySelector('[data-error=group]').textContent)
    ),
    'a.md: It was removed.'
  );
  assert.deepEqual(page.errors, []);
});

test('Discard asks nothing, sends the version, and says once that the file can come back', async (t) => {
  const page = await open(t, 'on');
  const told = () => window.list().querySelector('[data-told]')?.textContent.trim() ?? null;
  await press(page, () => window.item('AGENTS.md', '[data-action=discard]'));
  await page.until(() => !window.item('AGENTS.md'));
  assert.equal(await page.evaluate(() => window.asked()), null);
  assert.deepEqual(await page.evaluate(() => window.calls('discard')), [
    [own, [{ path: 'AGENTS.md', version: 'version-1' }]],
  ]);
  await page.until(() => !!window.list().querySelector('[data-told]'));
  assert.equal(
    await page.evaluate(told),
    'Discarded files aren’t deleted. A file comes back here when the guest changes it.'
  );
  await press(page, () => window.item('docs/plan.md', '[data-action=discard]'));
  await page.until(() => !window.item('docs/plan.md'));
  await page.until(() => !window.list().querySelector('[data-told]'));
  assert.deepEqual(page.errors, []);
});

test('a path goes back exactly as it came', async (t) => {
  const page = await open(t, 'none');
  const path = ' a\u00a0b/"q"\u202e\n\u200b<i>e\u0301.md ';
  await page.evaluate((path) => {
    window.use([window.folder([window.change(path, { handle: 'h1' })])], {
      [path]: { version: 'v1', before: 'a\n', after: 'b\n', handle: 'h2' },
    });
    window.model.guestFolders.answer = () => ({ failed: [{ path, why: 'Not now.' }] });
    return true;
  }, path);
  await press(page, (path) => window.item(path, '[data-action=accept]'), path);
  await page.until((path) => !!window.item(path, '[data-error]'), path);
  await press(page, (path) => window.item(path, '[data-action=discard]'), path);
  await page.until(() => window.calls('discard').length === 1);
  await openFile(page, path);
  await ready(page);
  await inFile(page, '[data-action=accept]');
  await page.until(() => window.calls('accept').length === 2);
  await page.until(() => window.calls('look').length === 2);
  assert.deepEqual(await page.evaluate(() => window.calls()), [
    ['f1', [{ path, handle: 'h1' }]],
    ['f1', [{ path, version: 'v1' }]],
    ['f1', [{ path }]],
    ['f1', [{ path, handle: 'h2' }]],
    ['f1', [{ path }]],
  ]);
  assert.deepEqual(page.errors, []);
});

for (const [path, line, removed, added] of [
  [
    'docs/plan.md',
    'Accepting this makes a new file: /workspace/harbor/docs/plan.md',
    [],
    ['# Plan', '', '1. Tide times on every forecast page.', '2. A page for the ferry.'],
  ],
  [
    'src/lib/tides.ts',
    'Accepting this replaces your file: /workspace/harbor/src/lib/tides.ts',
    ['export const tides = [];'],
    [
      'export interface Tide {',
      '  at: string;',
      '  height: number;',
      '}',
      '',
      'export const tides: Tide[] = [];',
    ],
  ],
  [
    'docs/winter-notes.md',
    'Accepting this deletes your file: /workspace/harbor/docs/winter-notes.md',
    ['# Winter', '', 'The outer pier closes in January.'],
    [],
  ],
]) {
  test(`an opened file says where it goes and shows what changes: ${path}`, async (t) => {
    const page = await open(t, 'copies');
    await openFile(page, path);
    await page.until(
      () => window.lines('change-addition').length + window.lines('change-deletion').length > 0
    );
    const clean = (lines) => lines.map((text) => text.replace(/\n$/, ''));
    assert.equal(await page.evaluate(() => window.said('[data-fact=place]')), line);
    assert.deepEqual(clean(await page.evaluate(() => window.lines('change-deletion'))), removed);
    assert.deepEqual(clean(await page.evaluate(() => window.lines('change-addition'))), added);
    assert.deepEqual(page.errors, []);
  });
}

test('a deletion asks in the opened file too', async (t) => {
  const page = await open(t, 'copies');
  await openFile(page, 'docs/winter-notes.md');
  await ready(page);
  await inFile(page, '[data-action=accept]');
  await page.until(() => !!window.asked());
  assert.equal((await page.evaluate(() => window.asked()))[0], 'Delete winter-notes.md?');
  assert.equal(await page.evaluate(() => window.calls('accept').length), 0);
  await confirmed(page);
  await page.until(() => !!window.said('[data-done]'));
  assert.equal(
    await page.evaluate(() => window.said('[data-done]')),
    'Accepted. This file is deleted: /workspace/harbor/docs/winter-notes.md'
  );
  assert.deepEqual(page.errors, []);
});

test('Accept waits for the end of the comparison and for the view to settle', async (t) => {
  const page = await open(t, 'long');
  await openFile(page, 'scripts/tides.js');
  await page.until(() => window.lines('change-addition').length === 101);
  await page.until(() => !!window.said('[data-allow-hint]'));
  assert.equal(
    await page.evaluate(() => window.said('[data-allow-hint]')),
    'Scroll to the end to accept it.'
  );
  assert.equal(await page.evaluate(() => window.accepts()), false);

  await page.evaluate(() => {
    window.model.settings.update({ color: 'dark' });
    return true;
  });
  await page.until(
    () => window.file().querySelector('slicc-diff-view').getAttribute('color') === 'dark'
  );
  await wait(400);
  assert.equal(
    await page.evaluate(() => window.accepts()),
    false,
    'drawing it again isn’t reading'
  );

  const long = await page.evaluate(() => {
    const line = [...window.compared().querySelectorAll('[data-line]')].find((item) =>
      item.textContent.includes('high low')
    );
    const scroll = window.file().querySelector('.scroll');
    return {
      whole: line.textContent.includes('end of the long line'),
      cut: !!window.compared().querySelector('[data-expand-line]'),
      wraps: line.getBoundingClientRect().height > 200,
      sideways: scroll.scrollWidth - scroll.clientWidth,
    };
  });
  assert.deepEqual(long, { whole: true, cut: false, wraps: true, sideways: 0 });

  await page.evaluate(() => {
    window.pressed = [];
    const scroll = window.file().querySelector('.scroll');
    scroll.scrollTop = scroll.scrollHeight;
    return true;
  });
  await page.until(() => {
    if (!window.accepts()) return false;
    window.file().querySelector('[data-action=accept]').click();
    return true;
  });
  await wait(100);
  assert.equal(await page.evaluate(() => window.calls('accept').length), 0, 'too early to count');
  await ready(page);
  await inFile(page, '[data-action=accept]');
  await page.until(() => !!window.said('[data-done]'));
  assert.equal(await page.evaluate(() => window.calls('accept').length), 1);
  assert.deepEqual(page.errors, []);
});

for (const height of [60, 60.2, 60.4, 60.6, 60.8]) {
  test(`the end of the comparison counts when the text above it is ${height} px high`, async (t) => {
    const page = await open(t, 'long');
    await openFile(page, 'scripts/tides.js');
    await page.until(() => !!window.said('[data-allow-hint]'));
    await page.evaluate((height) => {
      const facts = window.file().querySelector('.facts');
      facts.style.boxSizing = 'border-box';
      facts.style.blockSize = `${height}px`;
      return true;
    }, height);
    await wait(100);
    assert.equal(await page.evaluate(() => window.accepts()), false);
    await page.evaluate(() => {
      const scroll = window.file().querySelector('.scroll');
      scroll.scrollTop = scroll.scrollHeight;
      return true;
    });
    await page.within(5000, () => window.accepts() === true);
    assert.deepEqual(page.errors, []);
  });
}

test('an ordinary file with a handle can be accepted without scrolling', async (t) => {
  const page = await open(t, 'none');
  const after = Array.from({ length: 200 }, (_, i) => `line ${i}`).join('\n');
  await page.evaluate(
    (after) =>
      window.use(
        [window.folder([window.change('listed', { handle: 'h' }), window.change('unlisted')])],
        {
          listed: { version: 'v1', before: null, after, handle: 'h' },
          unlisted: { version: 'v1', before: null, after, handle: 'h' },
        }
      ),
    after
  );
  await openFile(page, 'listed');
  await page.until(() => window.accepts() === true);
  await page.evaluate(() => {
    window.dock().close(window.dock().api.activePanel.id);
    return true;
  });
  await page.until(() => !window.file());
  await openFile(page, 'unlisted');
  await page.until(() => !!window.said('[data-allow-hint]'));
  assert.equal(await page.evaluate(() => window.accepts()), false);
  assert.deepEqual(page.errors, []);
});

test('the opened file says when it becomes or stops being executable, and that secrets are replaced', async (t) => {
  const page = await open(t, 'on');
  await openFile(page, 'scripts/deploy.sh');
  await page.until(() => !!window.said('[data-fact=executable]'));
  assert.deepEqual(
    await page.evaluate(() => [
      window.said('[data-fact=executable]'),
      window.said('[data-fact=redacted]'),
    ]),
    [
      'It becomes executable, so it can be run as a program.',
      'Secrets are replaced in this view. If a secret changed, that doesn’t show as a change.',
    ]
  );
  const look = { version: 'v1', before: 'a\n', after: 'a\n', handle: 'h' };
  await page.evaluate(
    (look) =>
      window.use(
        [
          window.folder([
            window.change('stops'),
            window.change('new', { status: 'added' }),
            window.change('secret'),
          ]),
        ],
        {
          stops: { ...look, executable: { before: true, after: false } },
          new: { ...look, before: null, executable: { before: false, after: true } },
          secret: { ...look, redacted: true },
        }
      ),
    look
  );
  for (const [path, executable, same] of [
    ['stops', 'It stops being executable.', 'The text hasn’t changed.'],
    ['new', 'It’s executable, so it can be run as a program.', null],
    ['secret', null, 'Apart from secrets, the text hasn’t changed.'],
  ]) {
    await page.evaluate(() => {
      for (const { id } of window.dock().api.panels)
        if (id.startsWith('guest-file:')) window.dock().close(id);
      return true;
    });
    await page.until(() => !window.file());
    await openFile(page, path);
    assert.deepEqual(
      await page.evaluate(() => [
        window.said('[data-fact=executable]'),
        window.said('[data-same]'),
      ]),
      [executable, same]
    );
  }
  assert.deepEqual(page.errors, []);
});

test('a file that can’t be shown asks once more, and one that guides the agent can’t be accepted', async (t) => {
  const page = await open(t, 'blocked');
  await openFile(page, 'package-lock.json');
  await page.until(() => !!window.said('[data-problem]'));
  assert.equal(
    await page.evaluate(() => window.said('[data-problem]')),
    'This file is too large to show here (3.2 MB).'
  );
  await ready(page);
  await inFile(page, '[data-action=accept]');
  await page.until(() => !!window.asked());
  assert.deepEqual(await page.evaluate(() => window.asked()), [
    'Accept package-lock.json without seeing it?',
    'It couldn’t be shown here, so you haven’t seen what’s in it. Accepting this replaces your file: /workspace/harbor/package-lock.json',
  ]);
  assert.equal(await page.evaluate(() => window.calls('accept').length), 0);
  await confirmed(page);
  await page.until(() => window.calls('accept').length === 1);

  await openFile(page, 'static/pier.png');
  await page.until(() =>
    /isn’t text/.test(
      window.dock().content(window.dock().api.activePanel.id).shadowRoot.textContent
    )
  );
  await page.evaluate(() => {
    for (const { id } of window.dock().api.panels)
      if (id.startsWith('guest-file:')) window.dock().close(id);
    return true;
  });
  await page.until(() => !window.file());
  await page.evaluate(() =>
    window.use([window.folder([window.change('AGENTS.md', { look: 'steers' })])], {
      'AGENTS.md': {
        version: 'v1',
        before: null,
        after: null,
        problem: 'too-large',
        handle: 'h',
      },
    })
  );
  await openFile(page, 'AGENTS.md');
  await page.until(() => !!window.said('[data-refusal]'));
  assert.equal(
    await page.evaluate(() => window.said('[data-refusal]')),
    'Files that guide the agent can only be accepted once they’ve been shown in full.'
  );
  assert.equal(await page.evaluate(() => window.accepts()), null);
  assert.deepEqual(page.errors, []);
});

test('with the vault locked it asks to unlock it, and loads the file once it is', async (t) => {
  const page = await open(t, 'blocked', {}, { vault: 'locked' });
  await page.evaluate(() => {
    window.model.approvals = undefined;
    return true;
  });
  await openFile(page, 'scripts/harbor.env');
  await page.until(() => !!window.said('[data-problem=locked]'));
  assert.equal(
    await page.evaluate(() => window.said('[data-problem=locked]')),
    'The vault is locked, so this file can’t be shown yet. Unlock the vault to see it.'
  );
  assert.equal(await page.evaluate(() => window.accepts()), null);
  assert.equal(
    await page.evaluate(() => !!window.file().querySelector('slicc-vault-button')),
    true
  );
  await page.evaluate(() => {
    void window.model.vault.answer({ kind: 'unlock' });
    return true;
  });
  await page.until(() => window.lines('change-addition').length === 1);
  assert.equal(await page.evaluate(() => window.said('[data-problem]')), null);
  assert.equal(await page.evaluate(() => window.calls('look').length), 2);
  assert.deepEqual(page.errors, []);
});

test('a file that changes while it is open loads again, says so, and has to be read again', async (t) => {
  const page = await open(t, 'none');
  await page.evaluate(() => {
    const text = (word) => Array.from({ length: 200 }, (_, i) => `${word} ${i}`).join('\n');
    window.use([window.folder([window.change('run.sh', { look: 'runs' })])], {
      'run.sh': { version: 'v1', before: null, after: text('one'), handle: 'h1' },
    });
    window.newer = () => {
      const port = window.model.guestFolders;
      port.folders = [window.folder([window.change('run.sh', { look: 'runs', version: 'v2' })])];
      port.looks['run.sh'] = { version: 'v2', before: null, after: text('two'), handle: 'h2' };
      port.emit();
      return true;
    };
    window.toEnd = () => {
      const scroll = window.file().querySelector('.scroll');
      scroll.scrollTop = scroll.scrollHeight;
      return true;
    };
    return true;
  });
  await openFile(page, 'run.sh');
  await page.until(() => window.lines('change-addition').length === 200);
  await page.until(() => !!window.said('[data-allow-hint]'));
  await page.evaluate(() => window.toEnd());
  await ready(page);
  assert.equal(await page.evaluate(() => window.said('[data-fact=changed]')), null);

  await page.evaluate(() => window.newer());
  await page.until(() => window.lines('change-addition')[0]?.startsWith('two 0'));
  assert.equal(
    await page.evaluate(() => window.said('[data-fact=changed]')),
    'The guest changed this file while it was open. This is the new version.'
  );
  await page.until(() => !!window.said('[data-allow-hint]'));
  assert.equal(await page.evaluate(() => window.accepts()), false);
  await page.evaluate(() => window.toEnd());
  await ready(page);
  await inFile(page, '[data-action=accept]');
  await page.until(() => window.calls('accept').length === 1);
  assert.deepEqual(await page.evaluate(() => window.calls('accept')), [
    ['f1', [{ path: 'run.sh', handle: 'h2' }]],
  ]);
  assert.deepEqual(page.errors, []);
});

test('a late answer about an older version never shows', async (t) => {
  const page = await open(t, 'none');
  await page.evaluate(() => {
    const look = (version) => ({
      version,
      before: null,
      after: `${version}\n`,
      handle: `h-${version}`,
    });
    window.waiting = [];
    window.use([window.folder([window.change('run.sh', { look: 'runs' })])], {
      'run.sh': () => new Promise((resolve) => window.waiting.push(resolve)),
    });
    window.answerLook = (index, version) => {
      window.waiting[index](look(version));
      return true;
    };
    return true;
  });
  await page.until(() => !!window.item('run.sh'));
  await page.evaluate(() => {
    window.openFile('run.sh');
    return true;
  });
  await page.until(() => window.waiting.length === 1);
  await page.evaluate(() => {
    const port = window.model.guestFolders;
    port.folders = [window.folder([window.change('run.sh', { look: 'runs', version: 'v2' })])];
    port.emit();
    return true;
  });
  await page.until(() => window.waiting.length === 2);
  await page.evaluate(() => window.answerLook(1, 'v2'));
  await page.until(() => window.lines('change-addition')[0]?.startsWith('v2'));
  await page.evaluate(() => window.answerLook(0, 'v1'));
  await ready(page);
  assert.match((await page.evaluate(() => window.lines('change-addition')))[0], /^v2/);
  await inFile(page, '[data-action=accept]');
  await page.until(() => window.calls('accept').length === 1);
  assert.equal((await page.evaluate(() => window.calls('accept')))[0][1][0].handle, 'h-v2');
  assert.deepEqual(page.errors, []);
});

test('a file that is gone says so, and one that can’t be loaded can be tried again', async (t) => {
  const page = await open(t, 'on');
  await openFile(page, 'AGENTS.md');
  await page.evaluate((id) => {
    window.model.guestFolders.withdraw(id, 'AGENTS.md');
    return true;
  }, own);
  await page.until(() => !!window.said('[data-gone]'));
  assert.equal(
    await page.evaluate(() => window.said('[data-gone]')),
    'This file isn’t waiting any more. The guest removed it, or it was answered somewhere else.'
  );
  assert.equal(await page.evaluate(() => window.accepts()), null);

  await page.evaluate(() => {
    window.dock().close(window.dock().api.activePanel.id);
    window.use([window.folder([window.change('a.md')])], {
      'a.md': () => Promise.reject(new Error('The folder is busy.')),
    });
    return true;
  });
  await page.until(() => !!window.item('a.md'));
  await page.evaluate(() => {
    window.openFile('a.md');
    return true;
  });
  await page.until(() => !!window.said('[data-failed]'));
  assert.match(await page.evaluate(() => window.said('[data-failed]')), /^The folder is busy\./);
  await page.evaluate(() => {
    window.model.guestFolders.looks['a.md'] = {
      version: 'v1',
      before: null,
      after: 'a\n',
      handle: 'h',
    };
    return true;
  });
  await inFile(page, '[data-action=look-again]');
  await page.until(() => window.lines('change-addition').length === 1);
  assert.deepEqual(page.errors, []);
});

test('an Accept that is refused because the file changed loads it again', async (t) => {
  const page = await open(t, 'none');
  await page.evaluate(() => {
    window.use([window.folder([window.change('run.sh', { look: 'runs' })])], {
      'run.sh': { version: 'v1', before: null, after: 'one\n', handle: 'h1' },
    });
    const port = window.model.guestFolders;
    port.answer = () => {
      port.looks['run.sh'] = { version: 'v2', before: null, after: 'two\n', handle: 'h2' };
      return { failed: [{ path: 'run.sh', why: 'Ole changed this file.' }] };
    };
    return true;
  });
  await openFile(page, 'run.sh');
  await ready(page);
  await inFile(page, '[data-action=accept]');
  await page.until(() => window.lines('change-addition')[0]?.startsWith('two'));
  assert.deepEqual(
    await page.evaluate(() => [window.said('.error'), !!window.said('[data-fact=changed]')]),
    ['Ole changed this file.', true]
  );
  await page.evaluate(() => {
    window.model.guestFolders.answer = () => Promise.reject(new Error('The disk is full.'));
    return true;
  });
  await ready(page);
  await inFile(page, '[data-action=accept]');
  await page.until(() => window.said('.error') === 'The disk is full.');
  assert.deepEqual(
    await page.evaluate(() => window.calls('accept').map(([, [{ handle }]]) => handle)),
    ['h1', 'h2']
  );
  assert.deepEqual(page.errors, []);
});

for (const action of ['accept', 'discard']) {
  test(`a new version that comes while ${action} is on its way stays open and can be answered`, async (t) => {
    const page = await open(t, 'none');
    await page.evaluate(() => {
      window.use([window.folder([window.change('run.sh', { look: 'runs' })])], {
        'run.sh': { version: 'v1', before: null, after: 'one\n', handle: 'h1' },
      });
      window.model.guestFolders.answer = () =>
        new Promise((resolve) => {
          window.finish = () => {
            resolve({ failed: [] });
            return true;
          };
        });
      return true;
    });
    await openFile(page, 'run.sh');
    await ready(page);
    await inFile(page, `[data-action=${action}]`);
    await page.until((action) => window.calls(action).length === 1, action);
    await page.evaluate(() => {
      const port = window.model.guestFolders;
      port.folders = [window.folder([window.change('run.sh', { look: 'runs', version: 'v2' })])];
      port.looks['run.sh'] = { version: 'v2', before: null, after: 'two\n', handle: 'h2' };
      port.emit();
      return true;
    });
    await page.until(() => window.lines('change-addition')[0]?.startsWith('two'));
    await page.evaluate(() => window.finish());
    await page.until(
      (action) => !window.file().querySelector(`[data-action=${action}]`)?.hasAttribute('pending'),
      action
    );
    await wait(100);
    assert.deepEqual(
      await page.evaluate(() => [
        window.said('[data-done]'),
        window.lines('change-addition').map((line) => line.trim()),
        !!window.said('[data-fact=changed]'),
      ]),
      [null, ['two'], true]
    );
    await ready(page);
    await inFile(page, '[data-action=accept]');
    await page.until(
      (count) => window.calls('accept').length === count,
      action === 'accept' ? 2 : 1
    );
    assert.deepEqual((await page.evaluate(() => window.calls('accept'))).at(-1), [
      'f1',
      [{ path: 'run.sh', handle: 'h2' }],
    ]);
    assert.deepEqual(page.errors, []);
  });
}

test('an accepted file that waits again for another folder can be answered again', async (t) => {
  const page = await open(t, 'none');
  await page.evaluate(() =>
    window.use([window.folder([window.change('run.sh', { look: 'runs' })])], {
      'run.sh': { version: 'v1', before: null, after: 'one\n', handle: 'h1' },
    })
  );
  await openFile(page, 'run.sh');
  await ready(page);
  await inFile(page, '[data-action=accept]');
  await page.until(() => !!window.said('[data-done=accepted]'));
  await page.evaluate(() => {
    const port = window.model.guestFolders;
    port.folders = [window.folder([])];
    port.emit();
    return true;
  });
  await page.until(() => !window.item('run.sh'));
  assert.equal(await page.evaluate(() => !!window.said('[data-done=accepted]')), true);
  await page.evaluate(() => {
    const port = window.model.guestFolders;
    const change = window.change('run.sh', { look: 'runs', status: 'added' });
    port.folders = [window.folder([change], { into: '/workspace/pier' })];
    port.looks['run.sh'] = { version: 'v1', before: null, after: 'one\n', handle: 'h2' };
    port.emit();
    return true;
  });
  await page.within(
    5000,
    () =>
      window.said('[data-fact=place]') === 'Accepting this makes a new file: /workspace/pier/run.sh'
  );
  await ready(page);
  await inFile(page, '[data-action=accept]');
  await page.until(() => window.calls('accept').length === 2);
  assert.equal((await page.evaluate(() => window.calls('accept')))[1][1][0].handle, 'h2');
  assert.deepEqual(page.errors, []);
});

test('an accepted file says where it is now and opens there; a discarded one can come back', async (t) => {
  const page = await open(t, 'on');
  await openFile(page, 'skills/tide-tables/SKILL.md');
  await ready(page);
  await inFile(page, '[data-action=accept]');
  await page.until(() => !!window.said('[data-done=accepted]'));
  assert.equal(
    await page.evaluate(() => window.said('[data-done=accepted] p')),
    'Accepted. The file is now here: /workspace/harbor/skills/tide-tables/SKILL.md'
  );
  await inFile(page, '[data-action=open-accepted]');
  const id = 'file:/workspace/harbor/skills/tide-tables/SKILL.md';
  await page.until((id) => window.code(id).includes('Tide tables'), id);
  await page.evaluate(() => {
    for (const { id } of window.dock().api.panels)
      if (id.startsWith('guest-file:')) window.dock().close(id);
    return true;
  });
  await page.until(() => !window.file());

  await openFile(page, 'AGENTS.md');
  await ready(page);
  await inFile(page, '[data-action=discard]');
  await page.until(() => !!window.said('[data-done=discarded]'));
  assert.equal(
    await page.evaluate(() => window.said('[data-done=discarded]')),
    'You discarded this version. The file comes back when the guest changes it.'
  );
  await page.evaluate((id) => {
    window.model.guestFolders.edit(id, 'AGENTS.md', '# Harbor\n', {
      before: '# Pier\n',
      look: 'steers',
    });
    return true;
  }, own);
  await page.until(() => window.lines('change-addition').length === 1);
  assert.equal(await page.evaluate(() => !!window.said('[data-fact=changed]')), true);
  assert.deepEqual(page.errors, []);
});

const marked = {
  'U+0000': '\u0000',
  'U+000B': '\u000b',
  'U+000D': '\r',
  'U+001B': '\u001b',
  'U+007F': '\u007f',
  'U+0085': '\u0085',
  'U+00A0': '\u00a0',
  'U+00AD': '\u00ad',
  'U+034F': '\u034f',
  'U+061C': '\u061c',
  'U+115F': '\u115f',
  'U+1680': '\u1680',
  'U+180E': '\u180e',
  'U+2003': '\u2003',
  'U+200B': '\u200b',
  'U+200D': '\u200d',
  'U+200E': '\u200e',
  'U+200F': '\u200f',
  'U+2028': '\u2028',
  'U+2029': '\u2029',
  'U+202A': '\u202a',
  'U+202E': '\u202e',
  'U+202F': '\u202f',
  'U+205F': '\u205f',
  'U+2060': '\u2060',
  'U+2067': '\u2067',
  'U+2800': '\u2800',
  'U+3000': '\u3000',
  'U+3164': '\u3164',
  'U+FE0F': '\ufe0f',
  'U+FEFF': '\ufeff',
  'U+FFA0': '\uffa0',
  'U+1D173': '\u{1d173}',
  'U+E0041': '\u{e0041}',
  'U+E0100': '\u{e0100}',
};

test('every hidden character and unusual space is marked, in both sides of the comparison', async (t) => {
  const page = await open(t, 'none');
  const line = (char) => `x${char}y`;
  const chars = Object.values(marked);
  const before = `${chars.map(line).join('\n')}\nend\n`;
  const after = `${chars.map((char) => `z${char}y`).join('\n')}\nend\n`;
  await page.evaluate(
    (before, after) =>
      window.use([window.folder([window.change('a.txt')])], {
        'a.txt': { version: 'v1', before, after, handle: 'h' },
      }),
    before,
    after
  );
  await openFile(page, 'a.txt');
  await page.until((count) => window.lines('change-addition').length === count, chars.length);
  const seen = await page.evaluate(() =>
    ['change-deletion', 'change-addition'].map((type) =>
      [...window.compared().querySelectorAll(`[data-line][data-line-type="${type}"]`)].map(
        (row) => [
          row.textContent.replace(/\n$/, ''),
          row.querySelectorAll('.mark[role=img][aria-label]').length,
        ]
      )
    )
  );
  const codes = Object.keys(marked);
  assert.deepEqual(seen, [
    codes.map((code) => [`x${code}y`, 1]),
    codes.map((code) => [`z${code}y`, 1]),
  ]);
  assert.equal(
    await page.evaluate(() => window.said('[data-fact=hidden]')),
    'This file has hidden characters or unusual spaces. They’re marked in the text.'
  );
  assert.deepEqual(page.errors, []);
});

test('hidden characters are marked in unchanged lines too, once those are shown', async (t) => {
  const page = await open(t, 'none');
  const rest = Array.from({ length: 30 }, (_, index) => `line ${index}`).join('\n');
  await page.evaluate(
    (before, after) =>
      window.use([window.folder([window.change('a.txt')])], {
        'a.txt': { version: 'v1', before, after, handle: 'h' },
      }),
    `first\u200b\n${rest}\nold\n`,
    `first\u200b\n${rest}\nnew\n`
  );
  await openFile(page, 'a.txt');
  await page.until(() => window.lines('change-addition').length === 1);
  assert.equal(await page.evaluate(() => !!window.compared().querySelector('.mark')), false);
  await page.evaluate(() => {
    window.compared().querySelector('[data-expand-button]').click();
    return true;
  });
  await page.until(() => !!window.compared().querySelector('.mark'));
  assert.equal(
    await page.evaluate(() =>
      window.compared().querySelector('.mark').closest('[data-line]').textContent.trim()
    ),
    'firstU+200B'
  );
  assert.deepEqual(page.errors, []);
});

test('every code point the agent treats as invisible is marked, in names and in the comparison', async (t) => {
  const page = await open(t, 'none');
  const invisible = /[\p{Default_Ignorable_Code_Point}--[\u200C\u200D\uFE0E\uFE0F\uFEFF]]/v;
  const chars = [];
  for (let code = 0; code <= 0x10ffff; code++) {
    const char = code >= 0xd800 && code <= 0xdfff ? '' : String.fromCodePoint(code);
    if (invisible.test(char)) chars.push(char);
  }
  assert.ok(chars.length > 4000, String(chars.length));
  const codes = chars.map(
    (char) => `U+${char.codePointAt(0).toString(16).toUpperCase().padStart(4, '0')}`
  );
  const path = chars.join('-');
  await page.evaluate(
    (path, after) =>
      window.use([window.folder([window.change(path)])], {
        [path]: { version: 'v1', before: null, after, handle: 'h' },
      }),
    path,
    chars.map((char) => `x${char}y\n`).join('')
  );
  await openFile(page, path);
  await page.until((count) => window.lines('change-addition').length === count, chars.length);
  const seen = await page.evaluate((path) => {
    const marks = (root) => [...root.querySelectorAll('.control, .mark')].map((m) => m.textContent);
    return {
      row: marks(window.item(path, '.name')),
      bar: marks(window.file().querySelector('[data-path]')),
      lines: [...window.compared().querySelectorAll('[data-line]')].map((line) => [
        line.textContent.trim(),
        line.querySelectorAll('.mark').length,
      ]),
    };
  }, path);
  assert.deepEqual(seen.row, codes);
  assert.deepEqual(seen.bar, codes);
  assert.deepEqual(
    seen.lines,
    codes.map((code) => [`x${code}y`, 1])
  );
  assert.deepEqual(page.errors, []);
});

test('line feeds, tabs and the joiners inside a real emoji stay plain, and nothing else does', async (t) => {
  const page = await open(t, 'none');
  const plain = ['\tindented', '\u{1F469}\u200d\u{1F4BB} works', '\u2764\ufe0f and 1\ufe0f\u20e3'];
  const odd = ['\u{1F600}\u200d\u{1F600}', 'a\ufe0f', '\u{1F600}\ufe0f'];
  const tags = [0xe0067, 0xe0062, 0xe0065, 0xe006e, 0xe0067, 0xe007f];
  await page.evaluate(
    (after) =>
      window.use([window.folder([window.change('a.txt', { status: 'added' })])], {
        'a.txt': { version: 'v1', before: null, after, handle: 'h' },
      }),
    `${[...plain, ...odd, 'U+200B', '\ue000', `\u{1F3F4}${String.fromCodePoint(...tags)}`].join('\r\n')}\r\n`
  );
  await openFile(page, 'a.txt');
  await page.until(() => window.lines('change-addition').length === 9);
  assert.deepEqual(
    await page.evaluate(() =>
      [...window.compared().querySelectorAll('[data-line]')].map((row) => [
        row.textContent.replace(/\n$/, ''),
        row.querySelectorAll('.mark').length,
      ])
    ),
    [
      ...plain.map((text) => [text, 0]),
      ['\u{1F600}U+200D\u{1F600}', 1],
      ['aU+FE0F', 1],
      ['\u{1F600}U+FE0F', 1],
      ['U+200B', 0],
      ['\ue000', 0],
      [`\u{1F3F4}${tags.map((tag) => `U+${tag.toString(16).toUpperCase()}`).join('')}`, 6],
    ]
  );
  assert.deepEqual(page.errors, []);
});

test('a character that changes direction can’t reorder a line of the comparison', async (t) => {
  const page = await open(t, 'none');
  await page.evaluate(() =>
    window.use([window.folder([window.change('a.txt')])], {
      'a.txt': {
        version: 'v1',
        before: 'one two three four\n',
        after: 'one \u202etwo\u2066 three\u2069\u202c four from the north pier to the lighthouse\n',
        handle: 'h',
      },
    })
  );
  await openFile(page, 'a.txt');
  await page.until(() => window.lines('change-addition').length === 1);
  const lefts = await page.evaluate(() => {
    const row = [...window.compared().querySelectorAll('[data-line]')].find((line) =>
      line.textContent.includes('from the north pier')
    );
    row.style.whiteSpace = 'nowrap';
    const walker = document.createTreeWalker(row, NodeFilter.SHOW_TEXT);
    const at = [];
    while (walker.nextNode()) {
      const node = walker.currentNode;
      for (let i = 0; i < node.length; i++) {
        const range = document.createRange();
        range.setStart(node, i);
        range.setEnd(node, i + 1);
        const box = range.getBoundingClientRect();
        if (box.width) at.push(box.left);
      }
    }
    return at;
  });
  assert.ok(lefts.length > 40);
  assert.deepEqual(
    lefts,
    lefts.toSorted((a, b) => a - b)
  );
  assert.deepEqual(page.errors, []);
});

test('names, folders and guests are marked in the list, the opened file and its tab', async (t) => {
  const page = await open(t, 'none');
  const path = 'do\u202ecs/plan\u00a0b\u200d.md';
  await page.evaluate(
    (path) =>
      window.use(
        [
          window.folder([window.change(path, { handle: 'h', status: 'deleted' })], {
            seat: { id: 's', label: 'O\u200ble', agentId: 'cone-sliccy', ended: null },
            into: '/work\u2003space',
          }),
        ],
        { [path]: { version: 'v1', before: 'a\n', after: null, handle: 'h' } }
      ),
    path
  );
  await openFile(page, path);
  const shown = await page.evaluate(
    (path) => ({
      row: window.tidy(window.item(path, '.open').textContent),
      guest: window.tidy(window.list().querySelector('[data-guest]').textContent),
      place: window.tidy(window.list().querySelector('[data-place] span').textContent),
      bar: window.said('[data-path]'),
      by: window.said('[data-by]'),
      goes: window.said('[data-fact=place]'),
      tab: window.dock().api.activePanel.title,
      label: window.item(path, '[data-action=accept]').getAttribute('accessible-label'),
    }),
    path
  );
  assert.deepEqual(shown, {
    row: 'planU+00A0bU+200D.md Deleted · doU+202Ecs · 12 B',
    guest: 'OU+200Ble',
    place: 'Accepted files go to /workU+2003space',
    bar: 'doU+202Ecs/planU+00A0bU+200D.md',
    by: 'by OU+200Ble',
    goes: 'Accepting this deletes your file: /workU+2003space/doU+202Ecs/planU+00A0bU+200D.md',
    tab: 'planU+00A0bU+200D.md (guest)',
    label: 'Accept planU+00A0bU+200D.md',
  });
  await press(page, (path) => window.item(path, '[data-action=accept]'), path);
  await page.until(() => !!window.asked());
  assert.deepEqual(await page.evaluate(() => window.asked()), [
    'Delete planU+00A0bU+200D.md?',
    'Accepting this deletes your file /workU+2003space/doU+202Ecs/planU+00A0bU+200D.md.',
  ]);
  assert.deepEqual(page.errors, []);
});

test('texts that only differ in ways that look the same say so', async (t) => {
  const page = await open(t, 'none');
  const cases = {
    endings: ['a\r\nb\r\n', 'a\nb\n', 'Only the line endings change.', null],
    alike: [
      'caf\u00e9\n',
      'cafe\u0301\n',
      'The two versions differ only in characters that look the same.',
      null,
    ],
    both: [
      'a\r\nb\r\n',
      'a\nb\r\nc\r\n',
      null,
      'Some line endings change too. The comparison doesn’t show that.',
    ],
    empty: [null, '', 'The file is empty.', null],
  };
  await page.evaluate((cases) => {
    window.use(
      [window.folder(Object.keys(cases).map((path) => window.change(path)))],
      Object.fromEntries(
        Object.entries(cases).map(([path, [before, after]]) => [
          path,
          { version: 'v1', before, after, handle: 'h' },
        ])
      )
    );
    return true;
  }, cases);
  for (const [path, [, , same, endings]] of Object.entries(cases)) {
    await openFile(page, path);
    assert.deepEqual(
      await page.evaluate(() => [window.said('[data-same]'), window.said('[data-fact=endings]')]),
      [same, endings],
      path
    );
    await page.until(() => window.accepts() === true);
    await page.evaluate(() => {
      window.dock().close(window.dock().api.activePanel.id);
      return true;
    });
    await page.until(() => !window.file());
  }
  assert.deepEqual(page.errors, []);
});

test('a file rewritten from top to bottom shows both versions, and one with too many lines asks', async (t) => {
  const page = await open(t, 'long');
  await openFile(page, 'data/readings.js');
  await page.within(20000, () => window.lines('change-addition').length === 9000);
  assert.equal(await page.evaluate(() => window.lines('change-deletion').length), 9000);
  assert.equal(await page.evaluate(() => window.accepts()), false);
  await page.evaluate(() => {
    window.dock().close(window.dock().api.activePanel.id);
    return true;
  });
  await page.until(() => !window.file());

  await openFile(page, 'data/zeros.js');
  await page.until(() => !!window.said('[data-problem=too-long]'));
  assert.equal(
    await page.evaluate(() => window.said('[data-problem=too-long]')),
    'This file has too many lines to show here (117 KB).'
  );
  await ready(page);
  await inFile(page, '[data-action=accept]');
  await page.until(() => !!window.asked());
  assert.equal(
    (await page.evaluate(() => window.asked()))[0],
    'Accept zeros.js without seeing it?'
  );
  assert.deepEqual(page.errors, []);
});

for (const [scenario, path] of [
  ['on', 'docs/plan.md'],
  ['deletions', 'docs/pier.md'],
]) {
  test(`a page that may only watch shows the files without any way to answer: ${scenario}`, async (t) => {
    const page = await open(t, scenario, {}, { readonly: 'version' });
    await openFile(page, path);
    await page.until(
      () => window.lines('change-addition').length + window.lines('change-deletion').length > 0
    );
    assert.deepEqual(
      await page.evaluate(() => [
        window.list().querySelectorAll('.actions [data-action], .part-head [data-action]').length,
        window.list().querySelectorAll('[data-action=change-place]').length,
        window.said('.foot'),
      ]),
      [0, 0, 'Watch only']
    );
    assert.deepEqual(page.errors, []);
  });
}

for (const [scenario, path] of [
  ['on', 'AGENTS.md'],
  ['place', 'docs/plan.md'],
  ['blocked', 'scripts/harbor.env'],
  ['hidden', 'src/lib/ferries.ts'],
  ['linked', 'src/lib/tides.ts'],
  ['deletions', 'docs/lighthouse.md'],
]) {
  test(`the panel and an opened file fit a phone: ${scenario}`, async (t) => {
    const page = await open(t, scenario, { width: 420, height: 860 });
    const fits = (host) => {
      const element = window.deep(host);
      const width = element.getBoundingClientRect().width;
      return (
        width > 0 &&
        [...element.shadowRoot.querySelectorAll('*')].every(
          (node) => node.getBoundingClientRect().right <= innerWidth + 0.5
        )
      );
    };
    await page.until(fits, 'slicc-guest-files');
    await openFile(page, path);
    await page.until(fits, 'slicc-guest-file');
    assert.deepEqual(page.errors, []);
  });
}

test('the list says nothing about a linked folder when only blocked files would go there', async (t) => {
  const page = await open(t, 'none');
  await page.evaluate(async () => {
    await window.model.files.attach('/mnt/harbor', '/Users/you/harbor', { 'pier.md': 'pier' });
    const changes = [
      window.change('harbor/a.md', { blocked: 'link' }),
      window.change('other.md', { handle: 'h' }),
    ];
    return window.use([window.folder(changes, { into: '/mnt' })]);
  });
  await page.until(() => !!window.item('other.md'));
  assert.equal(await page.evaluate(() => !!window.list().querySelector('[data-linked]')), false);
  assert.deepEqual(page.errors, []);
});
