import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import { launch } from './chrome.mjs';

const chrome = await launch();
const narrow = await launch(['--window-size=430,1000']);
after(async () => {
  await chrome.close();
  await narrow.close();
});

async function open(t, updates = 'current', color = 'light', browser = chrome) {
  const page = await browser.page(t);
  await page.goto(`/ui/?${new URLSearchParams({ updates, color, delay: '20' })}`);
  await page.until(() => window.ready && window.app.dock.api.panels.length > 0);
  return page;
}

const shown = () => window.app.dock.has('updates');
const status = () =>
  window
    .$('slicc-app', '[data-updates]')
    ?.getAttribute('accessible-label')
    ?.replace('Install / Update: ', '');

test('boot opens the panel and readiness closes it without closing a manual reopen', async (t) => {
  const page = await open(t, 'boot');
  await page.until(shown);
  await page.until(
    () =>
      window
        .$('slicc-app', 'slicc-dock', 'slicc-updates', '[data-id=agent] swc-progress-bar')
        ?.getAttribute('value-label') === '63 of 95'
  );
  assert.equal(
    await page.evaluate(
      () =>
        window.$('slicc-app', 'slicc-dock', 'slicc-updates').shadowRoot.querySelectorAll('article')
          .length
    ),
    6
  );
  assert.equal(await page.evaluate(status), 'updating 3');
  assert.deepEqual(
    await page.evaluate(() => {
      const item = window.$('slicc-app', 'slicc-dock', 'slicc-updates', '[data-id=grammars]');
      return [
        item.querySelector('swc-status-light').textContent.trim(),
        item.querySelector('swc-progress-bar').getAttribute('value-label'),
      ];
    }),
    ['Linking', '12 of 15']
  );
  assert.equal(
    await page.evaluate(() =>
      window
        .$('slicc-app', 'slicc-dock', 'slicc-updates', '[data-id=global] swc-progress-bar')
        .hasAttribute('indeterminate')
    ),
    true
  );
  assert.equal(
    await page.evaluate(() =>
      Boolean(window.$('slicc-app', 'slicc-dock', 'slicc-updates', 'h1, sp-badge, swc-badge'))
    ),
    false
  );
  assert.deepEqual(
    await page.evaluate(() => {
      const root = window.$('slicc-app', 'slicc-dock', 'slicc-updates').shadowRoot;
      const checked = root.querySelector('[data-section=components] .checked');
      const at = checked.querySelector('time').dateTime;
      const shown = new Date(at).toLocaleString('en-GB', {
        dateStyle: 'medium',
        timeStyle: 'short',
      });
      return [
        root.querySelector('.page > .hint').textContent.trim(),
        root.querySelector('[data-section=components] h2').textContent,
        at,
        checked.textContent === `Checked ${shown}`,
        Boolean(root.querySelector('[data-id=agent] pre, details:not(.release)')),
      ];
    }),
    [
      'Preparing your agent. You can keep working; this panel closes when the agent is ready.',
      'Components',
      '2026-10-08T08:42:00.000Z',
      true,
      false,
    ]
  );
  await page.evaluate(() => {
    window
      .$('slicc-app', 'slicc-dock', 'slicc-updates', '[data-id=agent] [data-action=log]')
      .click();
  });
  await page.until(() =>
    window.$('slicc-app', 'slicc-dock', 'slicc-updates', '[data-id=agent] pre')
  );
  assert.deepEqual(
    await page.evaluate(() => {
      const toggle = window.$(
        'slicc-app',
        'slicc-dock',
        'slicc-updates',
        '[data-id=agent] [data-action=log]'
      );
      const log = window.$('slicc-app', 'slicc-dock', 'slicc-updates', '[data-id=agent] pre');
      return [
        toggle.getAttribute('aria-expanded'),
        toggle.getAttribute('aria-controls') === log.id,
        toggle.closest('.split').querySelector('.line[data-running]') !== null,
        /downloaded 63/.test(log.textContent),
      ];
    }),
    ['true', true, true, true]
  );
  await page.evaluate(() => {
    window
      .$('slicc-app', 'slicc-dock', 'slicc-updates', '[data-id=agent] [data-action=log]')
      .click();
  });
  await page.until(
    () => !window.$('slicc-app', 'slicc-dock', 'slicc-updates', '[data-id=agent] pre')
  );
  assert.deepEqual(
    await page.evaluate(() => {
      const toggle = window.$(
        'slicc-app',
        'slicc-dock',
        'slicc-updates',
        '[data-id=agent] [data-action=log]'
      );
      return [toggle.getAttribute('aria-expanded'), toggle.hasAttribute('aria-controls')];
    }),
    ['false', false]
  );
  await page.evaluate(() => window.model.updates.setScenario('current'));
  await page.until(() => !window.app.dock.has('updates'));
  assert.equal(await page.evaluate(status), undefined);
  await page.evaluate(() => window.$('slicc-app', 'sp-action-menu').click());
  await page.until(() => window.$('slicc-app', 'sp-action-menu').open);
  await page.until(() => {
    window.$('slicc-app', 'sp-action-menu sp-menu-item[value=updates]').click();
    return window.app.dock.has('updates');
  });
  await page.evaluate(() => window.model.updates.setScenario('current'));
  assert.equal(await page.evaluate(shown), true);
  assert.deepEqual(page.errors, []);
});

test('components say once when they were last checked, not on every row', async (t) => {
  const page = await open(t);
  await page.evaluate(() => {
    window.inUpdates = (selector) => window.$('slicc-app', 'slicc-dock', 'slicc-updates', selector);
    window.checked = () => {
      const checked = window.inUpdates('[data-section=components] .heading .checked');
      const at = checked?.querySelector('time')?.dateTime;
      if (!at) return checked?.textContent ?? null;
      const shown = new Date(at).toLocaleString('en-GB', {
        dateStyle: 'medium',
        timeStyle: 'short',
      });
      return checked.textContent === `Checked ${shown}` ? at : checked.textContent;
    };
    window.app.show('updates');
  });
  await page.until(() => Boolean(window.inUpdates('[data-id=agent]')));
  const read = () => ({
    checked: window.checked(),
    rows: [
      ...window
        .$('slicc-app', 'slicc-dock', 'slicc-updates')
        .shadowRoot.querySelectorAll('article'),
    ].filter((row) => /checked/i.test(row.textContent)).length,
    lights: window
      .$('slicc-app', 'slicc-dock', 'slicc-updates')
      .shadowRoot.querySelectorAll('article swc-status-light').length,
    hint: window.inUpdates('.page > .hint')?.textContent ?? null,
  });
  assert.deepEqual(await page.evaluate(read), {
    checked: '2026-10-08T08:42:00.000Z',
    rows: 0,
    lights: 0,
    hint: null,
  });
  await page.evaluate(() => {
    const port = window.model.updates;
    const items = port.list();
    port.list = () =>
      items.map((item, index) => ({
        ...item,
        checkedAt: index === 1 ? item.checkedAt - 86400000 : index === 2 ? null : item.checkedAt,
      }));
    window.$('slicc-app', 'slicc-dock', 'slicc-updates').requestUpdate();
  });
  await page.until(() => window.checked() === '2026-10-07T08:42:00.000Z');
  await page.evaluate(() => {
    const port = window.model.updates;
    const items = port.list();
    port.list = () => items.map((item) => ({ ...item, checkedAt: null }));
    window.$('slicc-app', 'slicc-dock', 'slicc-updates').requestUpdate();
  });
  await page.until(() => window.inUpdates('.checked')?.textContent === 'Not checked yet');
  await page.evaluate(() => {
    const port = window.model.updates;
    const items = port.list();
    port.list = () => items.map((item) => ({ ...item, state: 'starting' }));
    window.$('slicc-app', 'slicc-dock', 'slicc-updates').requestUpdate();
  });
  await page.until(
    () =>
      window.inUpdates('[data-id=bios] swc-status-light')?.textContent.trim() === 'Starting' &&
      !window.inUpdates('.checked')
  );
  assert.deepEqual(page.errors, []);
});

test('background updates stay hidden, reopen from status and dispatch component actions', async (t) => {
  const page = await open(t);
  await page.evaluate(() => window.model.updates.setScenario('available'));
  await page.until(
    () =>
      window.$('slicc-app', '[data-updates]')?.getAttribute('accessible-label') ===
      'Install / Update: update ready'
  );
  assert.equal(await page.evaluate(shown), false);
  await page.evaluate(() => {
    window.dispatched = [];
    const act = window.model.updates.act.bind(window.model.updates);
    window.model.updates.act = (id, action) => {
      window.dispatched.push([id, action]);
      return act(id, action);
    };
    window.$('slicc-app', '[data-updates]').click();
  });
  await page.until(shown);
  await page.until(() =>
    Boolean(window.$('slicc-app', 'slicc-dock', 'slicc-updates', '[data-action=update-now]'))
  );
  assert.match(
    await page.evaluate(
      () =>
        window.$('slicc-app', 'slicc-dock', 'slicc-updates', '[data-id=agent] .version').textContent
    ),
    /0\.24\.0 → 0\.25\.0/
  );
  await page.evaluate(() =>
    window.$('slicc-app', 'slicc-dock', 'slicc-updates', '[data-action=update-now]').click()
  );
  await page.until(() =>
    Boolean(window.$('slicc-app', 'slicc-dock', 'slicc-updates', '[data-action=restart-agent]'))
  );
  await page.evaluate(() =>
    window.$('slicc-app', 'slicc-dock', 'slicc-updates', '[data-action=restart-agent]').click()
  );
  await page.evaluate(() =>
    window.$('slicc-app', 'slicc-dock', 'slicc-updates', '[data-action=reload]').click()
  );
  await page.until(() => window.model.updates.list().every((item) => item.actions.length === 0));
  assert.deepEqual(await page.evaluate(() => window.dispatched), [
    ['agent', 'update-now'],
    ['agent', 'restart-agent'],
    ['kernel', 'reload'],
  ]);
  assert.equal(await page.evaluate(shown), true);
  assert.deepEqual(page.errors, []);
});

