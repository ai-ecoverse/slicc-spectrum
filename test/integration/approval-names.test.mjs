import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import { clickApproval } from './approval-click.mjs';
import { answerDialog, armed, open, press, showPanel } from './approvals-page.mjs';
import { launch } from './chrome.mjs';

const chrome = await launch();
after(() => chrome.close());

const hidden = {
  agent: 'docs\u00a0pa\u200bss',
  guest: 'Ma\u2060ra\u00a0',
  where: 'Term\u202einal\u00a02',
};
const marked = {
  agent: 'docsU+00A0paU+200Bss',
  guest: 'MaU+2060raU+00A0',
  where: 'TermU+202EinalU+00A02',
};
const plain = { agent: 'docs-pass', guest: 'Mara', where: 'Terminal 2' };
const emoji = '\u{1F469}\u200d\u{1F4BB} dev';

const always = 'without asking again.';
const extension = '/usr/local/share/pi-tides';

const kinds = [
  {
    id: 'sudo',
    decision: 'always',
    approval: ({ agent, where }) => ({
      kind: 'sudo',
      requester: { kind: 'agent', name: agent, agentId: 'scoop-docs', where },
      command: 'apt install jq',
      always: true,
      verdict: { level: 1, reason: 'It installs a package.' },
    }),
    asking: ({ agent, where }) => `${agent} wants to run this with sudo in ${where}:`,
    hint: ({ agent }) => `Always allow lets ${agent} run exactly this command with sudo ${always}`,
    who: ({ agent, where }) => `${agent} in ${where}`,
    notice: ({ agent, where }) =>
      `${agent} wants to run this with sudo in ${where}: sudo apt install jq`,
  },
  {
    id: 'guest-message',
    decision: 'always',
    approval: ({ agent, guest }) => ({
      kind: 'guest-message',
      requester: { kind: 'guest', name: guest },
      agentId: 'scoop-docs',
      agentName: agent,
      text: 'Is the pier map up to date?',
      always: true,
    }),
    asking: ({ agent, guest }) => `${guest} wants to send this to ${agent}:`,
    hint: ({ agent, guest }) => `Always allow lets ${guest} send messages to ${agent} ${always}`,
    who: ({ guest }) => guest,
    notice: ({ agent, guest }) => `${guest}'s message to ${agent} waits for the owner's approval.`,
  },
  {
    id: 'guest-tool',
    decision: 'always',
    approval: ({ agent, guest }) => ({
      kind: 'guest-tool',
      requester: { kind: 'guest', name: guest },
      agentId: 'scoop-docs',
      agentName: agent,
      tool: 'fetch',
      summary: 'GET https://tides.example/api/harbor',
      always: true,
    }),
    asking: ({ agent, guest }) => `${agent} wants to run fetch for ${guest}:`,
    hint: ({ agent, guest }) =>
      `Always allow lets ${agent} run exactly this fetch call for ${guest} ${always}`,
    who: ({ guest }) => guest,
    notice: ({ agent, guest }) =>
      `${agent} wants to run fetch for ${guest}, which waits for the owner's approval.`,
  },
  {
    id: 'capture',
    decision: 'always',
    approval: ({ agent, guest }) => ({
      kind: 'capture',
      requester: { kind: 'guest', name: guest },
      agentId: 'scoop-docs',
      agentName: agent,
      detail: { what: 'camera', mode: 'still', program: 'media' },
      always: true,
    }),
    asking: ({ agent, guest }) => `${agent} wants to use your camera for ${guest}:`,
    hint: ({ agent, guest }) =>
      `Always allow lets ${agent} take photos with your camera for ${guest} ${always}`,
    who: ({ guest }) => guest,
    notice: ({ agent, guest }) =>
      `${agent} wants to use your camera for ${guest}, which waits for the owner's approval.`,
  },
  ...[
    ['url', 'wants this SLICC’s join URL. Anyone with it can ask to link to this SLICC.'],
    ['rotate', 'wants a new join URL. Linked devices move to it, and the old one stops working.'],
    ['unlink', 'wants to unlink Kitchen tablet from this SLICC.'],
  ].map(([op, rest]) => ({
    id: `tray-${op}`,
    decision: 'once',
    approval: ({ agent }) => ({
      kind: 'tray',
      op,
      requester: { kind: 'agent', name: agent, agentId: 'scoop-docs' },
      device: { id: 'device-kitchen', name: 'Kitchen tablet' },
    }),
    asking: ({ agent }) => `${agent} ${rest}`,
    who: ({ agent }) => agent,
    notice: ({ agent }) => `${agent} ${rest}`,
  })),
  {
    id: 'secret',
    decision: 'deny',
    approval: ({ agent, where }) => ({
      kind: 'secret',
      mode: 'enter',
      name: 'HARBOR_TOKEN',
      reveal: false,
      requester: { kind: 'agent', name: agent, where },
      process: { exe: '/usr/bin/fnox', argv: ['fnox', 'set', 'HARBOR_TOKEN'], cwd: '/home/cone' },
    }),
    asking: ({ agent, where }) => `${agent} ran this in ${where}:`,
    who: ({ agent, where }) => `${agent} in ${where}`,
    notice: ({ agent }) => `${agent} ran /usr/bin/fnox, which asks for a value for HARBOR_TOKEN.`,
  },
  {
    id: 'click',
    decision: 'once',
    approval: ({ agent }) => ({
      kind: 'click',
      subject: 'capture',
      what: 'screen',
      program: 'media',
      requester: { kind: 'agent', name: agent, agentId: 'scoop-docs' },
      title: 'Share your screen?',
      body: 'media wants to record your screen.',
      action: 'Choose what to share',
      here: true,
    }),
    asking: () => 'media wants to record your screen.',
    who: ({ agent }) => agent,
  },
  {
    id: 'extension',
    decision: 'deny',
    approval: ({ agent, where }) => ({
      kind: 'extension',
      requester: { kind: 'agent', name: agent, where },
      name: 'pi-tides',
      version: '1.4.2',
      integrity: '7c'.repeat(32),
      registers: 'tools tide_table',
      dir: extension,
      files: [`${extension}/index.js`],
      always: false,
    }),
    asking: () => 'The agent wants to load this pi extension:',
    who: ({ agent, where }) => `${agent} in ${where}`,
  },
];

