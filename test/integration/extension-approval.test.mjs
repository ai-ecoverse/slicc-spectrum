import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import { clickApproval, waitApprovalArmed } from './approval-click.mjs';
import {
  answerDialog,
  armed,
  filter,
  open as openPanel,
  press,
  shot,
  showPanel,
} from './approvals-page.mjs';
import { launch } from './chrome.mjs';

const chrome = await launch();
after(() => chrome.close());

const id = 'ext-harbor-tides';
const next = 'ext-harbor-tides-2';
const integrity = '7c4e1a9b2d3f60587e9a1b2c3d4e5f60718293a4b5c6d7e8f90a1b2c3d4e5f6a';
const dir = '/usr/local/share/pnpm/global/5/node_modules/pi-harbor-tides';
const other = '0123456789abcdef'.repeat(4);
const found =
  'Found by a quick scan of its code: tools tide_table, harbor_log; events tool_call; APIs exec. It may register more.';
const warning =
  'Its code runs inside the agent, with the agent’s access. This exact version loads again without asking. A changed file or an upgrade asks again, and Deny is remembered too.';
const unavailable = 'Package details aren’t available yet, so it can’t be allowed.';
const masked = {
  name: 'WAITING',
  version: 'WAITING',
  integrity: 'WAITING',
  registers: 'WAITING',
  dir: 'WAITING',
  files: [],
};

const extension = (extra = {}) => ({
  id,
  kind: 'extension',
  requester: { kind: 'user', name: 'you' },
  name: 'pi-harbor-tides',
  version: '1.4.2',
  integrity,
  registers: 'tools tide_table, harbor_log; events tool_call; APIs exec',
  dir,
  files: [`${dir}/package.json`, `${dir}/index.js`, `${dir}/lib/tides.js`],
  expiresAt: 8.64e15,
  always: false,
  ...extra,
});

async function open(t, approvals) {
  const page = await chrome.page(t);
  await page.goto(`/ui/?${new URLSearchParams({ delay: '5', color: 'light', approvals })}`);
  await page.until(() => window.ready === true);
  await page.until(() => window.$('slicc-app', 'slicc-dock')?.api.panels.length > 0);
  await page.evaluate(() => {
    window.approvals = () => window.$('slicc-app', 'slicc-approvals').shadowRoot;
    window.card = () => {
      const root = window.approvals();
      const text = (selector) => root.querySelector(selector)?.textContent ?? null;
      const buttons = [...root.querySelectorAll('[slot=button]')];
      const children = [...(root.querySelector('sp-alert-dialog')?.children ?? [])];
      const warned = children.findIndex((child) => child.matches('[data-extension-warning]'));
      return {
        kind: root.querySelector('dialog')?.dataset.kind,
        variant: root.querySelector('sp-alert-dialog')?.getAttribute('variant'),
        title: text('h2'),
        body: text('#asking'),
        package: text('[data-package]'),
        version: text('[data-version]'),
        hash: text('[data-integrity]'),
        dir: text('[data-dir]'),
        registers: text('[data-registers]'),
        warning: text('[data-extension-warning]'),
        hint: text('[data-allow-hint]'),
        files: [...root.querySelectorAll('[data-files] li')].map((item) => item.textContent),
        notes: !!root.querySelector('[data-notes]'),
        timer: text('[data-timer]'),
        waits: text('[data-waits]'),
        actions: buttons.map((button) => [button.dataset.action, button.textContent.trim()]),
        disabled: buttons
          .filter((button) => button.hasAttribute('disabled'))
          .map((button) => button.dataset.action),
        byButtons:
          warned < 0
            ? null
            : children
                .slice(warned + 1)
                .every((child) => child.slot === 'button' || child.matches('[data-allow-hint]')),
        focused: root.activeElement?.dataset.action ?? null,
      };
    };
    return true;
  });
  return page;
}

async function ask(page) {
  await page.until(
    (id) =>
      window.approvals().querySelector('dialog')?.dataset.approval === id &&
      window.approvals().activeElement?.dataset.action === 'deny',
    id
  );
  await waitApprovalArmed(page);
}

const raise = (page, approval) =>
  page.evaluate((approval) => {
    window.model.approvals.raise({ ...approval, createdAt: Date.now() });
    return true;
  }, approval);

