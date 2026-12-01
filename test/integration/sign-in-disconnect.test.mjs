import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import { launch } from './chrome.mjs';

const chrome = await launch();
after(() => chrome.close());

const id = 'github-copilot';
const name = 'COPILOT_GITHUB_TOKEN';

async function open(t) {
  const page = await chrome.page(t);
  await page.goto(
    `/ui/?${new URLSearchParams({ delay: '5', color: 'light', providers: 'all', vault: 'secrets' })}`
  );
  await page.until(() => window.ready === true && window.app.dock.api.panels.length > 0);
  await page.evaluate(
    async ([id, name]) => {
      const { settings, vault } = window.model;
      window.calls = [];
      window.record = () =>
        vault.list().secrets.find((secret) => secret.name === name && secret.kind === 'model')
          ?.state ?? null;
      const held = () => !['removed', null].includes(window.record());
      const accounts = settings.accounts.bind(settings);
      settings.accounts = () =>
        accounts().map((account) =>
          account.id === id ? { ...account, store: 'vault', vaultName: name } : account
        );
      const disconnect = settings.disconnect.bind(settings);
      settings.disconnect = (given) => {
        window.calls.push(['disconnect', given]);
        if (given === id && held()) settings.emit('accounts', settings.accounts());
        else disconnect(given);
      };
      const remove = settings.remove.bind(settings);
      settings.remove = async (given) => {
        window.calls.push(['remove', given]);
        if (given === id && held()) settings.emit('accounts', settings.accounts());
        else await remove(given);
      };
      await settings.connect(id);
      await vault.put(name, 'copilot-sample-0042', undefined, { kind: 'model', provider: id });
      window.app.show('settings');
      return true;
    },
    [id, name]
  );
  await page.until(
    (id) =>
      window.settingsPart(`.account[data-id="${id}"] swc-status-light`)?.textContent ===
      'Connected',
    id
  );
  return page;
}

async function click(page, selector) {
  await page.until((selector) => {
    const target = window.settingsPart(selector);
    if (!target || target.disabled) return false;
    target.scrollIntoView({ block: 'center' });
    const box = target.getBoundingClientRect();
    window.point = { x: box.left + box.width / 2, y: box.top + box.height / 2 };
    return box.width > 0;
  }, selector);
  const { x, y } = await page.evaluate(() => window.point);
  for (const type of ['mousePressed', 'mouseReleased'])
    await page.send('Input.dispatchMouseEvent', { type, x, y, button: 'left', clickCount: 1 });
}

async function confirmed(page) {
  await page.until(() => !!window.deep('slicc-confirm'));
  const body = await page.evaluate(
    () => window.deep('slicc-confirm').shadowRoot.querySelector('p').textContent
  );
  await page.evaluate(() => {
    window.deep('slicc-confirm').shadowRoot.querySelector('[data-action]').click();
    return true;
  });
  return body;
}

test('Disconnect on a model sign-in kept in the vault removes the sign-in, so the account reads Not connected', async (t) => {
  const page = await open(t);
  await click(page, `.account[data-id="${id}"] [data-action=disconnect]`);
  assert.equal(
    await confirmed(page),
    'Agents can’t use GitHub Copilot until you connect it again.'
  );
  await page.until(() => window.calls.length > 0);
  await page.until(
    (id) =>
      window.settingsPart(`.account[data-id="${id}"] swc-status-light`)?.textContent ===
      'Not connected',
    id
  );
  assert.equal(await page.evaluate(() => window.record()), 'removed');
  assert.deepEqual(await page.evaluate(() => window.calls), [['disconnect', id]]);
  assert.ok(
    await page.evaluate(
      (id) => !!window.settingsPart(`.account[data-id="${id}"] [data-action=connect]`),
      id
    )
  );
  assert.deepEqual(page.errors, []);
});

test('Remove on a model sign-in kept in the vault deletes the sign-in it promises to delete, and the row goes', async (t) => {
  const page = await open(t);
  await click(page, `.account[data-id="${id}"] [data-action=remove-account]`);
  assert.equal(
    await confirmed(page),
    'Its sign-in is deleted from the vault. Models from it stop working.'
  );
  await page.until(() => window.calls.length > 0);
  await page.until((id) => !window.settingsPart(`.account[data-id="${id}"]`), id);
  assert.equal(await page.evaluate(() => window.record()), 'removed');
  assert.deepEqual(await page.evaluate(() => window.calls), [['remove', id]]);
  assert.deepEqual(page.errors, []);
});
