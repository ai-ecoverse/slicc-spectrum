import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import { launch } from './chrome.mjs';
import { click, reach, reachPastPage } from './frame-click.mjs';

const chrome = await launch();
after(() => chrome.close());

const probe = `<script>
  addEventListener('message', async (event) => {
    if (event.source !== parent || event.data?.type !== 'dip-probe') return;
    let answer;
    try {
      answer = { value: await new Function('return (async () => {' + event.data.code + '})()')() };
    } catch (error) {
      answer = { error: error.name + ': ' + error.message };
    }
    parent.postMessage({ type: 'dip-probe', key: event.data.key, ...answer }, '*');
  });
</script>`;

const ask = `<title>Deploy target</title>
<p id="lead">Where should the forecast build go?</p>
<button id="staging" data-action="deploy" data-action-data='{"target":"staging"}'>Staging<small>Resets every night</small></button>
<button id="production" data-action="deploy" data-action-data='{"target":"production"}'>Production<small>harbor.example</small></button>
${probe}`;

const tools = (title = 'Harbor tools', icon = 'anchor') => `<title>${title}</title>
<link rel="icon" href="${icon}">
<h3 id="head">Forecast</h3>
<button id="refresh" data-action="refresh"><i data-lucide="refresh-cw"></i>Refresh the cache<small>Drops 312 forecasts</small></button>
<hr>
<button id="tides" data-action="tides" data-action-data='{"port":"Porto"}'>Show the tides</button>
${probe}`;

const fence = (lang, source) => `\`\`\`${lang}\n${source}\n\`\`\``;

async function open(t, params = {}) {
  const page = await chrome.page(t);
  await page.goto(`/ui/?${new URLSearchParams({ delay: '5', color: 'light', ...params })}`);
  await patch(page);
  return page;
}

async function patch(page) {
  await page.until(() => window.ready === true);
  await page.until(() => window.$('slicc-app', 'slicc-dock')?.api.panels.length > 0);
  await page.until(() => !!window.chatPart());
  await page.evaluate(() => {
    const agent = window.model.agent;
    const sprinkles = window.model.sprinkles;
    const messages = agent.messages.bind(agent);
    const dip = sprinkles.dip.bind(sprinkles);
    window.posted = {};
    window.refs = [];
    sprinkles.dip = (ref, payload) => {
      window.refs.push({ ref, payload });
      dip(ref, payload);
    };
    agent.messages = (id) => [...messages(id), ...(window.posted[id] ?? [])];
    window.post = async (id, texts, status = 'done', agentId = 'cone-sliccy') => {
      const message = {
        id,
        role: 'assistant',
        status,
        parts: texts.map((text) => ({ type: 'text', text })),
        createdAt: Date.now(),
        model: 'dummy',
      };
      const list = window.posted[agentId] ?? [];
      window.posted[agentId] = [...list.filter((item) => item.id !== id), message];
      agent.emit('messages', agentId);
      await window.chatPart().updateComplete;
      await window.app.updateComplete;
      return true;
    };
    window.append = async (message) => {
      window.posted['cone-sliccy'] = [
        ...(window.posted['cone-sliccy'] ?? []),
        { createdAt: Date.now(), ...message },
      ];
      agent.emit('messages', 'cone-sliccy');
      await window.chatPart().updateComplete;
      return true;
    };
    window.composer = (selector) => {
      const root = window.chatPart('slicc-composer')?.shadowRoot;
      return selector ? root?.querySelector(selector) : window.chatPart('slicc-composer');
    };
    window.dipOf = (which) =>
      which === 'composer'
        ? window.composer('.dip-ask slicc-dip')
        : which === 'tool'
          ? window.bar(':is(.tool-menu, .tool-stack) slicc-dip')
          : which.startsWith('section:')
            ? window.bar(`[data-tool-menu="${which.slice(8)}"] slicc-dip`)
            : window.chatPart(which);
    window.frameOf = (which) => window.dipOf(which)?.shadowRoot.querySelector('iframe');
    window.place = (id, index = 0) =>
      window.chatPart(`[data-id="${id}"] .dip-place[data-dip="${index}"]`);
    window.placed = (id, index = 0) => {
      const place = window.place(id, index);
      return (
        place && { state: place.dataset.state, text: place.textContent.replace(/\s+/g, ' ').trim() }
      );
    };
    window.probe = (which, code) =>
      new Promise((resolve) => {
        const frame = window.frameOf(which);
        const key = Math.random().toString(36).slice(2);
        const listen = (event) => {
          if (event.source !== frame.contentWindow || event.data?.key !== key) return;
          removeEventListener('message', listen);
          resolve(event.data.error ?? event.data.value);
        };
        addEventListener('message', listen);
        frame.contentWindow.postMessage({ type: 'dip-probe', key, code }, '*');
      });
    window.licks = () =>
      messages('cone-sliccy')
        .filter((message) => message.role === 'lick' && message.title === 'Dip')
        .map((message) => [message.text, JSON.parse(message.body)]);
    window.bar = (selector) => window.$('slicc-app', 'slicc-dip-toolbar', selector);
    window.tools = () =>
      [
        ...(window
          .$('slicc-app', 'slicc-dip-toolbar')
          ?.shadowRoot.querySelectorAll('[data-action^="toolbar-dip"]') ?? []),
      ].map((button) => [
        button.dataset.toolbarDip ?? button.dataset.action,
        button.getAttribute('accessible-label'),
        button.querySelector('slicc-lucide').name,
      ]);
    window.popover = () => window.bar('swc-popover[data-tool]');
    window.opened = () =>
      [
        ...(window
          .$('slicc-app', 'slicc-dip-toolbar')
          ?.shadowRoot.querySelectorAll('swc-popover') ?? []),
      ]
        .filter(
          (popover) =>
            popover.open ||
            popover.shadowRoot?.querySelector('.swc-Popover')?.matches(':popover-open')
        )
        .map((popover) => popover.dataset.tool);
    return true;
  });
}

