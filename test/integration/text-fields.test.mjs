import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import { launch } from './chrome.mjs';

const chrome = await launch();
after(() => chrome.close());

async function open(page, params) {
  await page.goto(`/ui/?${new URLSearchParams({ delay: '5', color: 'light', ...params })}`);
  await page.until(() => window.ready === true && window.app.dock.api.panels.length > 0);
  await page.evaluate(() => {
    const panel = (id) => window.$('slicc-app', 'slicc-dock').content(id)?.shadowRoot;
    window.net = () => panel('network');
    window.invite = (selector) => window.$('slicc-app', 'slicc-guest-invite', selector);
    window.field = (name) =>
      ({
        pair: () => panel('network')?.querySelector('#pair-url'),
        key: () => panel('network')?.querySelector('[data-form=auth-key] swc-text-field'),
        guest: () => window.invite('#guest-name'),
        link: () => window.invite('[data-copy=guest-url]'),
        cone: () => window.$('slicc-app', 'slicc-prompt')?.shadowRoot.querySelector('#field'),
        address: () => panel('browser')?.querySelector('form > swc-text-field'),
        title: () => panel('memory')?.querySelector('.editor [name=title]'),
        secret: () => window.settingsPart('form.key[data-id=openai] #key-secret'),
      })[name]() ?? null;
    window.typing = (name) => {
      const field = window.field(name);
      let active = document.activeElement;
      while (active?.shadowRoot?.activeElement) active = active.shadowRoot.activeElement;
      return field?.localName === 'swc-text-field' && field.shadowRoot.contains(active);
    };
    window.fieldStatus = (name) => window.field(name)?.getAttribute('field-status') ?? null;
    window.counted = (port, method) => {
      const calls = [];
      const original = port[method].bind(port);
      port[method] = (...args) => {
        calls.push(args[0]);
        return original(...args);
      };
      return calls;
    };
    return true;
  });
}

async function typeInto(page, name, text) {
  await page.evaluate((name) => window.field(name).focus(), name);
  await page.until((name) => window.typing(name), name);
  await page.insert(text);
}

const settle = () => new Promise((resolve) => setTimeout(resolve, 300));

