import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import { launch } from './chrome.mjs';

const chrome = await launch();
after(() => chrome.close());

const keyboard = `(() => {
  const real = window.visualViewport;
  const fake = new EventTarget();
  let height = null;
  Object.defineProperties(fake, {
    height: { get: () => height ?? real.height },
    width: { get: () => real.width },
    offsetTop: { get: () => 0 },
    offsetLeft: { get: () => 0 },
    scale: { get: () => 1 },
  });
  Object.defineProperty(window, 'visualViewport', { configurable: true, get: () => fake });
  window.keyboard = (visible) => {
    height = visible;
    fake.dispatchEvent(new Event('resize'));
    return true;
  };
})();`;

async function open(t, { width, height, touch = false }) {
  const page = await chrome.page(t);
  await page.send('Page.addScriptToEvaluateOnNewDocument', { source: keyboard });
  await page.send('Emulation.setDeviceMetricsOverride', {
    width,
    height,
    deviceScaleFactor: 1,
    mobile: touch,
  });
  if (touch)
    await page.send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 1 });
  t.after(async () => {
    await page.send('Emulation.setTouchEmulationEnabled', { enabled: false }).catch(() => {});
    await page.send('Emulation.clearDeviceMetricsOverride').catch(() => {});
  });
  const pointer = touch ? 'coarse' : 'fine';
  await page.goto(`/ui/?${new URLSearchParams({ delay: '5', color: 'dark', pointer })}`);
  await page.until(() => window.ready === true && window.app.dock.api.panels.length > 0);
  await page.until(() => !!window.chatPart('slicc-composer'));
  return page;
}

async function settle(page) {
  await page.evaluate(
    () =>
      new Promise((resolve) =>
        requestAnimationFrame(() =>
          requestAnimationFrame(() => setTimeout(() => resolve(true), 100))
        )
      )
  );
}

const columns = () => {
  const dock = window.app.dock;
  const lefts = new Set(
    dock.api.groups.map((group) => Math.round(group.element.getBoundingClientRect().left))
  );
  return lefts.size;
};

const focusComposer = () => {
  const area = window
    .chatPart('slicc-composer')
    .shadowRoot.querySelector('swc-prompt-field')
    .shadowRoot.querySelector('textarea');
  area.focus();
  return window.app.shadowRoot.activeElement !== null;
};

const fit = () => {
  const app = window.app;
  const shell = app.shadowRoot.querySelector('.shell');
  const header = app.shadowRoot.querySelector('.shell > header');
  const rail = app.shadowRoot.querySelector('.rail.bottom');
  const composer = window.chatPart('slicc-composer').getBoundingClientRect();
  const log = window.chatPart('.log').getBoundingClientRect();
  const tabs = [...app.dock.shadowRoot.querySelectorAll('.dv-tabs-and-actions-container')].map(
    (bar) => bar.getBoundingClientRect().height
  );
  return {
    tabs: Math.max(...tabs),
    thread: window.chatPart('header').getBoundingClientRect().height,
    keyboard: app.hasAttribute('keyboard'),
    shell: Math.round(shell.getBoundingClientRect().height),
    header: header.getBoundingClientRect().height,
    rail: rail ? rail.getBoundingClientRect().height : null,
    composerBottom: Math.round(composer.bottom),
    log: Math.round(log.height),
  };
};

