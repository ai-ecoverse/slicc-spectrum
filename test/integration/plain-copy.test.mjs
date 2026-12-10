import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import { clickApproval } from './approval-click.mjs';
import { launch } from './chrome.mjs';

const chrome = await launch();
after(() => chrome.close());

async function open(t, params = {}) {
  const page = await chrome.page(t);
  await page.goto(`/ui/?${new URLSearchParams({ delay: '0', color: 'light', ...params })}`);
  await page.until(() => window.ready && window.app.dock.api.panels.length > 0);
  return page;
}

test('the limited network says where requests go, not which browser API sends them', async (t) => {
  const page = await open(t);
  await page.until(() => !!window.$('slicc-app', 'header swc-tooltip[for=network]'));
  assert.equal(
    await page.evaluate(() =>
      window.$('slicc-app', 'header swc-tooltip[for=network]').textContent.trim()
    ),
    'Two sites refused requests from this page.'
  );
  await page.evaluate(() => window.$('slicc-app', 'header [data-network]').click());
  await page.until(
    () => !!window.app.dock.content('network')?.shadowRoot?.querySelector('[data-route]')
  );
  const seen = await page.evaluate(() => {
    const root = window.app.dock.content('network').shadowRoot;
    const section = root.querySelector('section[aria-labelledby=state]');
    return {
      route: root.querySelector('[data-route]').textContent.trim(),
      detail: section.querySelector('.detail').textContent.trim(),
      jargon: /fetch|CORS|cross-origin/.test(section.textContent),
    };
  });
  assert.deepEqual(seen, {
    route: 'Straight from this page, which many sites refuse.',
    detail: 'Two sites refused requests from this page.',
    jargon: false,
  });
});

test('removing a conversation from the Freezer doesn’t talk about the session database', async (t) => {
  const page = await open(t, { delay: '5' });
  await page.evaluate(() => window.app.show('freezer'));
  await page.until(
    () => !!window.app.dock.content('freezer')?.shadowRoot.querySelector('[data-action=remove]')
  );
  await page.evaluate(() =>
    window.app.dock.content('freezer').shadowRoot.querySelector('[data-action=remove]').click()
  );
  await page.until(
    () => !!window.$('slicc-app', 'slicc-confirm')?.shadowRoot.querySelector('dialog')?.open
  );
  assert.equal(
    await page.evaluate(() =>
      window.$('slicc-app', 'slicc-confirm').shadowRoot.querySelector('p').textContent.trim()
    ),
    'Its working folders are deleted. You can’t undo this.'
  );
});

test('kitchen-sink licks read as what happened, not how it is stored', async (t) => {
  const page = await open(t);
  await page.evaluate(() => window.model.agent.select('cone-kitchen'));
  await page.until(() => !!window.chatPart('.lick[data-id=k-l12]'));
  const seen = await page.evaluate(() => {
    const lick = (id) => window.chatPart(`.lick[data-id=${id}]`).closest('.lick-turn');
    return {
      times: lick('k-l2').querySelector('.times').title,
      reload: lick('k-l5').querySelector('.text').textContent.trim(),
      preview: lick('k-l12').querySelector('.who').textContent.trim(),
    };
  });
  assert.deepEqual(seen, {
    times: 'Happened 3 times',
    reload: 'The page reloaded and 4 cones picked up where they left off',
    preview: 'harbor preview',
  });
});

test('a failed sudo answer doesn’t blame the kernel', async (t) => {
  const page = await open(t, { approvals: 'fail' });
  await page.until(
    () => !!window.$('slicc-app', 'slicc-approvals')?.shadowRoot.querySelector('[data-action=once]')
  );
  await clickApproval(page, 'once');
  await page.until(
    () => !!window.$('slicc-app', 'slicc-approvals').shadowRoot.querySelector('[data-error] span')
  );
  assert.equal(
    await page.evaluate(() =>
      window
        .$('slicc-app', 'slicc-approvals')
        .shadowRoot.querySelector('[data-error] span')
        .textContent.trim()
    ),
    'The command stopped waiting for an answer. Run it again.'
  );
});

for (const guest of [false, true]) {
  test(`the attachment strip is called Attachments for ${guest ? 'guests' : 'owners'}`, async (t) => {
    const page = await chrome.page(t);
    await page.goto(guest ? '/guest/?delay=5&seat=off' : '/ui/?delay=5&color=light');
    await page.until(() => window.ready === true);
    const path = guest
      ? ['slicc-chat', 'slicc-composer', 'swc-prompt-field']
      : ['slicc-app', 'slicc-dock', 'slicc-chat', 'slicc-composer', 'swc-prompt-field'];
    await page.until((path) => !!window.$(...path), path);
    assert.equal(
      await page.evaluate((path) => window.$(...path).attachmentStripAccessibleLabel, path),
      'Attachments'
    );
  });
}