async function loaded(page, which) {
  await page.until(async (which) => {
    if (!window.frameOf(which)?.contentWindow) return false;
    const answer = await Promise.race([
      window.probe(which, "return 'ready'"),
      new Promise((resolve) => setTimeout(resolve, 250)),
    ]);
    return answer === 'ready';
  }, which);
}

async function steady(page, which) {
  await page.until((which) => {
    const rect = window.frameOf(which).getBoundingClientRect();
    const now = [rect.x, rect.y, rect.width, rect.height].join();
    window.steady = window.rect === now ? (window.steady ?? 0) + 1 : 0;
    window.rect = now;
    return window.steady >= 4;
  }, which);
}

async function press(page, which, selector) {
  await steady(page, which);
  const spot = await page.evaluate(
    async (which, selector) => {
      const inner = await window.probe(
        which,
        `const target = document.querySelector(${JSON.stringify(selector)});
        window.reached = false;
        target.addEventListener('mousemove', () => {
          window.reached = true;
        });
        const rect = target.getBoundingClientRect();
        return { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 };`
      );
      const rect = window.frameOf(which).getBoundingClientRect();
      return { x: rect.x + inner.x, y: rect.y + inner.y };
    },
    which,
    selector
  );
  await reach(page, spot, () =>
    page.evaluate((which) => window.probe(which, 'return window.reached'), which)
  );
  await click(page, spot);
}

async function escape(page, closed) {
  const answers = ['rawKeyDown', 'keyUp'].map((type) =>
    page.send('Input.dispatchKeyEvent', {
      type,
      key: 'Escape',
      code: 'Escape',
      windowsVirtualKeyCode: 27,
    })
  );
  const gone = page.until(closed);
  await Promise.race([Promise.all(answers), gone]);
  await gone;
}

async function tap(page, find) {
  const spot = await page.evaluate((find) => {
    const rect = new Function(`return ${find}`)().getBoundingClientRect();
    return { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 };
  }, find);
  await click(page, spot);
}

test('an shtml=composer block in the latest reply takes over the composer, and a click in it licks the cone and gives the composer back', async (t) => {
  const page = await open(t);
  await page.evaluate(() => {
    window.composer().focus();
    return true;
  });
  await page.until(() => window.focused().includes('textarea'));
  await page.evaluate(
    (text) => window.post('ask-a', [text]),
    `Ready to deploy.\n\n${fence('shtml=composer', ask)}`
  );
  await loaded(page, 'composer');
  assert.deepEqual(
    await page.evaluate(() => ({
      field: window.composer('swc-prompt-field').hidden,
      shown: getComputedStyle(window.composer('swc-prompt-field')).display,
      key: window.composer('.dip-ask').dataset.composerDip,
      label: window.composer('.dip-ask').getAttribute('aria-label'),
      title: window.composer('.dip-title').textContent,
      surface: window.dipOf('composer').getAttribute('surface'),
      sandbox: window.frameOf('composer').getAttribute('sandbox'),
      inline: window.chatPart('[data-id="ask-a"] slicc-dip'),
      code: window.chatPart('[data-id="ask-a"] pre.code'),
      place: window.placed('ask-a'),
      focus: window.focused().includes('slicc-dip > iframe'),
    })),
    {
      field: true,
      shown: 'none',
      key: 'cone-sliccy/ask-a/0',
      label: 'Deploy target',
      title: 'Deploy target',
      surface: 'composer',
      sandbox: 'allow-scripts allow-forms',
      inline: null,
      code: null,
      place: { state: 'live', text: 'Deploy target · In the composer' },
      focus: true,
    }
  );
  assert.deepEqual(
    await page.evaluate(() =>
      window.probe(
        'composer',
        `const staging = document.getElementById('staging');
        const small = staging.querySelector('small').getBoundingClientRect();
        return {
          body: document.body.className,
          width: staging.offsetWidth === document.body.clientWidth - 4,
          align: getComputedStyle(staging).textAlign,
          under: small.top > staging.getBoundingClientRect().top + 12,
        };`
      )
    ),
    { body: 'sprinkle-composer', width: true, align: 'start', under: true }
  );
  await steady(page, 'composer');
  await page.screenshot(new URL('composer-dip.png', page.dir));
  await press(page, 'composer', '#production');
  await page.until(() => window.licks().length === 1);
  assert.deepEqual(await page.evaluate(() => window.licks()), [
    ['deploy', { target: 'production' }],
  ]);
  assert.deepEqual(await page.evaluate(() => window.refs.map(({ ref }) => ref)), [
    { agentId: 'cone-sliccy', messageId: 'ask-a', index: 0 },
  ]);
  await page.until(() => !window.composer('.dip-ask'));
  assert.deepEqual(
    await page.evaluate(() => ({
      field: window.composer('swc-prompt-field').hidden,
      place: window.placed('ask-a'),
    })),
    { field: false, place: { state: 'sent', text: 'Deploy target · Sent' } }
  );
  assert.deepEqual(page.errors, []);
});