test('on an unfolded 860 wide phone the side panels share one column beside the chat, files open beside the list, and one rail', async (t) => {
  const page = await open(t, { width: 860, height: 640 });
  await page.until(() => window.app.screen === 'tablet');
  await page.evaluate(() => {
    for (const id of ['terminal', 'browser', 'monitor', 'files']) window.app.show(id);
    window.app.open('file', '/workspace/harbor/src/lib/units.ts');
    return true;
  });
  await page.until(
    () =>
      window.app.dock.has('browser') &&
      window.app.dock.has('file:/workspace/harbor/src/lib/units.ts')
  );
  assert.equal(await page.evaluate(columns), 2);
  const placed = await page.evaluate(() => {
    const dock = window.app.dock;
    const chat = dock.api.getPanel('chat:cone-sliccy').group;
    const side = dock.api.getPanel('agents').group;
    return {
      together: ['files', 'browser', 'monitor'].every((id) => dock.api.getPanel(id).group === side),
      beside:
        dock.api.getPanel('file:/workspace/harbor/src/lib/units.ts').group === chat &&
        dock.api.getPanel('files').api.isVisible,
      sideLeft:
        side.element.getBoundingClientRect().right <= chat.element.getBoundingClientRect().left + 1,
      chatWidth: Math.round(chat.element.getBoundingClientRect().width),
      right: window.app.shadowRoot.querySelector('.rail.right [data-surface]') === null,
      terminal: !!window.app.shadowRoot.querySelector('.rail.left [data-surface=terminal]'),
    };
  });
  assert.deepEqual(
    { ...placed, chatWidth: placed.chatWidth > 480 },
    {
      together: true,
      beside: true,
      sideLeft: true,
      chatWidth: true,
      right: true,
      terminal: true,
    }
  );
  await page.screenshot(new URL('unfolded.png', page.dir));
  assert.deepEqual(page.errors, []);
});

test('on a desktop the side panels still open on their own sides', async (t) => {
  const page = await open(t, { width: 1400, height: 860 });
  await page.until(() => window.app.screen === 'desktop');
  await page.evaluate(() => {
    window.app.show('browser');
    return true;
  });
  await page.until(() => window.app.dock.has('browser'));
  assert.equal(await page.evaluate(columns), 3);
  assert.ok(
    await page.evaluate(
      () => !!window.app.shadowRoot.querySelector('.rail.right [data-surface=browser]')
    )
  );
});

test('composing on a folded phone with the keyboard up keeps the chat in view and drops the chrome, the tabs and the thread header', async (t) => {
  const page = await open(t, { width: 390, height: 844, touch: true });
  await page.until(() => window.app.screen === 'phone');
  const before = await page.evaluate(fit);
  assert.ok(before.header > 0 && before.rail > 0 && !before.keyboard, JSON.stringify(before));
  await page.evaluate(focusComposer);
  await page.evaluate(() => window.keyboard(300));
  await page.until(() => window.app.hasAttribute('keyboard'));
  await settle(page);
  const typing = await page.evaluate(fit);
  assert.equal(typing.shell, 300, JSON.stringify(typing));
  assert.equal(typing.header, 0);
  assert.equal(typing.tabs, 0);
  assert.equal(typing.thread, 0);
  assert.equal(typing.rail, 0);
  assert.ok(typing.composerBottom <= 300, JSON.stringify(typing));
  assert.equal(typing.log, 300, JSON.stringify(typing));
  await page.screenshot(new URL('folded-typing.png', page.dir));
  await page.evaluate(() => window.keyboard(null));
  await page.until(() => !window.app.hasAttribute('keyboard'));
  const after = await page.evaluate(fit);
  assert.equal(after.shell, 844);
  assert.ok(after.header > 0 && after.rail > 0 && after.tabs > 0 && after.thread > 0);
  assert.deepEqual(page.errors, []);
});

test('composing on an unfolded phone with the keyboard up fits the composer above the keyboard and drops the tabs and the thread header', async (t) => {
  const page = await open(t, { width: 860, height: 640, touch: true });
  await page.until(() => window.app.screen === 'tablet');
  await page.evaluate(focusComposer);
  await page.evaluate(() => window.keyboard(300));
  await page.until(() => window.app.hasAttribute('keyboard'));
  await settle(page);
  const typing = await page.evaluate(fit);
  assert.equal(typing.shell, 300, JSON.stringify(typing));
  assert.equal(typing.header, 0);
  assert.equal(typing.tabs, 0);
  assert.equal(typing.thread, 0);
  assert.equal(typing.rail, null);
  assert.ok(typing.composerBottom <= 300, JSON.stringify(typing));
  assert.equal(typing.log, 300, JSON.stringify(typing));
  await page.screenshot(new URL('unfolded-typing.png', page.dir));
  assert.deepEqual(page.errors, []);
});