const deny = ['deny', 'Deny'];
const once = ['once', 'Allow this version'];
const later = ['later', 'Later'];

test('an extension approval shows its full identity, bounded details and the warning by the buttons, and allows once', async (t) => {
  const page = await open(t, 'extension');
  await ask(page);
  assert.deepEqual(await page.evaluate(() => window.card()), {
    kind: 'extension',
    variant: 'warning',
    title: 'Load a pi extension?',
    body: 'The agent wants to load this pi extension:',
    package: 'pi-harbor-tides',
    version: '1.4.2',
    hash: integrity,
    dir,
    registers: found,
    warning,
    hint: null,
    files: ['package.json', 'index.js', 'lib/tides.js'],
    notes: false,
    timer: null,
    waits: 'It waits until you answer. Later keeps it in Approvals.',
    actions: [deny, later, once],
    disabled: [],
    byButtons: true,
    focused: 'deny',
  });
  assert.deepEqual(
    await page.evaluate(() => {
      const root = window.approvals();
      const style = (selector) => getComputedStyle(root.querySelector(selector));
      const selection = getSelection();
      selection.selectAllChildren(root.querySelector('[data-integrity]'));
      const selected = selection.toString();
      selection.removeAllRanges();
      return {
        isolated: ['[data-package]', '[data-version]', '[data-dir]'].map(
          (selector) => root.querySelector(selector).localName
        ),
        details: [
          style('[data-details]').overflowY,
          style('[data-details]').maxBlockSize !== 'none',
        ],
        identity: style('[data-extension]').overflowY,
        selected,
        automatic: root.textContent.includes('automatically'),
      };
    }),
    {
      isolated: ['bdi', 'bdi', 'bdi'],
      details: ['auto', true],
      identity: 'auto',
      selected: integrity,
      automatic: false,
    }
  );
  await shot(page, 'extension-approval');
  await clickApproval(page, 'once');
  await page.until(() => !window.approvals().querySelector('dialog'));
  assert.deepEqual(await page.evaluate(() => window.model.approvals.decisions), [[id, 'once']]);
  assert.deepEqual(page.errors, []);
});

test('a masked extension can only be denied until its real details replace it, then allows once', async (t) => {
  const page = await open(t, 'extension-masked');
  await ask(page);
  const card = await page.evaluate(() => window.card());
  assert.deepEqual(
    {
      body: card.body,
      package: card.package,
      hash: card.hash,
      files: card.files,
      hint: card.hint,
      actions: card.actions,
      disabled: card.disabled,
      byButtons: card.byButtons,
      focused: card.focused,
    },
    {
      body: 'The agent wants to load a pi extension.',
      package: null,
      hash: null,
      files: [],
      hint: unavailable,
      actions: [deny, later, once],
      disabled: ['once'],
      byButtons: true,
      focused: 'deny',
    }
  );
  assert.equal(
    await page.evaluate(() =>
      window.approvals().querySelector('dialog').textContent.includes('WAITING')
    ),
    false
  );
  await shot(page, 'extension-masked');
  await clickApproval(page, 'once');
  await page.evaluate(() =>
    window
      .$('slicc-app', 'slicc-approvals')
      .decide(window.model.approvals.list()[0], 'once')
      .then(() => true)
  );
  assert.deepEqual(await page.evaluate(() => window.model.approvals.decisions), []);
  await raise(page, extension());
  await page.until(
    (integrity) => window.approvals().querySelector('[data-integrity]')?.textContent === integrity,
    integrity
  );
  const real = await page.evaluate(() => window.card());
  assert.deepEqual([real.hint, real.disabled, real.focused], [null, [], 'deny']);
  await clickApproval(page, 'once');
  await page.until(() => !window.approvals().querySelector('dialog'));
  assert.deepEqual(await page.evaluate(() => window.model.approvals.decisions), [[id, 'once']]);
  assert.deepEqual(page.errors, []);
});