test('new failures reopen once, show diagnostics and Retry, and dispatch errors remain visible', async (t) => {
  const page = await open(t);
  await page.evaluate(() => window.model.updates.setScenario('failure'));
  await page.until(shown);
  await page.until(() =>
    Boolean(window.$('slicc-app', 'slicc-dock', 'slicc-updates', '[role=alert]'))
  );
  assert.equal(await page.evaluate(status), '1 failed');
  await page.evaluate(() => window.app.dock.close('updates'));
  await page.evaluate(() => window.model.updates.setScenario('failure'));
  assert.equal(await page.evaluate(shown), false);
  await page.evaluate(() => window.$('slicc-app', '[data-updates]').click());
  await page.until(() =>
    Boolean(window.$('slicc-app', 'slicc-dock', 'slicc-updates', '[data-action=retry]'))
  );
  await page.evaluate(() =>
    window.$('slicc-app', 'slicc-dock', 'slicc-updates', '[data-action=retry]').click()
  );
  await page.until(
    () => window.model.updates.list().find((item) => item.id === 'global').state === 'installed'
  );
  assert.equal(
    await page.evaluate(() =>
      Boolean(window.$('slicc-app', 'slicc-dock', 'slicc-updates', '[role=alert]'))
    ),
    false
  );
  await page.evaluate(() => {
    window.model.updates.setScenario('available');
    window.model.updates.act = async () => {
      throw new Error('The update service is offline.');
    };
  });
  await page.until(() =>
    Boolean(window.$('slicc-app', 'slicc-dock', 'slicc-updates', '[data-action=update-now]'))
  );
  await page.evaluate(() =>
    window.$('slicc-app', 'slicc-dock', 'slicc-updates', '[data-action=update-now]').click()
  );
  await page.until(
    () =>
      window.$('slicc-app', 'slicc-dock', 'slicc-updates', '[role=alert]')?.textContent.trim() ===
      'The update service is offline.'
  );
  await page.evaluate(() => window.model.updates.setScenario('current'));
  await page.until(() => !window.$('slicc-app', 'slicc-dock', 'slicc-updates', '[role=alert]'));
  assert.deepEqual(page.errors, []);
});

test('a manually saved updates panel stays open after boot readiness', async (t) => {
  const page = await open(t);
  await page.evaluate(() => window.app.show('updates'));
  await page.until(shown);
  await page.goto('/ui/?updates=boot&color=light&delay=20');
  await page.until(() => window.ready && window.app.dock.has('updates'));
  assert.equal(
    await page.evaluate(() => window.app.dock.api.getPanel('updates').params.boot),
    false
  );
  await page.evaluate(async () => {
    window.model.updates.setScenario('current');
    await window.app.updateComplete;
  });
  assert.equal(await page.evaluate(shown), true);
  assert.deepEqual(page.errors, []);
});

test('a boot panel restored by a reload still closes once the agent is ready', async (t) => {
  const page = await open(t, 'boot');
  await page.until(shown);
  await page.evaluate(() => {
    const key = window.app.storageKey;
    const layout = JSON.parse(localStorage.getItem(key));
    delete layout.panels.updates.params.boot;
    window.app.storage = null;
    localStorage.setItem(key, JSON.stringify(layout));
  });
  await page.goto('/ui/?updates=boot&color=light&delay=20');
  await page.until(() => window.ready && window.app.dock.has('updates'));
  await page.until(() => window.app.dock.api.getPanel('updates').params.boot === true);
  await page.evaluate(() => window.model.updates.setScenario('current'));
  await page.until(() => !window.app.dock.has('updates'));
  assert.deepEqual(page.errors, []);
});

test('a panel a failure opened after boot still closes after a reload once the agent is ready', async (t) => {
  const page = await open(t);
  await page.evaluate(() => window.model.updates.setScenario('failure'));
  await page.until(shown);
  await page.goto('/ui/?updates=boot&color=light&delay=20');
  await page.until(() => window.ready && window.app.dock.has('updates'));
  await page.until(() => window.app.dock.api.getPanel('updates').params.boot === true);
  await page.evaluate(() => window.model.updates.setScenario('current'));
  await page.until(() => !window.app.dock.has('updates'));
  assert.equal(
    await page.evaluate(() => localStorage.getItem(window.app.storageKey).includes('"updates"')),
    false
  );
  assert.deepEqual(page.errors, []);
});

test('a boot failure prevents auto-close until it is resolved', async (t) => {
  const page = await open(t, 'boot');
  await page.until(shown);
  await page.evaluate(() => window.model.updates.setScenario('failure'));
  await page.until(
    () =>
      window.$('slicc-app', '[data-updates]')?.getAttribute('accessible-label') ===
      'Install / Update: 1 failed'
  );
  assert.equal(await page.evaluate(shown), true);
  await page.evaluate(() => window.model.updates.setScenario('current'));
  await page.until(() => !window.app.dock.has('updates'));
  assert.deepEqual(page.errors, []);
});

test('boot remains visible across phone and tablet layouts without background focus stealing', async (t) => {
  const page = await open(t, 'boot');
  await page.until(shown);
  for (const width of [390, 900]) {
    await page.evaluate((value) => {
      window.app.style.width = `${value}px`;
    }, width);
    await page.until(
      (value) =>
        window.app.screen === (value < 640 ? 'phone' : 'tablet') && window.app.dock.has('updates'),
      width
    );
    await page.until(() => {
      const box = window.$('slicc-app', 'slicc-dock', 'slicc-updates').getBoundingClientRect();
      return box.right <= window.app.getBoundingClientRect().right;
    });
  }
  await page.evaluate(() => window.model.updates.setScenario('current'));
  await page.until(() => !window.app.dock.has('updates'));
  await page.evaluate(() => {
    window.model.updates.setScenario('available');
    window.app.style.width = '390px';
  });
  await page.until(() => window.app.screen === 'phone');
  assert.equal(await page.evaluate(shown), false);
  await page.goto('/ui/?updates=current&color=light&delay=20');
  await page.until(() => window.ready && window.app.dock.api.panels.length > 0);
  assert.equal(await page.evaluate(shown), false);
  assert.deepEqual(page.errors, []);
});

for (const [name, color, browser] of [
  ['light', 'light', chrome],
  ['dark', 'dark', chrome],
  ['narrow', 'light', narrow],
]) {
  test(`Install / Update screenshots in ${name}`, async (t) => {
    const page = await open(t, 'boot', color, browser);
    await page.until(shown);
    await page.until(
      () =>
        window
          .$('slicc-app', 'slicc-dock', 'slicc-updates', '[data-id=agent] swc-progress-bar')
          ?.getAttribute('value-label') === '63 of 95'
    );
    if (name === 'narrow') {
      assert.equal(await page.evaluate(() => window.app.screen), 'phone');
      assert.equal(
        await page.evaluate(() => {
          const shell = window.$('slicc-app', '.shell').getBoundingClientRect();
          return shell.left === 0 && shell.width <= innerWidth;
        }),
        true
      );
    }
    for (const scenario of ['boot', 'restart', 'failure']) {
      if (scenario !== 'boot') {
        await page.evaluate(async (value) => {
          window.model.updates.setScenario(value);
          await window.app.updateComplete;
          window.app.show('updates');
        }, scenario);
      }
      await page.until((value) => {
        const node = window.$('slicc-app', 'slicc-dock', 'slicc-updates');
        return Boolean(
          node?.shadowRoot.querySelector(
            value === 'boot'
              ? '[data-state=downloading]'
              : value === 'restart'
                ? '[data-state=ready]'
                : '[data-state=failed]'
          )
        );
      }, scenario);
      await page.evaluate((value) => {
        if (value === 'failure') {
          window
            .$('slicc-app', 'slicc-dock', 'slicc-updates', '[data-state=failed]')
            .scrollIntoView({ block: 'nearest' });
        }
        return document.fonts.ready.then(() => true);
      }, scenario);
      const fits = await page.evaluate(() => {
        const node = window.$('slicc-app', 'slicc-dock', 'slicc-updates');
        const box = node.getBoundingClientRect();
        return window.fits(node) && box.left >= 0 && box.right <= innerWidth;
      });
      assert.equal(fits, true);
      await page.screenshot(new URL(`updates-${name}-${scenario}.png`, page.dir));
    }
    assert.deepEqual(page.errors, []);
  });
}

test('an install fills one bar from download through linking and never goes back', async (t) => {
  const page = await installing(t);
  const phases = [
    ['checking', null],
    ['downloading', { phase: 'download', done: 10, total: 20 }],
    ['downloading', { phase: 'download', done: 10, total: 40 }],
    ['downloading', { phase: 'download', done: 40, total: 40 }],
    ['linking', { phase: 'link', done: 4, total: 40 }],
    ['checking', null],
    ['linking', { phase: 'link', done: 40, total: 40 }],
  ];
  const seen = await page.evaluate(async (steps) => {
    const port = window.model.updates;
    const element = window.$('slicc-app', 'slicc-dock', 'slicc-updates');
    const read = async (selector) => {
      await element.updateComplete;
      const bar = element.shadowRoot.querySelector(`${selector} swc-progress-bar`);
      return bar.hasAttribute('indeterminate')
        ? null
        : [
            bar.getAttribute('max-value'),
            Number(bar.getAttribute('value')),
            bar.getAttribute('value-label'),
          ];
    };
    const drive = async (list, event, id, selector, running) => {
      const values = [];
      for (const [state, progress] of steps) {
        const items = port[list]().map((item) =>
          item.id === id ? { ...item, state: running ?? state, progress } : item
        );
        port[list] = () => items;
        port.emit(event, items);
        values.push(await read(selector));
      }
      return values;
    };
    return {
      agent: await drive('list', 'items', 'agent', 'article[data-id=agent]'),
      git: await drive('packages', 'packages', 'git', 'li[data-id=git]', 'updating'),
    };
  }, phases);
  const counts = ['10 of 20', '10 of 40', '40 of 40', '4 of 40', '4 of 40', '40 of 40'];
  for (const [row, suffix] of [
    ['agent', ''],
    ['git', ' packages'],
  ]) {
    assert.equal(seen[row][0], null, row);
    const shown = seen[row].slice(1);
    assert.deepEqual(
      shown.map(([max]) => max),
      Array(6).fill('100'),
      row
    );
    assert.deepEqual(
      shown.map(([, , label]) => label),
      counts.map((count) => `${count}${suffix}`),
      row
    );
    const values = shown.map(([, value]) => value);
    assert.deepEqual(values, [25, 25, 50, 55, 55, 100], row);
    assert.ok(
      values.every((value, index) => index === 0 || value >= values[index - 1]),
      row
    );
    assert.ok(
      values.slice(0, 3).every((value) => value <= 50),
      row
    );
    assert.ok(
      values.slice(3).every((value) => value >= 50),
      row
    );
  }
  assert.deepEqual(page.errors, []);
});