async function raise(page, id, approval) {
  await page.evaluate(
    (id, approval) => {
      const now = Date.now();
      window.model.approvals.raise({ ...approval, id, createdAt: now, expiresAt: now + 300_000 });
      return true;
    },
    id,
    approval
  );
}

async function ready(t) {
  const page = await open(chrome, t);
  await answerDialog(page);
  await showPanel(page);
  await page.evaluate(() => {
    const port = window.model.approvals;
    const decide = port.decide.bind(port);
    window.sent = [];
    port.decide = (id, decision) => {
      window.sent.push([id, decision]);
      return decide(id, decision);
    };
    window.requester = (id) =>
      window.inRow(id, '[data-requester]')?.textContent.replace(/\s+$/, '') ?? null;
    return true;
  });
  return page;
}

const squeezed = (text) => text?.replace(/ /g, '');

async function description(page) {
  const { nodes } = await page.send('Accessibility.getFullAXTree');
  return nodes.find((node) => !node.ignored && node.role?.value === 'alertdialog')?.description
    ?.value;
}

async function decided(page, { id, decision, approval, asking, hint, who }, names, shown) {
  const value = approval(names);
  await raise(page, id, value);
  await page.until((id) => window.dialog()?.dataset.approval === id, id);
  assert.equal(
    await page.evaluate(() => window.dialog().querySelector('#asking').textContent),
    asking(shown),
    id
  );
  assert.equal(
    await page.evaluate(
      () => window.dialog().querySelector('[data-always-hint]')?.textContent ?? null
    ),
    hint?.(shown) ?? null,
    id
  );
  assert.equal(squeezed(await description(page)), squeezed(asking(shown)), id);
  await page.until((id) => window.requester(id) !== null, id);
  assert.equal(await page.evaluate((id) => window.requester(id), id), who(shown), id);
  await clickApproval(page, decision);
  await page.until(() => !window.dialog());
  assert.deepEqual(await page.evaluate(() => window.sent.splice(0)), [[id, decision]]);
  const record = await page.evaluate(
    (id) => window.model.approvals.history().find((record) => record.approval.id === id),
    id
  );
  assert.equal(record.state, decision === 'deny' ? 'rejected' : 'approved', id);
  assert.deepEqual(record.approval.requester, value.requester, id);
  assert.equal(record.approval.agentName, value.agentName, id);
}