test('a composer dip goes with its close button or Escape in it, stays gone after a reload, and Show again brings it back', async (t) => {
  const page = await open(t);
  const text = `Pick one.\n\n${fence('shtml=composer', ask)}`;
  await page.evaluate((text) => window.post('ask-b', [text]), text);
  await loaded(page, 'composer');
  await page.evaluate(() => {
    window.composer('[data-action="dismiss-dip"]').focus();
    return true;
  });
  await page.evaluate(async () => {
    window.model.agent.emit('messages', 'cone-sliccy');
    await window.chatPart().updateComplete;
    await window.composer().updateComplete;
    return true;
  });
  assert.equal(
    await page.evaluate(() => window.composer().shadowRoot.activeElement?.dataset.action),
    'dismiss-dip'
  );
  await page.press('Enter');
  await page.until(() => !window.composer('.dip-ask'));
  await page.until(() => window.focused().includes('textarea'));
  assert.deepEqual(
    await page.evaluate(() => ({
      field: window.composer('swc-prompt-field').hidden,
      place: window.placed('ask-b'),
      button: window.place('ask-b').querySelector('[data-action="restore-dip"]')?.textContent,
      saved: JSON.parse(localStorage.getItem('slicc-ui.dips-away')),
      refs: window.refs.length,
    })),
    {
      field: false,
      place: { state: 'away', text: 'Deploy target · Dismissed Show again' },
      button: 'Show again',
      saved: ['cone-sliccy/ask-b/0'],
      refs: 0,
    }
  );
  await page.screenshot(new URL('composer-dip-dismissed.png', page.dir));
  await page.reload();
  await patch(page);
  const again = page;
  await again.evaluate((text) => window.post('ask-b', [text]), text);
  assert.deepEqual(
    await again.evaluate(() => ({
      ask: !!window.composer('.dip-ask'),
      place: window.placed('ask-b'),
    })),
    { ask: false, place: { state: 'away', text: 'Deploy target · Dismissed Show again' } }
  );
  await again.evaluate(() => {
    window.place('ask-b').querySelector('[data-action="restore-dip"]').click();
    return true;
  });
  await loaded(again, 'composer');
  assert.deepEqual(
    await again.evaluate(() => ({
      place: window.placed('ask-b'),
      saved: JSON.parse(localStorage.getItem('slicc-ui.dips-away')),
    })),
    { place: { state: 'live', text: 'Deploy target · In the composer' }, saved: [] }
  );
  await press(again, 'composer', '#lead');
  await escape(again, () => !window.composer('.dip-ask'));
  assert.deepEqual(
    await again.evaluate(() => ({ place: window.placed('ask-b').state, refs: window.refs.length })),
    { place: 'away', refs: 0 }
  );
  assert.deepEqual(page.errors, []);
});

test("only the latest reply's last composer dip takes over, and anything but a system message after it gives the composer back", async (t) => {
  const page = await open(t);
  await page.evaluate(
    (texts) => window.post('ask-c', texts),
    [
      fence('shtml=composer', '<title>First</title><button>One</button>'),
      fence('shtml=composer', ask),
    ]
  );
  await loaded(page, 'composer');
  assert.deepEqual(
    await page.evaluate(() => ({
      key: window.composer('.dip-ask').dataset.composerDip,
      first: window.placed('ask-c', 0),
      last: window.placed('ask-c', 1).state,
    })),
    {
      key: 'cone-sliccy/ask-c/1',
      first: { state: 'past', text: 'First · Asked in the composer' },
      last: 'live',
    }
  );
  await page.evaluate(() =>
    window.append({
      id: 'note-c',
      role: 'system',
      kind: 'notice',
      title: 'Model',
      text: 'Model changed',
    })
  );
  assert.equal(await page.evaluate(() => !!window.composer('.dip-ask')), true);
  await page.evaluate(() =>
    window.append({ id: 'user-c', role: 'user', text: 'Neither, hold off.' })
  );
  await page.until(() => !window.composer('.dip-ask'));
  assert.deepEqual(
    await page.evaluate(() => ({
      field: window.composer('swc-prompt-field').hidden,
      last: window.placed('ask-c', 1),
    })),
    { field: false, last: { state: 'past', text: 'Deploy target · Asked in the composer' } }
  );
  assert.deepEqual(page.errors, []);
});