test('a row that settles while Install / Update is a background tab starts its next install at 0', async (t) => {
  const page = await installing(t);
  const bars = await page.evaluate(async () => {
    const port = window.model.updates;
    const api = window.app.dock.api;
    const element = window.$('slicc-app', 'slicc-dock', 'slicc-updates');
    const set = (list, event, id, patch) => {
      const items = port[list]().map((item) => (item.id === id ? { ...item, ...patch } : item));
      port[list] = () => items;
      port.emit(event, items);
    };
    const both = (patch, pkg) => {
      set('list', 'items', 'agent', patch);
      set('packages', 'packages', 'git', pkg ?? patch);
    };
    const read = async () => {
      await element.updateComplete;
      return ['article[data-id=agent]', 'li[data-id=git]'].map((selector) => {
        const bar = element.shadowRoot.querySelector(`${selector} swc-progress-bar`);
        if (!bar) return 'none';
        return bar.hasAttribute('indeterminate') ? 'indeterminate' : bar.getAttribute('value');
      });
    };
    both(
      { state: 'linking', progress: { phase: 'link', done: 40, total: 40 } },
      {
        state: 'updating',
        progress: { phase: 'link', done: 40, total: 40 },
      }
    );
    const full = await read();
    api.getPanel('chat:cone-sliccy').api.setActive();
    const hidden = element.isConnected;
    both({ state: 'current', progress: null }, { state: 'installed', progress: null });
    both({ state: 'checking', progress: null }, { state: 'updating', progress: null });
    api.getPanel('updates').api.setActive();
    const checking = await read();
    both(
      { state: 'downloading', progress: { phase: 'download', done: 1, total: 10 } },
      {
        state: 'updating',
        progress: { phase: 'download', done: 1, total: 10 },
      }
    );
    return { full, hidden, checking, again: await read() };
  });
  assert.deepEqual(bars, {
    full: ['100', '100'],
    hidden: false,
    checking: ['indeterminate', 'indeterminate'],
    again: ['5', '5'],
  });
  assert.deepEqual(page.errors, []);
});

test('a download that reports bytes fills by bytes and shows megabytes', async (t) => {
  const page = await installing(t);
  const mb = 1024 * 1024;
  const steps = [
    { phase: 'download', done: 0, total: 1, bytes: { done: 0, total: 40 * mb } },
    { phase: 'download', done: 0, total: 1, bytes: { done: 10 * mb, total: 40 * mb } },
    { phase: 'download', done: 1, total: 1, bytes: { done: 40 * mb, total: 40 * mb } },
    { phase: 'link', done: 7, total: 14 },
  ];
  const seen = await page.evaluate(async (steps) => {
    const port = window.model.updates;
    const element = window.$('slicc-app', 'slicc-dock', 'slicc-updates');
    const drive = async (list, event, id, selector, state) => {
      const shown = [];
      for (const progress of steps) {
        const items = port[list]().map((item) =>
          item.id === id ? { ...item, state, progress } : item
        );
        port[list] = () => items;
        port.emit(event, items);
        await element.updateComplete;
        const bar = element.shadowRoot.querySelector(`${selector} swc-progress-bar`);
        shown.push([Number(bar.getAttribute('value')), bar.getAttribute('value-label')]);
      }
      return shown;
    };
    return {
      agent: await drive('list', 'items', 'agent', 'article[data-id=agent]', 'downloading'),
      git: await drive('packages', 'packages', 'git', 'li[data-id=git]', 'installing'),
    };
  }, steps);
  const bars = (unit) => [
    [0, '0 B of 40.0 MB'],
    [13, '10.0 MB of 40.0 MB'],
    [50, '40.0 MB of 40.0 MB'],
    [75, `7 of 14${unit}`],
  ];
  assert.deepEqual(seen, { agent: bars(''), git: bars(' packages') });
  assert.deepEqual(page.errors, []);
});

test('a package install that fails shows no bar next to its Retry', async (t) => {
  const page = await chrome.page(t);
  await page.goto('/ui/?updates=current&packages=fail&color=light&delay=20');
  await page.until(() => window.ready && window.app.dock.api.panels.length > 0);
  await page.evaluate(() => window.app.show('updates'));
  await page.until(() =>
    Boolean(
      window.$(
        'slicc-app',
        'slicc-dock',
        'slicc-updates',
        'li[data-id=git] swc-button[data-action=install]'
      )
    )
  );
  await page.evaluate(() =>
    window
      .$(
        'slicc-app',
        'slicc-dock',
        'slicc-updates',
        'li[data-id=git] swc-button[data-action=install]'
      )
      .click()
  );
  await page.until(
    () =>
      window.$('slicc-app', 'slicc-dock', 'slicc-updates', 'li[data-id=git]')?.dataset.state ===
      'failed'
  );
  assert.deepEqual(
    await page.evaluate(() => {
      const git = window.$('slicc-app', 'slicc-dock', 'slicc-updates', 'li[data-id=git]');
      return [
        Boolean(git.querySelector('swc-progress-bar')),
        [...git.querySelectorAll('.buttons [data-action]')].map((button) => button.dataset.action),
      ];
    }),
    [false, ['retry']]
  );
});

async function installing(context) {
  const page = await chrome.page(context);
  await page.goto('/ui/?updates=current&packages=mixed&color=light&delay=20');
  await page.until(() => window.ready && window.app.dock.api.panels.length > 0);
  await page.evaluate(() => window.app.show('updates'));
  await page.until(() => window.$('slicc-app', 'slicc-dock', 'slicc-updates', 'li[data-id=git]'));
  return page;
}

for (const [name, browser] of [
  ['wide', chrome],
  ['narrow', narrow],
]) {
  test(`optional packages install, ask before removing a requirement, and fit ${name}`, async (t) => {
    const page = await browser.page(t);
    await page.goto('/ui/?updates=current&packages=mixed&color=light&delay=20');
    await page.until(() => window.ready && window.app.dock.api.panels.length > 0);
    await page.evaluate(() => {
      window.pkg = (id, selector = '') =>
        window.$(
          'slicc-app',
          'slicc-dock',
          'slicc-updates',
          `li[data-id=${id}] ${selector}`.trim()
        );
      window.app.show('updates');
    });
    await page.until(() => window.pkg('git'));
    const before = await page.evaluate(status);
    const layout = await page.evaluate(() => {
      const node = window.$('slicc-app', 'slicc-dock', 'slicc-updates');
      const name = window.pkg('uv', 'h3').getBoundingClientRect();
      const buttons = window.pkg('uv', '.buttons').getBoundingClientRect();
      return {
        fits: window.fits(node),
        beside: name.right <= buttons.left && name.top < buttons.bottom,
        name: name.width,
      };
    });
    assert.deepEqual([layout.fits, layout.beside, layout.name > 10], [true, true, true]);

    await page.evaluate(() => {
      const button = window.pkg('git', '[data-action=install]');
      button.focus();
      button.click();
    });
    await page.until(() => window.pkg('git', '[data-action=install]')?.hasAttribute('pending'));
    await page.until(() => window.pkg('git')?.dataset.state === 'installed');
    assert.equal(
      await page.evaluate(() => window.pkg('git', 'swc-status-light').textContent.trim()),
      'Installed'
    );
    await page.until(
      () =>
        window.$('slicc-app', 'slicc-dock', 'slicc-updates').shadowRoot.activeElement ===
        window.pkg('git', '[data-action=remove]')
    );

    const ask = () => {
      const button = window.pkg('python', '[data-action=remove]');
      button.focus();
      button.click();
    };
    const dialog = () => {
      const root = window.$('slicc-app', 'slicc-confirm')?.shadowRoot;
      if (!root?.querySelector('dialog')?.open) return null;
      return [
        root.querySelector('h2').textContent,
        root.querySelector('p').textContent,
        root.querySelector('[data-action]').textContent.trim(),
        root.querySelector('[data-action]').getAttribute('variant'),
      ];
    };
    await page.evaluate(ask);
    await page.until(dialog);
    assert.deepEqual(await page.evaluate(dialog), [
      'Remove Python?',
      'uv needs it and stops working until Python is back.',
      'Remove',
      'accent',
    ]);
    assert.equal(
      await page.evaluate(() =>
        window.pkg('python', '[data-action=remove]').hasAttribute('pending')
      ),
      true
    );
    await page.evaluate(() =>
      window.$('slicc-app', 'slicc-confirm').shadowRoot.querySelector('[data-cancel]').click()
    );
    await page.until(() => !window.$('slicc-app', 'slicc-confirm'));
    await page.until(() => !window.pkg('python', '[data-action=remove]').hasAttribute('pending'));
    assert.equal(await page.evaluate(() => window.pkg('python').dataset.state), 'installed');
    assert.equal(await page.evaluate(() => window.pkg('python', '[data-error]')), null);

    await page.evaluate(ask);
    await page.until(dialog);
    await page.evaluate(() =>
      window.$('slicc-app', 'slicc-confirm').shadowRoot.querySelector('[data-action]').click()
    );
    await page.until(() => window.pkg('python')?.dataset.state === 'available');
    assert.equal(await page.evaluate(() => window.pkg('uv', '[data-requires]')), null);
    assert.equal(
      await page.evaluate(() => window.pkg('uv', '[data-warnings]').textContent.trim()),
      'Needs Python, which isn’t installed. Install Python again to use it.'
    );
    assert.equal(
      await page.evaluate(() => window.pkg('ruff', '[data-requires]').textContent),
      'Installs Python too'
    );

    await page.evaluate(() => window.pkg('pdf', '[data-action=retry]').click());
    await page.until(() => window.pkg('pdf')?.dataset.state === 'installed');
    assert.equal(await page.evaluate(() => window.pkg('pdf', '[data-error]')), null);
    assert.equal(await page.evaluate(status), before);
    assert.deepEqual(page.errors, []);
  });
}

const sampleRows = () => {
  window.frames = [];
  window.sampling = true;
  const tick = () => {
    const row = window.sampled();
    const box = row.getBoundingClientRect();
    const next = row.nextElementSibling.getBoundingClientRect();
    window.frames.push({
      height: Math.round(box.height * 10) / 10,
      next: Math.round((next.top - box.top) * 10) / 10,
      running: Boolean(row.querySelector('swc-progress-bar')),
      buttons: [...row.querySelectorAll('.buttons [data-action]')].map((button) =>
        [
          button.dataset.action,
          button.hasAttribute('pending') ? 'pending' : '',
          button.hasAttribute('disabled') ? 'disabled' : '',
        ]
          .filter(Boolean)
          .join(' ')
      ),
    });
    if (window.sampling) requestAnimationFrame(tick);
  };
  tick();
};