async function past(page, list, shown) {
  await press(page, () => window.part('[data-filter="decided"]'));
  for (const { id, who } of list) {
    await page.until((id) => window.requester(id) !== null, id);
    assert.equal(await page.evaluate((id) => window.requester(id), id), who(shown), id);
  }
}

for (const [title, names, shown] of [
  ['hidden characters in names are marked', hidden, marked],
  ['ordinary names look the same', plain, plain],
]) {
  test(`${title} in every approval question, its Always allow hint and the history`, async (t) => {
    const page = await ready(t);
    for (const kind of kinds) await decided(page, kind, names, shown);
    await past(page, kinds, shown);
    assert.deepEqual(page.errors, []);
  });

  test(`${title} in the waiting notices of a page that can’t decide`, async (t) => {
    const page = await open(chrome, t, 'none');
    await page.evaluate(() => {
      window.model.approvals.decide = undefined;
      window.notice = (id) =>
        window
          .$('slicc-app', 'slicc-dock', 'slicc-chat', 'slicc-notices')
          ?.shadowRoot.querySelector(`[data-approval-notice="${id}"] p`)?.textContent ?? null;
      return true;
    });
    for (const { id, approval, notice } of kinds.filter((kind) => kind.notice)) {
      await raise(page, id, approval(names));
      await page.until((id) => window.notice(id) !== null, id);
      assert.equal(await page.evaluate((id) => window.notice(id), id), notice(shown), id);
    }
    assert.deepEqual(page.errors, []);
  });

  test(`${title} when a timed-out request is run later`, async (t) => {
    const page = await ready(t);
    await raise(page, 'late', kinds[0].approval(names));
    await page.until(() => window.dialog()?.dataset.approval === 'late');
    await page.evaluate(() => {
      window.model.approvals.end('late', 'expired');
      return true;
    });
    await page.until(() => window.dialog()?.dataset.gone === 'expired');
    assert.equal(
      await page.evaluate(() => window.dialog().querySelector('#asking').textContent),
      kinds[0].asking(shown)
    );
    await clickApproval(page, 'close');
    await page.until(() => !window.dialog());
    await press(page, () => window.part('[data-filter="timed-out"]'));
    await press(page, () => window.inRow('late', '[data-action=run-now]'));
    await page.until(() => window.part('dialog[data-run-confirm]')?.open);
    assert.deepEqual(
      await page.evaluate(() =>
        ['p', '[data-warning]'].map(
          (selector) => window.part('dialog[data-run-confirm]').querySelector(selector).textContent
        )
      ),
      [
        `${shown.agent} in ${shown.where} asked to run this with sudo less than a minute ago, and nobody answered in time:`,
        `Runs as root now, without a terminal or input. ${shown.agent} will be told when it starts and when it ends.`,
      ]
    );
    await armed(page, 'dialog [slot=button]');
    await press(page, () => window.part('dialog [data-action=run-confirm]'));
    await page.until(() => window.model.approvals.past.runs.length === 1);
    assert.deepEqual(await page.evaluate(() => window.model.approvals.past.runs), ['late']);
    assert.deepEqual(page.errors, []);
  });
}

test('an emoji in a name stays whole in every question, its hint and the history', async (t) => {
  const page = await ready(t);
  const names = { agent: emoji, guest: emoji, where: emoji };
  for (const { id, approval, asking, hint, who } of kinds) {
    await raise(page, id, approval(names));
    await page.until((id) => window.dialog()?.dataset.approval === id, id);
    assert.deepEqual(
      await page.evaluate(() => [
        window.dialog().querySelector('#asking').textContent,
        window.dialog().querySelector('[data-always-hint]')?.textContent ?? null,
      ]),
      [asking(names), hint?.(names) ?? null],
      id
    );
    await page.until((id) => window.requester(id) !== null, id);
    assert.equal(await page.evaluate((id) => window.requester(id), id), who(names), id);
    await clickApproval(page, 'deny');
    await page.until(() => !window.dialog());
  }
  assert.deepEqual(page.errors, []);
});

