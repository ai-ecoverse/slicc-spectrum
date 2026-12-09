import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import { launch } from './chrome.mjs';

const chrome = await launch();
after(() => chrome.close());

async function secrets(t) {
  const page = await chrome.page(t);
  await page.goto(
    `/ui/?${new URLSearchParams({ delay: '5', color: 'light', links: 'linked', vault: 'secrets' })}`
  );
  await page.until(() => window.ready === true);
  await page.until(() => window.$('slicc-app', 'slicc-dock')?.api.panels.length > 0);
  await page.send('Emulation.setDeviceMetricsOverride', {
    width: 1280,
    height: 1800,
    deviceScaleFactor: 1,
    mobile: false,
  });
  t.after(() => page.send('Emulation.clearDeviceMetricsOverride').catch(() => {}));
  await page.evaluate(() => window.$('slicc-app', 'header swc-action-button#settings').click());
  await page.until(() => !!window.settingsPart('slicc-secrets', 'ol.audit li[data-seq="12"]'));
  await page.evaluate(() => {
    window.auditText = (seq) =>
      window
        .settingsPart('slicc-secrets', `ol.audit li[data-seq="${seq}"] .what`)
        ?.textContent.replace(/\s+/g, ' ')
        .trim() ?? null;
    return true;
  });
  return page;
}

test('a scrub-only MCP call in Activity reads as sent with no token, by the program that made it', async (t) => {
  const page = await secrets(t);
  await page.evaluate(() => {
    const vault = window.model.vault;
    const list = vault.list();
    const next = {
      ...list,
      audit: [
        {
          type: 'mcp',
          seq: 40,
          id: 'audit-40',
          at: Date.now() - 60_000,
          uid: 1000,
          tag: null,
          server: 'docs',
          scrubOnly: true,
        },
        {
          type: 'mcp',
          seq: 41,
          id: 'audit-41',
          at: Date.now() - 30_000,
          uid: 1000,
          tag: 'cone',
          server: 'tide-notes',
          scrubOnly: true,
        },
        ...list.audit,
      ],
    };
    vault.list = () => next;
    vault.emit('list', next);
    return true;
  });
  await page.until(() => !!window.settingsPart('slicc-secrets', 'ol.audit li[data-seq="41"]'));
  assert.deepEqual(await page.evaluate(() => [41, 40].map((seq) => window.auditText(seq))), [
    'Sent with no token to the MCP server tide-notes by cone',
    'Sent with no token to the MCP server docs by uid 1000',
  ]);
  assert.deepEqual(
    await page.evaluate(() =>
      ['40', '41'].map(
        (seq) => window.settingsPart('slicc-secrets', `ol.audit li[data-seq="${seq}"]`).dataset.type
      )
    ),
    ['mcp', 'mcp']
  );
  assert.match(
    await page.evaluate(() => window.auditText(12)),
    /^HARBOR_API_KEY · Sent to api\.harbor\.example: GET \/v2\/ships, through /
  );
  assert.deepEqual(page.errors, []);
});

test('endpoints and policy rows in Activity show no name before them, even when the entry carries one', async (t) => {
  const page = await secrets(t);
  await page.evaluate(() => {
    const vault = window.model.vault;
    const list = vault.list();
    const next = {
      ...list,
      audit: [
        {
          type: 'endpoints',
          seq: 42,
          id: 'audit-42',
          at: Date.now() - 20_000,
          name: 'DOCS_MCP_TOKEN',
          uid: null,
          tag: null,
          unpinned: { name: 'DOCS_MCP_TOKEN', server: 'docs', host: 'docs.example' },
        },
        {
          type: 'policy',
          seq: 43,
          id: 'audit-43',
          at: Date.now() - 10_000,
          name: 'HARBOR_API_KEY',
          uid: null,
          tag: null,
          file: '/etc/slicc/secrets-policy.toml',
          sha256: null,
          absent: true,
          accepted: true,
          changes: [],
        },
        ...list.audit,
      ],
    };
    vault.list = () => next;
    vault.emit('list', next);
    return true;
  });
  await page.until(() => !!window.settingsPart('slicc-secrets', 'ol.audit li[data-seq="43"]'));
  assert.deepEqual(await page.evaluate(() => [42, 43].map((seq) => window.auditText(seq))), [
    'DOCS_MCP_TOKEN unpinned from docs.example; the next use pins it again',
    '/etc/slicc/secrets-policy.toml was removed. Secrets are paused until it’s back.',
  ]);
  assert.match(
    await page.evaluate(() => window.auditText(12)),
    /^HARBOR_API_KEY · Sent to api\.harbor\.example: /
  );
  assert.deepEqual(page.errors, []);
});