test('a streaming reply shows a composer or toolbar fence as its place, takes nothing over, and a stopped one keeps it as code', async (t) => {
  const page = await open(t);
  const texts = [fence('shtml=composer', ask), fence('shtml=toolbar', tools())];
  await page.evaluate((texts) => window.post('ask-d', texts, 'streaming'), texts);
  assert.deepEqual(
    await page.evaluate(() => ({
      ask: !!window.composer('.dip-ask'),
      tools: window.tools(),
      composer: window.placed('ask-d', 0),
      toolbar: window.placed('ask-d', 1),
    })),
    {
      ask: false,
      tools: [],
      composer: {
        state: 'preview',
        text: 'Deploy target · Opens in the composer when the reply is done',
      },
      toolbar: {
        state: 'preview',
        text: 'Harbor tools · Goes in the toolbar when the reply is done',
      },
    }
  );
  await page.evaluate((texts) => window.post('ask-d', texts, 'stopped'), texts);
  assert.deepEqual(
    await page.evaluate(() => ({
      ask: !!window.composer('.dip-ask'),
      tools: window.tools(),
      places: window.chatPart('[data-id="ask-d"]').querySelectorAll('.dip-place').length,
      code: [...window.chatPart('[data-id="ask-d"]').querySelectorAll('pre.code')].map(
        (pre) => pre.dataset.lang
      ),
    })),
    { ask: false, tools: [], places: 0, code: ['shtml=composer', 'shtml=toolbar'] }
  );
  assert.deepEqual(page.errors, []);
});

test('without dip on the sprinkles port, composer and toolbar fences stay code and the composer keeps its field', async (t) => {
  const page = await open(t);
  await page.evaluate(() => {
    window.model.sprinkles.dip = undefined;
    window.model.sprinkles.dipCall = undefined;
    return true;
  });
  await page.evaluate(
    (texts) => window.post('ask-n', texts),
    [fence('shtml=composer', ask), fence('shtml=toolbar', tools())]
  );
  assert.deepEqual(
    await page.evaluate(() => ({
      ask: !!window.composer('.dip-ask'),
      field: window.composer('swc-prompt-field').hidden,
      tools: window.tools(),
      header: !!window.bar('.tools'),
      places: window.chatPart('[data-id="ask-n"]').querySelectorAll('.dip-place, slicc-dip').length,
      code: [...window.chatPart('[data-id="ask-n"]').querySelectorAll('pre.code')].map(
        (pre) => pre.dataset.lang
      ),
    })),
    {
      ask: false,
      field: false,
      tools: [],
      header: false,
      places: 0,
      code: ['shtml=composer', 'shtml=toolbar'],
    }
  );
  assert.deepEqual(page.errors, []);
});

test('a watch-only chat shows composer and toolbar dips inline and view only, and takes nothing over', async (t) => {
  const page = await open(t, { readonly: 'version' });
  await page.evaluate(
    (texts) => window.post('ask-e', texts),
    [fence('shtml=composer', ask), fence('shtml=toolbar', tools())]
  );
  await loaded(page, '[data-id="ask-e"] slicc-dip[data-dip="0"]');
  await loaded(page, '[data-id="ask-e"] slicc-dip[data-dip="1"]');
  assert.deepEqual(
    await page.evaluate(() => {
      const dips = [...window.chatPart('[data-id="ask-e"]').querySelectorAll('slicc-dip')];
      return {
        dips: dips.map((dip) => [
          dip.getAttribute('surface'),
          dip.shadowRoot.querySelector('iframe').inert,
          dip.shadowRoot.querySelector('[data-view-only]')?.textContent,
        ]),
        places: window.chatPart('[data-id="ask-e"]').querySelectorAll('.dip-place').length,
        composer: !!window.chatPart('slicc-composer'),
        tools: window.tools(),
      };
    }),
    {
      dips: [
        ['composer', true, 'View only on this device'],
        ['toolbar', true, 'View only on this device'],
      ],
      places: 0,
      composer: false,
      tools: [],
    }
  );
  assert.equal(
    await page.evaluate(() =>
      window.probe('[data-id="ask-e"] slicc-dip[data-dip="1"]', 'return document.body.className')
    ),
    'sprinkle-menu'
  );
  assert.deepEqual(page.errors, []);
});