test('an emoji in a name stays whole in the waiting notices', async (t) => {
  const page = await open(chrome, t, 'none');
  await page.evaluate(() => {
    window.model.approvals.decide = undefined;
    window.notice = (id) =>
      window
        .$('slicc-app', 'slicc-dock', 'slicc-chat', 'slicc-notices')
        ?.shadowRoot.querySelector(`[data-approval-notice="${id}"] p`)?.textContent ?? null;
    return true;
  });
  const names = { agent: emoji, guest: emoji, where: emoji };
  for (const { id, approval, notice } of kinds.filter((kind) => kind.notice)) {
    await raise(page, id, approval(names));
    await page.until((id) => window.notice(id) !== null, id);
    assert.equal(await page.evaluate((id) => window.notice(id), id), notice(names), id);
  }
  assert.deepEqual(page.errors, []);
});

test('beside a whole emoji, a joiner in a name, a folder and a program is still marked', async (t) => {
  const page = await ready(t);
  const dev = '\u{1F469}\u200d\u{1F4BB}';
  const split = '\u{1F469}U+200D\u{1F4BB}';
  const agent = `${dev}\u200d do\u200dcs`;
  const shown = `${dev}U+200D doU+200Dcs`;
  const [sudo] = kinds;
  const names = { agent, where: 'Terminal 2' };
  await raise(page, 'cwd', {
    ...sudo.approval(names),
    cwd: `/work/${dev}`,
    alwaysScope: 'cwd',
  });
  await page.until(() => !!window.dialog()?.querySelector('[data-always-hint]'));
  assert.deepEqual(
    await page.evaluate(() => [
      window.dialog().querySelector('#asking').textContent,
      window.dialog().querySelector('[data-always-hint]').textContent,
    ]),
    [
      `${shown} wants to run this with sudo in Terminal 2:`,
      `Always allow lets ${shown} run exactly this command with sudo, in /work/${split}, without asking again.`,
    ]
  );
  await clickApproval(page, 'deny');
  await page.until(() => !window.dialog());
  await page.evaluate(() => {
    window.model.approvals.decide = undefined;
    return true;
  });
  const secret = kinds.find(({ id }) => id === 'secret').approval(names);
  await raise(page, 'exe', {
    ...secret,
    process: { ...secret.process, exe: `/usr/bin/${dev}` },
  });
  const read = () =>
    window
      .$('slicc-app', 'slicc-dock', 'slicc-chat', 'slicc-notices')
      ?.shadowRoot.querySelector('[data-approval-notice=exe] p')?.textContent;
  await page.until(read);
  assert.equal(
    await page.evaluate(read),
    `${shown} ran /usr/bin/${split}, which asks for a value for HARBOR_TOKEN.`
  );
  assert.deepEqual(page.errors, []);
});

for (const [title, name, shown] of [
  [
    'a hidden character in a device name is marked',
    'Kit\u200bchen\u00a0tablet',
    'KitU+200BchenU+00A0tablet',
  ],
  ['an ordinary device name looks the same', 'Kitchen tablet', 'Kitchen tablet'],
  ['an emoji in a device name stays whole', emoji, emoji],
]) {
  test(`${title} when it is to be unlinked, and the approval keeps the real one`, async (t) => {
    const page = await ready(t);
    const device = { id: 'device-kitchen', name };
    const unlink = kinds.find(({ id }) => id === 'tray-unlink');
    await raise(page, 'unlink', { ...unlink.approval(plain), device });
    await page.until(() => window.dialog()?.dataset.approval === 'unlink');
    await page.until(() => window.requester('unlink') !== null);
    assert.deepEqual(
      await page.evaluate(() => [
        window.dialog().querySelector('#title').textContent,
        window.dialog().querySelector('#asking').textContent,
      ]),
      [`Unlink ${shown}?`, `docs-pass wants to unlink ${shown} from this SLICC.`]
    );
    assert.ok(
      await page.evaluate(
        (text) => window.row('unlink').textContent.includes(text),
        `Unlink ${shown}?`
      )
    );
    const { nodes } = await page.send('Accessibility.getFullAXTree');
    assert.ok(
      nodes.some(
        (node) =>
          node.role?.value === 'alertdialog' &&
          squeezed(node.name?.value) === squeezed(`Unlink ${shown}?`)
      )
    );
    await clickApproval(page, 'once');
    await page.until(() => !window.dialog());
    assert.deepEqual(
      await page.evaluate(
        () =>
          window.model.approvals.history().find(({ approval }) => approval.id === 'unlink').approval
            .device
      ),
      device
    );
    assert.deepEqual(page.errors, []);
  });
}