test('a keyboard that leaves room keeps the header, and a blurred field brings the chrome back', async (t) => {
  const page = await open(t, { width: 860, height: 1180, touch: true });
  await page.evaluate(focusComposer);
  await page.evaluate(() => window.keyboard(700));
  await page.until(() => window.app.hasAttribute('keyboard'));
  const roomy = await page.evaluate(fit);
  assert.equal(roomy.shell, 700);
  assert.ok(roomy.header > 0 && roomy.tabs > 0 && roomy.thread > 0);
  await page.evaluate(() => window.keyboard(400));
  await page.until(() => window.app.shadowRoot.querySelector('.shell[data-cramped]') !== null);
  await page.evaluate(() => {
    window.app.shadowRoot.activeElement.blur();
    let active = document.activeElement;
    while (active?.shadowRoot?.activeElement) active = active.shadowRoot.activeElement;
    active?.blur();
    return true;
  });
  await page.until(() => window.app.shadowRoot.querySelector('.shell[data-cramped]') === null);
  const back = await page.evaluate(fit);
  assert.ok(back.header > 0 && back.tabs > 0 && back.thread > 0, JSON.stringify(back));
});

test('on a tablet a reopened chat goes right of the side column, even when only a right-home panel is left', async (t) => {
  const page = await open(t, { width: 860, height: 640 });
  await page.until(() => window.app.screen === 'tablet');
  await page.evaluate(() => {
    window.app.dock.close('agents');
    window.app.show('browser');
    return true;
  });
  await page.until(() => window.app.dock.has('browser') && !window.app.dock.has('agents'));
  await page.evaluate(() => {
    window.app.dock.close('chat:cone-sliccy');
    return true;
  });
  await page.until(() => !window.app.dock.has('chat:cone-sliccy'));
  await page.evaluate(() => {
    window.app.show('chat');
    window.app.show('settings');
    window.app.open('file', '/workspace/harbor/src/lib/units.ts');
    return true;
  });
  await page.until(
    () =>
      window.app.dock.has('chat:cone-sliccy') &&
      window.app.dock.has('settings') &&
      window.app.dock.has('file:/workspace/harbor/src/lib/units.ts')
  );
  const placed = await page.evaluate(() => {
    const dock = window.app.dock;
    const left = (id) => dock.api.getPanel(id).group.element.getBoundingClientRect().left;
    const chat = dock.api.getPanel('chat:cone-sliccy').group;
    return {
      columns: new Set(
        dock.api.groups.map((group) => Math.round(group.element.getBoundingClientRect().left))
      ).size,
      browserFirst: left('browser') < left('chat:cone-sliccy'),
      settings: dock.api.getPanel('settings').group === chat,
      file: dock.api.getPanel('file:/workspace/harbor/src/lib/units.ts').group === chat,
    };
  });
  assert.deepEqual(placed, { columns: 2, browserFirst: true, settings: true, file: true });
  assert.deepEqual(page.errors, []);
});

test('in an embedder’s shadow root, composing in a short viewport still drops the chrome', async (t) => {
  const page = await open(t, { width: 390, height: 844, touch: true });
  await page.evaluate(() => {
    const host = document.createElement('div');
    host.style.cssText = 'position:fixed;inset:0';
    document.body.append(host);
    host.attachShadow({ mode: 'open' }).append(window.app);
    window.chatPart = (...path) => {
      let node = window.app.dock;
      for (const selector of ['slicc-chat', ...path]) {
        node = (node.shadowRoot ?? node).querySelector(selector);
        if (!node) return null;
      }
      return node;
    };
    return true;
  });
  await page.until(() => !!window.chatPart('slicc-composer'));
  await settle(page);
  await page.evaluate(focusComposer);
  await page.evaluate(() => window.keyboard(300));
  await page.until(() => window.app.shadowRoot.querySelector('.shell[data-cramped]') !== null);
  const typing = await page.evaluate(fit);
  assert.equal(typing.header, 0);
  assert.equal(typing.thread, 0);
  assert.deepEqual(page.errors, []);
});

