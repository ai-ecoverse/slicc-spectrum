import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import { launch } from './chrome.mjs';

const chrome = await launch();
after(() => chrome.close());

const pull = 'https://github.com/harbor-labs/tidewater/pull/482';
const docs = 'https://tidewater.dev/docs/forecasts';
const pkg = 'https://www.npmjs.com/package/tide-table';
const article = 'https://blog.harborlight.io/2026/fog-season';
const report = 'https://files.harborlight.io/reports/fog-2026.pdf';
const app = 'https://sailmaker.app/';

async function open(t, params = {}) {
  const page = await chrome.page(t);
  await page.goto(`/ui/?${new URLSearchParams({ delay: '5', color: 'light', ...params })}`);
  await page.until(() => window.ready === true);
  await page.until(() => window.$('slicc-app', 'slicc-dock')?.api.panels.length > 0);
  await page.until(() => !!window.chatPart());
  await page.evaluate(() => {
    const agent = window.model.agent;
    const messages = agent.messages.bind(agent);
    window.posted = [];
    agent.messages = (id) =>
      id === 'cone-sliccy' ? [...messages(id), ...window.posted] : messages(id);
    window.post = async (id, text, status = 'done') => {
      const message = {
        id,
        role: 'assistant',
        status,
        parts: [{ type: 'text', text }],
        createdAt: Date.now(),
        model: 'dummy',
      };
      window.posted = [...window.posted.filter((entry) => entry.id !== id), message];
      agent.emit('messages', 'cone-sliccy');
      await window.chatPart().updateComplete;
      return true;
    };
    window.turn = (id) => window.chatPart(`.message[data-id=${id}]`);
    window.cards = (id) =>
      [...(window.turn(id)?.querySelectorAll('slicc-link-card') ?? [])].map((card) => ({
        url: card.getAttribute('url'),
        variant: card.getAttribute('variant'),
        state: card.dataset.state,
        where: card.parentElement.classList.contains('unfurls')
          ? card.parentElement.dataset.unfurls
          : card.previousElementSibling?.localName,
        title: card.shadowRoot.querySelector('[slot=title]')?.textContent ?? null,
      }));
    window.prButton = (id, action) =>
      window
        .chatPart(`[data-id=${id}] slicc-link-card`)
        .shadowRoot.querySelector(`[data-action=pr-${action}]`);
    window.said = () =>
      window.model.agent
        .messages('cone-sliccy')
        .filter((message) => message.role === 'user' && message.text.startsWith('Clicked'))
        .map((message) => message.text);
    return true;
  });
  return page;
}

async function settled(page, id) {
  await page.until((at) => {
    const cards = window.cards(at);
    return cards.length > 0 && cards.every((card) => card.state !== 'loading');
  }, id);
  return page.evaluate((at) => window.cards(at), id);
}

test('a link on its own line gets a card under its paragraph, with site, image and the real host', async (t) => {
  const page = await open(t);
  await page.evaluate(
    (url) =>
      window.post('lp-alone', `The forecast docs:\n\n${url}\n\nThat covers the draft limits.`),
    docs
  );
  assert.deepEqual(await settled(page, 'lp-alone'), [
    { url: docs, variant: 'card', state: 'ready', where: 'p', title: 'Forecasts · Tidewater docs' },
  ]);
  assert.deepEqual(
    await page.evaluate(() => {
      const card = window.chatPart('.message[data-id=lp-alone] slicc-link-card').shadowRoot;
      const title = card.querySelector('a[slot=title]');
      return {
        href: title.getAttribute('href'),
        target: title.getAttribute('target'),
        rel: title.getAttribute('rel'),
        site: card.querySelector('.site .name')?.textContent,
        host: card.querySelector('.site .host')?.textContent,
        image: card.querySelector('img[slot=preview]')?.getAttribute('referrerpolicy'),
        description: card.querySelector('[slot=description]')?.textContent.slice(0, 22),
        width: card.querySelector('swc-card').getBoundingClientRect().width,
      };
    }),
    {
      href: docs,
      target: '_blank',
      rel: 'noopener noreferrer',
      site: 'Tidewater',
      host: 'tidewater.dev',
      image: 'no-referrer',
      description: 'Ask Tidewater for high',
      width: await page.evaluate(() =>
        Math.min(
          370,
          window.chatPart('.message[data-id=lp-alone] .markdown').getBoundingClientRect().width
        )
      ),
    }
  );
  await page.screenshot(new URL('link-preview-card.png', page.dir));
  assert.deepEqual(page.errors, []);
});

