import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import { launch } from './chrome.mjs';

const chrome = await launch();
after(() => chrome.close());

const reason = 'It reads a file and changes nothing.';
const mara = { kind: 'guest', name: 'Seat 2 (Mara)' };
const guest = { requester: mara, agentId: 'cone-sliccy', agentName: 'sliccy' };
const cone = { kind: 'user', name: 'cone', where: 'Terminal 2' };
const sudo = { kind: 'sudo', requester: cone, command: 'jq .rules /etc/slicc/policy.toml' };

const cases = [
  ['sudo level 1', { ...sudo, always: true, verdict: { level: 1, aligned: true, reason } }],
  ['sudo level 2', { ...sudo, verdict: { level: 2, aligned: true, reason } }],
  ['sudo level 3', { ...sudo, verdict: { level: 3, aligned: false, reason } }],
  ['sudo checking', { ...sudo, judging: true }],
  ['sudo no verdict', { ...sudo, verdictError: 'The check didn’t answer in time.' }],
  [
    'guest message',
    { ...guest, kind: 'guest-message', text: 'Tidy the schedule.', verdict: { level: 1, reason } },
  ],
  [
    'guest tool',
    {
      ...guest,
      kind: 'guest-tool',
      tool: 'read_file',
      summary: '/workspace/harbor/schedule.csv',
      always: true,
      verdict: { level: 1, aligned: true, reason },
    },
  ],
  [
    'capture',
    {
      ...guest,
      kind: 'capture',
      detail: { what: 'screen', mode: 'video', seconds: 10, microphone: true, program: 'media' },
      verdict: { level: 2, aligned: true, reason },
    },
  ],
];

for (const width of [1440, 700, 420]) {
  test(`every verdict box hugs its text at ${width}`, async (t) => {
    const page = await chrome.page(t);
    await page.goto('/ui/?delay=0&color=light&approvals=none');
    await page.until(() => window.ready === true);
    await page.send('Emulation.setDeviceMetricsOverride', {
      width,
      height: 900,
      deviceScaleFactor: 1,
      mobile: false,
    });
    t.after(() => page.send('Emulation.clearDeviceMetricsOverride').catch(() => {}));
    const seen = [];
    for (const [name, approval] of cases) {
      const id = name.replaceAll(' ', '-');
      await page.evaluate(
        (id, approval) => {
          const now = Date.now();
          window.model.approvals.raise({
            always: false,
            ...approval,
            id,
            createdAt: now,
            expiresAt: now + 300_000,
          });
          return true;
        },
        id,
        approval
      );
      await page.until(
        (id) =>
          !!window
            .$('slicc-app', 'slicc-approvals')
            .shadowRoot.querySelector(`dialog[data-approval="${id}"] .judged`),
        id
      );
      seen.push(
        await page.evaluate((name) => {
          const root = window.$('slicc-app', 'slicc-approvals').shadowRoot;
          const box = root.querySelector('.judged');
          const style = getComputedStyle(box);
          const text = box.querySelector('p').getBoundingClientRect();
          const notes = root.querySelector('[data-notes]').getBoundingClientRect();
          const padding = parseFloat(style.paddingTop) + parseFloat(style.paddingBottom);
          return {
            name,
            extra: Math.round(box.getBoundingClientRect().height - text.height - padding),
            room: notes.height > text.height + padding,
          };
        }, name)
      );
      await page.evaluate((id) => window.model.approvals.end(id, 'withdrawn'), id);
    }
    assert.deepEqual(
      seen.map(({ name, extra, room }) => ({ name, extra, room })),
      cases.map(([name]) => ({ name, extra: 0, room: true })),
      JSON.stringify(seen)
    );
    assert.deepEqual(page.errors, []);
  });
}