test('on a short tablet the rail shows what fits and puts the rest in More panels', async (t) => {
  const page = await open(t, { width: 860, height: 500 });
  await page.until(() => window.app.screen === 'tablet');
  await page.until(() => !!window.app.shadowRoot.querySelector('.rail.left sp-action-menu'));
  const rail = await page.evaluate(() => {
    const nav = window.app.shadowRoot.querySelector('.rail.left');
    const box = nav.getBoundingClientRect();
    const menu = nav.querySelector('sp-action-menu');
    const buttons = [
      ...nav.querySelectorAll(
        ':scope > swc-action-button, :scope > .badged, :scope > sp-action-menu'
      ),
    ];
    return {
      inside: buttons.every((node) => node.getBoundingClientRect().bottom <= box.bottom + 0.5),
      scrolls: nav.scrollHeight > nav.clientHeight + 1,
      more: [...menu.querySelectorAll('sp-menu-item')].map((item) => item.value),
      label: menu.getAttribute('label'),
      placement: menu.getAttribute('placement'),
    };
  });
  assert.equal(rail.inside, true, JSON.stringify(rail));
  assert.equal(rail.scrolls, false, JSON.stringify(rail));
  assert.ok(rail.more.length > 0 && rail.more.includes('network'), JSON.stringify(rail));
  assert.equal(rail.label, 'More panels');
  assert.equal(rail.placement, 'right-end');
  await page.send('Emulation.setDeviceMetricsOverride', {
    width: 860,
    height: 640,
    deviceScaleFactor: 1,
    mobile: false,
  });
  await page.until(() => !window.app.shadowRoot.querySelector('.rail.left sp-action-menu'));
  assert.deepEqual(page.errors, []);
});

test('on a short tablet with sprinkles from several cones the rail and its More menu still fit', async (t) => {
  const page = await chrome.page(t);
  t.after(() => page.send('Emulation.clearDeviceMetricsOverride').catch(() => {}));
  await page.goto(`/ui/?${new URLSearchParams({ delay: '5', color: 'dark', sprinkles: 'cones' })}`);
  await page.until(() => window.ready === true && window.app.dock.api.panels.length > 0);
  const check = async (height) => {
    await page.send('Emulation.setDeviceMetricsOverride', {
      width: 860,
      height,
      deviceScaleFactor: 1,
      mobile: false,
    });
    await page.until(
      (height) =>
        window.app.screen === 'tablet' &&
        innerHeight === height &&
        !!window.app.shadowRoot.querySelector('.rail.left sp-action-menu'),
      height
    );
    await settle(page);
    return page.evaluate(() => {
      const nav = window.app.shadowRoot.querySelector('.rail.left');
      const box = window.app.shadowRoot.querySelector('main').getBoundingClientRect();
      const last = [...nav.children].filter((node) => node.localName !== 'swc-tooltip').at(-1);
      return {
        separators: nav.querySelectorAll('.cones').length,
        fits:
          last.getBoundingClientRect().bottom <=
          box.bottom - parseFloat(getComputedStyle(nav).paddingBottom) + 0.5,
      };
    });
  };
  const seen = [];
  for (let height = 440; height <= 620; height += 3) seen.push([height, await check(height)]);
  assert.ok(
    seen.some(([, rail]) => rail.separators >= 2),
    JSON.stringify(seen)
  );
  assert.deepEqual(
    seen.filter(([, rail]) => !rail.fits),
    []
  );
  assert.deepEqual(page.errors, []);
});