test('a guest seat sees a composer dip in the transcript, view only, and keeps its own composer', async (t) => {
  const page = await chrome.page(t);
  await page.goto(`/guest/?${new URLSearchParams({ delay: '5' })}`);
  await page.until(() => window.ready === true);
  await page.until(() => !!window.chat.shadowRoot.querySelector('.log'));
  await page.evaluate(
    (text) => {
      const cone = window.model.seat.agentId;
      const messages = window.port.messages.bind(window.port);
      const reply = {
        id: 'ask-g',
        role: 'assistant',
        status: 'done',
        parts: [{ type: 'text', text }],
        createdAt: Date.now(),
      };
      window.port.messages = (id) => (id === cone ? [...messages(id), reply] : messages(id));
      window.port.emit('messages', cone);
      return true;
    },
    fence('shtml=composer', ask)
  );
  await page.until(
    () =>
      !!window.chat.shadowRoot
        .querySelector('[data-id="ask-g"] slicc-dip')
        ?.shadowRoot.querySelector('iframe')
  );
  assert.deepEqual(
    await page.evaluate(() => {
      const dip = window.chat.shadowRoot.querySelector('[data-id="ask-g"] slicc-dip');
      const composer = window.chat.shadowRoot.querySelector('slicc-composer');
      return {
        surface: dip.getAttribute('surface'),
        inert: dip.shadowRoot.querySelector('iframe').inert,
        ask: !!composer.shadowRoot.querySelector('.dip-ask'),
        field: !!composer.shadowRoot.querySelector('swc-prompt-field:not([hidden])'),
      };
    }),
    { surface: 'composer', inert: true, ask: false, field: true }
  );
  assert.deepEqual(await page.evaluate(() => window.model.refused), []);
  assert.deepEqual(page.errors, []);
});

test('an shtml=toolbar block puts a button in the top bar after the cone picker, whose dropdown licks the cone and closes, and Remove takes it away until Add back', async (t) => {
  const page = await open(t);
  await page.evaluate(
    (text) => window.post('tool-a', [text]),
    `I added the harbor shortcuts.\n\n${fence('shtml=toolbar', tools())}`
  );
  await page.until(() => window.tools().length === 1);
  assert.deepEqual(
    await page.evaluate(() => ({
      tools: window.tools(),
      group: window.bar('.tools').getAttribute('aria-label'),
      after: window.$('slicc-app', 'header slicc-dip-toolbar').previousElementSibling.localName,
      chat: !!window.chatPart('header .tools, header [data-action="toolbar-dip"]'),
      place: window.placed('tool-a'),
      inline: window.chatPart('[data-id="tool-a"] slicc-dip'),
    })),
    {
      tools: [['cone-sliccy/tool-a/0', 'Harbor tools', 'anchor']],
      group: 'Tools from sliccy',
      after: 'sp-picker',
      chat: false,
      place: { state: 'live', text: 'Harbor tools · In the toolbar Open' },
      inline: null,
    }
  );
  await tap(page, 'window.bar(\'[data-action="toolbar-dip"]\')');
  await loaded(page, 'tool');
  assert.deepEqual(
    await page.evaluate(() => ({
      open: window.popover().open,
      label: window.popover().getAttribute('accessible-label'),
      surface: window.dipOf('tool').getAttribute('surface'),
      remove: window.bar('.tool-menu [data-action="remove-toolbar-dip"]').textContent.trim(),
    })),
    { open: true, label: 'Harbor tools', surface: 'toolbar', remove: 'Remove from toolbar' }
  );
  assert.deepEqual(
    await page.evaluate(() =>
      window.probe(
        'tool',
        `const item = getComputedStyle(document.getElementById('refresh'));
        return {
          body: document.body.className,
          border: item.borderTopWidth,
          align: item.textAlign,
          icon: !!document.querySelector('#refresh svg.lucide'),
        };`
      )
    ),
    { body: 'sprinkle-menu', border: '0px', align: 'start', icon: true }
  );
  await steady(page, 'tool');
  await page.screenshot(new URL('toolbar-dip.png', page.dir));
  await press(page, 'tool', '#tides');
  await page.until(() => window.licks().length === 1);
  await page.until(() => !window.popover().open && !window.bar('.tool-menu'));
  assert.deepEqual(await page.evaluate(() => window.licks()), [['tides', { port: 'Porto' }]]);
  assert.deepEqual(await page.evaluate(() => window.tools().length), 1);
  await page.evaluate(() => {
    window.place('tool-a').querySelector('[data-action="open-toolbar-dip"]').click();
    return true;
  });
  await loaded(page, 'tool');
  await press(page, 'tool', '#head');
  await escape(page, () => !window.popover().open && !window.bar('.tool-menu'));
  assert.equal(await page.evaluate(() => window.licks().length), 1);
  await tap(page, 'window.bar(\'[data-action="toolbar-dip"]\')');
  await loaded(page, 'tool');
  await page.evaluate(() => {
    window.bar('.tool-menu [data-action="remove-toolbar-dip"]').click();
    return true;
  });
  await page.until(() => window.tools().length === 0);
  assert.deepEqual(
    await page.evaluate(() => ({
      place: window.placed('tool-a'),
      saved: JSON.parse(localStorage.getItem('slicc-ui.dips-away')),
      header: !!window.bar('.tools'),
    })),
    {
      place: { state: 'away', text: 'Harbor tools · Removed from the toolbar Add back' },
      saved: ['cone-sliccy/tool-a/0'],
      header: false,
    }
  );
  await page.evaluate(() => {
    window.place('tool-a').querySelector('[data-action="restore-dip"]').click();
    return true;
  });
  await page.until(() => window.tools().length === 1);
  assert.equal(await page.evaluate(() => window.licks().length), 1);
  assert.deepEqual(page.errors, []);
});