test('Allow once refuses a click or a call for a hash that was replaced under the same id, and re-arms', async (t) => {
  const page = await open(t, 'extension');
  await ask(page);
  const point = await page.evaluate(() => {
    const box = window.approvals().querySelector('[data-action=once]').getBoundingClientRect();
    return { x: box.left + box.width / 2, y: box.top + box.height / 2 };
  });
  await page.evaluate((other) => {
    const element = window.$('slicc-app', 'slicc-approvals');
    const shown = window.model.approvals.list()[0];
    window.model.approvals.raise({ ...shown, integrity: other, createdAt: Date.now() });
    return element.decide(shown, 'once').then(() => true);
  }, other);
  for (const type of ['mousePressed', 'mouseReleased'])
    await page.send('Input.dispatchMouseEvent', {
      type,
      x: point.x,
      y: point.y,
      button: 'left',
      clickCount: 1,
    });
  await page.until(
    (other) => window.approvals().querySelector('[data-integrity]')?.textContent === other,
    other
  );
  await new Promise((resolve) => setTimeout(resolve, 100));
  assert.deepEqual(await page.evaluate(() => window.model.approvals.decisions), []);
  await clickApproval(page, 'once');
  await page.until(() => !window.approvals().querySelector('dialog'));
  assert.deepEqual(await page.evaluate(() => window.model.approvals.decisions), [[id, 'once']]);
  assert.deepEqual(page.errors, []);
});

test('a malformed extension request is skipped and an incomplete one offers only Deny, without blocking a valid one', async (t) => {
  const page = await open(t, 'none');
  await page.evaluate((valid) => {
    const approvals = window.model.approvals;
    approvals.raise({ ...valid, id: 'ext-broken', requester: null, createdAt: 'soon', files: 'x' });
    approvals.raise({
      ...valid,
      id: 'ext-odd',
      name: 42,
      files: [null],
      createdAt: Date.now() - 1000,
    });
    approvals.raise({ ...valid, createdAt: Date.now() });
    return true;
  }, extension());
  await page.until(
    () => window.approvals().querySelector('dialog')?.dataset.approval === 'ext-odd'
  );
  await waitApprovalArmed(page);
  const odd = await page.evaluate(() => window.card());
  assert.deepEqual(
    [odd.body, odd.hint, odd.actions, odd.byButtons],
    [
      'The agent wants to load a pi extension.',
      'Package details are incomplete, so it can’t be allowed.',
      [deny, later],
      true,
    ]
  );
  await clickApproval(page, 'deny');
  await ask(page);
  assert.equal(await page.evaluate(() => window.card().hash), integrity);
  await clickApproval(page, 'once');
  await page.until(() => !window.approvals().querySelector('dialog'));
  assert.deepEqual(await page.evaluate(() => window.model.approvals.decisions), [
    ['ext-odd', 'deny'],
    [id, 'once'],
  ]);
  assert.deepEqual(page.errors, []);
});

test('files are listed by their canonical path, and one outside the package is flagged with its full path', async (t) => {
  const page = await open(t, 'none');
  await raise(
    page,
    extension({
      dir: `${dir}/`,
      files: [
        `${dir}/package.json`,
        `${dir}/./lib/../index.js`,
        `${dir}/../pi-harbor-tides-evil/x.js`,
      ],
    })
  );
  await ask(page);
  assert.deepEqual(
    await page.evaluate(() =>
      [...window.approvals().querySelectorAll('[data-files] li')].map((item) => [
        item.textContent,
        item.hasAttribute('data-outside'),
      ])
    ),
    [
      ['package.json', false],
      ['index.js', false],
      [
        '/usr/local/share/pnpm/global/5/node_modules/pi-harbor-tides-evil/x.js outside the package',
        true,
      ],
    ]
  );
  assert.equal(await page.evaluate(() => window.card().dir), dir);
  assert.deepEqual(page.errors, []);
});

test('an extension approval never offers Always allow, even when the port sends always', async (t) => {
  const page = await open(t, 'none');
  await raise(page, extension({ always: true }));
  await ask(page);
  const card = await page.evaluate(() => window.card());
  assert.deepEqual(card.actions, [deny, later, once]);
  await page.evaluate(() => {
    const element = window.$('slicc-app', 'slicc-approvals');
    return element.decide(window.model.approvals.list()[0], 'always').then(() => true);
  });
  assert.deepEqual(await page.evaluate(() => window.model.approvals.decisions), []);
  assert.deepEqual(page.errors, []);
});

