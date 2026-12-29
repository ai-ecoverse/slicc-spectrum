import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import corpus from '@ai-ecoverse/slicc-spectrum/dip-fences.json' with { type: 'json' };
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

const picker = `<title>Tide picker</title>
<div class="sprinkle-action-card">
  <div class="sprinkle-action-card__header">Tide picker</div>
  <div class="sprinkle-action-card__body">Which tide should the harbor board show?</div>
  <div class="sprinkle-action-card__actions">
    <button id="high" class="sprinkle-btn sprinkle-btn--primary" onclick="slicc.lick({ action: 'tide', data: { tide: 'high' }, target: 'cone-other' })">High</button>
    <button id="low" class="sprinkle-btn" data-action="tide" data-action-data='{"tide":"low"}'>Low</button>
  </div>
</div>
${probe}`;

const fence = (source) => `\`\`\`shtml\n${source}\n\`\`\``;

async function open(t, params = {}) {
  const page = await chrome.page(t);
  await page.goto(`/ui/?${new URLSearchParams({ delay: '5', color: 'light', ...params })}`);
  await page.until(() => window.ready === true);
  await page.until(() => window.$('slicc-app', 'slicc-dock')?.api.panels.length > 0);
  await page.until(() => !!window.chatPart());
  await page.evaluate(() => {
    const agent = window.model.agent;
    const sprinkles = window.model.sprinkles;
    const messages = agent.messages.bind(agent);
    const dip = sprinkles.dip.bind(sprinkles);
    window.posted = [];
    window.refs = [];
    sprinkles.dip = (ref, payload) => {
      window.refs.push({ ref, payload });
      dip(ref, payload);
    };
    agent.messages = (id) =>
      id === 'cone-sliccy' ? [...messages(id), ...window.posted] : messages(id);
    window.post = async (id, texts, status = 'done') => {
      const message = {
        id,
        role: 'assistant',
        status,
        parts: texts.map((text) => ({ type: 'text', text })),
        createdAt: Date.now(),
        model: 'dummy',
      };
      window.posted = [...window.posted.filter((item) => item.id !== id), message];
      agent.emit('messages', 'cone-sliccy');
      await window.chatPart().updateComplete;
      return true;
    };
    window.drop = async (id) => {
      window.posted = window.posted.filter((item) => item.id !== id);
      agent.emit('messages', 'cone-sliccy');
      await window.chatPart().updateComplete;
      return true;
    };
    window.dip = (id, index = 0) =>
      window.chatPart(`[data-id="${id}"] slicc-dip[data-dip="${index}"]`);
    window.frame = (id, index = 0) => window.dip(id, index)?.shadowRoot.querySelector('iframe');
    window.probe = (id, index, code) =>
      new Promise((resolve) => {
        const frame = window.frame(id, index);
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
        .map((message) => [message.channel, message.text, JSON.parse(message.body)]);
    return true;
  });
  return page;
}

async function loaded(page, id, index = 0) {
  await page.until(
    async (id, index) => {
      if (!window.frame(id, index)?.contentWindow) return false;
      const answer = await Promise.race([
        window.probe(id, index, "return 'ready'"),
        new Promise((resolve) => setTimeout(resolve, 250)),
      ]);
      return answer === 'ready';
    },
    id,
    index
  );
}

async function press(page, id, index, selector) {
  await page.evaluate(
    (id, index) => {
      window.frame(id, index).scrollIntoView({ block: 'center' });
      return true;
    },
    id,
    index
  );
  await page.until(
    (id, index) => {
      const rect = window.frame(id, index).getBoundingClientRect();
      const now = [rect.x, rect.y, rect.width, rect.height].join();
      window.steady = window.rect === now ? (window.steady ?? 0) + 1 : 0;
      window.rect = now;
      return window.steady >= 4;
    },
    id,
    index
  );
  const spot = await page.evaluate(
    async (id, index, selector) => {
      const inner = await window.probe(
        id,
        index,
        `const target = document.querySelector(${JSON.stringify(selector)});
        window.reached = false;
        target.addEventListener('mousemove', () => {
          window.reached = true;
        });
        const rect = target.getBoundingClientRect();
        return { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 };`
      );
      const rect = window.frame(id, index).getBoundingClientRect();
      return { x: rect.x + inner.x, y: rect.y + inner.y };
    },
    id,
    index,
    selector
  );
  await reach(page, spot, () =>
    page.evaluate((id, index) => window.probe(id, index, 'return window.reached'), id, index)
  );
  await click(page, spot);
}

test('an shtml block in a reply is a sandboxed inline card that fits its content and licks the cone', async (t) => {
  const page = await open(t);
  await page.evaluate(
    (texts) => window.post('dip-a', texts),
    [`Pick one:\n\n${fence(picker)}`, `Or this one:\n\n${fence(picker)}`]
  );
  await loaded(page, 'dip-a', 0);
  await loaded(page, 'dip-a', 1);
  assert.deepEqual(
    await page.evaluate(() => {
      const frame = window.frame('dip-a', 1);
      return {
        code: !!window.chatPart('[data-id="dip-a"] pre.code[data-lang="shtml"]'),
        dips: window.chatPart('[data-id="dip-a"]').querySelectorAll('slicc-dip').length,
        sandbox: frame.getAttribute('sandbox'),
        title: frame.title,
        inert: frame.inert,
        caption: !!window.dip('dip-a', 1).shadowRoot.querySelector('[data-view-only]'),
      };
    }),
    {
      code: false,
      dips: 2,
      sandbox: 'allow-scripts allow-forms',
      title: 'Tide picker',
      inert: false,
      caption: false,
    }
  );
  assert.deepEqual(
    await page.evaluate(() =>
      window.probe(
        'dip-a',
        1,
        `let page;
        try {
          page = parent.document.title;
        } catch (error) {
          page = error.name;
        }
        return {
          origin: origin,
          page,
          mode: document.compatMode,
          inline: document.body.classList.contains('sprinkle-inline'),
          accent: getComputedStyle(document.documentElement).getPropertyValue('--s2-accent') !== '',
          state: typeof slicc.getState,
        };`
      )
    ),
    {
      origin: 'null',
      page: 'SecurityError',
      mode: 'CSS1Compat',
      inline: true,
      accent: true,
      state: 'function',
    }
  );
  await page.until(async () => {
    const inner = await window.probe(
      'dip-a',
      1,
      'return Math.ceil(document.body.getBoundingClientRect().height)'
    );
    return Math.abs(window.frame('dip-a', 1).getBoundingClientRect().height - inner) <= 1;
  });
  await press(page, 'dip-a', 1, '#high');
  await page.until(() => window.licks().length === 1);
  await press(page, 'dip-a', 0, '#low');
  await page.until(() => window.licks().length === 2);
  assert.deepEqual(await page.evaluate(() => window.licks()), [
    ['sprinkle', 'tide', { tide: 'high' }],
    ['sprinkle', 'tide', { tide: 'low' }],
  ]);
  assert.deepEqual(await page.evaluate(() => window.refs), [
    {
      ref: { agentId: 'cone-sliccy', messageId: 'dip-a', index: 1 },
      payload: { action: 'tide', data: { tide: 'high' } },
    },
    {
      ref: { agentId: 'cone-sliccy', messageId: 'dip-a', index: 0 },
      payload: { action: 'tide', data: { tide: 'low' } },
    },
  ]);
  assert.deepEqual(page.errors, []);
});

test('a dip keeps its state when the transcript renders again, and has no files or cgi-bin', async (t) => {
  const page = await open(t);
  await page.evaluate((text) => window.post('dip-b', [text]), fence(picker));
  await loaded(page, 'dip-b');
  assert.deepEqual(
    await page.evaluate(() =>
      window.probe(
        'dip-b',
        0,
        `const before = slicc.getState();
        await slicc.setState({ tide: 'low', at: 3 });
        const read = await slicc.readFile('/home/notes.md').then(() => 'read', (error) => error.message);
        const cgi = await fetch('cgi-bin/items');
        return { before, read, cgi: [cgi.status, (await cgi.text()).trim()] };`
      )
    ),
    {
      before: null,
      read: "A dip can't read files.",
      cgi: [404, 'A dip has no cgi-bin/.'],
    }
  );
  await page.evaluate(() => window.drop('dip-b'));
  assert.equal(await page.evaluate(() => !!window.dip('dip-b')), false);
  await page.evaluate((text) => window.post('dip-b', [text]), fence(picker));
  await loaded(page, 'dip-b');
  assert.deepEqual(await page.evaluate(() => window.probe('dip-b', 0, 'return slicc.getState()')), {
    tide: 'low',
    at: 3,
  });
  assert.deepEqual(page.errors, []);
});

test('a streaming reply shows an open shtml fence as code, a closed one as an inert preview', async (t) => {
  const page = await open(t);
  const open_ = '```shtml\n<button id="go" onclick="slicc.lick(\'go\')">Go</button>';
  await page.evaluate((text) => window.post('dip-c', [text], 'streaming'), `Here:\n\n${open_}`);
  assert.deepEqual(
    await page.evaluate(() => ({
      code: !!window.chatPart('[data-id="dip-c"] pre.code[data-lang="shtml"]'),
      dip: !!window.dip('dip-c'),
    })),
    { code: true, dip: false }
  );
  await page.evaluate(
    (text) => window.post('dip-c', [text], 'streaming'),
    `Here:\n\n${open_}\n${probe}\n\`\`\`\n\nMore`
  );
  await loaded(page, 'dip-c');
  assert.deepEqual(
    await page.evaluate(async () => ({
      code: !!window.chatPart('[data-id="dip-c"] pre.code[data-lang="shtml"]'),
      inert: window.frame('dip-c').inert,
      preview: window.dip('dip-c').preview,
      state: await window.probe('dip-c', 0, 'return typeof slicc.getState'),
    })),
    { code: false, inert: true, preview: true, state: 'undefined' }
  );
  await page.evaluate(() => window.probe('dip-c', 0, "document.getElementById('go').click()"));
  await page.evaluate(
    (text) => window.post('dip-c', [text], 'done'),
    `Here:\n\n${open_}\n${probe}\n\`\`\`\n\nMore`
  );
  await loaded(page, 'dip-c');
  assert.equal(await page.evaluate(() => window.frame('dip-c').inert), false);
  assert.equal(
    await page.evaluate(() => window.probe('dip-c', 0, 'return typeof slicc.getState')),
    'function'
  );
  await press(page, 'dip-c', 0, '#go');
  await page.until(() => window.licks().length === 1);
  assert.deepEqual(await page.evaluate(() => window.licks()), [['sprinkle', 'go', null]]);
  assert.deepEqual(page.errors, []);
});

test('an shtml block stays code when the sprinkles port has no dip', async (t) => {
  const page = await open(t);
  await page.evaluate(() => {
    window.model.sprinkles.dip = undefined;
    return true;
  });
  await page.evaluate((text) => window.post('dip-d', [text]), fence(picker));
  assert.deepEqual(
    await page.evaluate(() => ({
      code: window
        .chatPart('[data-id="dip-d"] pre.code[data-lang="shtml"]')
        ?.textContent.includes('Tide picker'),
      dip: !!window.dip('dip-d'),
    })),
    { code: true, dip: false }
  );
  assert.deepEqual(page.errors, []);
});

test('a watch-only chat shows a dip inert and drops its licks and saves', async (t) => {
  const page = await open(t, { readonly: 'version' });
  await page.evaluate((text) => window.post('dip-e', [text]), fence(picker));
  await loaded(page, 'dip-e');
  assert.deepEqual(
    await page.evaluate(() => ({
      inert: window.frame('dip-e').inert,
      caption: window.dip('dip-e').shadowRoot.querySelector('[data-view-only]')?.textContent,
    })),
    { inert: true, caption: 'View only on this device' }
  );
  assert.equal(
    await page.evaluate(() =>
      window.probe(
        'dip-e',
        0,
        `document.getElementById('high').click();
        return slicc.setState({ tide: 'high' }).then(() => 'saved', (error) => error.message);`
      )
    ),
    'read-only'
  );
  await page.evaluate(() => window.probe('dip-e', 0, 'return 1'));
  assert.deepEqual(await page.evaluate(() => window.refs), []);
  assert.deepEqual(page.errors, []);
});

test('the dummy agent answers "dip" with a card whose button licks the cone on a real click', async (t) => {
  const page = await open(t);
  await page.evaluate(() => {
    window.model.agent.send('cone-sliccy', 'Show me a dip');
    return true;
  });
  await page.until(
    () =>
      window.model.agent.messages('cone-sliccy').at(-1)?.status === 'done' &&
      !!window.chatPart('slicc-dip:not([preview])')?.shadowRoot.querySelector('iframe')
  );
  await page.until(() => {
    const frame = window.chatPart('slicc-dip').shadowRoot.querySelector('iframe');
    return frame.getBoundingClientRect().height > 60 && frame.style.height !== '120px';
  });
  await page.evaluate(() => {
    window.chatPart('slicc-dip').scrollIntoView({ block: 'center' });
    return true;
  });
  await page.until(() => {
    const rect = window
      .chatPart('slicc-dip')
      .shadowRoot.querySelector('iframe')
      .getBoundingClientRect();
    const now = [rect.x, rect.y, rect.width, rect.height].join();
    window.steady = window.rect === now ? (window.steady ?? 0) + 1 : 0;
    window.rect = now;
    return window.steady >= 4;
  });
  const spot = await page.evaluate(() => {
    const frame = window.chatPart('slicc-dip').shadowRoot.querySelector('iframe');
    const rect = frame.getBoundingClientRect();
    return { x: rect.right - 50, y: rect.bottom - 31, title: frame.title };
  });
  assert.equal(spot.title, 'Dip');
  await reachPastPage(page, spot);
  await click(page, spot);
  await page.until(() => window.licks().length === 1);
  assert.deepEqual(await page.evaluate(() => window.licks()), [
    ['sprinkle', 'ttl', { minutes: 30 }],
  ]);
  assert.deepEqual(page.errors, []);
});

test('a guest seat sees a dip view only, and its clicks and saves go nowhere', async (t) => {
  const page = await chrome.page(t);
  await page.goto(`/guest/?${new URLSearchParams({ delay: '5' })}`);
  await page.until(() => window.ready === true);
  await page.until(() => !!window.chat.shadowRoot.querySelector('.log'));
  await page.evaluate((text) => {
    const cone = window.model.seat.agentId;
    const messages = window.port.messages.bind(window.port);
    const reply = {
      id: 'dip-g',
      role: 'assistant',
      status: 'done',
      parts: [{ type: 'text', text }],
      createdAt: Date.now(),
    };
    window.port.messages = (id) => (id === cone ? [...messages(id), reply] : messages(id));
    window.port.emit('messages', cone);
    window.dip = () => window.chat.shadowRoot.querySelector('[data-id="dip-g"] slicc-dip');
    window.frame = () => window.dip()?.shadowRoot.querySelector('iframe');
    return true;
  }, fence(picker));
  await page.until(() => !!window.frame()?.contentWindow);
  assert.deepEqual(
    await page.evaluate(() => ({
      inert: window.frame().inert,
      caption: window.dip().shadowRoot.querySelector('[data-view-only]')?.textContent,
      readonly: window.dip().hasAttribute('readonly'),
    })),
    { inert: true, caption: 'View only on this device', readonly: true }
  );
  await page.until(() => {
    const frame = window.frame();
    if (!window.guest) {
      window.guest = [];
      addEventListener('message', (event) => {
        if (event.source === window.frame().contentWindow && event.data?.key === 'guest')
          window.guest.push(event.data.value ?? event.data.error);
      });
    }
    frame.contentWindow.postMessage(
      {
        type: 'dip-probe',
        key: 'guest',
        code: "document.getElementById('high').click(); return typeof slicc.setState;",
      },
      '*'
    );
    return window.guest.length > 0;
  });
  assert.equal(await page.evaluate(() => window.guest[0]), 'undefined');
  assert.deepEqual(await page.evaluate(() => window.model.refused), []);
  assert.deepEqual(page.errors, []);
});

test('a stopped or failed reply keeps its shtml as code, and so does a fence that never closed', async (t) => {
  const page = await open(t);
  const card = `<button id="go" onclick="slicc.lick('go')">Go</button>`;
  await page.evaluate((text) => window.post('dip-s', [text], 'stopped'), `Here:\n\n${fence(card)}`);
  await page.evaluate((text) => window.post('dip-e', [text], 'error'), `Here:\n\n${fence(card)}`);
  await page.evaluate(
    (text) => window.post('dip-u', [text], 'done'),
    `Here:\n\n${fence(card)}\n\nAnd:\n\n\`\`\`shtml\n${card}`
  );
  assert.deepEqual(
    await page.evaluate(() =>
      ['dip-s', 'dip-e', 'dip-u'].map((id) => ({
        id,
        first: !!window.dip(id, 0),
        second: !!window.dip(id, 1),
        code: window.chatPart(`[data-id="${id}"] pre.code[data-lang="shtml"]`)?.textContent ?? null,
      }))
    ),
    [
      {
        id: 'dip-s',
        first: false,
        second: false,
        code: `<button id="go" onclick="slicc.lick('go')">Go</button>`,
      },
      {
        id: 'dip-e',
        first: false,
        second: false,
        code: `<button id="go" onclick="slicc.lick('go')">Go</button>`,
      },
      {
        id: 'dip-u',
        first: true,
        second: false,
        code: `<button id="go" onclick="slicc.lick('go')">Go</button>`,
      },
    ]
  );
  assert.deepEqual(page.errors, []);
});

test('a dip cannot grow past its cap, gets fonts once and a bounded set of icons, and a tall one scrolls inside', async (t) => {
  const page = await open(t);
  const tall = `<div style="height:3000px">Tall</div>\n${probe}`;
  await page.evaluate((text) => window.post('dip-t', [text]), `Tall:\n\n${fence(tall)}`);
  await loaded(page, 'dip-t');
  await page.until(() => window.frame('dip-t').getBoundingClientRect().height === 1600);
  const inside = await page.evaluate(() =>
    window.probe(
      'dip-t',
      0,
      `const seen = { fonts: 0, themes: 0, icons: null };
      addEventListener('message', (event) => {
        if (event.source !== parent) return;
        if (event.data?.type === 'slicc-fonts') seen.fonts++;
        if (event.data?.type === 'slicc-theme') seen.themes++;
        if (event.data?.type === 'slicc-icons') seen.icons = Object.keys(event.data.icons);
      });
      parent.postMessage({ type: 'slicc-ready' }, '*');
      parent.postMessage({ type: 'slicc-icons', names: [...Array.from({ length: 64 }, (_, at) => 'none-' + at), 'hand'] }, '*');
      parent.postMessage({ type: 'slicc-size', height: 1e9 }, '*');
      await new Promise((resolve) => setTimeout(resolve, 500));
      const root = document.scrollingElement;
      return {
        fonts: seen.fonts,
        themed: seen.themes > 0,
        icons: seen.icons,
        overflow: getComputedStyle(document.documentElement).overflowY,
        scrolls: root.scrollHeight > root.clientHeight,
        height: innerHeight,
      };`
    )
  );
  assert.deepEqual(inside, {
    fonts: 0,
    themed: true,
    icons: [],
    overflow: 'auto',
    scrolls: true,
    height: 1600,
  });
  assert.equal(
    await page.evaluate(() => window.frame('dip-t').getBoundingClientRect().height),
    1600
  );
  assert.deepEqual(page.errors, []);
});

test('a dip licks only on a real click or key in it, at most once per 500 ms, never on load, a timer or a click elsewhere', async (t) => {
  const page = await open(t);
  const card = `<button id="go" onclick="slicc.lick('go'); slicc.lick('again')">Go</button>
<script>
  window.ticks = 0;
  slicc.lick('load');
  const timer = setInterval(() => {
    slicc.lick('timer');
    if (++window.ticks === 5) clearInterval(timer);
  }, 20);
</script>
${probe}`;
  await page.evaluate((text) => window.post('dip-h', [`Pick:\n\n${text}`]), fence(card));
  await loaded(page, 'dip-h');
  await page.until(async () => (await window.probe('dip-h', 0, 'return window.ticks')) === 5);
  await page.evaluate(() => window.probe('dip-h', 0, "document.getElementById('go').click()"));
  await page.evaluate(() => window.probe('dip-h', 0, 'return 1'));
  assert.deepEqual(await page.evaluate(() => window.refs), []);
  const elsewhere = await page.evaluate(() => {
    const rect = window.chatPart('[data-id="dip-h"] p').getBoundingClientRect();
    return { x: rect.x + 4, y: rect.y + rect.height / 2 };
  });
  await click(page, elsewhere);
  assert.equal(await page.evaluate(() => navigator.userActivation.isActive), true);
  await page.evaluate(() =>
    window.probe(
      'dip-h',
      0,
      "document.getElementById('go').focus(); window.focus(); slicc.lick('stolen'); return 1"
    )
  );
  await page.evaluate(() => window.probe('dip-h', 0, 'return 1'));
  assert.deepEqual(await page.evaluate(() => window.refs), []);
  await press(page, 'dip-h', 0, '#go');
  await page.until(() => window.licks().length === 1);
  await page.evaluate(() => window.probe('dip-h', 0, 'return 1'));
  assert.deepEqual(await page.evaluate(() => window.refs.map((item) => item.payload.action)), [
    'go',
  ]);
  await new Promise((resolve) => setTimeout(resolve, 600));
  for (const type of ['keyDown', 'keyUp'])
    await page.send('Input.dispatchKeyEvent', {
      type,
      key: 'Enter',
      code: 'Enter',
      windowsVirtualKeyCode: 13,
      ...(type === 'keyDown' ? { text: '\r' } : {}),
    });
  await page.until(() => window.refs.length === 2);
  assert.deepEqual(await page.evaluate(() => window.licks()), [
    ['sprinkle', 'go', null],
    ['sprinkle', 'go', null],
  ]);
  assert.deepEqual(page.errors, []);
});

test('a whole-page dip without a head is in standards mode, and its slider shows a focus ring', async (t) => {
  const page = await open(t);
  const whole = `<!DOCTYPE html><html><body><p id="t">Volume</p><input id="r" type="range">${probe}</body></html>`;
  await page.evaluate((text) => window.post('dip-w', [text]), fence(whole));
  await loaded(page, 'dip-w');
  assert.equal(
    await page.evaluate(() => window.probe('dip-w', 0, 'return document.compatMode')),
    'CSS1Compat'
  );
  await press(page, 'dip-w', 0, '#t');
  for (const type of ['keyDown', 'keyUp'])
    await page.send('Input.dispatchKeyEvent', {
      type,
      key: 'Tab',
      code: 'Tab',
      windowsVirtualKeyCode: 9,
    });
  assert.deepEqual(
    await page.evaluate(() =>
      window.probe(
        'dip-w',
        0,
        `const range = document.getElementById('r');
        return { focused: document.activeElement === range, outline: getComputedStyle(range).outlineStyle };`
      )
    ),
    { focused: true, outline: 'solid' }
  );
  assert.deepEqual(page.errors, []);
});

test('a streaming reply costs no more with dips on than off', async (t) => {
  const page = await open(t);
  const timed = await page.evaluate(async () => {
    const prose = (seed) =>
      Array.from(
        { length: 800 },
        (_, n) => `${seed} paragraph ${n} with a few words of prose to parse.`
      ).join('\n\n');
    const run = async (id) => {
      let text = prose(id);
      await window.post(id, [text], 'streaming');
      const start = performance.now();
      for (let step = 0; step < 30; step++) {
        text += ` more ${step}`;
        await window.post(id, [text], 'streaming');
      }
      const spent = performance.now() - start;
      await window.drop(id);
      return spent;
    };
    const sprinkles = window.model.sprinkles;
    const dip = sprinkles.dip;
    sprinkles.dip = undefined;
    await run('warm');
    const off = await run('off');
    sprinkles.dip = dip;
    const on = await run('on');
    return { off, on };
  });
  assert.ok(timed.on < timed.off * 3 + 60, JSON.stringify(timed));
  assert.deepEqual(page.errors, []);
});

test('a dip licks only on input in its own frame, not after input in the composer or a sibling dip, a focus move or autofocus', async (t) => {
  const page = await open(t);
  const harbor = (name) => `<p id="t">${name}</p>${probe}`;
  const eager = `<input id="x" autofocus onfocus="slicc.lick('autofocus')">
<script>addEventListener('focus', () => slicc.lick('focused'));</script>${probe}`;
  await page.evaluate(
    (texts) => window.post('dip-k', texts),
    [
      `A:\n\n${fence(harbor('Harbor A'))}`,
      `B:\n\n${fence(harbor('Harbor B'))}`,
      `C:\n\n${fence(eager)}`,
    ]
  );
  for (const index of [0, 1, 2]) await loaded(page, 'dip-k', index);
  const settle = () =>
    page.evaluate(async () => {
      for (const index of [0, 1, 2]) await window.probe('dip-k', index, 'return 1');
      return window.refs.map((item) => [item.ref.index, item.payload.action]);
    });
  const lick = (index, action) =>
    page.evaluate(
      (index, action) => window.probe('dip-k', index, `slicc.lick(${JSON.stringify(action)})`),
      index,
      action
    );
  await page.evaluate(() => {
    window.chatPart('slicc-composer').focus();
    return true;
  });
  await page.press('a');
  assert.equal(await page.evaluate(() => navigator.userActivation.isActive), true);
  for (const index of [1, 2])
    await page.evaluate((index) => {
      window.frame('dip-k', index).focus();
      return true;
    }, index);
  assert.equal(
    await page.evaluate(
      () => window.dip('dip-k', 2).shadowRoot.activeElement === window.frame('dip-k', 2)
    ),
    true
  );
  await lick(1, 'composer');
  await lick(2, 'composer');
  assert.deepEqual(await settle(), []);
  await press(page, 'dip-k', 0, '#t');
  await lick(1, 'sibling');
  await page.evaluate(() => {
    window.frame('dip-k', 1).focus();
    return true;
  });
  await lick(1, 'moved');
  assert.deepEqual(await settle(), []);
  await lick(0, 'own');
  assert.deepEqual(await settle(), [[0, 'own']]);
  await new Promise((resolve) => setTimeout(resolve, 600));
  await page.evaluate(() =>
    window.probe('dip-k', 0, "top.postMessage({ type: 'slicc-lick', action: 'direct' }, '*')")
  );
  assert.deepEqual(await settle(), [[0, 'own']]);
  assert.deepEqual(
    await page.evaluate(() => {
      const wrapper = new DOMParser().parseFromString(window.frame('dip-k').srcdoc, 'text/html');
      const inner = wrapper.querySelector('iframe');
      return [inner.getAttribute('sandbox'), inner.title];
    }),
    ['allow-scripts allow-forms', 'Dip']
  );
  assert.deepEqual(
    await page.evaluate(() =>
      window.probe(
        'dip-k',
        0,
        `const reach = (read) => {
          try {
            return read();
          } catch (error) {
            return error.name;
          }
        };
        return [reach(() => parent.document.title), reach(() => top.document.title)];`
      )
    ),
    ['SecurityError', 'SecurityError']
  );
  assert.deepEqual(page.errors, []);
});

test('a dip bounds its icon names before deduplicating, stops answering past its quota, and keeps the latest 128 heights', async (t) => {
  const page = await open(t);
  await page.evaluate((text) => window.post('dip-q', [text]), fence(`<p>Icons</p>${probe}`));
  await loaded(page, 'dip-q');
  await page.evaluate(() => {
    window.asks = [];
    addEventListener('message', (event) => {
      if (
        event.source === window.frame('dip-q').contentWindow &&
        event.data?.type === 'slicc-icons'
      )
        window.asks.push([Object.keys(event.data).sort().join(), event.data.names.length]);
    });
    return true;
  });
  assert.deepEqual(
    await page.evaluate(() =>
      window.probe(
        'dip-q',
        0,
        `const seen = [];
        addEventListener('message', (event) => {
          if (event.source === parent && event.data?.type === 'slicc-icons') seen.push(Object.keys(event.data.icons));
        });
        const post = (names) => parent.postMessage({ type: 'slicc-icons', names, extra: 'x'.repeat(1000) }, '*');
        post([...Array(64).fill('gone'), 'hand']);
        post(['hand', 'h'.repeat(65)]);
        for (let at = 0; at < 300; at++) post(['hand']);
        await new Promise((resolve) => setTimeout(resolve, 1000));
        return { answers: seen.length, empty: seen.filter((keys) => !keys.length).length, names: [...new Set(seen.flat())] };`
      )
    ),
    { answers: 255, empty: 1, names: ['hand'] }
  );
  const asks = await page.evaluate(() => window.asks);
  assert.deepEqual(
    {
      count: asks.length,
      keys: [...new Set(asks.map(([keys]) => keys))],
      most: Math.max(...asks.map(([, length]) => length)),
    },
    { count: 255, keys: ['names,type'], most: 64 }
  );
  const heights = await page.evaluate(async () => {
    const make = async (source) => {
      const dip = document.createElement('slicc-dip');
      Object.assign(dip, {
        model: window.model,
        agent: 'cone-sliccy',
        message: 'lru',
        preview: true,
        source,
      });
      document.body.append(dip);
      await dip.updateComplete;
      return dip;
    };
    const host = await make('lru-0');
    const frame = host.shadowRoot.querySelector('iframe');
    for (let at = 0; at < 130; at++) {
      host.source = `lru-${at}`;
      dispatchEvent(
        new MessageEvent('message', {
          data: { type: 'slicc-size', height: 200 + at },
          source: frame.contentWindow,
        })
      );
    }
    const fresh = await Promise.all(['lru-0', 'lru-1', 'lru-2', 'lru-128'].map(make));
    const found = fresh.map((dip) => dip.shadowRoot.querySelector('iframe').style.height);
    for (const dip of [host, ...fresh]) dip.remove();
    return found;
  });
  assert.deepEqual(heights, ['120px', '120px', '202px', '328px']);
  assert.deepEqual(page.errors, []);
});

test('every case of the shared fence corpus renders the dips the agent accepts', async (t) => {
  const page = await open(t);
  const seen = await page.evaluate(async (cases) => {
    const found = [];
    for (const [at, item] of cases.entries()) {
      const id = `fence-${at}`;
      await window.post(id, item.parts);
      const reply = window.chatPart(`[data-id="${id}"]`);
      const dips = [...reply.querySelectorAll('slicc-dip, .dip-place')];
      const code = reply.querySelectorAll(
        'pre.code:is([data-lang="shtml"], [data-lang="shtml=composer"], [data-lang="shtml=toolbar"])'
      );
      found.push({
        name: item.name,
        count: dips.length + code.length,
        dips: dips.map((dip) => ({
          index: Number(dip.dataset.dip),
          surface: dip.surface ?? dip.dataset.dipSurface,
          source: dip.source,
        })),
      });
      await window.drop(id);
    }
    return found;
  }, corpus.cases);
  assert.deepEqual(
    seen,
    corpus.cases.map(({ name, count, dips }) => ({ name, count, dips }))
  );
  assert.deepEqual(page.errors, []);
});

test('a click in a sprinkle panel gives a dip nothing to lick with', async (t) => {
  const page = await open(t);
  await page.evaluate((html) => {
    const list = window.model.sprinkles.list.bind(window.model.sprinkles);
    window.model.sprinkles.list = () => [
      ...list(),
      {
        id: 'tap-probe',
        name: 'tap-probe',
        title: 'Tap probe',
        icon: 'hand',
        agentId: 'cone-sliccy',
        html,
      },
    ];
    window.model.sprinkles.emit('sprinkles', window.model.sprinkles.list());
    window.app.show('sprinkle:tap-probe');
    const frame = window.frame;
    window.frame = (id, index) =>
      id === 'tap-probe'
        ? window
            .$('slicc-app', 'slicc-dock')
            .content('sprinkle:tap-probe')
            ?.shadowRoot?.querySelector('iframe')
        : frame(id, index);
    return true;
  }, `<button id="b" style="width:100%;height:160px">Tap</button>${probe}`);
  await page.evaluate(
    (text) => window.post('dip-m', [text]),
    fence(`<p id="t">Harbor</p>${probe}`)
  );
  await loaded(page, 'dip-m');
  await loaded(page, 'tap-probe');
  await page.until(() => {
    const rect = window.frame('tap-probe').getBoundingClientRect();
    return rect.width > 0 && rect.height > 100;
  });
  await page.evaluate(() =>
    window.probe(
      'tap-probe',
      0,
      `window.clicks = [];
      document.getElementById('b').addEventListener('click', (event) => {
        window.clicks.push([event.isTrusted, navigator.userActivation.isActive]);
      });`
    )
  );
  assert.equal(
    await page.evaluate(() => {
      const dip = window.frame('dip-m').getBoundingClientRect();
      return dip.width > 0 && dip.height > 0;
    }),
    true
  );
  await press(page, 'tap-probe', 0, '#b');
  assert.deepEqual(
    await page.evaluate(() => window.probe('tap-probe', 0, 'return window.clicks')),
    [[true, true]]
  );
  assert.equal(await page.evaluate(() => navigator.userActivation.isActive), true);
  await page.evaluate(() => window.probe('dip-m', 0, "slicc.lick('sprinkle')"));
  await page.evaluate(() => window.probe('dip-m', 0, 'return 1'));
  assert.deepEqual(await page.evaluate(() => window.refs), []);
  assert.deepEqual(page.errors, []);
});

test('a dip that mounts while the page is active gets no focus, and focus moved into it licks nothing', async (t) => {
  const page = await open(t);
  await page.evaluate(() => {
    window.chatPart('slicc-composer').focus();
    return true;
  });
  await page.press('a');
  const eager = `<input id="x" autofocus onfocus="log.push('x:' + phase); slicc.lick('autofocus')">
<input id="y" onfocus="log.push('y:' + phase); slicc.lick('scripted')">
<script>
  window.log = ['load'];
  window.phase = 'mount';
  document.getElementById('y').focus();
  slicc.lick('load');
</script>${probe}`;
  await page.evaluate((text) => window.post('dip-n', [text]), fence(eager));
  assert.equal(await page.evaluate(() => navigator.userActivation.isActive), true);
  await loaded(page, 'dip-n');
  const state = (code = '') =>
    page.evaluate(
      (code) =>
        window.probe(
          'dip-n',
          0,
          `${code}
          await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
          return {
            log: window.log.slice(),
            focused: document.activeElement.id || document.activeElement.localName,
            active: navigator.userActivation.isActive,
          };`
        ),
      code
    );
  const refs = () =>
    page.evaluate(async () => {
      await window.probe('dip-n', 0, 'return 1');
      return window.refs.map((item) => item.payload.action);
    });
  assert.deepEqual(await state(), { log: ['load'], focused: 'body', active: false });
  assert.deepEqual(await state("phase = 'script'; document.getElementById('y').focus();"), {
    log: ['load'],
    focused: 'body',
    active: false,
  });
  assert.deepEqual(await refs(), []);
  await page.evaluate(() => {
    const before = document.createElement('button');
    before.id = 'before-dip';
    window.dip('dip-n').before(before);
    before.focus();
    return true;
  });
  await page.evaluate(() => window.probe('dip-n', 0, "phase = 'tab'; return 1"));
  await page.press('Tab');
  await page.until(() => window.probe('dip-n', 0, "return document.activeElement.id === 'x'"));
  assert.deepEqual(await state(), { log: ['load', 'x:tab'], focused: 'x', active: false });
  assert.deepEqual(await refs(), []);
  assert.deepEqual(await state("phase = 'focused'; document.getElementById('y').focus();"), {
    log: ['load', 'x:tab', 'y:focused'],
    focused: 'y',
    active: false,
  });
  assert.deepEqual(await refs(), []);
  assert.deepEqual(page.errors, []);
});

test('a malformed color setting reaches the dip wrapper and frame only as light or dark', async (t) => {
  const page = await open(t, {
    color:
      'dark"><script>parent.postMessage({ type: "slicc-lick", action: "x" }, "*")</script><i class="',
  });
  await page.evaluate((text) => window.post('dip-w', [text]), fence(`<p>Theme</p>${probe}`));
  await loaded(page, 'dip-w');
  assert.deepEqual(
    await page.evaluate(() => {
      const frame = window.frame('dip-w');
      const wrapper = new DOMParser().parseFromString(frame.srcdoc, 'text/html');
      return {
        style: wrapper.documentElement.getAttribute('style'),
        scripts: wrapper.scripts.length,
        injected: wrapper.querySelectorAll('i').length,
        scheme: frame.style.colorScheme,
      };
    }),
    { style: 'color-scheme:dark', scripts: 1, injected: 0, scheme: 'dark' }
  );
  assert.deepEqual(page.errors, []);
});

test('a streaming reply with CR line endings keeps one dip per fence through to done', async (t) => {
  const page = await open(t);
  const seen = await page.evaluate(async (text) => {
    const found = [];
    for (const [tail, status] of [
      ['', 'streaming'],
      [' ', 'streaming'],
      ['  x', 'streaming'],
      ['  x\r\rD', 'streaming'],
      ['  x\r\rD', 'done'],
    ]) {
      await window.post('dip-r', [text + tail], status);
      found.push(
        [...window.chatPart('[data-id="dip-r"]').querySelectorAll('slicc-dip')].map((dip) => [
          dip.index,
          dip.source,
          dip.preview,
        ])
      );
    }
    return found;
  }, 'A\n\nB\r\r~~~shtml\r<p>one</p>\r<p>two</p>\r~~~\r\rC');
  const card = '<p>one</p>\r<p>two</p>';
  assert.deepEqual(seen, [
    [[0, card, true]],
    [[0, card, true]],
    [[0, card, true]],
    [[0, card, true]],
    [[0, card, false]],
  ]);
  assert.deepEqual(page.errors, []);
});