test('a message’s only link gets a card under the message, its sentence unchanged', async (t) => {
  const page = await open(t);
  await page.evaluate(
    (url) => window.post('lp-only', `I read [the fog report](${url}) and the dates match.`),
    article
  );
  assert.deepEqual(await settled(page, 'lp-only'), [
    {
      url: article,
      variant: 'card',
      state: 'ready',
      where: 'single',
      title: 'Fog season starts early on the north coast',
    },
  ]);
  assert.equal(
    await page.evaluate(() => window.chatPart('[data-id=lp-only] .markdown p').textContent),
    'I read the fog report and the dates match.'
  );
  assert.equal(
    await page.evaluate(
      () =>
        window.chatPart('[data-id=lp-only] slicc-link-card').shadowRoot.querySelector('.facts')
          ?.textContent
    ),
    'Ines Varga · Oct 4, 2026'
  );
  assert.deepEqual(page.errors, []);
});

test('cards stop at three per message, one per link, never for code, images, private hosts or while streaming', async (t) => {
  const page = await open(t);
  const text = [
    'https://tidewater.dev/%6Cogin',
    'https://tidewater.dev/%2572eset-password/secret-value',
    'https://tidewater.dev/account;%73ignin',
    'https://tidewater.dev/docs?%74oken=1',
    'https://tidewater.dev/%E0%A4%A',
    `**${docs}**`,
    `<${docs}#draft>`,
    `[npm](${pkg})`,
    article,
    app,
    '`https://tidewater.dev/in-code`',
    '```\nhttps://tidewater.dev/in-block\n```',
    '[![logo](https://tidewater.dev/logo.png)](https://tidewater.dev/linked-image)',
    'http://localhost:5173/preview',
    'https://intranet.harbor.corp/plans',
    'https://tidewater.dev/login',
  ].join('\n\n');
  await page.evaluate((body) => window.post('lp-many', body, 'streaming'), text);
  assert.equal(await page.evaluate(() => window.cards('lp-many').length), 0);
  await page.evaluate((body) => window.post('lp-many', body), text);
  assert.deepEqual(
    (await settled(page, 'lp-many')).map(({ url, where }) => [url, where]),
    [
      [docs, 'p'],
      [pkg, 'p'],
      [article, 'p'],
    ]
  );
  assert.deepEqual(
    await page.evaluate(() => window.model.previews.asked.slice().sort()),
    [article, docs, pkg].sort()
  );
  assert.deepEqual(page.errors, []);
});

test('a link without metadata gets no card and leaves no gap', async (t) => {
  const page = await open(t);
  await page.evaluate(() =>
    window.post('lp-none', 'See https://tidewater.dev/unknown for the rest.')
  );
  assert.deepEqual(
    (await settled(page, 'lp-none')).map(({ state, where }) => [state, where]),
    [['none', 'single']]
  );
  assert.equal(
    await page.evaluate(
      () => getComputedStyle(window.chatPart('[data-id=lp-none] .unfurls')).display
    ),
    'none'
  );
  assert.deepEqual(page.errors, []);
});