test('Escape and Later hide an extension request without deciding it, it stays in Approvals, and a new hash asks again', async (t) => {
  const page = await open(t, 'none');
  await raise(page, extension());
  await ask(page);
  await page.press('Escape');
  await page.until(() => !window.approvals().querySelector('dialog'));
  await raise(page, {
    id: 'apr-sudo',
    kind: 'sudo',
    requester: { kind: 'agent', name: 'docs-pass', agentId: 'scoop-docs' },
    command: 'ls /etc',
    cwd: '/',
    expiresAt: Date.now() + 300000,
    always: false,
  });
  await page.until(() => window.approvals().querySelector('dialog')?.dataset.kind === 'sudo');
  await clickApproval(page, 'deny');
  await page.until(() => !window.approvals().querySelector('dialog'));
  assert.deepEqual(await page.evaluate(() => window.model.approvals.decisions), [
    ['apr-sudo', 'deny'],
  ]);
  assert.deepEqual(
    await page.evaluate(() => window.model.approvals.list().map((item) => item.id)),
    [id]
  );
  await raise(page, extension({ integrity: other }));
  await ask(page);
  assert.equal(await page.evaluate(() => window.card().hash), other);
  await clickApproval(page, 'later');
  await page.until(() => !window.approvals().querySelector('dialog'));
  await new Promise((resolve) => setTimeout(resolve, 100));
  assert.deepEqual(
    await page.evaluate(() => window.model.approvals.list().map((item) => item.id)),
    [id]
  );
  assert.equal(await page.evaluate(() => !!window.approvals().querySelector('dialog')), false);
  assert.deepEqual(await page.evaluate(() => window.model.approvals.decisions), [
    ['apr-sudo', 'deny'],
  ]);
  assert.deepEqual(page.errors, []);
});

test('a double-click on Later puts off one extension request, and the next stays until Later is clicked again', async (t) => {
  const page = await open(t, 'none');
  await page.evaluate(() => {
    window.$('slicc-app', 'slicc-approvals').arming = 1500;
    return true;
  });
  await raise(page, extension());
  await raise(page, extension({ id: next }));
  await ask(page);
  const laterAt = () =>
    page.evaluate(() => {
      const box = window.approvals().querySelector('[data-action=later]').getBoundingClientRect();
      return { x: box.left + box.width / 2, y: box.top + box.height / 2 };
    });
  const point = await laterAt();
  const click = async (clickCount) => {
    for (const type of ['mousePressed', 'mouseReleased'])
      await page.send('Input.dispatchMouseEvent', { type, ...point, button: 'left', clickCount });
  };
  await click(1);
  await click(2);
  await new Promise((resolve) => setTimeout(resolve, 100));
  assert.equal(
    await page.evaluate(() => window.approvals().querySelector('dialog')?.dataset.approval),
    next
  );
  assert.deepEqual(await laterAt(), point);
  assert.deepEqual(await page.evaluate(() => window.card().disabled), []);
  await clickApproval(page, 'later');
  await page.until(() => !window.approvals().querySelector('dialog'));
  assert.deepEqual(
    await page.evaluate(() => window.model.approvals.list().map((item) => item.id)),
    [id, next]
  );
  assert.deepEqual(await page.evaluate(() => window.model.approvals.decisions), []);
  assert.deepEqual(page.errors, []);
});

test('Later by keyboard needs no arming delay', async (t) => {
  const page = await open(t, 'none');
  await page.evaluate(() => {
    window.$('slicc-app', 'slicc-approvals').arming = 60_000;
    return true;
  });
  await raise(page, extension());
  await page.until(() => window.approvals().activeElement?.dataset.action === 'deny');
  await page.press('Tab');
  await page.until(() => window.approvals().activeElement?.dataset.action === 'later');
  await page.press('Enter');
  await page.until(() => !window.approvals().querySelector('dialog'));
  assert.deepEqual(await page.evaluate(() => window.model.approvals.decisions), []);
  assert.deepEqual(page.errors, []);
});