test('the toolbar keeps the newest dip of each title, at most four, in the order they first came', async (t) => {
  const page = await open(t);
  for (const [id, title, icon] of [
    ['tool-1', 'Alpha', 'anchor'],
    ['tool-2', 'Beta', 'ship'],
    ['tool-3', 'Alpha', 'waves'],
    ['tool-4', 'Gamma', 'sun'],
    ['tool-5', 'Delta', 'wind'],
    ['tool-6', 'Epsilon', 'not a name'],
  ])
    await page.evaluate(
      (id, text) => window.post(id, [text]),
      id,
      fence('shtml=toolbar', tools(title, icon))
    );
  await page.until(() => window.tools().length === 4);
  assert.deepEqual(
    await page.evaluate(() => ({
      tools: window.tools(),
      states: ['tool-1', 'tool-2', 'tool-3', 'tool-6'].map((id) => window.placed(id).state),
    })),
    {
      tools: [
        ['cone-sliccy/tool-3/0', 'Alpha', 'waves'],
        ['cone-sliccy/tool-4/0', 'Gamma', 'sun'],
        ['cone-sliccy/tool-5/0', 'Delta', 'wind'],
        ['cone-sliccy/tool-6/0', 'Epsilon', 'sparkles'],
      ],
      states: ['past', 'past', 'live', 'live'],
    }
  );
  assert.equal(
    await page.evaluate(() => window.placed('tool-2').text),
    'Beta · No longer in the toolbar'
  );
  assert.deepEqual(page.errors, []);
});

async function resize(page, width) {
  await page.send('Emulation.setDeviceMetricsOverride', {
    width,
    height: 860,
    deviceScaleFactor: 1,
    mobile: false,
  });
  await page.until(
    (width) =>
      innerWidth === width &&
      window.$('slicc-app', 'header').getBoundingClientRect().width === width &&
      window.app.getAttribute('screen') ===
        (width < 640 ? 'phone' : width < 1200 ? 'tablet' : 'desktop'),
    width
  );
  await page.evaluate(async () => {
    await window.app.updateComplete;
    await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    return true;
  });
}

const fits = () => {
  const header = window.$('slicc-app', 'header');
  const theme = header.querySelector('#theme').getBoundingClientRect();
  const label = header.querySelector('.view-label');
  return {
    fits: header.scrollWidth <= header.clientWidth && theme.right <= header.clientWidth,
    view: getComputedStyle(label).display !== 'none' && label.getBoundingClientRect().width > 0,
  };
};

test("the top bar shows the picked cone's toolbar dips, swaps them with the cone, and Open on another cone's dip picks that cone", async (t) => {
  const page = await open(t);
  await page.evaluate(
    (sliccy, harbor) =>
      window
        .post('tool-s', [sliccy])
        .then(() => window.post('tool-h', [harbor], 'done', 'cone-harbor')),
    fence('shtml=toolbar', tools()),
    fence('shtml=toolbar', tools('Forecast desk', 'cloud-sun'))
  );
  await page.until(() => window.tools().length === 1);
  assert.deepEqual(await page.evaluate(() => window.tools()), [
    ['cone-sliccy/tool-s/0', 'Harbor tools', 'anchor'],
  ]);
  await page.evaluate(() => {
    window.model.agent.select('cone-harbor');
    return true;
  });
  await page.until(() => window.tools()[0]?.[0] === 'cone-harbor/tool-h/0');
  assert.deepEqual(
    await page.evaluate(() => ({
      tools: window.tools(),
      group: window.bar('.tools').getAttribute('aria-label'),
    })),
    {
      tools: [['cone-harbor/tool-h/0', 'Forecast desk', 'cloud-sun']],
      group: 'Tools from harbor',
    }
  );
  await page.evaluate(() => {
    window.$('slicc-app', 'slicc-dock').dispatchEvent(
      new CustomEvent('open-toolbar-dip', {
        detail: { key: 'cone-sliccy/tool-s/0', agentId: 'cone-sliccy' },
        bubbles: true,
        composed: true,
      })
    );
    return true;
  });
  await loaded(page, 'tool');
  assert.deepEqual(
    await page.evaluate(() => ({
      active: window.model.agent.active(),
      open: window.popover().open,
      menu: window.bar('.tool-menu').dataset.toolMenu,
    })),
    { active: 'cone-sliccy', open: true, menu: 'cone-sliccy/tool-s/0' }
  );
  await press(page, 'tool', '#head');
  await escape(page, () => !window.bar('.tool-menu'));
  await page.evaluate(() => {
    window.model.agent.select('scoop-wren');
    return true;
  });
  await page.evaluate(
    (text) => window.post('tool-w', [text], 'done', 'scoop-wren'),
    fence('shtml=toolbar', tools('Wren tools', 'bird'))
  );
  await page.until(() => !!window.deep('[data-id="tool-w"] slicc-dip'));
  assert.deepEqual(
    await page.evaluate(() => {
      const dip = window.deep('[data-id="tool-w"] slicc-dip');
      return {
        tools: window.tools().map(([key]) => key),
        surface: dip?.getAttribute('surface'),
        readonly: dip?.hasAttribute('readonly'),
        place: !!window.deep('[data-id="tool-w"] .dip-place'),
      };
    }),
    { tools: ['cone-sliccy/tool-s/0'], surface: 'toolbar', readonly: false, place: false }
  );
  assert.deepEqual(page.errors, []);
});

