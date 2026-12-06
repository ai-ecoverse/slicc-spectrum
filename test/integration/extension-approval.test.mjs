import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import { clickApproval, waitApprovalArmed } from './approval-click.mjs';
import { answerDialog, filter, open as openPanel, shot, showPanel } from './approvals-page.mjs';
import { launch } from './chrome.mjs';

const chrome = await launch();
after(() => chrome.close());

const id = 'ext-harbor-tides';
const integrity = '7c4e1a9b2d3f60587e9a1b2c3d4e5f60718293a4b5c6d7e8f90a1b2c3d4e5f6a';
const dir = '/usr/local/share/pnpm/global/5/node_modules/pi-harbor-tides';
const found = 'Found in its code: tools tide_table, harbor_log; events tool_call; APIs exec';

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
      return {
        kind: root.querySelector('dialog')?.dataset.kind,
        variant: root.querySelector('sp-alert-dialog')?.getAttribute('variant'),
        title: text('h2'),
        body: text('#asking'),
        extension: text('[data-extension]'),
        hash: root.querySelector('[data-integrity]')?.getAttribute('title') ?? null,
        registers: text('[data-registers]'),
        warning: text('[data-extension-warning]'),
        dir: text('[data-dir]'),
        files: [...root.querySelectorAll('[data-files] li')].map((item) => item.textContent),
        notes: !!root.querySelector('[data-notes]'),
        timer: text('[data-timer]'),
        waits: text('[data-waits]'),
        actions: [...root.querySelectorAll('[slot=button]')].map((button) => [
          button.dataset.action,
          button.textContent.trim(),
        ]),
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

test('an extension approval shows its package, short hash and findings, no timer, and allows once', async (t) => {
  const page = await open(t, 'extension');
  await ask(page);
  assert.deepEqual(await page.evaluate(() => window.card()), {
    kind: 'extension',
    variant: 'warning',
    title: 'Load a pi extension?',
    body: 'The agent wants to load this pi extension:',
    extension: 'pi-harbor-tides@1.4.2 · sha256 7c4e1a9b2d3f',
    hash: integrity,
    registers: found,
    warning:
      'Its code runs inside the agent, with the agent’s access. A changed file or an upgrade asks again.',
    dir: `In ${dir}:`,
    files: ['package.json', 'index.js', 'lib/tides.js'],
    notes: false,
    timer: null,
    waits: 'It waits until you answer.',
    actions: [
      ['deny', 'Deny'],
      ['once', 'Allow once'],
    ],
    focused: 'deny',
  });
  assert.equal(
    await page.evaluate(() => window.approvals().textContent.includes('automatically')),
    false
  );
  await shot(page, 'extension-approval');
  await clickApproval(page, 'once');
  await page.until(() => !window.approvals().querySelector('dialog'));
  assert.deepEqual(await page.evaluate(() => window.model.approvals.decisions), [[id, 'once']]);
  assert.deepEqual(page.errors, []);
});

test('an extension approval never offers Always allow, even when the port sends always', async (t) => {
  const page = await open(t, 'none');
  await raise(page, extension({ always: true }));
  await ask(page);
  const card = await page.evaluate(() => window.card());
  assert.deepEqual(card.actions, [
    ['deny', 'Deny'],
    ['once', 'Allow once'],
  ]);
  await page.evaluate(() => {
    const element = window.$('slicc-app', 'slicc-approvals');
    return element.decide(window.model.approvals.list()[0], 'always').then(() => true);
  });
  assert.deepEqual(await page.evaluate(() => window.model.approvals.decisions), []);
  await page.press('Escape');
  await page.until(() => !window.approvals().querySelector('dialog'));
  assert.deepEqual(await page.evaluate(() => window.model.approvals.decisions), [[id, 'deny']]);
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
      extension: window.approvals().querySelector('[data-extension]').textContent,
      timer: window.approvals().querySelector('[data-timer]')?.textContent ?? null,
      actions: [...window.approvals().querySelectorAll('[slot=button]')].map(
        (button) => button.dataset.action
      ),
    }));
  };
  await page.evaluate((id) => window.model.approvals.end(id, 'answered'), id);
  assert.deepEqual(await gone('elsewhere'), {
    title: 'Answered elsewhere',
    extension: 'pi-harbor-tides@1.4.2 · sha256 7c4e1a9b2d3f',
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
    extension: 'pi-harbor-tides@1.4.2 · sha256 7c4e1a9b2d3f',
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

test('in the Approvals panel an extension is an Extension row with its package, hash and findings', async (t) => {
  const page = await openPanel(chrome, t);
  await answerDialog(page);
  await showPanel(page);
  await raise(page, extension());
  await page.until((id) => !!window.row(id), id);
  assert.deepEqual(
    await page.evaluate(
      (id) => ({
        kind: window.row(id).dataset.kind,
        label: window.inRow(id, '.kind').textContent,
        requester: window.inRow(id, '[data-requester]').textContent,
        summary: window.inRow(id, '[data-summary]').textContent,
        hash: window.inRow(id, '[data-summary]').getAttribute('title'),
        place: window.inRow(id, '[data-place]').textContent,
        level: !!window.inRow(id, '[data-level]'),
        badge: window.inRow(id, '[data-badge]').textContent.trim(),
        actions: [...window.row(id).querySelectorAll('[data-decision]')].map(
          (button) => button.dataset.action
        ),
      }),
      id
    ),
    {
      kind: 'extension',
      label: 'Extension',
      requester: 'you',
      summary: 'pi-harbor-tides@1.4.2 · sha256 7c4e1a9b2d3f',
      hash: integrity,
      place: `${found} · in ${dir}`,
      level: false,
      badge: 'Open',
      actions: ['deny', 'once'],
    }
  );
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
  assert.deepEqual(page.errors, []);
});

test('without decide, an extension approval is a notice with no deadline, and no dialog shows', async (t) => {
  const page = await open(t, 'none');
  await page.evaluate(() => {
    window.model.approvals.decide = undefined;
    return true;
  });
  await raise(page, extension());
  await page.evaluate(() => {
    window.notice = () =>
      window.$(
        'slicc-app',
        'slicc-dock',
        'slicc-chat',
        'slicc-notices',
        '[data-approval-kind=extension]'
      );
    return true;
  });
  await page.until(() => !!window.notice());
  assert.deepEqual(
    await page.evaluate(() => {
      const notice = window.notice();
      return [
        notice.dataset.approvalNotice,
        notice.querySelector('.title').textContent,
        ...[...notice.querySelectorAll('p')].map((p) => p.textContent),
      ];
    }),
    [
      id,
      'Waiting for approval of a pi extension',
      'pi-harbor-tides@1.4.2 · sha256 7c4e1a9b2d3f',
      found,
      "It waits for the owner's answer.",
    ]
  );
  assert.equal(await page.evaluate(() => !!window.approvals().querySelector('dialog')), false);
  assert.deepEqual(page.errors, []);
});