test('hovering a link in running text opens its card, and leaving closes it', async (t) => {
  const page = await open(t);
  await page.evaluate(
    ([one, two]) =>
      window.post('lp-hover', `Compare [the docs](${one}) with [the package](${two}) first.`),
    [docs, pkg]
  );
  assert.deepEqual(await page.evaluate(() => window.cards('lp-hover')), []);
  const point = await page.evaluate(() => {
    const anchor = window.chatPart('[data-id=lp-hover] .markdown a');
    anchor.scrollIntoView({ block: 'center' });
    const box = anchor.getBoundingClientRect();
    return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
  });
  await page.evaluate(() => {
    window.chatPart().renderRoot.addEventListener('swc-after-open', () => {
      window.hoverOpen = true;
    });
    window.chatPart('slicc-composer').focus();
    return true;
  });
  await page.until(
    () => window.chatPart().renderRoot.activeElement?.localName === 'slicc-composer'
  );
  await page.send('Input.dispatchMouseEvent', { type: 'mouseMoved', ...point });
  await page.until(() => window.hoverOpen === true);
  assert.deepEqual(
    await page.evaluate(() => {
      const popover = window.chatPart('swc-popover.link-hover');
      const card = popover.querySelector('slicc-link-card');
      const anchor = window.chatPart('[data-id=lp-hover] .markdown a');
      return {
        url: card.getAttribute('url'),
        label: popover.getAttribute('accessible-label'),
        clear:
          popover.getBoundingClientRect().top >= anchor.getBoundingClientRect().bottom - 1 ||
          popover.getBoundingClientRect().bottom <= anchor.getBoundingClientRect().top + 1,
        expanded: anchor.hasAttribute('aria-expanded'),
        focus: window.chatPart().renderRoot.activeElement?.localName,
      };
    }),
    {
      url: docs,
      label: 'Preview of tidewater.dev',
      clear: true,
      expanded: false,
      focus: 'slicc-composer',
    }
  );
  await page.screenshot(new URL('link-preview-hover.png', page.dir));
  await page.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 2, y: 2 });
  await page.until(() => !window.chatPart('swc-popover.link-hover'));
  assert.deepEqual(page.errors, []);
});

test('moving the pointer from one link straight onto the next opens the next link’s card', async (t) => {
  const page = await open(t);
  await page.evaluate(
    ([one, two]) =>
      window.post('lp-move', `Compare [the docs](${one}) with [the package](${two}) first.`),
    [docs, pkg]
  );
  const [from, to] = await page.evaluate(() => {
    const anchors = [...window.chatPart('[data-id=lp-move] .markdown').querySelectorAll('a')];
    anchors[0].scrollIntoView({ block: 'center' });
    return anchors.map((anchor) => {
      const box = anchor.getBoundingClientRect();
      return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
    });
  });
  const shown = () =>
    page.evaluate(() => {
      const card = window.chatPart('swc-popover.link-hover slicc-link-card[data-state=ready]');
      const described = [
        ...window.chatPart('[data-id=lp-move] .markdown').querySelectorAll('a'),
      ].map((anchor) => anchor.getAttribute('aria-describedby'));
      return card && { url: card.getAttribute('url'), described };
    });
  await page.send('Input.dispatchMouseEvent', { type: 'mouseMoved', ...from });
  await page.until(
    () => !!window.chatPart('swc-popover.link-hover slicc-link-card[data-state=ready]')
  );
  assert.deepEqual(await shown(), { url: docs, described: ['link-preview-hint', null] });
  for (let step = 1; step <= 4; step++) {
    await page.send('Input.dispatchMouseEvent', {
      type: 'mouseMoved',
      x: from.x + ((to.x - from.x) * step) / 4,
      y: from.y + ((to.y - from.y) * step) / 4,
    });
  }
  await page.until(
    (url) =>
      window
        .chatPart('swc-popover.link-hover slicc-link-card[data-state=ready]')
        ?.getAttribute('url') === url,
    pkg
  );
  assert.deepEqual(await shown(), { url: pkg, described: [null, 'link-preview-hint'] });
  assert.equal(
    await page.evaluate(
      () => window.chatPart().renderRoot.getElementById('link-preview-hint').textContent
    ),
    'Preview: tide-table, npmjs.com.'
  );
  await page.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 2, y: 2 });
  await page.until(() => !window.chatPart('swc-popover.link-hover'));
  assert.deepEqual(page.errors, []);
});