test('single-line fields are swc-text-fields that still type, validate and submit once on Enter', async (t) => {
  const page = await chrome.page(t);
  await open(page, { links: 'pairing', network: 'ok', tailnet: 'needs-login', guests: 'on' });
  await page.evaluate(() => {
    window.pairs = window.counted(window.model.network, 'pairComputer');
    window.keys = window.counted(window.model.network, 'submitAuthKey');
    window.app.show('network');
    return true;
  });
  await page.until(() => !!window.field('pair'));
  await page.evaluate(() => {
    window.net().querySelector('details').open = true;
    return true;
  });
  assert.deepEqual(
    await page.evaluate(() =>
      ['pair', 'key'].map((name) => [window.field(name).localName, window.field(name).type])
    ),
    [
      ['swc-text-field', 'url'],
      ['swc-text-field', 'password'],
    ]
  );
  await typeInto(page, 'pair', 'https://example.com/pair');
  await page.enter();
  await page.until(() => window.fieldStatus('pair') === 'invalid');
  assert.equal(
    await page.evaluate(() =>
      window.field('pair').querySelector('[slot=error-text][data-error=pairing]').textContent.trim()
    ),
    'That isn’t a pairing link from slicc pair.'
  );
  await page.evaluate(() => {
    const field = window.field('pair');
    field.value = '';
    field.dispatchEvent(new Event('input', { bubbles: true, composed: true }));
    return true;
  });
  await typeInto(page, 'pair', 'https://seven.sliccy.ai/#slicc-pair=17117.t0k3n.ab12ef');
  await page.enter();
  await page.until(
    () => window.net().querySelector('[data-pairing]').dataset.pairing === 'confirm'
  );
  await settle();
  assert.deepEqual(await page.evaluate(() => window.pairs), [
    'https://example.com/pair',
    'https://seven.sliccy.ai/#slicc-pair=17117.t0k3n.ab12ef',
  ]);

  await typeInto(page, 'key', 'tskey-auth-k1');
  await page.enter();
  await page.until(
    () => window.net().querySelector('section[data-tailnet]').dataset.tailnet === 'running'
  );
  await settle();
  assert.deepEqual(await page.evaluate(() => window.keys), ['tskey-auth-k1']);

  await page.evaluate(() => {
    window.net().querySelector('[data-action=invite-guest]').click();
    return true;
  });
  await page.until(() => !!window.invite('dialog[open]'));
  await page.evaluate(() => {
    window.invite('[data-action=create-guest-link]').click();
    return true;
  });
  await page.until(() => window.fieldStatus('guest') === 'invalid');
  await page.until(() => window.typing('guest'));
  await page.insert('Ines');
  await page.until(() => window.fieldStatus('guest') === null);
  await page.enter();
  await page.until(() => !!window.field('link'));
  assert.deepEqual(
    await page.evaluate(() => [
      window.field('link').localName,
      window.fieldStatus('link'),
      /\/guest\//.test(window.field('link').value),
    ]),
    ['swc-text-field', 'readonly', true]
  );
  await page.evaluate(() => {
    window.invite('[data-action=done-guest]').click();
    return true;
  });
  await page.until(() => !window.$('slicc-app', 'slicc-guest-invite'));

  await open(page, {});
  await page.evaluate(() => {
    const picker = window.$('slicc-app', 'header sp-picker');
    picker.value = 'slicc:new-cone';
    picker.dispatchEvent(new Event('change', { bubbles: true }));
    return true;
  });
  await page.until(() => window.typing('cone'));
  await page.insert('harbor');
  await page.enter();
  await page.until(() => window.fieldStatus('cone') === 'invalid');
  assert.equal(
    await page.evaluate(() =>
      window.field('cone').querySelector('[slot=error-text]').textContent.trim()
    ),
    'A cone named harbor already exists'
  );
  for (let i = 0; i < 6; i++) await page.press('Backspace');
  await page.insert('scratchpad');
  await page.until(() => window.fieldStatus('cone') === null);
  await page.enter();
  await page.until(() => !window.$('slicc-app', 'slicc-prompt'));
  await page.until(() => window.model.agent.list().some((agent) => agent.name === 'scratchpad'));

  await page.evaluate(() => window.app.show('browser'));
  await page.until(() => !!window.field('address'));
  await typeInto(page, 'address', 'example.com/status');
  await page.enter();
  await page.until(() =>
    window.model.browser.list().some((tab) => tab.url === 'https://example.com/status')
  );
  assert.equal(await page.evaluate(() => window.field('address').value), '');

  await page.evaluate(() => window.app.show('memory'));
  await page.until(
    () =>
      !!window
        .$('slicc-app', 'slicc-dock')
        .content('memory')
        ?.shadowRoot.querySelector('[data-action=remember]')
  );
  await page.evaluate(() => {
    window
      .$('slicc-app', 'slicc-dock')
      .content('memory')
      .shadowRoot.querySelector('[data-action=remember]')
      .click();
    return true;
  });
  await page.until(() => !!window.field('title'));
  assert.deepEqual(
    await page.evaluate(() =>
      [...window.field('title').parentElement.querySelectorAll('[name]')].map((field) => [
        field.getAttribute('name'),
        field.localName,
      ])
    ),
    [
      ['title', 'swc-text-field'],
      ['section', 'swc-text-field'],
      ['tag', 'sp-picker'],
      ['body', 'sp-textfield'],
    ]
  );
  await typeInto(page, 'title', 'Quiet hours');
  await page.evaluate(() => {
    window.field('title').parentElement.querySelector('swc-button[variant=accent]').click();
    return true;
  });
  await page.until(() =>
    window.model.memory.list().some((memory) => memory.title === 'Quiet hours')
  );

  await page.evaluate(() => window.$('slicc-app', 'header swc-action-button#settings').click());
  await page.until(() => !!window.settingsPart('.account[data-id=openai] swc-button'));
  await page.evaluate(() => {
    window.connects = window.counted(window.model.settings, 'connect');
    window.settingsPart('.account[data-id=openai] swc-button').click();
    return true;
  });
  await page.until(() => window.typing('secret'));
  assert.equal(await page.evaluate(() => window.field('secret').type), 'password');
  await page.insert('dummy-key-0000');
  await page.enter();
  await page.until(() =>
    window.settingsPart('.account[data-id=openai]').textContent.includes('Connected')
  );
  await settle();
  assert.deepEqual(await page.evaluate(() => window.connects), ['openai']);
  assert.deepEqual(page.errors, []);
});