test('on a tablet or phone, two or more toolbar dips share one Tools button that stacks them, and the top bar still fits', async (t) => {
  const page = await open(t);
  for (const [id, title, icon] of [
    ['tool-p1', 'Harbor tools', 'anchor'],
    ['tool-p2', 'Tides', 'waves'],
  ])
    await page.evaluate(
      (id, text) => window.post(id, [text]),
      id,
      fence('shtml=toolbar', tools(title, icon))
    );
  await resize(page, 1280);
  assert.deepEqual(
    await page.evaluate(
      (fits) => ({ tools: window.tools().length, ...new Function(`return (${fits})()`)() }),
      fits.toString()
    ),
    { tools: 2, fits: true, view: true }
  );
  await resize(page, 640);
  assert.deepEqual(
    await page.evaluate(
      (fits) => ({ tools: window.tools(), ...new Function(`return (${fits})()`)() }),
      fits.toString()
    ),
    { tools: [['toolbar-dips', 'Tools from sliccy, 2', 'sparkles']], fits: true, view: false }
  );
  await resize(page, 420);
  assert.deepEqual(
    await page.evaluate(
      (fits) => ({ tools: window.tools(), ...new Function(`return (${fits})()`)() }),
      fits.toString()
    ),
    { tools: [['toolbar-dips', 'Tools from sliccy, 2', 'sparkles']], fits: true, view: false }
  );
  await tap(page, 'window.bar(\'[data-action="toolbar-dips"]\')');
  await loaded(page, 'section:cone-sliccy/tool-p2/0');
  assert.deepEqual(
    await page.evaluate(() => ({
      sections: [...window.bar('.tool-stack').querySelectorAll('.tool-section')].map((section) => [
        section.dataset.toolMenu,
        section.querySelector('.tool-title span').textContent,
        section
          .querySelector('[data-action="remove-toolbar-dip"]')
          .getAttribute('accessible-label'),
      ]),
      inside: (() => {
        const rect = window.bar('.tool-stack').getBoundingClientRect();
        return rect.left >= 0 && rect.right <= innerWidth;
      })(),
    })),
    {
      sections: [
        ['cone-sliccy/tool-p1/0', 'Harbor tools', 'Remove Harbor tools from the toolbar'],
        ['cone-sliccy/tool-p2/0', 'Tides', 'Remove Tides from the toolbar'],
      ],
      inside: true,
    }
  );
  await steady(page, 'section:cone-sliccy/tool-p2/0');
  await page.evaluate(() => new Promise((resolve) => setTimeout(() => resolve(true), 300)));
  await page.screenshot(new URL('toolbar-dips-phone.png', page.dir));
  await press(page, 'section:cone-sliccy/tool-p2/0', '#tides');
  await page.until(() => window.licks().length === 1);
  await page.until(() => !window.bar('.tool-stack'));
  assert.deepEqual(
    await page.evaluate(() => [window.licks(), window.refs.map(({ ref }) => ref.messageId)]),
    [[['tides', { port: 'Porto' }]], ['tool-p2']]
  );
  await page.evaluate(() => {
    window.place('tool-p1').querySelector('[data-action="open-toolbar-dip"]').click();
    return true;
  });
  await loaded(page, 'section:cone-sliccy/tool-p1/0');
  await page.evaluate(() => {
    window
      .bar('[data-tool-menu="cone-sliccy/tool-p2/0"] [data-action="remove-toolbar-dip"]')
      .click();
    return true;
  });
  await page.until(
    () => window.tools().length === 1 && window.tools()[0][0] === 'cone-sliccy/tool-p1/0'
  );
  assert.deepEqual(
    await page.evaluate((fits) => new Function(`return (${fits})()`)(), fits.toString()),
    { fits: true, view: false }
  );
  assert.deepEqual(page.errors, []);
});