test('a time-limited request shows before an extension request, even one already showing, which comes back after it', async (t) => {
  const page = await open(t, 'none');
  await raise(page, extension());
  await ask(page);
  await raise(page, {
    id: 'apr-guest',
    kind: 'guest-tool',
    requester: { kind: 'guest', name: 'Robin', where: 'guest link' },
    tool: 'read',
    summary: 'read /workspace/notes.md',
    expiresAt: Date.now() + 300000,
    always: false,
  });
  await page.until(() => window.approvals().querySelector('dialog')?.dataset.kind === 'guest-tool');
  assert.equal(
    await page.evaluate(() => window.approvals().querySelector('[data-more]')?.textContent),
    '1 more request is waiting.'
  );
  await clickApproval(page, 'deny');
  await ask(page);
  assert.equal(await page.evaluate(() => window.card().kind), 'extension');
  assert.deepEqual(await page.evaluate(() => window.model.approvals.decisions), [
    ['apr-guest', 'deny'],
  ]);
  assert.deepEqual(page.errors, []);
});

test('an ended extension approval reads as answered elsewhere or ended, never timed out', async (t) => {
  const page = await open(t, 'extension');
  await ask(page);
  const gone = async (reason) => {
    await page.until(
      (reason) => window.approvals().querySelector('dialog')?.dataset.gone === reason,
      reason
    );
    return page.evaluate(() => ({
      title: window.approvals().querySelector('h2').textContent,
      package: window.approvals().querySelector('[data-package]').textContent,
      hash: window.approvals().querySelector('[data-integrity]').textContent,
      timer: window.approvals().querySelector('[data-timer]')?.textContent ?? null,
      actions: [...window.approvals().querySelectorAll('[slot=button]')].map(
        (button) => button.dataset.action
      ),
    }));
  };
  await page.evaluate((id) => window.model.approvals.end(id, 'answered'), id);
  assert.deepEqual(await gone('elsewhere'), {
    title: 'Answered elsewhere',
    package: 'pi-harbor-tides',
    hash: integrity,
    timer: null,
    actions: ['close'],
  });
  await clickApproval(page, 'close');
  await page.until(() => !window.approvals().querySelector('dialog'));
  await raise(page, extension());
  await ask(page);
  await page.evaluate((id) => window.model.approvals.end(id, 'expired'), id);
  assert.deepEqual(await gone('expired'), {
    title: 'Extension request ended',
    package: 'pi-harbor-tides',
    hash: integrity,
    timer: null,
    actions: ['close'],
  });
  await clickApproval(page, 'close');
  await raise(page, extension());
  await ask(page);
  await page.evaluate((id) => window.model.approvals.end(id, 'withdrawn'), id);
  await page.until(() => !window.approvals().querySelector('dialog'));
  assert.deepEqual(await page.evaluate(() => window.model.approvals.decisions), []);
  assert.deepEqual(page.errors, []);
});

const rowOf = (page) =>
  page.evaluate((id) => {
    const row = window.row(id);
    const children = [...row.children];
    const at = (selector) => children.findIndex((child) => child.matches(selector));
    return {
      kind: row.dataset.kind,
      label: window.inRow(id, '.kind').textContent,
      requester: window.inRow(id, '[data-requester]').textContent,
      summary: window.inRow(id, '[data-summary]').textContent,
      title: window.inRow(id, '[data-summary]').getAttribute('title'),
      digest: window.inRow(id, 'details[data-integrity] summary')?.textContent ?? null,
      place: window.inRow(id, '[data-place]')?.textContent ?? null,
      registers: window.inRow(id, '[data-registers]')?.textContent ?? null,
      files: [...row.querySelectorAll('[data-files] li')].map((item) => item.textContent),
      warning: window.inRow(id, '[data-extension-warning]')?.textContent ?? null,
      hint: window.inRow(id, '[data-allow-hint]')?.textContent ?? null,
      order: [at('[data-details]'), at('[data-extension-warning]'), at('.actions')],
      level: !!window.inRow(id, '[data-level]'),
      badge: window.inRow(id, '[data-badge]').textContent.trim(),
      actions: [...row.querySelectorAll('[data-decision]')].map((button) => [
        button.dataset.action,
        button.textContent.trim(),
        button.hasAttribute('disabled'),
      ]),
    };
  }, id);

async function panelOnly(t, scenario) {
  const page = await openPanel(chrome, t, scenario);
  if (scenario === 'history') await answerDialog(page);
  await showPanel(page);
  await page.evaluate(() => {
    window.$('slicc-app', 'slicc-approvals').remove();
    return true;
  });
  return page;
}

