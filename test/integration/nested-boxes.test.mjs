import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import { answerDialog, filter, open as openApprovals, showPanel } from './approvals-page.mjs';
import { launch } from './chrome.mjs';

const chrome = await launch();
after(() => chrome.close());

const clear = 'rgba(0, 0, 0, 0)';

async function kitchen(t) {
  const page = await chrome.page(t);
  await page.goto(`/ui/?${new URLSearchParams({ delay: '5', color: 'light' })}`);
  await page.until(() => window.ready === true);
  await page.until(() => window.$('slicc-app', 'slicc-dock')?.api.panels.length > 0);
  await page.evaluate(() => window.model.agent.select('cone-kitchen'));
  await page.until(() => !!window.chatPart('#run-k-t16') && !!window.chatPart('details.lick'));
  await page.evaluate(() => {
    window.box = (node) => {
      const style = getComputedStyle(node);
      return {
        start: style.borderLeftStyle,
        top: style.borderTopStyle,
        background: style.backgroundColor,
      };
    };
    return true;
  });
  return page;
}

test('an open tool call shows its input and output on the step panel, split by a dashed rule, not in a box of their own', async (t) => {
  const page = await kitchen(t);
  await page.evaluate(async () => {
    const status = window.chatPart('#run-k-t16').closest('swc-response-status');
    if (!status.open)
      status.shadowRoot.querySelector('.swc-ResponseStatus-headerTrail--button').click();
    await new Promise((resolve) => setTimeout(resolve, 300));
    const step = window.chatPart('#run-k-t16');
    if (!step.hasAttribute('data-open')) step.querySelector('.run-toggle').click();
    return true;
  });
  await page.until(() => !window.chatPart('#detail-k-t16').hidden);
  const seen = await page.evaluate(() => ({
    panel: getComputedStyle(window.chatPart('#detail-k-t16')).backgroundColor,
    input: window.box(window.chatPart('#detail-k-t16 pre.input')),
    output: window.box(window.chatPart('#detail-k-t16 pre.output')),
  }));
  assert.notEqual(seen.panel, clear);
  assert.deepEqual(seen.input, { start: 'none', top: 'none', background: clear });
  assert.deepEqual(seen.output, { start: 'none', top: 'dashed', background: clear });
  assert.deepEqual(page.errors, []);
});

test('an open event shows its payload under a rule inside the event, not in a second box', async (t) => {
  const page = await kitchen(t);
  const seen = await page.evaluate(async () => {
    const lick = window.chatPart('details.lick:has(> pre)');
    lick.open = true;
    await new Promise((resolve) => setTimeout(resolve, 100));
    return { lick: window.box(lick), payload: window.box(lick.querySelector(':scope > pre')) };
  });
  assert.notEqual(seen.lick.start, 'none');
  assert.deepEqual(seen.payload, { start: 'none', top: 'solid', background: clear });
  assert.deepEqual(page.errors, []);
});

test('a permission request shows its command as a plain well, not a bordered box inside the card', async (t) => {
  const page = await kitchen(t);
  await page.until(() => !!window.chatPart('.decision[data-kind=approval] .command'));
  const seen = await page.evaluate(() => ({
    card: window.box(window.chatPart('.decision[data-kind=approval]')),
    command: window.box(window.chatPart('.decision[data-kind=approval] .command')),
  }));
  assert.equal(seen.card.start, 'solid');
  assert.equal(seen.command.start, 'none');
  assert.equal(seen.command.top, 'none');
  assert.notEqual(seen.command.background, clear);
  assert.deepEqual(page.errors, []);
});

test('the Approvals panel lists requests between rules instead of in boxes', async (t) => {
  const page = await openApprovals(chrome, t);
  await answerDialog(page);
  await showPanel(page);
  await filter(page, 'decided');
  await page.until(() => window.ids().length > 2);
  const seen = await page.evaluate(() =>
    window.ids().map((id) => {
      const row = window.row(id);
      const style = getComputedStyle(row);
      const rule = getComputedStyle(row, '::before');
      return {
        start: style.borderLeftStyle,
        top: style.borderTopStyle,
        background: style.backgroundColor,
        rule: rule.content === 'none' ? null : [rule.blockSize, rule.backgroundColor],
      };
    })
  );
  const [first, ...rest] = seen;
  assert.deepEqual(first, { start: 'none', top: 'none', background: clear, rule: null });
  for (const row of rest) {
    assert.deepEqual(row.rule?.[0], '1px');
    assert.notEqual(row.rule?.[1], clear);
    assert.deepEqual({ ...row, rule: null }, first);
  }
  assert.deepEqual(page.errors, []);
});

test('a run under a timed-out request is set off by space, not by a rule that looks like the next request', async (t) => {
  const page = await openApprovals(chrome, t);
  await answerDialog(page);
  await showPanel(page);
  await filter(page, 'timed-out');
  await page.until(() => !!window.part('.row .run'));
  const runs = await page.evaluate(() =>
    [...window.panel().shadowRoot.querySelectorAll('.row .run')].map(
      (run) => getComputedStyle(run).borderTopStyle
    )
  );
  assert.ok(runs.length > 0);
  assert.deepEqual(new Set(runs), new Set(['none']));
  assert.deepEqual(page.errors, []);
});

test('a code block in an opened scoop report keeps the chat’s code box', async (t) => {
  const page = await chrome.page(t);
  await page.goto(`/ui/?${new URLSearchParams({ delay: '0', color: 'light' })}`);
  await page.until(() => window.ready === true);
  await page.until(() => window.$('slicc-app', 'slicc-dock')?.api.panels.length > 0);
  await page.evaluate(() => window.model.agent.select('cone-harbor'));
  await page.until(() => !!window.chatPart('details.lick[data-id=m-h6]'));
  const seen = await page.evaluate(async () => {
    const lick = window.chatPart('details.lick[data-id=m-h6]');
    lick.open = true;
    await new Promise((resolve) => setTimeout(resolve, 100));
    const code = lick.querySelector('.report .text pre');
    const style = getComputedStyle(code);
    return {
      text: code.textContent.trim(),
      start: style.borderLeftStyle,
      background: style.backgroundColor,
      padding: style.paddingLeft,
      radius: style.borderTopLeftRadius,
      report: getComputedStyle(lick.querySelector(':scope > .report')).borderTopStyle,
    };
  });
  assert.equal(seen.text, 'wrangler deploy --env preview');
  assert.equal(seen.start, 'solid');
  assert.notEqual(seen.background, clear);
  assert.notEqual(seen.padding, '0px');
  assert.notEqual(seen.radius, '0px');
  assert.equal(seen.report, 'solid');
  assert.deepEqual(page.errors, []);
});