test('keyboard users open a link’s card on focus, Tab into Merge, confirm with Enter and Escape back', async (t) => {
  const page = await open(t);
  await page.evaluate(
    ([one, two]) =>
      window.post('lp-keys', `Compare [the docs](${one}) with [the pull request](${two}) first.`),
    [docs, pull]
  );
  assert.deepEqual(await page.evaluate(() => window.cards('lp-keys')), []);
  await page.evaluate(() => {
    window.chatPart('[data-id=lp-keys] .markdown a:nth-of-type(2)').focus();
    return true;
  });
  await page.until(
    () => !!window.chatPart('swc-popover.link-hover slicc-link-card[data-state=ready]')
  );
  const state = () =>
    page.evaluate(() => {
      const chat = window.chatPart().renderRoot;
      const anchor = window.chatPart('[data-id=lp-keys] .markdown a:nth-of-type(2)');
      const card = window.chatPart('swc-popover.link-hover slicc-link-card');
      const inner = card?.shadowRoot.activeElement;
      return {
        open: !!card,
        focus:
          chat.activeElement === anchor
            ? 'link'
            : (inner?.dataset.action ??
              inner?.dataset.sent ??
              chat.activeElement?.localName ??
              null),
        hint:
          chat.getElementById(anchor.getAttribute('aria-describedby') ?? '')?.textContent ?? null,
        label: card?.shadowRoot.querySelector('[data-action=pr-merge]')?.textContent.trim() ?? null,
      };
    });
  assert.deepEqual(await state(), {
    open: true,
    focus: 'link',
    hint: 'Preview: Add tide window forecasts by harbor, github.com. Press Tab to reach Merge and Close.',
    label: 'Merge',
  });
  await page.press('Tab');
  await page.until(async () => true);
  assert.equal((await state()).focus, 'pr-merge');
  await page.press('Tab', 'shift');
  assert.deepEqual((await state()).focus, 'link');
  await page.press('Tab');
  await page.press('Enter');
  await page.until(() =>
    window
      .chatPart('swc-popover.link-hover slicc-link-card')
      ?.shadowRoot.querySelector('[data-action=pr-merge]')
      ?.textContent.includes('Confirm')
  );
  await page.screenshot(new URL('link-preview-keyboard.png', page.dir));
  await page.press('Enter');
  await page.until(() => window.said().length > 0);
  assert.deepEqual(await page.evaluate(() => window.said()), [
    `Clicked **Merge** on the link preview for harbor-labs/tidewater#482: ${pull}`,
  ]);
  assert.equal((await state()).focus, 'merge');
  await page.press('Escape');
  await page.until(() => !window.chatPart('swc-popover.link-hover'));
  await new Promise((resolve) => setTimeout(resolve, 400));
  assert.deepEqual(await state(), { open: false, focus: 'link', hint: null, label: null });
  await page.evaluate(() => {
    window.chatPart('[data-id=lp-keys] .markdown a').focus();
    return true;
  });
  await page.until(
    () => !!window.chatPart('swc-popover.link-hover slicc-link-card[data-state=ready]')
  );
  assert.equal(
    await page.evaluate(
      () => window.chatPart().renderRoot.getElementById('link-preview-hint').textContent
    ),
    'Preview: Forecasts · Tidewater docs, tidewater.dev.'
  );
  await page.press('Escape');
  await page.until(() => !window.chatPart('swc-popover.link-hover'));
  assert.deepEqual(page.errors, []);
});

test('touch screens list compact cards for running-text links instead of hovercards', async (t) => {
  const page = await open(t, { pointer: 'coarse' });
  await page.evaluate(
    ([one, two, three]) =>
      window.post(
        'lp-touch',
        `The [docs](${one}), [the package](${two}) and [the report](${three}).\n\nAnd once more [the docs](${one}).`
      ),
    [docs, pkg, report]
  );
  assert.deepEqual(
    (await settled(page, 'lp-touch')).map(({ url, variant, where }) => [url, variant, where]),
    [
      [docs, 'compact', 'compact'],
      [pkg, 'compact', 'compact'],
      [report, 'compact', 'compact'],
    ]
  );
  assert.equal(
    await page.evaluate(() =>
      window
        .chatPart('[data-id=lp-touch] slicc-link-card')
        .shadowRoot.querySelector('[slot=description]')
    ),
    null
  );
  await page.screenshot(new URL('link-preview-touch.png', page.dir));
  assert.deepEqual(page.errors, []);
});