test('in the Approvals panel an open extension row shows the disclosure before Allow once, and the digest opens', async (t) => {
  const page = await openPanel(chrome, t);
  await answerDialog(page);
  await showPanel(page);
  await raise(page, extension());
  await page.until((id) => !!window.row(id), id);
  const row = await rowOf(page);
  assert.deepEqual(row, {
    kind: 'extension',
    label: 'Extension',
    requester: 'you',
    summary: 'pi-harbor-tides@1.4.2',
    title: null,
    digest: 'sha256 7c4e1a9b2d3f',
    place: `in ${dir}`,
    registers: found,
    files: ['package.json', 'index.js', 'lib/tides.js'],
    warning,
    hint: null,
    order: row.order,
    level: false,
    badge: 'Open',
    actions: [
      ['deny', 'Deny', false],
      ['once', 'Allow this version', false],
    ],
  });
  assert.ok(row.order[0] >= 0 && row.order[0] < row.order[1] && row.order[1] < row.order[2]);
  await page.until(
    (id) =>
      window.dialog()?.dataset.approval === id && window.dialog().dataset.kind === 'extension',
    id
  );
  await clickApproval(page, 'deny');
  await page.until(() => !window.dialog());
  assert.deepEqual(await page.evaluate(() => window.model.approvals.decisions), [
    ['apr-open', 'deny'],
    [id, 'deny'],
  ]);
  await filter(page, 'decided');
  await page.until((id) => window.inRow(id, '[data-badge]')?.textContent.trim() === 'Denied', id);
  await press(page, (id) => window.inRow(id, 'details[data-integrity] summary'), id);
  await page.until((id) => window.inRow(id, 'details[data-integrity]').open, id);
  assert.equal(
    await page.evaluate((id) => window.inRow(id, 'details[data-integrity] code').textContent, id),
    integrity
  );
  assert.deepEqual(page.errors, []);
});

test('in the Approvals panel a masked row can only be denied, and a hash replaced under the same id re-arms Allow once', async (t) => {
  const page = await panelOnly(t, 'history');
  await raise(page, { ...extension(), ...masked });
  await page.until((id) => !!window.row(id), id);
  const shown = await rowOf(page);
  assert.deepEqual(
    [shown.summary, shown.digest, shown.place, shown.files, shown.hint, shown.actions],
    [
      'Package details aren’t available.',
      null,
      null,
      [],
      unavailable,
      [
        ['deny', 'Deny', false],
        ['once', 'Allow this version', true],
      ],
    ]
  );
  await page.evaluate(
    (id) =>
      window
        .panel()
        .decide(id, 'once')
        .then(() => true),
    id
  );
  assert.deepEqual(await page.evaluate(() => window.model.approvals.decisions), [
    ['apr-open', 'deny'],
  ]);
  await raise(page, extension());
  await page.until(
    (id) => window.inRow(id, '[data-summary]')?.textContent === 'pi-harbor-tides@1.4.2',
    id
  );
  await armed(page, '[data-decision]');
  const point = await page.evaluate((id) => {
    const button = window.inRow(id, '[data-action=once]');
    button.scrollIntoView({ block: 'center' });
    const box = button.getBoundingClientRect();
    return { x: box.left + box.width / 2, y: box.top + box.height / 2 };
  }, id);
  await raise(page, extension({ integrity: other }));
  for (const type of ['mousePressed', 'mouseReleased'])
    await page.send('Input.dispatchMouseEvent', {
      type,
      x: point.x,
      y: point.y,
      button: 'left',
      clickCount: 1,
    });
  await page.until(
    (id) => window.inRow(id, 'details[data-integrity] code')?.textContent.startsWith('0123'),
    id
  );
  await new Promise((resolve) => setTimeout(resolve, 100));
  assert.deepEqual(await page.evaluate(() => window.model.approvals.decisions), [
    ['apr-open', 'deny'],
  ]);
  await armed(page, '[data-decision]');
  await press(page, (id) => window.inRow(id, '[data-action=once]'), id);
  await page.until(() => window.model.approvals.decisions.length === 2);
  assert.deepEqual(await page.evaluate(() => window.model.approvals.decisions), [
    ['apr-open', 'deny'],
    [id, 'once'],
  ]);
  await filter(page, 'decided');
  await page.until((id) => window.inRow(id, '[data-badge]')?.textContent.trim() === 'Allowed', id);
  assert.deepEqual(page.errors, []);
});