const sampledRun = () => {
  window.sampling = false;
  const frames = window.frames;
  return {
    heights: [...new Set(frames.map((frame) => frame.height))],
    next: [...new Set(frames.map((frame) => frame.next))],
    running: frames.some((frame) => frame.running),
    buttons: [...new Set(frames.map((frame) => frame.buttons.join(',')))],
  };
};

for (const [name, browser] of [
  ['wide', chrome],
  ['narrow', narrow],
]) {
  test(`a package install keeps its row and the rows below still, ${name}`, async (t) => {
    const page = await packagesPage(t, 'mixed', browser);
    await page.evaluate(() => {
      window.sampled = () => window.pkg('git');
    });
    await page.evaluate(sampleRows);
    await page.evaluate(() => window.pkg('git', '[data-action=install]').click());
    await page.until(() => window.pkg('git')?.dataset.state === 'installed');
    await page.until(() => !window.pkg('git', '.buttons [pending]'));
    await page.until(() => window.frames.length > 3 && !window.frames.at(-1).running);
    const run = await page.evaluate(sampledRun);
    assert.equal(run.heights.length, 1, `heights ${run.heights}`);
    assert.equal(run.next.length, 1, `next row offsets ${run.next}`);
    assert.equal(run.running, true);
    assert.deepEqual(run.buttons, ['install', 'install pending', 'remove']);
    assert.deepEqual(page.errors, []);
  });
}

for (const width of [200, 227, 300, 400]) {
  test(`starting an update in a ${width}px panel moves nothing and keeps names readable`, async (t) => {
    const page = await packagesPage(t, 'mixed');
    await page.evaluate((width) => {
      window.model.updates.setScenario('available');
      window.$('slicc-app', 'slicc-dock', 'slicc-updates').style.width = `${width}px`;
    }, width);
    await page.until(() => Boolean(window.updates('[data-id=agent] [data-action=update-now]')));
    for (const [selector, action, busy] of [
      ['article[data-id=agent]', 'update-now', ['downloading', 'linking']],
      ['li[data-id=uv]', 'update', ['updating']],
      ['li[data-id=git]', 'install', ['installing']],
    ]) {
      const seen = await page.evaluate(
        async (selector, action, busy) => {
          const row = window.updates(selector);
          const frames = [];
          const read = () => {
            const light = row.querySelector('.line > swc-status-light');
            frames.push({
              state: row.dataset.state,
              height: Math.round(row.getBoundingClientRect().height * 10) / 10,
              name: Math.round(row.querySelector('h3').getBoundingClientRect().width),
              light: light ? Math.round(light.getBoundingClientRect().height) : 16,
              action: row.querySelector(`[data-action=${action}]`)?.getBoundingClientRect().left,
            });
          };
          read();
          row.querySelector(`[data-action=${action}]`).click();
          while (frames.length < 3 || busy.includes(row.dataset.state)) {
            await new Promise(requestAnimationFrame);
            read();
          }
          const run = frames.filter((frame, index) => !index || busy.includes(frame.state));
          return {
            states: [...new Set(run.map((frame) => frame.state))],
            heights: [...new Set(run.map((frame) => frame.height))],
            names: [...new Set(run.map((frame) => frame.name))],
            lights: [...new Set(run.map((frame) => frame.light))],
            actions: [...new Set(run.map((frame) => frame.action))],
          };
        },
        selector,
        action,
        busy
      );
      assert.ok(seen.states.length > 1, `${selector} ran: ${seen.states}`);
      assert.equal(seen.heights.length, 1, `${selector} heights ${seen.heights}`);
      assert.equal(seen.names.length, 1, `${selector} name widths ${seen.names}`);
      assert.ok(seen.names[0] > 10, `${selector} name ${seen.names[0]}`);
      assert.deepEqual(seen.lights, [16], `${selector} status on one line`);
      assert.equal(seen.actions.length, 1, `${selector} button moved ${seen.actions}`);
    }
    assert.deepEqual(page.errors, []);
  });
}

test('actions sit in the top right corner, the log and release links in the bottom right, and Remove is a named icon', async (t) => {
  const page = await packagesPage(t, 'mixed');
  await page.evaluate(() => window.model.updates.setScenario('restart'));
  await page.until(() => Boolean(window.updates('[data-id=kernel] [data-action=reload]')));
  for (const width of [300, 700]) {
    const corners = await page.evaluate(async (width) => {
      const element = window.$('slicc-app', 'slicc-dock', 'slicc-updates');
      element.style.width = `${width}px`;
      await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
      const gap = (selector, inner) => {
        const row = window.updates(selector).getBoundingClientRect();
        const box = window.updates(`${selector} ${inner}`).getBoundingClientRect();
        return [Math.round(row.right - box.right), box.top - row.top < row.height / 2];
      };
      return {
        reload: gap('[data-id=kernel]', '[data-action=reload]'),
        news: gap('[data-id=kernel]', '[data-action=whats-new]'),
        remove: gap('li[data-id=python]', '[data-action=remove]'),
        link: gap('li[data-id=python]', '[data-action=release-notes]'),
        log: gap('li[data-id=esbuild]', '[data-action=log]'),
      };
    }, width);
    assert.deepEqual(
      corners,
      {
        reload: [0, true],
        news: [0, false],
        remove: [0, true],
        link: [0, false],
        log: [0, false],
      },
      `${width}px`
    );
  }
  assert.deepEqual(
    await page.evaluate(() => {
      const button = window.pkg('uv', '[data-action=remove]');
      return [
        button.localName,
        button.textContent.trim(),
        Boolean(button.querySelector('swc-icon-delete')),
        button.getAttribute('accessible-label'),
        button.parentElement.querySelector('swc-tooltip').textContent.trim(),
      ];
    }),
    ['swc-action-button', '', true, 'Remove uv', 'Remove uv']
  );
  assert.deepEqual(page.errors, []);
});

test('Update all stays at the bottom, runs every offered update and nothing else, and leaves when none is left', async (t) => {
  const page = await packagesPage(t, 'mixed');
  await page.evaluate(() => {
    window.all = () => window.updates('[data-action=update-all]');
    window.model.updates.setScenario('restart');
  });
  await page.until(() => window.all()?.getAttribute('accessible-label') === 'Update all: uv');
  await page.evaluate(() => {
    window.model.updates.setScenario('available');
    window.sent = [];
    const port = window.model.updates;
    for (const name of ['act', 'actPackage']) {
      const run = port[name].bind(port);
      port[name] = (id, action) => {
        window.sent.push([id, action]);
        return run(id, action);
      };
    }
  });
  await page.until(
    () => window.all()?.getAttribute('accessible-label') === 'Update all: Agent (/opt/agent) and uv'
  );
  assert.deepEqual(
    await page.evaluate(() => {
      const element = window.$('slicc-app', 'slicc-dock', 'slicc-updates');
      const scroll = element.shadowRoot.querySelector('.scroll');
      const bar = window.all().parentElement;
      const top = bar.getBoundingClientRect().top;
      scroll.scrollTop = scroll.scrollHeight;
      return [
        window.all().textContent.trim(),
        Math.round(element.getBoundingClientRect().bottom - bar.getBoundingClientRect().bottom),
        getComputedStyle(bar).borderBlockStartWidth,
        bar.getBoundingClientRect().top === top && scroll.scrollTop > 0,
      ];
    }),
    ['Update all', 0, '1px', true]
  );
  await page.evaluate(() => {
    window.all().focus();
    window.all().click();
    window.all().click();
  });
  await page.until(() => window.all()?.hasAttribute('pending'));
  await page.until(() => !window.all());
  assert.deepEqual(await page.evaluate(() => window.sent), [
    ['agent', 'update-now'],
    ['uv', 'update'],
  ]);
  assert.deepEqual(
    await page.evaluate(() => [
      window.updates('[data-id=agent]').dataset.state,
      window.updates('[data-id=kernel]').dataset.state,
      window.pkg('uv').dataset.state,
      window.pkg('pdf').dataset.state,
      window.focused()?.className,
    ]),
    ['ready', 'ready', 'installed', 'failed', 'page']
  );
  assert.deepEqual(page.errors, []);
});

test('Update all goes on when one update fails, and says why on its row', async (t) => {
  const page = await packagesPage(t, 'mixed');
  await page.evaluate(() => {
    window.model.updates.setScenario('available');
    window.model.updates.act = async () => {
      throw new Error('The update service is offline.');
    };
  });
  await page.until(() => Boolean(window.updates('[data-id=agent] [data-action=update-now]')));
  await page.evaluate(() => window.updates('[data-action=update-all]').click());
  await page.until(() => window.pkg('uv').dataset.state === 'installed');
  await page.until(() => !window.updates('[data-action=update-all]').hasAttribute('pending'));
  assert.deepEqual(
    await page.evaluate(() => [
      window.updates('[data-id=agent] [role=alert]').textContent.trim(),
      window.updates('[data-action=update-all]').getAttribute('accessible-label'),
    ]),
    ['The update service is offline.', 'Update all: Agent (/opt/agent)']
  );
  assert.deepEqual(page.errors, []);
});

test('a component update keeps its row still and holds its buttons until it ends', async (t) => {
  const page = await open(t);
  await page.evaluate(() => {
    window.model.updates.setScenario('available');
    window.sampled = () => window.$('slicc-app', 'slicc-dock', 'slicc-updates', '[data-id=agent]');
    window.app.show('updates');
  });
  await page.until(() => Boolean(window.sampled()?.querySelector('[data-action=update-now]')));
  await page.evaluate(sampleRows);
  await page.evaluate(() => window.sampled().querySelector('[data-action=update-now]').click());
  await page.until(() => window.sampled().dataset.state === 'ready');
  await page.until(() => !window.sampled().querySelector('.buttons [pending]'));
  await page.until(() => window.frames.length > 3 && !window.frames.at(-1).running);
  const run = await page.evaluate(sampledRun);
  assert.equal(run.heights.length, 1, `heights ${run.heights}`);
  assert.equal(run.next.length, 1, `next row offsets ${run.next}`);
  assert.equal(run.running, true);
  assert.deepEqual(run.buttons, ['update-now', 'update-now pending', 'restart-agent']);
  assert.deepEqual(page.errors, []);
});