test('an open toolbar dropdown closes when a newer block with its title replaces it or the cone changes, and is never left empty', async (t) => {
  const page = await open(t);
  await page.evaluate(
    (first, other, desk, board) =>
      window
        .post('tool-r1', [first])
        .then(() => window.post('tool-r3', [other]))
        .then(() => window.post('tool-rh', [desk], 'done', 'cone-harbor'))
        .then(() => window.post('tool-rb', [board], 'done', 'cone-harbor')),
    fence('shtml=toolbar', tools()),
    fence('shtml=toolbar', tools('Tides', 'waves')),
    fence('shtml=toolbar', tools('Forecast desk', 'cloud-sun')),
    fence('shtml=toolbar', tools('Harbor board', 'ship'))
  );
  await page.until(() => window.tools().length === 2);
  await tap(page, 'window.bar(\'[data-toolbar-dip="cone-sliccy/tool-r1/0"]\')');
  await loaded(page, 'tool');
  assert.deepEqual(await page.evaluate(() => window.opened()), ['cone-sliccy/tool-r1/0']);
  await page.evaluate(
    (text) => window.post('tool-r2', [text]),
    fence('shtml=toolbar', tools('Harbor tools', 'anchor'))
  );
  await page.until(() => window.tools()[0]?.[0] === 'cone-sliccy/tool-r2/0');
  await page.until(() => window.opened().length === 0);
  assert.deepEqual(
    await page.evaluate(() => ({
      tools: window.tools().map(([key]) => key),
      menu: !!window.bar('.tool-menu'),
      old: window.placed('tool-r1').state,
    })),
    { tools: ['cone-sliccy/tool-r2/0', 'cone-sliccy/tool-r3/0'], menu: false, old: 'past' }
  );
  await tap(page, 'window.bar(\'[data-toolbar-dip="cone-sliccy/tool-r2/0"]\')');
  await loaded(page, 'tool');
  assert.equal(
    await page.evaluate(() => window.bar('.tool-menu').dataset.toolMenu),
    'cone-sliccy/tool-r2/0'
  );
  await page.evaluate(() => {
    window.model.agent.select('cone-harbor');
    return true;
  });
  await page.until(() => window.tools()[0]?.[0] === 'cone-harbor/tool-rh/0');
  await page.until(() => window.opened().length === 0);
  assert.equal(await page.evaluate(() => !!window.bar('.tool-menu')), false);
  await resize(page, 420);
  await page.evaluate(() => {
    window.model.agent.select('cone-sliccy');
    return true;
  });
  await page.until(() => window.tools()[0]?.[1] === 'Tools from sliccy, 2');
  await tap(page, 'window.bar(\'[data-action="toolbar-dips"]\')');
  await loaded(page, 'section:cone-sliccy/tool-r2/0');
  assert.deepEqual(await page.evaluate(() => window.opened()), ['all']);
  await page.evaluate(() => {
    window.model.agent.select('cone-harbor');
    return true;
  });
  await page.until(() => window.tools()[0]?.[1] === 'Tools from harbor, 2');
  await page.until(() => window.opened().length === 0);
  assert.equal(await page.evaluate(() => !!window.bar('.tool-stack')), false);
  await tap(page, 'window.bar(\'[data-action="toolbar-dips"]\')');
  await loaded(page, 'section:cone-harbor/tool-rh/0');
  assert.deepEqual(
    await page.evaluate(() =>
      [...window.bar('.tool-stack').querySelectorAll('.tool-section')].map(
        (section) => section.dataset.toolMenu
      )
    ),
    ['cone-harbor/tool-rh/0', 'cone-harbor/tool-rb/0']
  );
  assert.deepEqual(page.errors, []);
});

test('the dummy asks where to deploy in the composer, asks again before production and deploys on the next click', async (t) => {
  const page = await open(t);
  await page.evaluate(() => {
    window.model.agent.send('cone-sliccy', 'Deploy the forecast');
    return true;
  });
  await page.until(
    () =>
      window.model.agent.messages('cone-sliccy').at(-1)?.status === 'done' &&
      !!window.frameOf('composer')
  );
  await page.until(() => window.frameOf('composer').getBoundingClientRect().height > 150);
  assert.equal(
    await page.evaluate(() => window.composer('.dip-title').textContent),
    'Deploy target'
  );
  await steady(page, 'composer');
  const at = await page.evaluate(() => {
    const rect = window.frameOf('composer').getBoundingClientRect();
    return { x: rect.x + rect.width / 2, y: rect.bottom - 30 };
  });
  await reachPastPage(page, at);
  await click(page, at);
  await page.until(() => window.composer('.dip-title')?.textContent === 'Deploy to production?');
  await page.until(() => window.frameOf('composer')?.getBoundingClientRect().height > 80);
  await steady(page, 'composer');
  await page.screenshot(new URL('composer-dip-guided.png', page.dir));
  const ship = await page.evaluate(() => {
    const rect = window.frameOf('composer').getBoundingClientRect();
    return { x: rect.x + 90, y: rect.bottom - 26 };
  });
  await reachPastPage(page, ship);
  await click(page, ship);
  await page.until(() =>
    window.model.agent
      .messages('cone-sliccy')
      .some(
        (message) =>
          message.role === 'assistant' &&
          message.parts.some((part) => part.type === 'text' && part.text.includes('**production**'))
      )
  );
  assert.deepEqual(
    await page.evaluate(() =>
      window.refs.map(({ ref, payload }) => [ref.index, payload.action, payload.data])
    ),
    [
      [0, 'deploy', { target: 'production' }],
      [0, 'ship', { smoke: true }],
    ]
  );
  assert.equal(await page.evaluate(() => !!window.composer('.dip-ask')), false);
  assert.deepEqual(page.errors, []);
});