test('in the Approvals panel Allow once goes through when history and list differ only in what is not the package', async (t) => {
  const page = await panelOnly(t, 'history');
  await page.evaluate((id) => {
    const approvals = window.model.approvals;
    const history = approvals.history;
    approvals.history = () =>
      history().map((record) =>
        record.approval.id === id
          ? {
              ...record,
              approval: {
                ...record.approval,
                requester: { ...record.approval.requester, where: 'Studio Mac' },
                files: [...record.approval.files].reverse(),
              },
            }
          : record
      );
    return true;
  }, id);
  await raise(page, extension());
  await page.until(
    (id) => window.inRow(id, '[data-summary]')?.textContent === 'pi-harbor-tides@1.4.2',
    id
  );
  await armed(page, '[data-decision]');
  await press(page, (id) => window.inRow(id, '[data-action=once]'), id);
  await page.until(() => window.model.approvals.decisions.length === 2);
  assert.deepEqual(await page.evaluate(() => window.model.approvals.decisions), [
    ['apr-open', 'deny'],
    [id, 'once'],
  ]);
  assert.deepEqual(page.errors, []);
});

test('in the Approvals panel a malformed extension record is skipped and the others still render and decide', async (t) => {
  const page = await panelOnly(t, 'history');
  await page.evaluate((valid) => {
    window.model.approvals.raise({ ...valid, id: 'ext-broken', requester: null, createdAt: 'x' });
    window.model.approvals.raise({ ...valid, createdAt: Date.now() });
    return true;
  }, extension());
  await page.until((id) => !!window.row(id), id);
  assert.deepEqual(await page.evaluate(() => window.ids()), [id]);
  await armed(page, '[data-decision]');
  await press(page, (id) => window.inRow(id, '[data-action=once]'), id);
  await page.until(() => window.model.approvals.decisions.length === 2);
  assert.deepEqual(await page.evaluate(() => window.model.approvals.decisions), [
    ['apr-open', 'deny'],
    [id, 'once'],
  ]);
  await filter(page, 'decided');
  await page.until((id) => !!window.row(id) && !!window.row('apr-open'), id);
  assert.equal(await page.evaluate(() => !!window.row('ext-broken')), false);
  assert.deepEqual(page.errors, []);
});

test('on a watching device an extension approval is a notice with no deadline, and no dialog shows', async (t) => {
  const page = await open(t, 'follower');
  assert.equal(await page.evaluate(() => typeof window.model.approvals.decide), 'undefined');
  await page.evaluate(
    (valid, masked) => {
      const approvals = window.model.approvals;
      approvals.raise({ ...valid, id: 'ext-broken', requester: null, createdAt: 'x' });
      approvals.raise({ ...valid, createdAt: Date.now() });
      approvals.raise({ ...valid, ...masked, id: 'ext-masked', createdAt: Date.now() });
      window.notice = (id) =>
        window.$(
          'slicc-app',
          'slicc-dock',
          'slicc-chat',
          'slicc-notices',
          `[data-approval-notice="${id}"]`
        );
      return true;
    },
    extension(),
    masked
  );
  await page.until((id) => !!window.notice(id) && !!window.notice('ext-masked'), id);
  const notice = (id) =>
    page.evaluate((id) => {
      const notice = window.notice(id);
      return [
        notice.dataset.approvalKind,
        notice.querySelector('.title').textContent,
        ...[...notice.querySelectorAll('p')].map((p) => p.textContent),
      ];
    }, id);
  assert.deepEqual(await notice(id), [
    'extension',
    'Waiting for approval of a pi extension',
    'pi-harbor-tides@1.4.2 · sha256 7c4e1a9b2d3f',
    found,
    'It waits for an owner device to answer.',
  ]);
  assert.deepEqual(await notice('ext-masked'), [
    'extension',
    'Waiting for approval of a pi extension',
    'Package details aren’t available.',
    'It waits for an owner device to answer.',
  ]);
  assert.equal(await page.evaluate(() => !!window.notice('ext-broken')), false);
  assert.equal(await page.evaluate(() => !!window.approvals().querySelector('dialog')), false);
  assert.deepEqual(page.errors, []);
});