test('Install log keeps focus when the run under it ends', async (t) => {
  const page = await open(t);
  await page.evaluate(() => {
    window.model.updates.setScenario('available');
    window.agent = () => window.$('slicc-app', 'slicc-dock', 'slicc-updates', '[data-id=agent]');
    window.app.show('updates');
  });
  await page.until(() => Boolean(window.agent()?.querySelector('[data-action=update-now]')));
  await page.evaluate(() => window.agent().querySelector('[data-action=update-now]').click());
  await page.until(() => {
    const toggle = window.agent().querySelector('.split:has(> [data-running]) [data-action=log]');
    if (!toggle) return false;
    toggle.focus();
    window.toggle = toggle;
    return true;
  });
  await page.until(() => window.agent().dataset.state === 'ready');
  assert.deepEqual(
    await page.evaluate(() => {
      const root = window.$('slicc-app', 'slicc-dock', 'slicc-updates').shadowRoot;
      return {
        running: Boolean(window.agent().querySelector('swc-progress-bar')),
        connected: window.toggle.isConnected,
        focused: root.activeElement === window.toggle,
      };
    }),
    { running: false, connected: true, focused: true }
  );
  assert.deepEqual(page.errors, []);
});

test('your packages say where they live, and that updates keep them until you remove or unpin them', async (t) => {
  const page = await chrome.page(t);
  await page.goto('/ui/?updates=current&packages=user&color=light&delay=20');
  await page.until(() => window.ready && window.app.dock.api.panels.length > 0);
  await page.evaluate(() => {
    window.yours = (selector) =>
      window.$(
        'slicc-app',
        'slicc-dock',
        'slicc-updates',
        `section[data-section=user-packages] ${selector}`
      );
    window.app.show('updates');
  });
  const hint = () => window.yours('.hint')?.textContent.trim();
  await page.until(hint);
  assert.equal(
    await page.evaluate(hint),
    'Packages you added with pnpm in /opt/user. SLICC’s updates keep them until you remove them. Pinned versions stay until you unpin them.'
  );
  assert.match(
    await page.evaluate(
      () => window.yours('li[data-id="user:user:@harbor/tide-math"] .meta').textContent
    ),
    /in \/opt\/user/
  );
  assert.match(
    await page.evaluate(
      () => window.yours('li[data-id="user:agent:@harbor/agent-kit"] .meta').textContent
    ),
    /0\.24\.0\s+SLICC ships 0\.25\.0\s/
  );
  assert.equal(
    await page.evaluate(() =>
      window.yours('li[data-id="user:user:@harbor/tide-math"] [data-warnings]').textContent.trim()
    ),
    'Needs @harbor/wasm-x@1.2.3-4, which SLICC hasn’t tested.'
  );
  await page.evaluate(() =>
    window.yours('li[data-id="user:agent:@harbor/agent-kit"] [data-action=unpin]').click()
  );
  await page.until(() => !window.yours('li[data-id="user:agent:@harbor/agent-kit"]'));
  assert.equal(
    await page.evaluate(hint),
    'Packages you added with pnpm in /opt/user. SLICC’s updates keep them until you remove them.'
  );
  assert.deepEqual(page.errors, []);
});

test('a ready update shows what’s new for its whole range, and rows without notes show none', async (t) => {
  const page = await open(t, 'restart');
  await page.evaluate(() => {
    window.inUpdates = (selector) => window.$('slicc-app', 'slicc-dock', 'slicc-updates', selector);
    window.app.show('updates');
    return true;
  });
  await page.until(() => Boolean(window.inUpdates('[data-id=kernel] [data-releases]')));
  assert.deepEqual(
    await page.evaluate(() => {
      const details = window.inUpdates('[data-id=kernel] [data-releases]');
      return [
        !details.hidden,
        window.inUpdates('[data-id=kernel] [data-action=whats-new]').textContent.trim(),
        details.getAttribute('role'),
        details.getAttribute('aria-label'),
      ];
    }),
    [false, 'What’s new', 'region', 'Kernel: what’s new']
  );
  await page.evaluate(() => {
    window.inUpdates('[data-id=kernel] [data-action=whats-new]').click();
    return true;
  });
  await page.until(() => window.inUpdates('[data-id=kernel] [data-releases]').hidden === false);
  const kernel = await page.evaluate(() => {
    const details = window.inUpdates('[data-id=kernel] [data-releases]');
    const releases = [...details.querySelectorAll('.release')];
    return {
      versions: releases.map((release) => release.dataset.version),
      visible: releases.every((release) => release.getBoundingClientRect().height > 0),
      certified: releases.map((release) => Boolean(release.querySelector('[data-certified]'))),
      links: releases.map((release) => {
        const link = release.querySelector('a[data-action=release-notes]');
        return [link.getAttribute('aria-label'), link.target, link.href];
      }),
      text: details.innerText,
    };
  });
  assert.deepEqual(kernel.versions, ['1.13.0', '1.12.2', '1.12.1']);
  assert.equal(kernel.visible, true);
  assert.deepEqual(kernel.certified, [true, true, false]);
  await page.evaluate(() => {
    for (const summary of window
      .inUpdates('[data-id=kernel] [data-releases]')
      .querySelectorAll('.release > summary'))
      summary.click();
    return true;
  });
  await page.until(() =>
    [...window.inUpdates('[data-id=kernel]').querySelectorAll('details.release')].every(
      (release) => release.open
    )
  );
  kernel.text = await page.evaluate(
    () => window.inUpdates('[data-id=kernel] [data-releases]').innerText
  );
  assert.deepEqual(kernel.links[0], [
    'Kernel 1.13.0 release notes',
    '_blank',
    'https://github.com/ai-ecoverse/harbor-kernel/releases/tag/v1.13.0',
  ]);
  assert.match(kernel.text, /Features[\s\S]*wait -n[\s\S]*Bug Fixes[\s\S]*slow DNS[\s\S]*mid-line/);
  assert.doesNotMatch(kernel.text, /cert-verify|sha256|certified @harbor/);
  assert.deepEqual(
    await page.evaluate(() => [
      window.inUpdates('[data-id=agent]').querySelectorAll('[data-releases] .release').length,
      Boolean(window.inUpdates('[data-id=grammars] details')),
      window
        .inUpdates('[data-id=grammars] a[data-action=release-notes]')
        ?.getAttribute('aria-label'),
      Boolean(window.inUpdates('[data-id=skills] details, [data-id=skills] a')),
    ]),
    [1, false, 'Syntax grammars 4.5.0 release notes', false]
  );
  await page.evaluate(() => {
    window.model.updates.setScenario('failure');
    return true;
  });
  await page.until(() => Boolean(window.inUpdates('[data-id=global][data-state=failed]')));
  assert.equal(
    await page.evaluate(() => Boolean(window.inUpdates('[data-id=global] [data-releases]'))),
    false
  );
  assert.deepEqual(page.errors, []);
});

test('what’s new expands only the newest release, the older ones are headers that open on click and keep their cut link', async (t) => {
  const page = await open(t, 'restart');
  await page.evaluate(() => {
    window.inUpdates = (selector) => window.$('slicc-app', 'slicc-dock', 'slicc-updates', selector);
    const port = window.model.updates;
    const items = port.list().map((item) =>
      item.id === 'kernel'
        ? {
            ...item,
            releases: [
              ...item.releases.map((release) =>
                release.version === '1.12.1'
                  ? { ...release, notes: `### Bug Fixes\n\n${'* tides\n'.repeat(2_000)}` }
                  : release
              ),
              {
                version: '1.12.5',
                url: 'https://github.com/ai-ecoverse/harbor-kernel/releases/tag/v1.12.5',
                notes:
                  '<!-- cert-verify -->\ncertified @harbor/harbor-kernel@1.12.5\n<!-- /cert-verify -->',
              },
            ],
          }
        : item
    );
    port.list = () => items;
    port.emit('items', items);
    window.app.show('updates');
    return true;
  });
  await page.until(() => Boolean(window.inUpdates('[data-id=kernel] [data-action=whats-new]')));
  await page.evaluate(() => {
    window.inUpdates('[data-id=kernel] [data-action=whats-new]').click();
    return true;
  });
  await page.until(() => window.inUpdates('[data-id=kernel] [data-releases]').hidden === false);
  const read = () =>
    page.evaluate(() => {
      const details = window.inUpdates('[data-id=kernel] [data-releases]');
      return [...details.querySelectorAll('.release')].map((release) => {
        const notes = release.querySelector('.markdown');
        const cut = release.querySelector('[data-cut] a');
        return {
          version: release.dataset.version,
          notes: Boolean(notes?.checkVisibility()),
          header: release.querySelector('summary')?.dataset.action ?? null,
          name: release.querySelector('summary')?.getAttribute('aria-label') ?? null,
          link: release.querySelector('a[data-action=release-notes]')?.getAttribute('aria-label'),
          certified: Boolean(release.querySelector('[data-certified]')),
          cut: cut?.checkVisibility() ? cut.href : null,
        };
      });
    });
  assert.deepEqual(await read(), [
    {
      version: '1.13.0',
      notes: true,
      header: null,
      name: null,
      link: 'Kernel 1.13.0 release notes',
      certified: true,
      cut: null,
    },
    {
      version: '1.12.5',
      notes: false,
      header: null,
      name: null,
      link: 'Kernel 1.12.5 release notes',
      certified: true,
      cut: null,
    },
    {
      version: '1.12.2',
      notes: false,
      header: 'release',
      name: 'Kernel 1.12.2 notes, certified',
      link: 'Kernel 1.12.2 release notes',
      certified: true,
      cut: null,
    },
    {
      version: '1.12.1',
      notes: false,
      header: 'release',
      name: 'Kernel 1.12.1 notes',
      link: 'Kernel 1.12.1 release notes',
      certified: false,
      cut: null,
    },
  ]);
  const center = await page.evaluate(() => {
    const summary = window.inUpdates('[data-id=kernel] .release[data-version="1.12.1"] > summary');
    summary.scrollIntoView({ block: 'center' });
    const box = summary.getBoundingClientRect();
    const link = summary.querySelector('a').getBoundingClientRect();
    return { x: box.right - 8, y: box.y + box.height / 2, wide: box.right - 8 > link.right + 24 };
  });
  assert.equal(center.wide, true);
  for (const type of ['mousePressed', 'mouseReleased']) {
    await page.send('Input.dispatchMouseEvent', {
      type,
      x: center.x,
      y: center.y,
      button: 'left',
      clickCount: 1,
    });
  }
  await page.until(
    () => window.inUpdates('[data-id=kernel] .release[data-version="1.12.1"]').open === true
  );
  const opened = await read();
  assert.deepEqual(
    opened.map(({ version, notes, cut }) => [version, notes, cut]),
    [
      ['1.13.0', true, null],
      ['1.12.5', false, null],
      ['1.12.2', false, null],
      ['1.12.1', true, 'https://github.com/ai-ecoverse/harbor-kernel/releases/tag/v1.12.1'],
    ]
  );
  await page.send('Emulation.setDeviceMetricsOverride', {
    width: 420,
    height: 860,
    deviceScaleFactor: 1,
    mobile: false,
  });
  t.after(() => page.send('Emulation.clearDeviceMetricsOverride').catch(() => {}));
  await page.until(() => window.app.screen === 'phone');
  await page.evaluate(() => {
    window.app.show('updates');
    return true;
  });
  await page.until(() => {
    const release = window.inUpdates('[data-id=kernel] .release[data-version="1.12.1"]');
    return release?.open === true && release.getBoundingClientRect().right <= innerWidth;
  });
  assert.deepEqual(
    await page.evaluate(() =>
      [...window.inUpdates('[data-id=kernel]').querySelectorAll('details.release')].map(
        (release) => [release.dataset.version, release.open]
      )
    ),
    [
      ['1.12.2', false],
      ['1.12.1', true],
    ]
  );
  assert.deepEqual(page.errors, []);
});