test('after the app is moved, the tablet rail still follows the height of its main area', async (t) => {
  const page = await open(t, { width: 860, height: 640 });
  await page.until(() => window.app.screen === 'tablet');
  await page.until(() => !window.app.shadowRoot.querySelector('.rail.left sp-action-menu'));
  await page.evaluate(() => {
    const host = document.createElement('div');
    host.style.cssText = 'position:fixed;inset:0;display:flex;flex-direction:column';
    const slot = document.createElement('div');
    slot.style.cssText = 'flex:1;min-height:0';
    host.append(slot);
    document.body.append(host);
    slot.append(window.app);
    return true;
  });
  await settle(page);
  await page.evaluate(() => {
    window.app.shadowRoot.querySelector('.shell > header').style.height = '260px';
    return true;
  });
  await page.until(() => !!window.app.shadowRoot.querySelector('.rail.left sp-action-menu'));
  const fits = await page.evaluate(() => {
    const nav = window.app.shadowRoot.querySelector('.rail.left');
    const last = [...nav.children].filter((node) => node.localName !== 'swc-tooltip').at(-1);
    const main = window.app.shadowRoot.querySelector('main').getBoundingClientRect();
    return last.getBoundingClientRect().bottom <= main.bottom;
  });
  assert.equal(fits, true);
  assert.deepEqual(page.errors, []);
});

const narrowed = async (page, id, [width, height, screen] = [900, 600, 'tablet']) => {
  await page.send('Emulation.setDeviceMetricsOverride', {
    width,
    height,
    deviceScaleFactor: 1,
    mobile: false,
  });
  await page.until(
    ([width, screen]) => window.app.screen === screen && innerWidth === width,
    [width, screen]
  );
  await settle(page);
  return page.evaluate((id) => {
    const dock = window.app.dock;
    const panel = dock.api.getPanel(id);
    const content = dock.content(id);
    const inner = content?.screen ?? content;
    const box = inner?.getBoundingClientRect();
    return {
      open: !!panel,
      visible: panel?.api.isVisible === true,
      activeTab: !!panel && panel.group.activePanel === panel,
      active: dock.api.activePanel?.id === id,
      sized: !!box && box.width > 0 && box.height > 0,
      agents: dock.has('agents'),
    };
  }, id);
};

const kept = {
  open: true,
  visible: true,
  activeTab: true,
  active: true,
  sized: true,
  agents: true,
};

test('a terminal shown on a desktop stays shown, with a size, when the window narrows to a tablet and then a phone', async (t) => {
  const page = await open(t, { width: 1280, height: 800 });
  await page.until(() => window.app.screen === 'desktop');
  await page.evaluate(() => {
    window.app.show('terminal');
    return true;
  });
  await page.until(() => {
    const id = window.app.dock.api.activePanel?.id ?? '';
    const box = window.app.dock.content(id)?.screen?.getBoundingClientRect();
    return id.startsWith('terminal:') && box?.width > 0 && box.height > 0;
  });
  const id = await page.evaluate(() => window.app.dock.api.activePanel.id);
  assert.deepEqual(await narrowed(page, id), kept);
  await page.screenshot(new URL('narrowed-terminal.png', page.dir));
  assert.deepEqual(await narrowed(page, id, [420, 860, 'phone']), { ...kept, agents: false });
  await page.screenshot(new URL('narrowed-terminal-phone.png', page.dir));
  assert.deepEqual(page.errors, []);
});

test('a file shown on a desktop stays the active tab of its group when the window narrows to a tablet', async (t) => {
  const page = await open(t, { width: 1280, height: 800 });
  await page.until(() => window.app.screen === 'desktop');
  const id = 'file:/workspace/harbor/src/lib/units.ts';
  await page.evaluate(() => {
    window.app.open('file', '/workspace/harbor/src/lib/units.ts');
    return true;
  });
  await page.until((id) => window.app.dock.api.getPanel(id)?.api.isVisible === true, id);
  assert.deepEqual(await narrowed(page, id), kept);
  assert.equal(
    await page.evaluate(
      (id) =>
        window.app.dock.api.getPanel(id).group ===
        window.app.dock.api.getPanel('chat:cone-sliccy').group,
      id
    ),
    true
  );
  await page.screenshot(new URL('narrowed-file.png', page.dir));
  assert.deepEqual(page.errors, []);
});