test('Merge on a pull request card arms first, then tells the agent which button was clicked', async (t) => {
  const page = await open(t);
  await page.evaluate((url) => window.post('lp-pr', `Opened ${url} for review.`), pull);
  await settled(page, 'lp-pr');
  const label = () => page.evaluate(() => window.prButton('lp-pr', 'merge').textContent.trim());
  assert.equal(await label(), 'Merge');
  await page.screenshot(new URL('link-preview-pr.png', page.dir));
  await page.evaluate(() => window.prButton('lp-pr', 'merge').click());
  assert.equal(await label(), 'Confirm merge');
  assert.deepEqual(await page.evaluate(() => window.said()), []);
  await page.evaluate(() => window.prButton('lp-pr', 'merge').click());
  await page.until(() => window.said().length > 0);
  assert.deepEqual(await page.evaluate(() => window.said()), [
    `Clicked **Merge** on the link preview for harbor-labs/tidewater#482: ${pull}`,
  ]);
  assert.equal(
    await page.evaluate(() =>
      window
        .chatPart('[data-id=lp-pr] slicc-link-card')
        .shadowRoot.querySelector('[data-sent]')
        ?.textContent.trim()
    ),
    'Asked to merge'
  );
  assert.deepEqual(page.errors, []);
});

test('Show link previews in Settings turns the cards off and on', async (t) => {
  const page = await open(t);
  await page.evaluate((url) => window.post('lp-off', url), app);
  assert.deepEqual(
    (await settled(page, 'lp-off')).map(({ state }) => state),
    ['ready']
  );
  await page.evaluate(() => window.$('slicc-app', 'header swc-action-button#settings').click());
  const toggle = 'sp-switch[data-setting=linkPreviews]';
  await page.until((at) => !!window.settingsPart(at), toggle);
  assert.equal(await page.evaluate((at) => window.settingsPart(at).checked, toggle), true);
  const chat = () =>
    page.evaluate(() => {
      window.$('slicc-app', '.rail [data-surface=chat]').click();
      return true;
    });
  await page.evaluate((at) => window.settingsPart(at).click(), toggle);
  await page.until(() => window.model.settings.get().linkPreviews === false);
  await chat();
  await page.until(() => !!window.turn('lp-off'));
  assert.deepEqual(await page.evaluate(() => window.cards('lp-off')), []);
  await page.evaluate(() => window.$('slicc-app', 'header swc-action-button#settings').click());
  await page.until((at) => !!window.settingsPart(at), toggle);
  assert.equal(await page.evaluate((at) => window.settingsPart(at).checked, toggle), false);
  await page.evaluate((at) => window.settingsPart(at).click(), toggle);
  await page.until(() => window.model.settings.get().linkPreviews === true);
  await chat();
  await page.until(() => window.cards('lp-off')[0]?.state === 'ready');
  assert.deepEqual(page.errors, []);
});

test('without a previews port there are no cards and no switch', async (t) => {
  const page = await open(t, { previews: 'off' });
  await page.evaluate((url) => window.post('lp-port', url), docs);
  assert.deepEqual(await page.evaluate(() => window.cards('lp-port')), []);
  await page.evaluate(() => window.$('slicc-app', 'header swc-action-button#settings').click());
  await page.until(() => !!window.settingsPart('sp-switch[data-setting=showThinking]'));
  assert.equal(
    await page.evaluate(() => !!window.settingsPart('sp-switch[data-setting=linkPreviews]')),
    false
  );
  assert.deepEqual(page.errors, []);
});