test('a third-party release with a cert block shows no Certified badge, while an ai-ecoverse one still does', async (t) => {
  const page = await open(t, 'restart');
  await page.evaluate(() => {
    window.inUpdates = (selector) => window.$('slicc-app', 'slicc-dock', 'slicc-updates', selector);
    const port = window.model.updates;
    const signed = (owner, version) => ({
      version,
      url: `https://${owner}/harbor-kernel/releases/tag/v${version}`,
      notes: `### Bug Fixes\n\n* **tides:** ${version}\n\n<!-- cert-verify -->\ncertified @harbor/harbor-kernel@${version} sha256=0f3c9a1e\n<!-- /cert-verify -->`,
    });
    const items = port.list().map((item) =>
      item.id === 'kernel'
        ? {
            ...item,
            releases: [
              signed('github.com/some-fork', '1.13.0'),
              signed('github.com.evil.example/ai-ecoverse', '1.12.2'),
              signed('github.com/ai-ecoverse', '1.12.1'),
            ],
          }
        : item
    );
    port.list = () => items;
    port.emit('items', items);
    window.app.show('updates');
    return true;
  });
  await page.until(() => Boolean(window.inUpdates('[data-id=kernel] [data-action=whats-new]')));
  await page.evaluate(() => {
    for (const id of ['kernel', 'agent'])
      window.inUpdates(`[data-id=${id}] [data-action=whats-new]`).click();
    return true;
  });
  await page.until(() =>
    ['kernel', 'agent'].every(
      (id) => window.inUpdates(`[data-id=${id}] [data-releases]`).hidden === false
    )
  );
  const read = (id) =>
    page.evaluate((id) => {
      const details = window.inUpdates(`[data-id=${id}] [data-releases]`);
      return {
        releases: [...details.querySelectorAll('.release')].map((release) => ({
          version: release.dataset.version,
          newest: release.hasAttribute('data-newest'),
          name: release.querySelector('summary')?.getAttribute('aria-label') ?? null,
          certified: Boolean(release.querySelector('.title [data-certified]')),
        })),
        text: details.innerText,
      };
    }, id);
  const kernel = await read('kernel');
  assert.deepEqual(kernel.releases, [
    { version: '1.13.0', newest: true, name: null, certified: false },
    { version: '1.12.2', newest: false, name: 'Kernel 1.12.2 notes', certified: false },
    { version: '1.12.1', newest: false, name: 'Kernel 1.12.1 notes, certified', certified: true },
  ]);
  assert.doesNotMatch(kernel.text, /cert-verify|sha256|certified @harbor/);
  const agent = await read('agent');
  assert.deepEqual(agent.releases, [
    { version: '0.25.0', newest: true, name: null, certified: false },
  ]);
  assert.doesNotMatch(agent.text, /cert-verify|sha256|certified @harbor/);
  assert.deepEqual(page.errors, []);
});

test('Certified needs the cert block to name the release’s version, and on a package row its npm package', async (t) => {
  const page = await chrome.page(t);
  await page.goto('/ui/?updates=restart&packages=user&color=light&delay=20');
  await page.until(() => window.ready && window.app.dock.api.panels.length > 0);
  await page.evaluate(() => {
    window.inUpdates = (selector) => window.$('slicc-app', 'slicc-dock', 'slicc-updates', selector);
    const port = window.model.updates;
    const signed = (repo, version, line) => ({
      version,
      url: `https://github.com/ai-ecoverse/${repo}/releases/tag/v${version}`,
      notes: `* ${version}\n\n<!-- cert-verify -->\n${line} sha256=0f3c9a1e\n<!-- /cert-verify -->`,
    });
    const items = port.list().map((item) =>
      item.id === 'kernel'
        ? {
            ...item,
            releases: [
              signed('harbor-kernel', '1.13.0', 'certified @harbor/harbor-kernel@1.13.0'),
              signed('harbor-kernel', '1.12.2', 'certified @harbor/harbor-kernel@1.12.5'),
            ],
          }
        : item
    );
    const packages = port.packages().map((item) =>
      item.id === 'uv'
        ? {
            ...item,
            releases: [
              signed('uv-wasm', '0.9.2', 'certified @harbor/uv-wasm@0.9.2'),
              signed('uv-wasm', '0.9.0', 'certified @harbor/other-wasm@0.9.0'),
            ],
          }
        : item
    );
    port.list = () => items;
    port.packages = () => packages;
    port.emit('items', items);
    port.emit('packages', packages);
    window.app.show('updates');
    return true;
  });
  await page.until(() =>
    ['[data-id=kernel]', 'li[data-id=uv]'].every((row) =>
      Boolean(window.inUpdates(`${row} [data-action=whats-new]`))
    )
  );
  await page.evaluate(() => {
    for (const row of ['[data-id=kernel]', 'li[data-id=uv]'])
      window.inUpdates(`${row} [data-action=whats-new]`).click();
    return true;
  });
  await page.until(() =>
    ['[data-id=kernel]', 'li[data-id=uv]'].every(
      (row) => window.inUpdates(`${row} [data-releases]`).hidden === false
    )
  );
  const read = (row) =>
    page.evaluate((row) => {
      const details = window.inUpdates(`${row} [data-releases]`);
      return {
        releases: [...details.querySelectorAll('.release')].map((release) => [
          release.dataset.version,
          release.querySelector('summary')?.getAttribute('aria-label') ?? null,
          Boolean(release.querySelector('.title [data-certified]')),
        ]),
        text: details.innerText,
      };
    }, row);
  const kernel = await read('[data-id=kernel]');
  assert.deepEqual(kernel.releases, [
    ['1.13.0', null, true],
    ['1.12.2', 'Kernel 1.12.2 notes', false],
  ]);
  assert.doesNotMatch(kernel.text, /cert-verify|sha256|certified @harbor/);
  const uv = await read('li[data-id=uv]');
  assert.deepEqual(uv.releases, [
    ['0.9.2', null, true],
    ['0.9.0', 'uv 0.9.0 notes', false],
  ]);
  assert.doesNotMatch(uv.text, /cert-verify|sha256|certified @harbor/);
  assert.deepEqual(page.errors, []);
});

