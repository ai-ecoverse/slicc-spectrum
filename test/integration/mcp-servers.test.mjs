import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import { launch } from './chrome.mjs';

const chrome = await launch();
after(() => chrome.close());

const registrations = 'slicc-spectrum.mcp-endpoints';
const docs = 'https://docs.example/mcp';
const wiki = 'https://wiki.example/mcp';

async function open(t, params = {}) {
  const page = await chrome.page(t);
  await page.goto('/ui/?delay=5');
  await page.until(() => window.ready === true);
  await page.evaluate((key) => {
    localStorage.removeItem(key);
    return true;
  }, registrations);
  await visit(page, params);
  return page;
}

async function visit(page, params) {
  await page.goto(
    `/ui/?${new URLSearchParams({ delay: '5', color: 'light', vault: 'secrets', accounts: 'vault', ...params })}`
  );
  await page.until(() => window.ready === true && window.app.dock.api.panels.length > 0);
  await page.evaluate(() => {
    window.app.show('settings');
    window.account = (id) =>
      window.model.settings.accounts().find((candidate) => candidate.id === id);
    window.dialog = () => window.deep('slicc-confirm')?.shadowRoot ?? null;
    window.row = (id) => window.settingsPart(`.account[data-id="${id}"]`);
    window.field = (name) =>
      window.settingsPart(`form[data-form=add-server] [data-server-field=${name}]`);
    window.order = [];
    const { vault, settings } = window.model;
    for (const [port, name] of [
      [vault, 'remove'],
      [vault, 'endpoints'],
      [settings, 'removeServer'],
    ]) {
      const real = port[name]?.bind(port);
      if (real)
        port[name] = (...args) => {
          window.order.push(name);
          return real(...args);
        };
    }
    return true;
  });
  await page.until(() => !!window.settingsPart('.account[data-id="mcp:docs"]'));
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

async function openForm(page) {
  await click(page, '[data-action=add-server]');
  await page.until(() => !!window.field('name'));
}

async function fill(page, field, text) {
  await page.evaluate((field) => {
    window.field(field).focus();
    return true;
  }, field);
  await page.insert(text);
}

async function fillForm(page, { name, url, token = false }) {
  await openForm(page);
  await fill(page, 'name', name);
  await fill(page, 'url', url);
  if (token) await click(page, 'form[data-form=add-server] [data-server-field=token]');
}

const submit = (page) => click(page, 'form[data-form=add-server] [data-action=save]');

const edits = (page) => page.evaluate(() => window.model.settings.serverEdits);

const problem = (page, name) =>
  page.evaluate(
    (name) =>
      window
        .settingsPart(`form[data-form=add-server] [data-problem=${name}]`)
        ?.textContent.trim() ?? null,
    name
  );

const stored = (page) =>
  page.evaluate((key) => JSON.parse(localStorage.getItem(key) ?? '{}'), registrations);

async function confirmRemove(page, id) {
  await click(page, `.account[data-id="${id}"] [data-action=remove-server]`);
  await page.until(() => !!window.dialog()?.activeElement?.hasAttribute('data-cancel'));
  const shown = await page.evaluate(() => ({
    title: window.dialog().querySelector('#title').textContent,
    body: window.dialog().querySelector('#body').textContent,
    action: window.dialog().querySelector('[data-action]').textContent.trim(),
  }));
  return shown;
}

async function answer(page, yes) {
  await page.evaluate((yes) => {
    window
      .dialog()
      .querySelector(yes ? '[data-action]' : '[data-cancel]')
      .click();
    return true;
  }, yes);
  await page.until(() => !window.dialog());
}

const rowParts = (page, id) =>
  page.evaluate((id) => {
    const row = window.row(id);
    return {
      label: row.querySelector('swc-status-light').textContent.trim(),
      identity: row.querySelector('.identity').textContent.trim(),
      connect: !!row.querySelector('[data-action=connect]'),
      disconnect: !!row.querySelector('[data-action=disconnect]'),
      remove: !!row.querySelector('[data-action=remove-server]'),
    };
  }, id);

test('adding a server with a token sends the entry, closes the form, and the row offers Connect once it reconciles', async (t) => {
  const page = await open(t);
  await fillForm(page, { name: 'wiki', url: wiki, token: true });
  assert.equal(await page.evaluate(() => window.account('mcp:wiki') === undefined), true);
  await submit(page);
  await page.until(() => !window.settingsPart('form[data-form=add-server]'));
  assert.deepEqual(await edits(page), [{ add: 'wiki', entry: { url: wiki, token: true } }]);
  await page.until(() => !!window.row('mcp:wiki'));
  assert.deepEqual(await rowParts(page, 'mcp:wiki'), {
    label: 'Needs a token',
    identity: 'wiki.example',
    connect: true,
    disconnect: false,
    remove: true,
  });
  await click(page, '.account[data-id="mcp:wiki"] [data-action=connect]');
  await page.until(
    () => !!window.settingsPart('form.key[data-id="mcp:wiki"] input[data-field=value]')
  );
  await openForm(page);
  assert.equal(await page.evaluate(() => window.field('name').value), '');
  assert.equal(await page.evaluate(() => window.field('token').checked), false);
  assert.deepEqual(page.errors, []);
});

test('adding a server without a token shows a row with only Remove', async (t) => {
  const page = await open(t);
  await fillForm(page, { name: 'wiki', url: wiki });
  await submit(page);
  await page.until(() => !!window.row('mcp:wiki'));
  assert.deepEqual(await edits(page), [{ add: 'wiki', entry: { url: wiki } }]);
  assert.deepEqual(await rowParts(page, 'mcp:wiki'), {
    label: 'Connected',
    identity: 'wiki.example',
    connect: false,
    disconnect: false,
    remove: true,
  });
  assert.equal(
    await page.evaluate(
      () => window.settingsPart('swc-action-button[data-action=add-server]') !== null
    ),
    true
  );
  assert.deepEqual(page.errors, []);
});

test('the token help shows only while Uses a token is on', async (t) => {
  const page = await open(t);
  const help = () => page.evaluate(() => !!window.settingsPart('[data-token-help]'));
  await openForm(page);
  assert.equal(await help(), false);
  await click(page, 'form[data-form=add-server] [data-server-field=token]');
  await page.until(() => !!window.settingsPart('[data-token-help]'));
  await click(page, 'form[data-form=add-server] [data-server-field=token]');
  await page.until(() => !window.settingsPart('[data-token-help]'));
  await click(page, 'form[data-form=add-server] [data-server-field=token]');
  await page.until(() => !!window.settingsPart('[data-token-help]'));
  await click(page, 'form[data-form=add-server] [data-action=cancel]');
  await openForm(page);
  assert.equal(await help(), false);
  assert.deepEqual(page.errors, []);
});

test('Enter in a field adds the server, and Add waits for the answer', async (t) => {
  const page = await open(t);
  await fillForm(page, { name: 'wiki', url: wiki });
  await page.evaluate(() => {
    const { settings } = window.model;
    const real = settings.addServer;
    window.release = null;
    settings.addServer = async (...args) => {
      await new Promise((resolve) => {
        window.release = resolve;
      });
      return real(...args);
    };
    return true;
  });
  await page.press('Enter');
  await page.until(() => typeof window.release === 'function');
  await page.until(
    () => window.settingsPart('form[data-form=add-server] [data-action=save]').pending === true
  );
  assert.equal(
    await page.evaluate(
      () => window.settingsPart('form[data-form=add-server] [data-action=cancel]').disabled
    ),
    true
  );
  await page.press('Enter');
  await page.evaluate(() => {
    window.release();
    return true;
  });
  await page.until(() => !window.settingsPart('form[data-form=add-server]'));
  assert.deepEqual(await edits(page), [{ add: 'wiki', entry: { url: wiki } }]);
  assert.deepEqual(page.errors, []);
});

test('a URL with a secret in it says what to do, on the URL field, and adds nothing', async (t) => {
  const page = await open(t, { servers: 'refuse' });
  await fillForm(page, { name: 'wiki', url: `${wiki}?key=abc123`, token: true });
  await submit(page);
  await page.until(() => !!window.settingsPart('[data-problem=url]'));
  assert.equal(
    await problem(page, 'url'),
    'This URL contains a secret. Remove it, turn on Uses a token, and paste the token when you connect.'
  );
  assert.equal(await problem(page, 'form'), null);
  assert.deepEqual(
    await page.evaluate(() => ({
      name: window.field('name').value,
      url: window.field('url').value,
      invalid: window.field('url').getAttribute('aria-invalid'),
      token: window.field('token').checked,
      pending: window.settingsPart('form[data-form=add-server] [data-action=save]').pending,
      added: window.account('mcp:wiki') === undefined,
    })),
    {
      name: 'wiki',
      url: `${wiki}?key=abc123`,
      invalid: 'true',
      token: true,
      pending: false,
      added: true,
    }
  );
  assert.deepEqual(page.errors, []);
});

test('any other refusal shows the agent’s reason as a sentence on the form', async (t) => {
  const page = await open(t);
  await page.evaluate(() => {
    window.model.settings.addServer = async () => ({
      ok: false,
      code: 'sse',
      reason: 'the legacy SSE transport is not supported; use the streamable HTTP URL',
    });
    return true;
  });
  await fillForm(page, { name: 'wiki', url: wiki });
  await submit(page);
  await page.until(() => !!window.settingsPart('[data-problem=form]'));
  assert.equal(
    await problem(page, 'form'),
    'The legacy SSE transport is not supported; use the streamable HTTP URL'
  );
  assert.equal(await page.evaluate(() => window.field('url').hasAttribute('aria-invalid')), false);
  await page.evaluate(() => {
    window.model.settings.addServer = async () => ({ ok: false, reason: 'no code on this one' });
    return true;
  });
  await submit(page);
  await page.until(
    () => window.settingsPart('[data-problem=form]')?.textContent.trim() === 'No code on this one'
  );
  assert.deepEqual(page.errors, []);
});

test('a name the agent already has is refused in its own words', async (t) => {
  const page = await open(t);
  await fillForm(page, { name: 'docs', url: wiki });
  await submit(page);
  await page.until(() => !!window.settingsPart('[data-problem=form]'));
  assert.equal(
    await problem(page, 'form'),
    '/etc/slicc/agent/mcp.json already has a server called "docs". Remove it first.'
  );
  assert.deepEqual(page.errors, []);
});

test('a failed call shows its message and keeps the form', async (t) => {
  const page = await open(t, { servers: 'fail' });
  await fillForm(page, { name: 'wiki', url: wiki });
  await submit(page);
  await page.until(() => !!window.settingsPart('[data-problem=form]'));
  assert.equal(await problem(page, 'form'), 'The agent did not answer.');
  assert.equal(await page.evaluate(() => window.field('url').value), wiki);
  assert.deepEqual(page.errors, []);
});

test('obvious mistakes stay on the page, on the field that has them', async (t) => {
  const page = await open(t);
  await openForm(page);
  await submit(page);
  await page.until(() => !!window.settingsPart('[data-problem=name]'));
  assert.equal(await problem(page, 'name'), 'Name can’t be empty');
  assert.equal(
    await page.evaluate(() => window.field('name').getAttribute('aria-invalid')),
    'true'
  );
  await fill(page, 'name', 'my server');
  await submit(page);
  await page.until(() => !!window.settingsPart('[data-problem=name]'));
  assert.equal(await problem(page, 'name'), 'Use only letters, digits, _ and - in the name.');
  await page.evaluate(() => {
    window.field('name').value = 'wiki';
    return true;
  });
  await submit(page);
  await page.until(() => !!window.settingsPart('[data-problem=url]'));
  assert.equal(await problem(page, 'url'), 'URL can’t be empty');
  await fill(page, 'url', 'http://wiki.example/mcp');
  await submit(page);
  await page.until(
    () =>
      window.settingsPart('[data-problem=url]')?.textContent.trim() === 'The URL must use https://.'
  );
  assert.deepEqual(await edits(page), []);
  assert.deepEqual(page.errors, []);
});

test('Cancel closes the form and forgets what was typed', async (t) => {
  const page = await open(t);
  await fillForm(page, { name: 'wiki', url: wiki });
  await click(page, 'form[data-form=add-server] [data-action=cancel]');
  await page.until(() => !window.settingsPart('form[data-form=add-server]'));
  await openForm(page);
  assert.equal(await page.evaluate(() => window.field('name').value), '');
  assert.deepEqual(await edits(page), []);
  assert.deepEqual(page.errors, []);
});

test('a view-only seat sees the servers but neither Add server nor Remove', async (t) => {
  const page = await open(t, { servers: 'view-only', mcp: 'states' });
  await page.until(() => !!window.row('mcp:atlas'));
  assert.deepEqual(
    await page.evaluate(() => ({
      add: !!window.settingsPart('[data-action=add-server]'),
      remove: !!window.settingsPart('[data-action=remove-server]'),
      methods: [typeof window.model.settings.addServer, typeof window.model.settings.removeServer],
    })),
    { add: false, remove: false, methods: ['undefined', 'undefined'] }
  );
  assert.deepEqual(page.errors, []);
});

test('rows read their state in words, and only rows that sign in offer Connect', async (t) => {
  const page = await open(t, { mcp: 'states' });
  await page.until(() => !!window.row('mcp:hollow'));
  const rows = {};
  for (const name of [
    'atlas',
    'beacon',
    'cargo',
    'drift',
    'ember',
    'fathom',
    'glacier',
    'hollow',
    'inlet',
  ])
    rows[name] = await rowParts(page, `mcp:${name}`);
  const row = (label, identity, connect) => ({
    label,
    identity,
    connect,
    disconnect: false,
    remove: true,
  });
  assert.deepEqual(rows, {
    atlas: row('Connected', 'atlas.example', false),
    beacon: row('Connecting…', 'beacon.example', false),
    cargo: row('Couldn’t connect', 'cargo.example', false),
    drift: row('Needs a token', 'drift.example', true),
    ember: row('Needs sign-in', 'ember.example', true),
    fathom: row('Couldn’t connect', 'fathom.example', true),
    glacier: row('Disabled', 'glacier.example', false),
    hollow: row('Refused', 'Stdio servers need a newer kernel, so this one is skipped', false),
    inlet: row(
      'Refused',
      'inlet.example · This entry was refused. Remove it and add it again here.',
      false
    ),
  });
  assert.equal(
    await page.evaluate(() =>
      window.row('mcp:ember').querySelector('[data-action=connect]').textContent.trim()
    ),
    'Sign in'
  );
  assert.deepEqual(page.errors, []);
});

const pluginRow = (page, id) =>
  page.evaluate((id) => {
    const row = window.row(id);
    return {
      label: row.querySelector('swc-status-light').textContent.trim(),
      identity: row.querySelector('.identity').textContent.trim(),
      buttons: [...row.querySelectorAll('swc-button, swc-action-button')].map(
        (button) => button.dataset.action
      ),
    };
  }, id);

test('an off plugin server reads Off with Turn on, which turns it on through connect(id) alone', async (t) => {
  const page = await open(t, { mcp: 'states' });
  await page.until(() => !!window.row('mcp:juniper'));
  assert.deepEqual(await pluginRow(page, 'mcp:juniper'), {
    label: 'Off',
    identity: 'juniper.example · From the plugin tidewater',
    buttons: ['enable-server'],
  });
  assert.equal(
    await page.evaluate(() =>
      window
        .row('mcp:juniper')
        .querySelector('[data-action=enable-server]')
        .getAttribute('accessible-label')
    ),
    'Turn on juniper'
  );
  await page.evaluate(() => {
    window.model.settings.connects.length = 0;
    return true;
  });
  await click(page, '.account[data-id="mcp:juniper"] [data-action=enable-server]');
  await page.until(() => window.account('mcp:juniper').state === 'needs-auth');
  assert.deepEqual(await page.evaluate(() => window.model.settings.connects), [
    { id: 'mcp:juniper', gesture: true },
  ]);
  assert.deepEqual(await pluginRow(page, 'mcp:juniper'), {
    label: 'Needs sign-in',
    identity: 'juniper.example · From the plugin tidewater',
    buttons: ['connect', 'disable-server'],
  });
  await click(page, '.account[data-id="mcp:juniper"] [data-action=connect]');
  await page.until(() => window.account('mcp:juniper').status === 'connected');
  await page.until(() => !window.row('mcp:juniper').querySelector('[data-action=connect]'));
  assert.deepEqual(await pluginRow(page, 'mcp:juniper'), {
    label: 'Connected',
    identity: 'juniper.example · From the plugin tidewater · Kept in the vault',
    buttons: ['disable-server'],
  });
  await click(page, '.account[data-id="mcp:juniper"] [data-action=disable-server]');
  await page.until(() => !!window.row('mcp:juniper').querySelector('[data-action=enable-server]'));
  assert.equal((await pluginRow(page, 'mcp:juniper')).label, 'Off');
  assert.deepEqual(page.errors, []);
});

const spyOff = (page) =>
  page.evaluate(() => {
    const { settings } = window.model;
    window.calls = [];
    for (const name of ['disconnect', 'cancel']) {
      const real = settings[name].bind(settings);
      settings[name] = (...args) => {
        window.calls.push([name, ...args]);
        return real(...args);
      };
    }
    return true;
  });

test('an on plugin server offers Turn off instead of Disconnect, which calls disconnect(id) with no confirm and leaves the vault alone', async (t) => {
  const page = await open(t, { mcp: 'states' });
  await page.until(() => !!window.row('mcp:kelp'));
  assert.deepEqual(await pluginRow(page, 'mcp:kelp'), {
    label: 'Connected',
    identity: 'kelp.example · From the plugin tidewater',
    buttons: ['disable-server'],
  });
  assert.deepEqual(
    await page.evaluate(() => {
      const button = window.row('mcp:kelp').querySelector('[data-action=disable-server]');
      return [button.textContent.trim(), button.getAttribute('accessible-label')];
    }),
    ['Turn off', 'Turn off kelp']
  );
  await spyOff(page);
  await click(page, '.account[data-id="mcp:kelp"] [data-action=disable-server]');
  await page.until(() => !!window.row('mcp:kelp').querySelector('[data-action=enable-server]'));
  assert.deepEqual(await pluginRow(page, 'mcp:kelp'), {
    label: 'Off',
    identity: 'kelp.example · From the plugin tidewater',
    buttons: ['enable-server'],
  });
  assert.deepEqual(
    await page.evaluate(() => ({
      calls: window.calls,
      order: window.order,
      dialog: !!window.dialog(),
      endpoints: window.model.vault.endpointChanges,
    })),
    { calls: [['disconnect', 'mcp:kelp']], order: [], dialog: false, endpoints: [] }
  );
  await click(page, '.account[data-id="mcp:kelp"] [data-action=enable-server]');
  await page.until(
    () =>
      window.row('mcp:kelp').querySelector('swc-status-light').textContent.trim() === 'Connected'
  );
  assert.deepEqual(await pluginRow(page, 'mcp:kelp'), {
    label: 'Connected',
    identity: 'kelp.example · From the plugin tidewater',
    buttons: ['disable-server'],
  });
  assert.deepEqual(page.errors, []);
});

test('Turn off during a sign-in cancels the sign-in first, then turns the server off with no failure', async (t) => {
  const page = await open(t, { mcp: 'states', delay: '40' });
  await page.until(() => !!window.row('mcp:juniper'));
  await click(page, '.account[data-id="mcp:juniper"] [data-action=enable-server]');
  await page.until(() => window.account('mcp:juniper').state === 'needs-auth');
  await click(page, '.account[data-id="mcp:juniper"] [data-action=connect]');
  await page.until(() => window.account('mcp:juniper').status === 'signing-in');
  await page.until(() => !!window.row('mcp:juniper').querySelector('[data-action=cancel-sign-in]'));
  assert.deepEqual((await pluginRow(page, 'mcp:juniper')).buttons, [
    'cancel-sign-in',
    'disable-server',
  ]);
  await spyOff(page);
  await click(page, '.account[data-id="mcp:juniper"] [data-action=disable-server]');
  await page.until(() => !!window.row('mcp:juniper').querySelector('[data-action=enable-server]'));
  assert.deepEqual(
    await page.evaluate(() => ({
      calls: window.calls,
      account: (({ status, state }) => ({ status, state }))(window.account('mcp:juniper')),
      failure: !!window.settingsPart('.failure[role=alert]'),
    })),
    {
      calls: [
        ['cancel', 'mcp:juniper'],
        ['disconnect', 'mcp:juniper'],
      ],
      account: { status: 'disconnected', state: 'disabled' },
      failure: false,
    }
  );
  assert.equal((await pluginRow(page, 'mcp:juniper')).label, 'Off');
  assert.deepEqual(page.errors, []);
});

test('Turn off clears the row’s last failure', async (t) => {
  const page = await open(t, { mcp: 'states' });
  await page.until(() => !!window.row('mcp:juniper'));
  await click(page, '.account[data-id="mcp:juniper"] [data-action=enable-server]');
  await page.until(() => window.account('mcp:juniper').state === 'needs-auth');
  await page.evaluate(() => {
    const { settings } = window.model;
    const real = settings.connect.bind(settings);
    settings.connect = async (id, ...rest) => {
      if (id === 'mcp:juniper')
        throw new Error('The sign-in window was closed before it finished.');
      return real(id, ...rest);
    };
    return true;
  });
  await click(page, '.account[data-id="mcp:juniper"] [data-action=connect]');
  await page.until(() => !!window.settingsPart('.failure[role=alert]'));
  await click(page, '.account[data-id="mcp:juniper"] [data-action=disable-server]');
  await page.until(() => !!window.row('mcp:juniper').querySelector('[data-action=enable-server]'));
  assert.equal(await page.evaluate(() => !!window.settingsPart('.failure[role=alert]')), false);
  assert.deepEqual(page.errors, []);
});

test('Turn off closes a plugin token row’s open token form', async (t) => {
  const page = await open(t, { mcp: 'states' });
  await page.until(() => !!window.row('mcp:tickets'));
  await page.evaluate(() => {
    const { settings } = window.model;
    const accounts = settings.accounts.bind(settings);
    settings.accounts = () =>
      accounts().map((account) =>
        account.id === 'mcp:tickets'
          ? { ...account, state: 'needs-secret', origin: { kind: 'plugin', name: 'tidewater' } }
          : account
      );
    settings.emit('accounts', settings.accounts());
    return true;
  });
  await page.until(() => !!window.row('mcp:tickets').querySelector('[data-origin]'));
  assert.deepEqual((await pluginRow(page, 'mcp:tickets')).buttons, ['connect', 'disable-server']);
  await click(page, '.account[data-id="mcp:tickets"] [data-action=connect]');
  await page.until(() => !!window.settingsPart('form.key[data-id="mcp:tickets"]'));
  await spyOff(page);
  await click(page, '.account[data-id="mcp:tickets"] [data-action=disable-server]');
  await page.until(() => !window.settingsPart('form.key[data-id="mcp:tickets"]'));
  assert.deepEqual(await page.evaluate(() => window.calls), [['disconnect', 'mcp:tickets']]);
  assert.deepEqual(page.errors, []);
});

test('rows without an origin keep Disconnect and never offer Turn off', async (t) => {
  const page = await open(t, { mcp: 'states' });
  await page.until(() => !!window.row('mcp:kelp'));
  assert.deepEqual(
    await page.evaluate(() =>
      window.model.settings
        .accounts()
        .filter(
          (account) =>
            !!window.settingsPart(`.account[data-id="${account.id}"] [data-action=disable-server]`)
        )
        .map((account) => account.id)
    ),
    ['mcp:kelp']
  );
  assert.deepEqual((await pluginRow(page, 'mcp:docs')).buttons, ['disconnect', 'remove-server']);
  assert.deepEqual(page.errors, []);
});

test('Turn on is pending while the call runs and never reads as signing in', async (t) => {
  const page = await open(t, { mcp: 'states', delay: '40' });
  await page.until(() => !!window.row('mcp:juniper'));
  await click(page, '.account[data-id="mcp:juniper"] [data-action=enable-server]');
  await page.until(() =>
    window.row('mcp:juniper').querySelector('[data-action=enable-server]')?.hasAttribute('pending')
  );
  assert.equal((await pluginRow(page, 'mcp:juniper')).label, 'Off');
  assert.equal(
    await page.evaluate(() => window.$('slicc-app', 'slicc-dock', 'slicc-settings').busyReason),
    null
  );
  await page.until(() => window.account('mcp:juniper').state === 'needs-auth');
  assert.deepEqual(page.errors, []);
});

test('Turn on never reads as signing in, even when connect resolves after the server has moved on', async (t) => {
  const page = await open(t, { mcp: 'states' });
  await page.until(() => !!window.row('mcp:juniper'));
  await page.evaluate(() => {
    const { settings } = window.model;
    const real = settings.connect.bind(settings);
    settings.connect = async (...args) => {
      await real(...args);
      await new Promise((resolve) => {
        window.release = resolve;
      });
    };
    return true;
  });
  await click(page, '.account[data-id="mcp:juniper"] [data-action=enable-server]');
  await page.until(() => window.account('mcp:juniper').state === 'needs-auth');
  await page.until(
    () =>
      window.row('mcp:juniper').querySelector('swc-status-light').textContent.trim() ===
      'Needs sign-in'
  );
  assert.deepEqual(
    await page.evaluate(() => ({
      label: window.row('mcp:juniper').querySelector('swc-status-light').textContent.trim(),
      cancel: !!window.row('mcp:juniper').querySelector('[data-action=cancel-sign-in]'),
      busy: window.$('slicc-app', 'slicc-dock', 'slicc-settings').busyReason,
      waiting: typeof window.release,
    })),
    { label: 'Needs sign-in', cancel: false, busy: null, waiting: 'function' }
  );
  await page.evaluate(() => {
    window.release();
    return true;
  });
  await page.until(
    () => !window.row('mcp:juniper').querySelector('[data-action=connect]')?.hasAttribute('pending')
  );
  assert.deepEqual((await pluginRow(page, 'mcp:juniper')).buttons, ['connect', 'disable-server']);
  assert.deepEqual(page.errors, []);
});

test('Turn off while the server is still connecting keeps it off', async (t) => {
  const page = await open(t, { mcp: 'states', delay: '40' });
  await page.until(() => !!window.row('mcp:kelp'));
  await click(page, '.account[data-id="mcp:kelp"] [data-action=disable-server]');
  await page.until(() => !!window.row('mcp:kelp').querySelector('[data-action=enable-server]'));
  await click(page, '.account[data-id="mcp:kelp"] [data-action=enable-server]');
  await page.until(() => window.account('mcp:kelp').state === 'connecting');
  await click(page, '.account[data-id="mcp:kelp"] [data-action=disable-server]');
  await page.until(() => window.account('mcp:kelp').state === 'disabled');
  await page.evaluate(() => new Promise((resolve) => setTimeout(() => resolve(true), 1200)));
  assert.deepEqual(
    await page.evaluate(() =>
      (({ status, state }) => ({ status, state }))(window.account('mcp:kelp'))
    ),
    { status: 'disconnected', state: 'disabled' }
  );
  assert.deepEqual(await pluginRow(page, 'mcp:kelp'), {
    label: 'Off',
    identity: 'kelp.example · From the plugin tidewater',
    buttons: ['enable-server'],
  });
  assert.deepEqual(page.errors, []);
});

test('a failed Turn on shows the agent’s message in the row and keeps Turn on', async (t) => {
  const page = await open(t, { mcp: 'states' });
  await page.until(() => !!window.row('mcp:juniper'));
  await page.evaluate(() => {
    window.model.settings.connect = async () => {
      throw new Error('The plugin tidewater is not installed any more.');
    };
    return true;
  });
  await click(page, '.account[data-id="mcp:juniper"] [data-action=enable-server]');
  await page.until(() => !!window.settingsPart('.failure[role=alert]'));
  assert.equal(
    await page.evaluate(() => window.settingsPart('.failure[role=alert]').textContent.trim()),
    'The plugin tidewater is not installed any more.'
  );
  assert.deepEqual((await pluginRow(page, 'mcp:juniper')).buttons, ['enable-server']);
  assert.deepEqual(page.errors, []);
});

test('plugin servers are read-only: no Remove, nothing to edit, and the origin on every row', async (t) => {
  const page = await open(t, { mcp: 'states' });
  await page.until(() => !!window.row('mcp:kelp'));
  assert.deepEqual(
    await page.evaluate(() =>
      ['mcp:juniper', 'mcp:kelp', 'mcp:atlas'].map((id) => ({
        id,
        remove: !!window.row(id).querySelector('[data-action=remove-server]'),
        fields: window.row(id).querySelectorAll('input, textarea, sp-textfield, sp-picker').length,
        origin: window.row(id).querySelector('[data-origin]')?.dataset.origin ?? null,
      }))
    ),
    [
      { id: 'mcp:juniper', remove: false, fields: 0, origin: 'plugin' },
      { id: 'mcp:kelp', remove: false, fields: 0, origin: 'plugin' },
      { id: 'mcp:atlas', remove: true, fields: 0, origin: null },
    ]
  );
  assert.deepEqual(page.errors, []);
});

test('Turn on ends where the other rows’ actions end, though it has no Remove beside it', async (t) => {
  const page = await open(t, { mcp: 'states' });
  await page.until(() => !!window.row('mcp:juniper'));
  const edges = await page.evaluate(() => ({
    turnOn: window
      .row('mcp:juniper')
      .querySelector('[data-action=enable-server]')
      .getBoundingClientRect().right,
    actions: window.row('mcp:drift').querySelector('.actions').getBoundingClientRect().right,
  }));
  assert.ok(Math.abs(edges.turnOn - edges.actions) < 1, JSON.stringify(edges));
  assert.deepEqual(page.errors, []);
});

test('a disabled server from mcp.json, with no origin, still reads Disabled with no Turn on and keeps Remove', async (t) => {
  const page = await open(t, { mcp: 'states' });
  await page.until(() => !!window.row('mcp:glacier'));
  assert.deepEqual(await pluginRow(page, 'mcp:glacier'), {
    label: 'Disabled',
    identity: 'glacier.example',
    buttons: ['remove-server'],
  });
  assert.deepEqual(page.errors, []);
});

test('a plugin row says where its token is after its origin', async (t) => {
  const page = await open(t, { mcp: 'states' });
  await page.until(() => !!window.row('mcp:docs'));
  await page.evaluate(() => {
    const settings = window.model.settings;
    const accounts = settings.accounts.bind(settings);
    settings.accounts = () =>
      accounts().map((account) =>
        account.id === 'mcp:docs'
          ? { ...account, identity: '', origin: { kind: 'plugin', name: 'tidewater' } }
          : account
      );
    settings.emit('accounts', settings.accounts());
    return true;
  });
  await page.until(() => !!window.row('mcp:docs').querySelector('[data-origin]'));
  assert.equal(
    (await pluginRow(page, 'mcp:docs')).identity,
    'From the plugin tidewater · Token kept in the vault'
  );
  assert.deepEqual(page.errors, []);
});

test('a refused row re-reads its reason on every accounts event, and falls back to the line', async (t) => {
  const page = await open(t, { mcp: 'states' });
  await page.until(() => !!window.row('mcp:hollow'));
  const note = () =>
    page.evaluate(() => window.row('mcp:hollow').querySelector('[data-refusal]').textContent);
  await page.until(
    () =>
      window.row('mcp:hollow').querySelector('[data-refusal]').textContent ===
      'Stdio servers need a newer kernel, so this one is skipped'
  );
  await page.evaluate(() => {
    const { settings } = window.model;
    settings.refusals = async () => ({
      hollow: { code: 'sse', reason: 'the legacy SSE transport is not supported' },
    });
    settings.emit('accounts', settings.accounts());
    return true;
  });
  await page.until(
    () =>
      window.row('mcp:hollow').querySelector('[data-refusal]').textContent ===
      'The legacy SSE transport is not supported'
  );
  await page.evaluate(() => {
    const { settings } = window.model;
    settings.refusals = async () => {
      throw new Error('EACCES');
    };
    settings.emit('accounts', settings.accounts());
    return true;
  });
  await page.until(
    () =>
      window.row('mcp:hollow').querySelector('[data-refusal]').textContent ===
      'This entry was refused. Remove it and add it again here.'
  );
  assert.equal(await note(), 'This entry was refused. Remove it and add it again here.');
  assert.deepEqual(page.errors, []);
});

test('refusals() is asked only while a row is refused', async (t) => {
  const page = await open(t);
  const count = () =>
    page.evaluate(() => {
      const { settings } = window.model;
      const real = settings.refusals.bind(settings);
      window.asked = 0;
      settings.refusals = () => {
        window.asked += 1;
        return real();
      };
      settings.emit('accounts', settings.accounts());
      return true;
    });
  await count();
  await page.evaluate(() => new Promise((resolve) => setTimeout(() => resolve(true), 50)));
  assert.equal(await page.evaluate(() => window.asked), 0);
  await visit(page, { mcp: 'states' });
  await page.until(() => !!window.row('mcp:hollow'));
  await count();
  await page.until(() => window.asked === 1);
  await page.until(
    () =>
      window.row('mcp:hollow').querySelector('[data-refusal]').textContent ===
      'Stdio servers need a newer kernel, so this one is skipped'
  );
  assert.deepEqual(page.errors, []);
});

test('a swapped model shows no reason from the one before it', async (t) => {
  const page = await open(t, { mcp: 'states' });
  const line = 'This entry was refused. Remove it and add it again here.';
  await page.until(
    () =>
      window.row('mcp:hollow')?.querySelector('[data-refusal]').textContent ===
      'Stdio servers need a newer kernel, so this one is skipped'
  );
  await page.evaluate(async () => {
    const { createDummyModel } = await import('/dist/slicc-dummy.js');
    const next = createDummyModel({ delay: 5, color: 'light', mcp: 'states' });
    next.settings.refusals = () =>
      new Promise((resolve) => {
        window.answer = resolve;
      });
    window.model = next;
    window.app.model = next;
    window.app.show('settings');
    return true;
  });
  await page.until(() => typeof window.answer === 'function');
  await page.until(
    (line) => window.row('mcp:hollow')?.querySelector('[data-refusal]').textContent === line,
    line
  );
  await page.evaluate(() => {
    window.answer({ hollow: { code: 'sse', reason: 'the new reason' } });
    return true;
  });
  await page.until(
    () => window.row('mcp:hollow').querySelector('[data-refusal]').textContent === 'The new reason'
  );
  assert.deepEqual(page.errors, []);
});

test('a view-only seat reads the plain line on a refused row', async (t) => {
  const page = await open(t, { mcp: 'states', servers: 'view-only' });
  await page.until(() => !!window.row('mcp:hollow'));
  assert.equal(
    await page.evaluate(() => window.row('mcp:hollow').querySelector('[data-refusal]').textContent),
    'This entry was refused. Remove it and add it again here.'
  );
  assert.deepEqual(page.errors, []);
});

test('Remove asks first, then lets the agent decide before it clears the token and the registration, and waits for the row to go', async (t) => {
  const page = await open(t);
  await page.evaluate(
    ([key, docs]) => {
      localStorage.setItem(key, JSON.stringify({ docs }));
      return true;
    },
    [registrations, docs]
  );
  await visit(page, {});
  assert.deepEqual(await confirmRemove(page, 'mcp:docs'), {
    title: 'Remove docs?',
    body: 'Its token is deleted from the vault. Agents can’t use it any more.',
    action: 'Remove',
  });
  await answer(page, false);
  assert.deepEqual(await page.evaluate(() => window.order), []);
  await confirmRemove(page, 'mcp:docs');
  await answer(page, true);
  await page.until(() => !window.row('mcp:docs'));
  await page.until(() => window.order.length === 3);
  assert.deepEqual(await page.evaluate(() => window.order), [
    'removeServer',
    'remove',
    'endpoints',
  ]);
  assert.deepEqual(await page.evaluate(() => window.model.vault.endpointChanges), [
    { remove: { mcp: [{ server: 'docs', url: docs }] } },
  ]);
  assert.deepEqual(await stored(page), {});
  assert.equal(
    await page.evaluate(
      () =>
        window.model.vault.list().secrets.find((secret) => secret.name === 'MCP_DOCS_TOKEN').state
    ),
    'removed'
  );
  assert.deepEqual(await edits(page), [{ remove: 'mcp:docs' }]);
  assert.deepEqual(page.errors, []);
});

test('the row reads Removing until the accounts event takes it away', async (t) => {
  const page = await open(t, { mcp: 'states', delay: '40' });
  await page.until(() => !!window.row('mcp:atlas'));
  await confirmRemove(page, 'mcp:atlas');
  await answer(page, true);
  await page.until(
    () =>
      window.row('mcp:atlas')?.querySelector('swc-status-light').textContent.trim() === 'Removing…'
  );
  assert.equal(
    await page.evaluate(
      () => window.row('mcp:atlas').querySelector('[data-action=remove-server]').disabled
    ),
    true
  );
  await page.until(() => !window.row('mcp:atlas'));
  assert.deepEqual(page.errors, []);
});

test('removing a server with no token touches neither the vault nor the endpoints', async (t) => {
  const page = await open(t, { mcp: 'states' });
  await page.until(() => !!window.row('mcp:atlas'));
  const { body } = await confirmRemove(page, 'mcp:atlas');
  assert.equal(body, 'Agents can’t use it any more.');
  await answer(page, true);
  await page.until(() => !window.row('mcp:atlas'));
  assert.deepEqual(await page.evaluate(() => window.order), ['removeServer']);
  assert.deepEqual(page.errors, []);
});

test('with nothing in the vault, the dialog promises no deletion and no endpoint is taken back', async (t) => {
  const page = await open(t, { mcp: 'states' });
  await page.until(() => !!window.row('mcp:hollow'));
  for (const id of ['atlas', 'drift', 'ember', 'glacier', 'hollow']) {
    const { body } = await confirmRemove(page, `mcp:${id}`);
    assert.equal(body, 'Agents can’t use it any more.');
    await answer(page, false);
  }
  await confirmRemove(page, 'mcp:drift');
  await answer(page, true);
  await page.until(() => !window.row('mcp:drift'));
  assert.deepEqual(await page.evaluate(() => window.model.vault.endpointChanges), []);
  assert.deepEqual(page.errors, []);
});

test('every trash button is named after its server for assistive technology', async (t) => {
  const page = await open(t, { mcp: 'states' });
  await page.until(() => !!window.row('mcp:hollow'));
  const servers = await page.evaluate(() =>
    window.model.settings
      .accounts()
      .filter((account) => account.group === 'mcp' && account.origin?.kind !== 'plugin')
      .map((account) => account.provider)
  );
  await page.send('Accessibility.enable');
  const { nodes } = await page.send('Accessibility.getFullAXTree');
  const names = nodes
    .filter((node) => !node.ignored && node.role?.value === 'button')
    .map((node) => node.name?.value)
    .filter((name) => servers.some((server) => name === `Remove ${server}`));
  assert.deepEqual(
    names,
    servers.map((server) => `Remove ${server}`)
  );
  assert.deepEqual(page.errors, []);
});

const registered = async (page, params) => {
  await page.evaluate(
    ([key, docs]) => {
      localStorage.setItem(key, JSON.stringify({ docs }));
      return true;
    },
    [registrations, docs]
  );
  await visit(page, params);
};

const tokenState = (page) =>
  page.evaluate(
    () => window.model.vault.list().secrets.find((secret) => secret.name === 'MCP_DOCS_TOKEN').state
  );

const assertKept = async (page) => {
  assert.deepEqual(await page.evaluate(() => window.order), ['removeServer']);
  assert.deepEqual(await page.evaluate(() => window.model.vault.endpointChanges), []);
  assert.deepEqual(await stored(page), { docs });
  assert.notEqual(await tokenState(page), 'removed');
};

test('an agent’s refusal to remove shows in the row and keeps it, with the token and the registration', async (t) => {
  const page = await open(t, { servers: 'refuse' });
  await registered(page, { servers: 'refuse' });
  await confirmRemove(page, 'mcp:docs');
  await answer(page, true);
  await page.until(
    () =>
      window.settingsPart('.account[data-id="mcp:docs"] ~ .failure')?.textContent.trim() ===
      "/etc/slicc/agent/mcp.json isn't valid JSON, so it is unchanged. Fix the file first."
  );
  assert.equal(await page.evaluate(() => !!window.row('mcp:docs')), true);
  assert.equal((await rowParts(page, 'mcp:docs')).label, 'Connected');
  await assertKept(page);
  assert.deepEqual(page.errors, []);
});

test('a rejected remove shows in the row and keeps it, with the token and the registration', async (t) => {
  const page = await open(t, { servers: 'fail' });
  await registered(page, { servers: 'fail' });
  await confirmRemove(page, 'mcp:docs');
  await answer(page, true);
  await page.until(
    () =>
      window.settingsPart('.account[data-id="mcp:docs"] ~ .failure')?.textContent.trim() ===
      'The agent did not answer.'
  );
  assert.equal((await rowParts(page, 'mcp:docs')).label, 'Connected');
  await assertKept(page);
  assert.deepEqual(page.errors, []);
});

const removedWith = async (page, line) => {
  await confirmRemove(page, 'mcp:docs');
  await answer(page, true);
  await page.until(() => !window.row('mcp:docs'));
  await page.until(
    (line) => window.settingsPart('[data-failure=servers]')?.textContent.trim() === line,
    line
  );
};

const failVault = (page, code) =>
  page.evaluate((code) => {
    window.model.vault.fail(code, 'the vault failed');
    return true;
  }, code);

test('a locked vault after the agent agreed says the token stayed and to unlock, below the rows', async (t) => {
  const page = await open(t);
  await registered(page, {});
  await failVault(page, 'EACCES');
  await removedWith(
    page,
    'docs is removed, but its token stayed in the vault. Unlock the vault, then remove it under Secrets.'
  );
  assert.deepEqual(await page.evaluate(() => window.model.vault.endpointChanges), [
    { remove: { mcp: [{ server: 'docs', url: docs }] } },
  ]);
  assert.deepEqual(await stored(page), {});
  assert.notEqual(await tokenState(page), 'removed');
  assert.deepEqual(page.errors, []);
});

test('a vault that keeps the token for another reason points to Secrets', async (t) => {
  const page = await open(t);
  await registered(page, {});
  await failVault(page, 'EINVAL');
  await removedWith(
    page,
    'docs is removed, but its token stayed in the vault. Open Secrets to remove it.'
  );
  assert.deepEqual(await stored(page), {});
  assert.notEqual(await tokenState(page), 'removed');
  assert.deepEqual(page.errors, []);
});

test('a vault that keeps the URL says only that, and the next Remove can take it back', async (t) => {
  const page = await open(t, { vault: 'endpoints-fail' });
  await registered(page, { vault: 'endpoints-fail' });
  await removedWith(
    page,
    'docs is removed, but the vault kept its URL. Add the server and remove it again.'
  );
  assert.deepEqual(await stored(page), { docs });
  assert.equal(await tokenState(page), 'removed');
  assert.deepEqual(page.errors, []);
});

test('a vault that keeps both names both', async (t) => {
  const page = await open(t, { vault: 'endpoints-fail' });
  await registered(page, { vault: 'endpoints-fail' });
  await failVault(page, 'EINVAL');
  await removedWith(
    page,
    'docs is removed, but its token and URL stayed in the vault. Add the server and remove it again.'
  );
  assert.deepEqual(await stored(page), { docs });
  assert.notEqual(await tokenState(page), 'removed');
  assert.deepEqual(page.errors, []);
});

test('a locked vault that keeps the URL says to unlock first', async (t) => {
  const page = await open(t);
  await registered(page, {});
  await page.evaluate(() => {
    window.model.vault.endpoints = async () => {
      throw Object.assign(new Error('vault is locked'), { code: 'EACCES' });
    };
    return true;
  });
  await removedWith(
    page,
    'docs is removed, but the vault kept its URL. Unlock the vault, then add the server and remove it again.'
  );
  assert.deepEqual(await stored(page), { docs });
  assert.deepEqual(page.errors, []);
});

test('a paused policy refusal after the agent agreed does not say to unlock', async (t) => {
  const page = await open(t);
  await registered(page, {});
  await page.evaluate(() => {
    window.model.vault.fail('EACCES', 'policy file missing: paused', 'policy-paused');
    return true;
  });
  await removedWith(
    page,
    'docs is removed, but its token stayed in the vault. Open Secrets to remove it.'
  );
  assert.deepEqual(page.errors, []);
});

test('an oauth reauth refusal after the agent agreed does not say to unlock', async (t) => {
  const page = await open(t);
  await registered(page, {});
  await page.evaluate(() => {
    window.model.vault.fail('EACCES', '', 'oauth-reauth-required');
    return true;
  });
  await removedWith(
    page,
    'docs is removed, but its token stayed in the vault. Open Secrets to remove it.'
  );
  assert.deepEqual(page.errors, []);
});

test('an oauth refresh refusal after the agent agreed does not say to unlock', async (t) => {
  const page = await open(t);
  await registered(page, {});
  await page.evaluate(() => {
    window.model.vault.fail('EACCES', '', 'oauth-refresh-failed');
    return true;
  });
  await removedWith(
    page,
    'docs is removed, but its token stayed in the vault. Open Secrets to remove it.'
  );
  assert.deepEqual(page.errors, []);
});

test('a URL the vault kept with no registration on record is written down for the next Remove', async (t) => {
  const page = await open(t, { vault: 'endpoints-fail' });
  const { url } = await page.evaluate(() => ({ url: window.account('mcp:docs').url }));
  assert.ok(url);
  await removedWith(
    page,
    'docs is removed, but the vault kept its URL. Add the server and remove it again.'
  );
  assert.deepEqual(await stored(page), { docs: url });
  assert.deepEqual(page.errors, []);
});

test('at a true 420 the rows and the form stay inside the page', async (t) => {
  const page = await open(t, { mcp: 'states' });
  t.after(() => page.send('Emulation.clearDeviceMetricsOverride').catch(() => {}));
  await page.send('Emulation.setDeviceMetricsOverride', {
    width: 420,
    height: 860,
    deviceScaleFactor: 1,
    mobile: true,
  });
  await page.until(() => window.app.screen === 'phone');
  await page.evaluate(() => {
    window.app.show('settings');
    return true;
  });
  await page.until(() => !!window.settingsPart('[data-action=add-server]'));
  await openForm(page);
  await page.until(() => {
    const form = window.settingsPart('form[data-form=add-server]');
    return form.getBoundingClientRect().right <= window.innerWidth;
  });
  assert.equal(
    await page.evaluate(() => {
      const { right } = window.settingsPart('.accounts[data-group=mcp]').getBoundingClientRect();
      return right <= window.innerWidth;
    }),
    true
  );
  assert.deepEqual(page.errors, []);
});

test('at a true 420 Sign in and Turn off both stay inside the page beside a plugin row', async (t) => {
  const page = await open(t, { mcp: 'states' });
  t.after(() => page.send('Emulation.clearDeviceMetricsOverride').catch(() => {}));
  await page.send('Emulation.setDeviceMetricsOverride', {
    width: 420,
    height: 860,
    deviceScaleFactor: 1,
    mobile: true,
  });
  await page.until(() => window.app.screen === 'phone');
  await page.evaluate(() => {
    window.app.show('settings');
    return true;
  });
  await click(page, '.account[data-id="mcp:juniper"] [data-action=enable-server]');
  await page.until(() => window.account('mcp:juniper').state === 'needs-auth');
  await page.until(() => {
    const row = window.row('mcp:juniper');
    const off = row?.querySelector('[data-action=disable-server]');
    if (!off) return false;
    off.scrollIntoView({ block: 'center' });
    return off.getBoundingClientRect().right <= window.innerWidth;
  });
  assert.deepEqual(
    await page.evaluate(() => {
      const row = window.row('mcp:juniper');
      const box = (node) => node.getBoundingClientRect();
      const [signIn, off] = ['connect', 'disable-server'].map((action) =>
        box(row.querySelector(`[data-action=${action}]`))
      );
      const identity = box(row.querySelector('.identity'));
      return {
        inside: [signIn, off].every((part) => part.left >= 0 && part.right <= window.innerWidth),
        apart: signIn.right <= off.left || signIn.bottom <= off.top,
        clear: identity.right <= Math.min(signIn.left, off.left),
      };
    }),
    { inside: true, apart: true, clear: true }
  );
  assert.deepEqual(page.errors, []);
});