test('on an unfolded iPhone Duo a long word or link wraps in every kind of message, and the chat never scrolls sideways', async (t) => {
  const page = await open(t, { width: 669, height: 840, touch: true });
  await page.until(() => window.app.screen === 'tablet');
  const seen = await page.evaluate(async () => {
    const word = 'harbor_forecast_connection_settings_for_porto_lisbon_faro_braga_and_coimbra';
    const url = `https://www.example.com/harbor/forecast/${'a1b2c3d4'.repeat(8)}`;
    const text = (source) => ({ type: 'text', text: source });
    const card = (fields) => ({ type: 'card', card: { tone: 'neutral', title: word, ...fields } });
    const parts = {
      word: text(`The ${word} entry.`),
      url: text(`See ${url} for more.`),
      link: text(`[${url}](${url})`),
      heading: text(`## ${word}`),
      list: text(`- ${word}`),
      quote: text(`> ${word}`),
      table: text(`| a | b |\n| --- | --- |\n| ${word} | ${word} |`),
      thinking: { type: 'thinking', text: word },
      plan: { type: 'plan', items: [word] },
      check: { type: 'check', items: [{ text: word }] },
      delegation: { type: 'delegation', kind: 'feed', scoop: word, text: word },
      error: { type: 'error', message: word, detail: word },
      tool: card({ variant: 'tool', badge: word, status: word, files: [word] }),
      pr: card({
        variant: 'pr',
        number: 7,
        branch: word,
        checks: word,
        additions: 1,
        deletions: 1,
        files: 1,
      }),
      light: card({ variant: 'light', detail: word }),
    };
    const agent = window.model.agent;
    const messages = agent.messages.bind(agent);
    let shown = null;
    agent.messages = (id) => (id === 'cone-sliccy' ? [shown] : messages(id));
    const wide = {};
    for (const [id, part] of Object.entries(parts)) {
      shown = { id, role: 'assistant', status: 'done', parts: [part], createdAt: Date.now() };
      agent.emit('messages', 'cone-sliccy');
      await window.chatPart().updateComplete;
      await new Promise((resolve) => requestAnimationFrame(() => setTimeout(resolve, 20)));
      const log = window.chatPart('.log');
      const there = !!log.querySelector(`[data-id=${id}]`);
      const table = log.querySelector('.table');
      wide[id] = {
        there,
        wider: log.scrollWidth - log.clientWidth,
        ...(table ? { scrolls: table.scrollWidth > table.clientWidth } : {}),
      };
    }
    return wide;
  });
  const fits = { there: true, wider: 0 };
  assert.deepEqual(
    seen,
    Object.fromEntries(
      Object.keys(seen).map((id) => [id, id === 'table' ? { ...fits, scrolls: true } : fits])
    )
  );
  assert.equal(Object.keys(seen).length, 15);
  assert.deepEqual(page.errors, []);
});

test('on an unfolded iPhone Duo the join link in the narrow Network panel has its own line above its buttons', async (t) => {
  const page = await open(t, { width: 669, height: 840, touch: true });
  await page.until(() => window.app.screen === 'tablet');
  await page.evaluate(() => {
    window.app.show('network');
    return true;
  });
  await page.until(() => {
    const panel = window.app.dock.content('network');
    return panel?.shadowRoot?.querySelector('[data-copy=tray-join] code')?.clientWidth > 0;
  });
  await settle(page);
  const row = await page.evaluate(() => {
    const panel = window.app.dock.content('network');
    const row = panel.shadowRoot.querySelector('[data-copy=tray-join]');
    const link = row.querySelector('code').getBoundingClientRect();
    const list = row.parentElement.getBoundingClientRect();
    return {
      narrow: panel.clientWidth < 360,
      wide: link.width > list.width * 0.75,
      below: [...row.querySelectorAll('swc-action-button')].every(
        (button) => button.getBoundingClientRect().top >= link.bottom
      ),
      sideways: panel.scrollWidth - panel.clientWidth,
    };
  });
  assert.deepEqual(row, { narrow: true, wide: true, below: true, sideways: 0 });
  assert.deepEqual(page.errors, []);
});