test('hostile release notes render as text and https links only, load no image and are capped', async (t) => {
  const page = await open(t, 'restart');
  await page.evaluate(() => {
    window.inUpdates = (selector) => window.$('slicc-app', 'slicc-dock', 'slicc-updates', selector);
    const port = window.model.updates;
    const hostile = [
      '### Features',
      '',
      '<script>window.pwned = 1</script>',
      '',
      '* <img src=x onerror="window.pwned = 2"> inline',
      '* [run](javascript:window.pwned=3) and [plain](http://127.0.0.1:1/plain) and [ok](https://example.com/ok)',
      '* ![pixel](data:image/png;base64,iVBORw0KGgo=) ![tracker](http://127.0.0.1:1/hostile-tracker.png) ![remote](https://example.com/hostile-remote.png)',
      '',
      '<iframe src="https://example.com/frame"></iframe>',
      '',
      '```',
      `wide ${'w'.repeat(400)}`,
      '```',
      '',
      'x'.repeat(10 * 1024 * 1024),
    ].join('\n');
    const items = port.list().map((item) =>
      item.id === 'kernel'
        ? {
            ...item,
            releases: [
              { version: '1.13.0', url: 'https://example.com/v1.13.0', notes: hostile },
              { version: '1.12.2', url: 'javascript:window.pwned=4', notes: '* fine' },
            ],
          }
        : item
    );
    port.list = () => items;
    port.emit('items', items);
    window.app.show('updates');
    return true;
  });
  await page.until(() => Boolean(window.inUpdates('[data-id=kernel] [data-action=whats-new]')));
  await page.evaluate(() => {
    window.inUpdates('[data-id=kernel] [data-action=whats-new]').click();
    return true;
  });
  await page.until(() => window.inUpdates('[data-id=kernel] [data-releases]').hidden === false);
  const seen = await page.evaluate(async () => {
    await new Promise((resolve) => setTimeout(resolve, 300));
    const details = window.inUpdates('[data-id=kernel] [data-releases]');
    const notes = details.querySelector('.release[data-version="1.13.0"] .markdown');
    const allowed = new Set(['P', 'UL', 'LI', 'A', 'CODE', 'PRE', 'STRONG', 'EM']);
    return {
      pwned: window.pwned ?? null,
      tags: [...new Set([...notes.querySelectorAll('*')].map((node) => node.tagName))].filter(
        (tag) => !allowed.has(tag)
      ),
      links: [...details.querySelectorAll('a')].map((link) => [
        link.getAttribute('href'),
        link.target,
        link.rel,
      ]),
      hostileText:
        /window\.pwned = 1/.test(notes.textContent) &&
        !/<script|<img|<iframe/.test(notes.textContent),
      length: notes.textContent.length,
      ellipsis: notes.textContent.trimEnd().endsWith('…'),
      cut: details.querySelector('.release[data-version="1.13.0"] [data-cut] a')?.href ?? null,
      plainTitle: details
        .querySelector('.release[data-version="1.12.2"] .title')
        .textContent.trim(),
      fits: (() => {
        const panel = window.inUpdates('.page').closest('.page');
        const host = window.$('slicc-app', 'slicc-dock', 'slicc-updates');
        return window.fits(host) && panel.getBoundingClientRect().right <= innerWidth;
      })(),
      images: performance
        .getEntriesByType('resource')
        .filter((entry) => /hostile|\/x$|\/frame$/.test(entry.name))
        .map((entry) => entry.name),
    };
  });
  assert.equal(seen.pwned, null);
  assert.deepEqual(seen.tags, []);
  for (const [href, target, rel] of seen.links) {
    assert.match(href, /^https:\/\//);
    assert.equal(target, '_blank');
    assert.equal(rel, 'noopener noreferrer');
  }
  assert.deepEqual(
    seen.links.map(([href]) => href),
    [
      'https://example.com/v1.13.0',
      'https://example.com/ok',
      'https://example.com/hostile-remote.png',
      'https://example.com/v1.13.0',
    ]
  );
  assert.equal(seen.hostileText, true);
  assert.ok(seen.length <= 8_192 + 1, String(seen.length));
  assert.ok(seen.length > 7_000, String(seen.length));
  assert.equal(seen.ellipsis, true);
  assert.equal(seen.cut, 'https://example.com/v1.13.0');
  assert.equal(seen.plainTitle, '1.12.2');
  assert.deepEqual(seen.images, []);
  assert.equal(seen.fits, true);
  assert.deepEqual(page.errors, []);
});

test('package rows link their release or npm page, show what’s new after the commands, and keep it open across layouts', async (t) => {
  const page = await chrome.page(t);
  await page.goto('/ui/?updates=restart&packages=user&color=light&delay=20');
  await page.until(() => window.ready && window.app.dock.api.panels.length > 0);
  t.after(() => page.send('Emulation.clearDeviceMetricsOverride').catch(() => {}));
  await page.evaluate(() => {
    window.inUpdates = (selector) => window.$('slicc-app', 'slicc-dock', 'slicc-updates', selector);
    window.app.show('updates');
    return true;
  });
  await page.until(() => Boolean(window.inUpdates('li[data-id=uv] [data-action=whats-new]')));
  const rows = await page.evaluate(() => {
    const link = (selector) => {
      const node = window.inUpdates(selector);
      return node && [node.textContent, node.getAttribute('aria-label'), node.href, node.target];
    };
    const uv = window.inUpdates('li[data-id=uv]');
    const children = [...uv.children];
    return {
      biome: link('li[data-id=biome] .toggles a[data-action=npm-page]'),
      python: link('li[data-id=python] .toggles a[data-action=release-notes]'),
      uvLink: Boolean(uv.querySelector('.toggles a')),
      order:
        children.indexOf(uv.querySelector(':scope > .split')) <
        children.indexOf(uv.querySelector(':scope > [data-releases]')),
      versions: [...uv.querySelectorAll('.release')].map((release) => release.dataset.version),
      pins: [...window.inUpdates('section[data-section=user-packages]').querySelectorAll('a')]
        .length,
      focused: (() => {
        const updates = window.$('slicc-app', 'slicc-dock', 'slicc-updates');
        updates.focus();
        return updates.shadowRoot.activeElement?.dataset.action ?? null;
      })(),
    };
  });
  assert.deepEqual(rows.biome, [
    'npm page',
    'npm page for Biome 2.2.4',
    'https://www.npmjs.com/package/@harbor/biome-wasm',
    '_blank',
  ]);
  assert.deepEqual(rows.python, [
    'Release notes',
    'Python 3.13.1 release notes',
    'https://github.com/harbor-demo/python-wasm/releases/tag/v3.13.1',
    '_blank',
  ]);
  assert.equal(rows.uvLink, false);
  assert.equal(rows.order, true);
  assert.deepEqual(rows.versions, ['0.9.2', '0.9.0']);
  assert.equal(rows.pins, 0);
  assert.equal(rows.focused, 'reload');
  await page.evaluate(() => {
    window.inUpdates('li[data-id=uv] [data-action=whats-new]').click();
    return true;
  });
  await page.until(() => window.inUpdates('li[data-id=uv] [data-releases]').hidden === false);
  await page.send('Emulation.setDeviceMetricsOverride', {
    width: 420,
    height: 860,
    deviceScaleFactor: 1,
    mobile: false,
  });
  await page.until(() => window.app.screen === 'phone');
  await page.evaluate(() => {
    window.app.show('updates');
    return true;
  });
  await page.until(() => {
    const details = window.inUpdates('li[data-id=uv] [data-releases]');
    return details?.hidden === false && details.getBoundingClientRect().right <= innerWidth;
  });
  assert.deepEqual(page.errors, []);
});

test('a project set links its release notes or nothing, while runtimes and ordinary packages keep the npm page', async (t) => {
  const page = await packagesPage(t, 'mixed');
  const links = (id) =>
    page.evaluate(
      (id) => [...window.pkg(id).querySelectorAll('a')].map((a) => [a.dataset.action, a.href]),
      id
    );
  const npm = [['npm-page', 'https://www.npmjs.com/package/@harbor/biome-wasm']];
  const url = 'https://github.com/harbor-demo/tide-tools/releases/tag/v1.4.0';
  assert.equal(await page.evaluate(() => window.row('tides').version), '1.4.0');
  assert.deepEqual(await links('tides'), []);
  assert.deepEqual(await links('biome'), npm);
  await page.evaluate(async (url) => {
    const port = window.model.updates;
    const changes = {
      tides: { releases: [{ version: '1.4.0', url }] },
      biome: { kind: 'runtime', label: 'Biome runtime' },
    };
    const items = port.packages().map((item) => ({ ...item, ...changes[item.id] }));
    port.packages = () => items;
    port.emit('packages', items);
    await window.$('slicc-app', 'slicc-dock', 'slicc-updates').updateComplete;
  }, url);
  assert.equal(await page.evaluate(() => window.pkg('biome', 'h3').textContent), 'Biome runtime');
  assert.deepEqual(await links('tides'), [['release-notes', url]]);
  assert.deepEqual(await links('biome'), npm);
  assert.deepEqual(page.errors, []);
});

test('a package installed elsewhere shows as installed where it lives, never offers Install, and updates in place', async (t) => {
  const page = await installing(t);
  const row = await page.evaluate(async () => {
    const port = window.model.updates;
    const element = window.$('slicc-app', 'slicc-dock', 'slicc-updates');
    const set = (patch) => {
      const items = port
        .packages()
        .map((item) => (item.id === 'git' ? { ...item, ...patch } : item));
      port.packages = () => items;
      port.emit('packages', items);
    };
    const read = async () => {
      await element.updateComplete;
      const li = element.shadowRoot.querySelector('li[data-id=git]');
      return {
        state: li.dataset.state,
        light: li.querySelector('swc-status-light')?.textContent.trim(),
        version: li.querySelector('.version')?.textContent,
        where: [...li.querySelectorAll('[data-install]')].map((span) => span.textContent),
        actions: [...li.querySelectorAll('.buttons [data-action]')].map(
          (button) => button.dataset.action
        ),
        managed: li.querySelector('[data-managed]')?.textContent,
      };
    };
    const installs = [
      { version: '2.47.1', where: '/home/cone/.local/share/pnpm', user: 'cone', manager: 'pnpm' },
    ];
    set({ state: 'available', version: null, actions: ['install', 'remove'], installs });
    const found = await read();
    set({ state: 'outdated', version: '2.47.1', offered: '2.48.0', actions: ['update'], installs });
    return { found, newer: await read() };
  });
  assert.deepEqual(row.found, {
    state: 'installed',
    light: 'Installed',
    version: '2.47.1',
    where: ['for cone, via pnpm'],
    actions: [],
    managed: 'Managed by pnpm. Remove it with pnpm remove -g @harbor/git-wasm.',
  });
  assert.deepEqual(row.newer, {
    state: 'outdated',
    light: 'Update available',
    version: '2.47.1 → 2.48.0',
    where: ['for cone, via pnpm'],
    actions: ['update'],
    managed: 'Managed by pnpm. Remove it with pnpm remove -g @harbor/git-wasm.',
  });

  await page.goto('/ui/?updates=current&packages=elsewhere&color=light&delay=20');
  await page.until(() => window.ready && window.app.dock.api.panels.length > 0);
  await page.evaluate(() => {
    window.pkg = (id, selector = '') =>
      window.$('slicc-app', 'slicc-dock', 'slicc-updates', `li[data-id=${id}] ${selector}`.trim());
    window.app.show('updates');
  });
  await page.until(() => Boolean(window.pkg('tsc', '[data-action=update]')));
  assert.equal(await page.evaluate(() => window.pkg('git', '[data-action=install]')), null);
  assert.equal(
    await page.evaluate(() => window.pkg('ruff', '[data-action=install]')?.textContent.trim()),
    'Install'
  );
  await page.evaluate(() => window.pkg('tsc', '[data-action=update]').click());
  await page.until(() => window.pkg('tsc')?.dataset.state === 'installed');
  assert.deepEqual(
    await page.evaluate(() => [
      window.pkg('tsc', '.version').textContent,
      window.pkg('tsc', '[data-install]').textContent,
      [...window.pkg('tsc').querySelectorAll('.buttons [data-action]')].length,
    ]),
    ['5.9.3', 'for cone, via pnpm', 0]
  );
  assert.equal(
    await page.evaluate(() => window.pkg('git', '[data-managed] code')?.textContent),
    'pnpm remove -g @harbor/git-wasm'
  );
  const biome = () => ({
    state: window.pkg('biome').dataset.state,
    light: window.pkg('biome', 'swc-status-light').textContent.trim(),
    where: [...window.pkg('biome').querySelectorAll('[data-install]')].map((s) => s.textContent),
    actions: [...window.pkg('biome').querySelectorAll('.buttons [data-action]')].map(
      (b) => `${b.dataset.action}: ${b.getAttribute('accessible-label')}`
    ),
    managed: window.pkg('biome', '[data-managed]')?.textContent ?? null,
  });
  assert.deepEqual(await page.evaluate(biome), {
    state: 'installed',
    light: 'Installed',
    where: ['the panel’s copy', 'for cone, via pnpm'],
    actions: ['remove: Remove the panel’s copy of Biome'],
    managed: null,
  });
  await page.evaluate(() => window.pkg('biome', '[data-action=remove]').click());
  await page.until(
    () =>
      window.pkg('biome')?.dataset.state === 'installed' &&
      !window.pkg('biome', '[data-install=panel]')
  );
  assert.deepEqual(await page.evaluate(biome), {
    state: 'installed',
    light: 'Installed',
    where: ['for cone, via pnpm'],
    actions: [],
    managed: 'Managed by pnpm. Remove it with pnpm remove -g @harbor/biome-wasm.',
  });
  assert.deepEqual(page.errors, []);
});

async function packagesPage(t, packages, browser = chrome, color = 'light') {
  const page = await browser.page(t);
  await page.goto(
    `/ui/?${new URLSearchParams({ updates: 'current', packages, color, delay: '20' })}`
  );
  await page.until(() => window.ready && window.app.dock.api.panels.length > 0);
  await page.evaluate(() => {
    window.updates = (selector) => window.$('slicc-app', 'slicc-dock', 'slicc-updates', selector);
    window.pkg = (id, selector = '') => window.updates(`li[data-id=${id}] ${selector}`.trim());
    window.row = (id) => {
      const row = window.pkg(id);
      return {
        state: row.dataset.state,
        description: row.querySelector('.description')?.textContent.trim() ?? null,
        registry: row.dataset.registry ?? null,
        light: row.querySelector('swc-status-light')?.textContent.trim() ?? null,
        version: row.querySelector('.meta .version')?.textContent.trim() ?? null,
        buttons: [...row.querySelectorAll('.buttons [data-action]')].map(
          (button) => button.dataset.action
        ),
        withheld: row.querySelector('[data-withheld]')?.textContent.trim() ?? null,
      };
    };
    window.focused = () =>
      window.$('slicc-app', 'slicc-dock', 'slicc-updates').shadowRoot.activeElement;
    window.app.show('updates');
  });
  await page.until(() => window.pkg('git'));
  return page;
}

test('packages npm hasn’t answered for read Checking npm… without Install, and installed ones keep Remove', async (t) => {
  const page = await packagesPage(t, 'checking');
  assert.deepEqual(await page.evaluate(() => window.row('git')), {
    state: 'available',
    description: 'Checking npm…',
    registry: 'checking',
    light: null,
    version: null,
    buttons: [],
    withheld: null,
  });
  assert.deepEqual(await page.evaluate(() => window.row('python')), {
    state: 'installed',
    description: 'Checking npm…',
    registry: 'checking',
    light: 'Installed',
    version: '3.13.1',
    buttons: ['remove'],
    withheld: null,
  });
  assert.deepEqual(
    await page.evaluate(() => [
      Boolean(window.updates('[data-section=packages] > .hint')),
      Boolean(window.updates('[data-action=retry-registry]')),
      Boolean(window.updates('[data-section=packages] [data-error]')),
    ]),
    [false, false, false]
  );
  assert.deepEqual(page.errors, []);
});

for (const [name, browser] of [
  ['wide', chrome],
  ['narrow', narrow],
]) {
  test(`unreachable npm gets one Retry for the section, which keeps focus while checking and hands it to the heading ${name}`, async (t) => {
    const page = await packagesPage(t, 'offline', browser);
    if (name === 'narrow') await page.until(() => window.app.screen === 'phone');
    assert.deepEqual(await page.evaluate(() => window.row('git')), {
      state: 'available',
      description: null,
      registry: 'unreachable',
      light: null,
      version: null,
      buttons: [],
      withheld: null,
    });
    assert.deepEqual(await page.evaluate(() => window.row('uv')), {
      state: 'installed',
      description: null,
      registry: 'unreachable',
      light: 'Installed',
      version: '0.8.1',
      buttons: ['remove'],
      withheld: null,
    });
    assert.deepEqual(
      await page.evaluate(() => [
        window.pkg('uv', '[data-action=npm-page]').href,
        window.pkg('uv').textContent.includes('Couldn’t reach npm'),
        window.pkg('ruff', '.meta'),
        window.updates('[data-section=packages]').textContent.split('Couldn’t reach npm').length -
          1,
      ]),
      ['https://www.npmjs.com/package/@harbor/uv-wasm', false, null, 1]
    );
    assert.deepEqual(
      await page.evaluate(() => [
        window.updates('[data-registry=unreachable] .hint').textContent.trim(),
        window.updates('[data-action=retry-registry]').textContent.trim(),
        window.updates('[data-action=retry-registry]').getAttribute('accessible-label'),
        window.updates('[data-section=packages] [data-action=retry]'),
      ]),
      [
        'Couldn’t reach npm, so versions and sizes aren’t shown.',
        'Retry',
        'Retry reaching npm',
        null,
      ]
    );
    await page.until(() => {
      const node = window.updates('[data-action=retry-registry]');
      const box = node.getBoundingClientRect();
      return box.width > 0 && box.right <= innerWidth;
    });
    assert.equal(
      await page.evaluate(() => {
        const node = window.$('slicc-app', 'slicc-dock', 'slicc-updates');
        return window.fits(node);
      }),
      true
    );
    const retry = () => {
      const button = window.updates('[data-action=retry-registry]');
      button.focus();
      button.click();
    };
    assert.deepEqual(
      await page.evaluate(() => {
        const live = window.updates('[data-still]');
        return [live.getAttribute('role'), live.getAttribute('aria-live'), live.textContent];
      }),
      ['status', 'polite', '']
    );
    await page.evaluate(retry);
    await page.until(() => window.row('git').registry === 'checking');
    assert.deepEqual(
      await page.evaluate(() => [
        window.updates('[data-action=retry-registry]').hasAttribute('pending'),
        window.updates('[data-section=packages] .registry .hint').textContent.trim(),
        window.updates('[data-still]').textContent,
      ]),
      [true, 'Checking npm…', '']
    );
    assert.equal(
      await page.evaluate(
        () => window.focused() === window.updates('[data-action=retry-registry]')
      ),
      true
    );
    await page.until(() => window.row('git').registry === 'unreachable');
    await page.until(() => !window.updates('[data-action=retry-registry]').hasAttribute('pending'));
    assert.deepEqual(
      await page.evaluate(() => [
        window.updates('[data-section=packages] .registry .hint').textContent.trim(),
        window.updates('[data-still]').textContent,
      ]),
      ['Couldn’t reach npm, so versions and sizes aren’t shown.', 'Still couldn’t reach npm.']
    );
    assert.equal(
      await page.evaluate(
        () => window.focused() === window.updates('[data-action=retry-registry]')
      ),
      true
    );
    await page.evaluate(retry);
    await page.until(() => window.row('git').registry === null);
    await page.until(() => window.focused()?.id === 'packages');
    assert.deepEqual(
      await page.evaluate(() => [
        window.updates('[data-action=retry-registry]'),
        window.row('git').buttons,
        window.row('git').version,
      ]),
      [null, ['install'], '2.47.1']
    );
    assert.deepEqual(page.errors, []);
  });

  test(`npm descriptions are plain, capped and clamped, notes and withheld reasons sit under them, and sizes read on disk ${name}`, async (t) => {
    const page = await packagesPage(t, 'npm', browser);
    if (name === 'narrow') await page.until(() => window.app.screen === 'phone');
    await page.until(() => {
      const node = window.pkg('tsc', '.description');
      return node.getBoundingClientRect().right <= innerWidth;
    });
    const description = await page.evaluate(() => {
      const node = window.pkg('tsc', '.description');
      const line = Number.parseFloat(getComputedStyle(node).lineHeight);
      const inner = window.pkg('tsc', '[data-action=install]').shadowRoot.querySelector('button');
      return {
        text: node.textContent,
        elements: node.children.length,
        clamped: node.clientHeight <= line * 2 + 1 && node.scrollHeight > node.clientHeight,
        described: inner.ariaDescribedByElements?.[0] === node,
      };
    });
    assert.equal(description.text.length <= 300, true);
    assert.equal(
      description.text.startsWith(
        'Type-checks and compiles TypeScript to JavaScript. See the handbook and tsc --init, projects, watch mode and incremental builds'
      ),
      true
    );
    assert.doesNotMatch(description.text, /[*_`<>[\]]|https?:/);
    assert.doesNotMatch(description.text, /\s{2}/);
    assert.match(description.text, /…$/);
    assert.deepEqual(
      [description.elements, description.clamped, description.described],
      [0, true, true]
    );
    assert.deepEqual(
      await page.evaluate(() => [
        window.pkg('ruff', '.description').textContent,
        window.pkg('ruff', '[data-notes]').textContent,
      ]),
      ['Python linter and formatter.', 'Rules that need a native plugin are left out in SLICC.']
    );
    assert.deepEqual(await page.evaluate(() => window.row('pdf')), {
      state: 'available',
      description: 'Extract text, pages and details from PDF files.',
      registry: null,
      light: null,
      version: null,
      buttons: [],
      withheld: 'Not offered: needs slicc-kernel 1.48.0 or newer.',
    });
    assert.deepEqual(
      await page.evaluate(() => [
        window.row('esbuild').version,
        window.row('esbuild').buttons,
        window.pkg('esbuild', '[data-newer]').textContent,
        window.pkg('esbuild', '[data-withheld]'),
      ]),
      [
        '0.25.10',
        ['install'],
        '0.26.0 isn’t offered yet: needs slicc-kernel 1.48.0 or newer.',
        null,
      ]
    );
    assert.deepEqual(await page.evaluate(() => window.row('biome')), {
      state: 'installed',
      description: 'Formats and lints JavaScript, TypeScript and JSON.',
      registry: null,
      light: 'Installed',
      version: '2.2.4',
      buttons: ['remove'],
      withheld: null,
    });
    assert.deepEqual(
      await page.evaluate(() => {
        const link = window.pkg('biome', '[data-action=npm-page]');
        return [
          window.pkg('biome', '[data-newer]').textContent,
          link.href,
          [...window.pkg('biome').querySelectorAll('a')].map((a) => a.href),
        ];
      }),
      [
        '2.3.0 isn’t offered yet: needs slicc-kernel 1.48.0 or newer.',
        'https://www.npmjs.com/package/@harbor/biome-wasm',
        ['https://www.npmjs.com/package/@harbor/biome-wasm'],
      ]
    );
    assert.deepEqual(
      await page.evaluate(() => [
        window.pkg('git', '[data-size]').textContent,
        window.pkg('uv', '[data-size]').textContent,
        window.pkg('python', '[data-size]'),
      ]),
      ['55.7 MB on disk', '17.5 MB on disk', null]
    );
    assert.equal(
      await page.evaluate(() => {
        const node = window.$('slicc-app', 'slicc-dock', 'slicc-updates');
        return window.fits(node);
      }),
      true
    );
    assert.deepEqual(page.errors, []);
  });
}

test('rows from a bios without npm data keep the bare download size and no caption', async (t) => {
  const page = await packagesPage(t, 'mixed');
  assert.deepEqual(
    await page.evaluate(() => [
      window.pkg('git', '[data-size]').textContent,
      window.updates('[data-section=packages] > .hint'),
      window.updates('[data-action=retry-registry]'),
      window.row('git').registry,
    ]),
    ['4.1 MB', null, null, null]
  );
});
