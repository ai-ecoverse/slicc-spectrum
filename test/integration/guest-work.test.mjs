import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import { launch } from './chrome.mjs';

const chrome = await launch();
after(() => chrome.close());

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const words = 'Work in their own folder without asking me';
const silent = 'SLICC didn’t answer. Try again.';
const right =
  'Commands and changes there run right away, but can’t reach your files, the internet or your browser.';
const always =
  'Reading one of your files always asks you first, and nothing gets into your folders until you accept it.';
const other =
  'What you chose under “Their tool calls” also applies to commands and changes in their own folder.';

async function start(t, query = {}, { width = 1280, height = 900 } = {}) {
  const page = await chrome.page(t);
  await page.send('Emulation.setDeviceMetricsOverride', {
    width,
    height,
    deviceScaleFactor: 1,
    mobile: false,
  });
  await page.goto(
    `/ui/?${new URLSearchParams({ delay: '1', color: 'light', guests: 'on', ...query })}`
  );
  await page.until(() => window.ready === true && window.app.dock.api.panels.length > 0);
  await page.evaluate(() => {
    window.root = {
      net: () => window.$('slicc-app', 'slicc-dock').content('network')?.shadowRoot,
      invite: () => window.$('slicc-app', 'slicc-guest-invite')?.shadowRoot,
    };
    window.at = (where, selector) => window.root[where]()?.querySelector(selector) ?? null;
    window.said = (where, selector) =>
      window.at(where, selector)?.textContent.replace(/\s+/g, ' ').trim() ?? null;
    window.sent = [];
    window.use = (work, seats, { without = [] } = {}) => {
      const guests = window.model.guests;
      const now = Date.now();
      window.seats = seats.map(([id, state]) => ({
        id,
        label: `Guest ${id}`,
        agentId: 'cone-sliccy',
        createdAt: now,
        expiresAt: null,
        gates: { messages: 'user', tools: 'user' },
        connected: true,
        pending: 0,
        ...(state === undefined || state === null ? {} : { work: state }),
      }));
      guests.list = () => window.seats;
      window.offer = work;
      guests.work = () => {
        if (window.offer === 'throws') throw new Error('Not now.');
        return window.offer === 'promise' ? Promise.resolve({ state: 'offered' }) : window.offer;
      };
      guests.setWork = (id, state) => {
        const next = Promise.withResolvers();
        window.sent.push({ id, state, ...next });
        return next.promise;
      };
      guests.mint = async (_agentId, draft) => {
        window.draft = draft;
        return {
          url: 'https://www.example.com/guest/1',
          seat: { ...window.seats[0], id: 'new', label: draft.label },
        };
      };
      for (const method of without) guests[method] = undefined;
      guests.emit('seats', window.seats);
      return true;
    };
    window.seat = (id, work) => {
      window.seats = window.seats.map((one) => (one.id === id ? { ...one, work } : one));
      window.model.guests.emit('seats', window.seats);
      return true;
    };
    window.offers = (offer) => {
      window.offer = offer;
      window.model.guests.emit('seats', window.seats);
      return true;
    };
    window.row = (id) => {
      const row = window.at('net', `[data-seat="${id}"]`);
      const control = row?.querySelector('[data-action=guest-work]');
      return control
        ? {
            on: control.checked,
            disabled: control.disabled,
            pending: control.getAttribute('aria-busy') === 'true',
            text: row.querySelector('[data-work-text]')?.textContent ?? null,
            again: !!row.querySelector('[data-action=guest-work-again]'),
            error: row.querySelector('[data-error=guest-work]')?.textContent.trim() ?? null,
          }
        : null;
    };
    window.choice = () => {
      const control = window.at('invite', '[data-action=guest-work]');
      return control
        ? {
            on: control.checked,
            disabled: control.disabled,
            words: control.textContent.trim(),
            text: window.said('invite', '#guest-work-text'),
            tools: window.said('invite', 'sp-field-label[for=guest-tools]'),
          }
        : null;
    };
    return true;
  });
  return page;
}

const use = (page, work, seats, options) =>
  page.evaluate(
    (work, seats, options) => window.use(work, seats, options),
    work,
    seats,
    options ?? {}
  );

const click = (page, where, selector) =>
  page.until(
    (where, selector) => {
      const node = window.at(where, selector);
      if (!node || node.hasAttribute('disabled')) return false;
      node.click();
      return true;
    },
    where,
    selector
  );

const row = (page, id) => page.evaluate((id) => window.row(id), id);
const choice = (page) => page.evaluate(() => window.choice());
const sent = (page) => page.evaluate(() => window.sent.map(({ id, state }) => [id, state]));

const rowIs = (page, id, wanted) =>
  page.until(
    (id, wanted) => {
      const now = window.row(id);
      return !!now && Object.entries(wanted).every(([key, value]) => now[key] === value);
    },
    id,
    wanted
  );

const choiceIs = (page, wanted) =>
  page.until((wanted) => {
    const now = window.choice();
    return !!now && Object.entries(wanted).every(([key, value]) => now[key] === value);
  }, wanted);

const answer = (page, index, how, text = '') =>
  page.evaluate(
    (index, how, text) => {
      window.sent[index][how](how === 'reject' ? new Error(text) : undefined);
      return true;
    },
    index,
    how,
    text
  );

const minuteTakes = (page, ms) =>
  page.evaluate((ms) => {
    const original = window.setTimeout.bind(window);
    window.setTimeout = (run, after, ...args) =>
      original(run, after === 60_000 ? ms : after, ...args);
    return true;
  }, ms);

async function network(page, id) {
  await page.evaluate(() => {
    window.app.show('network');
    return true;
  });
  await page.until((id) => !!window.at('net', `[data-seat="${id}"]`), id);
}

const flip = (page, id) => click(page, 'net', `[data-seat="${id}"] [data-action=guest-work]`);
const again = (page, id) =>
  click(page, 'net', `[data-seat="${id}"] [data-action=guest-work-again]`);

async function openInvite(page) {
  await click(page, 'net', '[data-action=invite-guest]');
  await page.until(() => !!window.at('invite', 'dialog[open] #guest-name'));
  await page.evaluate(() => {
    window.at('invite', '#guest-name').focus();
    return true;
  });
  await page.insert('Ines');
}

async function create(page) {
  await click(page, 'invite', '[data-action=create-guest-link]');
  await page.until(() => !!window.at('invite', '[data-guest-invite=link]'));
  return page.evaluate(() => ({ has: 'work' in window.draft, work: window.draft.work ?? null }));
}

async function control(page, expression) {
  const { result } = await page.send('Runtime.evaluate', { expression });
  const { nodes } = await page.send('Accessibility.getPartialAXTree', {
    objectId: result.objectId,
    fetchRelatives: false,
  });
  return [
    nodes[0].role?.value,
    nodes[0].name?.value.replace(' :', ':'),
    nodes[0].description?.value ?? '',
  ];
}

const free = { state: 'free' };
const asks = { state: 'asks' };
const held = (again) => ({ state: 'held', why: 'Something stopped.', again });
const offered = { state: 'offered' };

for (const [name, work, options] of [
  ['work is missing', offered, { without: ['work'] }],
  ['work and setWork are both missing', offered, { without: ['work', 'setWork'] }],
  ['work() throws', 'throws'],
  ['work() returns a promise', 'promise'],
  ['work() returns nothing', null],
  ['work() has an unknown state', { state: 'maybe' }],
  ['work() has a state every object has', { state: 'constructor' }],
]) {
  test(`nothing about working without asking shows while ${name}`, async (t) => {
    const page = await start(t);
    await use(
      page,
      work,
      [
        ['a', free],
        ['b', held(true)],
        ['c', asks],
      ],
      options
    );
    await network(page, 'c');
    for (const id of ['a', 'b', 'c']) assert.equal(await row(page, id), null);
    await openInvite(page);
    assert.equal(await choice(page), null);
    assert.equal(
      await page.evaluate(() => window.said('invite', 'sp-field-label[for=guest-tools]')),
      'Their tool calls'
    );
    assert.equal((await create(page)).has, false);
    assert.deepEqual(page.errors, []);
  });
}

test('without setWork a guest shows no switch, sentence or button', async (t) => {
  const page = await start(t);
  await use(
    page,
    offered,
    [
      ['a', { state: 'free', note: 'Only commands ask.' }],
      ['b', held(true)],
    ],
    {
      without: ['setWork'],
    }
  );
  await network(page, 'b');
  for (const id of ['a', 'b']) assert.equal(await row(page, id), null);
  assert.deepEqual(page.errors, []);
});

test('the invite preselects it when it is offered, and sends only what is on', async (t) => {
  const page = await start(t);
  await use(page, offered, [['a', asks]]);
  await network(page, 'a');
  await openInvite(page);
  assert.deepEqual(await choice(page), {
    on: true,
    disabled: false,
    words,
    text: `${right} ${always}`,
    tools: 'Their other tool calls',
  });
  assert.equal(
    await page.evaluate(() => {
      const tools = window.at('invite', '#guest-tools').getBoundingClientRect();
      const own = window.at('invite', '[data-action=guest-work]').getBoundingClientRect();
      return own.top >= tools.bottom;
    }),
    true
  );
  assert.deepEqual(await create(page), { has: true, work: 'free' });
  await click(page, 'invite', '[data-action=done-guest]');
  await page.until(() => !window.root.invite());

  await openInvite(page);
  await click(page, 'invite', '[data-action=guest-work]');
  await choiceIs(page, {
    on: false,
    disabled: false,
    tools: 'Their tool calls',
    text: other,
  });
  await click(page, 'invite', '[data-action=guest-work]');
  await choiceIs(page, { on: true, tools: 'Their other tool calls', text: `${right} ${always}` });
  await click(page, 'invite', '[data-action=guest-work]');
  await choiceIs(page, { on: false, text: other });
  assert.deepEqual(await create(page), { has: false, work: null });
  assert.deepEqual(page.errors, []);
});

test('a note replaces what the invite says about commands while the choice is on, as plain text', async (t) => {
  const page = await start(t);
  const note = 'Only <b>commands</b> ask\u202e here.';
  await use(page, { state: 'offered', note }, [['a', asks]]);
  await network(page, 'a');
  await openInvite(page);
  const now = await choice(page);
  assert.equal(now.on, true);
  assert.ok(now.text.startsWith('Only <b>commands</b> ask'), now.text);
  assert.ok(now.text.endsWith(always), now.text);
  assert.ok(!now.text.includes(right) && !now.text.includes('\u202e'), now.text);
  assert.equal(await page.evaluate(() => !!window.at('invite', '#guest-work-text b')), false);
  await click(page, 'invite', '[data-action=guest-work]');
  await choiceIs(page, { on: false, text: other });
  await click(page, 'invite', '[data-action=guest-work]');
  await choiceIs(page, { on: true, text: now.text });
  assert.deepEqual(await create(page), { has: true, work: 'free' });
  assert.deepEqual(page.errors, []);
});

test('when it is off the invite says why and never sends it', async (t) => {
  const page = await start(t);
  await use(page, { state: 'off', why: 'The policy says no.' }, [['a', asks]]);
  await network(page, 'a');
  await openInvite(page);
  assert.deepEqual(await choice(page), {
    on: false,
    disabled: true,
    words,
    text: 'The policy says no.',
    tools: 'Their tool calls',
  });
  assert.deepEqual(await create(page), { has: false, work: null });
  assert.deepEqual(page.errors, []);
});

test('the open invite follows the offer, and keeps the owner’s own last choice', async (t) => {
  const page = await start(t);
  const off = { state: 'off', why: 'Not now.' };
  await use(page, offered, [['a', asks]]);
  await network(page, 'a');
  await openInvite(page);
  const offers = (offer) => page.evaluate((offer) => window.offers(offer), offer);
  await offers(off);
  await choiceIs(page, { on: false, disabled: true, text: 'Not now.' });
  await offers(offered);
  await choiceIs(page, { on: true, disabled: false });
  await click(page, 'invite', '[data-action=guest-work]');
  await choiceIs(page, { on: false });
  await offers(off);
  await choiceIs(page, { disabled: true });
  await offers(offered);
  await choiceIs(page, { on: false, disabled: false });
  await offers('throws');
  await page.until(() => window.choice() === null);
  await offers(offered);
  await choiceIs(page, { on: false, disabled: false });
  await click(page, 'invite', '[data-action=guest-work]');
  await choiceIs(page, { on: true });
  await page.evaluate(() => {
    window.offer = { state: 'off', why: 'Too late.' };
    return true;
  });
  assert.deepEqual(await create(page), { has: false, work: null }, 'asked once more on Create');
  assert.deepEqual(page.errors, []);
});

test('each guest shows the owner’s choice and what holds it up', async (t) => {
  const page = await start(t);
  await use(page, offered, [
    ['free', free],
    ['note', { state: 'free', note: 'Only <i>commands</i> ask.' }],
    ['asks', asks],
    ['again', held(true)],
    ['held', held(false)],
    ['truthy', { state: 'held', why: 'Something stopped.', again: 1 }],
    ['silent', { state: 'held', again: false }],
    ['odd', { state: 'paused' }],
    ['old', null],
  ]);
  await network(page, 'old');
  const base = { on: true, disabled: false, pending: false, text: null, again: false, error: null };
  const why = 'Paused. Something stopped.';
  assert.deepEqual(await row(page, 'free'), base);
  assert.deepEqual(await row(page, 'note'), { ...base, text: 'Only <i>commands</i> ask.' });
  assert.deepEqual(await row(page, 'asks'), { ...base, on: false });
  assert.deepEqual(await row(page, 'again'), { ...base, text: why, again: true });
  assert.deepEqual(await row(page, 'held'), { ...base, text: why });
  assert.deepEqual(await row(page, 'truthy'), { ...base, text: why });
  assert.deepEqual(await row(page, 'silent'), { ...base, text: 'Paused.' });
  assert.deepEqual(
    await page.evaluate(() => {
      const paused = window.at('net', '[data-seat=held] [data-work-text] strong');
      const weight = (node) => Number(getComputedStyle(node).fontWeight);
      return [paused?.textContent, weight(paused) > weight(paused.parentElement)];
    }),
    ['Paused.', true]
  );
  assert.equal(await row(page, 'odd'), null);
  assert.equal(await row(page, 'old'), null);

  await page.evaluate(() => window.offers({ state: 'off', why: 'The policy says no.' }));
  await rowIs(page, 'asks', { on: false, disabled: true, text: 'The policy says no.' });
  assert.deepEqual(await row(page, 'free'), base);
  assert.deepEqual(await row(page, 'held'), { ...base, text: why });
  assert.deepEqual(page.errors, []);
});

test('the switch follows the guest, not the click', async (t) => {
  const page = await start(t);
  await use(page, offered, [
    ['a', free],
    ['b', held(false)],
  ]);
  await network(page, 'b');
  await flip(page, 'a');
  await rowIs(page, 'a', { pending: true, on: true });
  await flip(page, 'a');
  assert.deepEqual(await sent(page), [['a', 'asks']], 'a second click while it waits does nothing');
  await page.evaluate((asks) => window.seat('a', asks), asks);
  await rowIs(page, 'a', { pending: true, on: false });
  await answer(page, 0, 'resolve');
  await rowIs(page, 'a', { pending: false, on: false, error: null });
  await flip(page, 'a');
  await answer(page, 1, 'resolve');
  await rowIs(page, 'a', { pending: false, on: false });
  await page.evaluate((free) => window.seat('a', free), free);
  await rowIs(page, 'a', { on: true });
  await flip(page, 'b');
  assert.deepEqual(await sent(page), [
    ['a', 'asks'],
    ['a', 'free'],
    ['b', 'asks'],
  ]);
  assert.deepEqual(page.errors, []);
});

test('one guest’s switch doesn’t block another’s, and a refusal shows only at its guest', async (t) => {
  const page = await start(t);
  await use(page, offered, [
    ['a', asks],
    ['b', asks],
  ]);
  await network(page, 'b');
  await flip(page, 'a');
  await flip(page, 'b');
  await rowIs(page, 'a', { pending: true });
  await rowIs(page, 'b', { pending: true });
  await answer(page, 1, 'reject', 'The disk is <b>full</b>.');
  await rowIs(page, 'b', { pending: false, on: false, error: 'The disk is <b>full</b>.' });
  await rowIs(page, 'a', { pending: true, error: null });
  await flip(page, 'b');
  await rowIs(page, 'b', { pending: true, error: null });
  await answer(page, 2, 'reject', 'Still full.');
  await rowIs(page, 'b', { error: 'Still full.' });
  await page.evaluate((free) => window.seat('b', free), free);
  await rowIs(page, 'b', { on: true, error: null });
  await answer(page, 0, 'resolve');
  await rowIs(page, 'a', { pending: false, error: null });
  assert.deepEqual(page.errors, []);
});

test('a switch waits a minute for an answer, and a late one still counts', async (t) => {
  const page = await start(t);
  await use(page, offered, [['a', asks]]);
  await network(page, 'a');
  await minuteTakes(page, 200);
  await flip(page, 'a');
  await rowIs(page, 'a', { pending: false, on: false, error: silent });
  await answer(page, 0, 'reject', 'The disk is full.');
  await rowIs(page, 'a', { error: 'The disk is full.' });

  await flip(page, 'a');
  await rowIs(page, 'a', { pending: false, error: silent });
  await answer(page, 1, 'resolve');
  await rowIs(page, 'a', { error: null });

  await flip(page, 'a');
  await rowIs(page, 'a', { pending: false, error: silent });
  await flip(page, 'a');
  await rowIs(page, 'a', { pending: true, error: null });
  await answer(page, 2, 'reject', 'An old answer.');
  await wait(50);
  assert.notEqual((await row(page, 'a')).error, 'An old answer.');
  assert.deepEqual(page.errors, []);
});

test('Go on without asking switches it on again, and hands the focus to the switch', async (t) => {
  const page = await start(t);
  await use(page, offered, [['a', held(true)]]);
  await network(page, 'a');
  await page.evaluate(() => {
    window.at('net', '[data-seat=a] [data-action=guest-work]').focus();
    return true;
  });
  await page.press('Tab');
  await page.press('Enter');
  await page.until(() => window.sent.length === 1);
  assert.deepEqual(await sent(page), [['a', 'free']]);
  await answer(page, 0, 'reject', 'Not yet.');
  await rowIs(page, 'a', { again: true, error: 'Not yet.' });
  await again(page, 'a');
  await page.until(() => window.sent.length === 2);
  await page.evaluate((free) => window.seat('a', free), free);
  await answer(page, 1, 'resolve');
  await rowIs(page, 'a', { on: true, again: false, text: null, error: null });
  await page.until(
    () =>
      window.root.net().activeElement === window.at('net', '[data-seat=a] [data-action=guest-work]')
  );
  assert.deepEqual(page.errors, []);
});

test('the switches work with the keyboard and say whose they are and what they do', async (t) => {
  const page = await start(t);
  await use(page, offered, [
    ['a', { state: 'free', note: 'Only commands ask.' }],
    ['b', held(true)],
  ]);
  await network(page, 'b');
  const inner = (id) =>
    `window.at('net', '[data-seat=${id}] [data-action=guest-work]').shadowRoot.querySelector('input')`;
  assert.deepEqual(await control(page, inner('a')), [
    'switch',
    `${words}: Guest a`,
    'Only commands ask.',
  ]);
  assert.deepEqual(await control(page, inner('b')), [
    'switch',
    `${words}: Guest b`,
    'Paused. Something stopped.',
  ]);
  const button =
    "window.at('net', '[data-seat=b] [data-action=guest-work-again]').shadowRoot.querySelector('button')";
  assert.deepEqual((await control(page, button)).slice(0, 2), [
    'button',
    'Go on without asking: Guest b',
  ]);
  await page.evaluate(() => {
    window.at('net', '[data-seat=a] [data-action=guest-work]').focus();
    return true;
  });
  await page.press(' ');
  await rowIs(page, 'a', { pending: true, on: true });
  assert.deepEqual(await sent(page), [['a', 'asks']]);
  assert.equal(
    await page.evaluate(
      () =>
        window.root.net().activeElement ===
        window.at('net', '[data-seat=a] [data-action=guest-work]')
    ),
    true,
    'the switch keeps the focus while it waits'
  );
  await openInvite(page);
  assert.deepEqual(
    await control(
      page,
      "window.at('invite', '[data-action=guest-work]').shadowRoot.querySelector('input')"
    ),
    ['switch', words, `${right} ${always}`]
  );
  await page.evaluate(() => {
    window.at('invite', '[data-action=guest-work]').focus();
    return true;
  });
  await page.press(' ');
  await choiceIs(page, { on: false });
  assert.deepEqual(page.errors, []);
});

async function chatWith(page, marks, status = 'done') {
  await page.evaluate(
    (marks, status) => {
      const { agent } = window.model;
      const now = Date.now();
      const added = {
        id: 'marked',
        role: 'assistant',
        status,
        createdAt: now,
        parts: marks.map((unasked, index) => ({
          type: 'tool',
          tool: {
            id: `mark-${index}`,
            name: 'bash',
            title: `Step ${index}`,
            input: 'ls',
            output: 'notes.txt',
            status: 'done',
            paths: [],
            ...(unasked === null ? {} : { unasked }),
          },
        })),
      };
      const messages = agent.messages.bind(agent);
      agent.messages = (id) => (id === 'cone-sliccy' ? [...messages(id), added] : messages(id));
      agent.toolLabel = undefined;
      agent.stepLabel = undefined;
      agent.select('cone-sliccy');
      agent.emit('messages', 'cone-sliccy');
      return true;
    },
    marks,
    status
  );
  await page.until(() => !!window.chatPart('[data-id=marked] slicc-status-label')?.textContent);
}

const header =
  "window.chatPart('[data-id=marked] swc-response-status').shadowRoot.querySelector('button')";

for (const [name, marks, status, closed] of [
  ['a single call', [true], 'done', 'Ran without asking · Step 0'],
  ['a group that all did', [true, true], 'done', 'Ran without asking · 2 commands'],
  ['a group where some did', [true, null, true], 'done', '2 of 3 ran without asking · 3 commands'],
  ['a stopped answer', [true], 'stopped', 'Ran without asking · You stopped the response'],
  ['a call that is only truthy', [1, 'true'], 'done', '2 commands'],
]) {
  test(`${name} says so while closed and at each call when open`, async (t) => {
    const page = await start(t);
    await chatWith(page, marks, status);
    await page.until(
      (closed) => window.chatPart('[data-id=marked] slicc-status-label').textContent === closed,
      closed
    );
    await wait(500);
    const [role, label] = await control(page, header);
    assert.deepEqual([role, label], ['button', closed]);
    await page.evaluate(() => {
      window
        .chatPart('[data-id=marked] swc-response-status')
        .shadowRoot.querySelector('button')
        .click();
      return true;
    });
    await page.until(
      () => getComputedStyle(window.chatPart('#run-mark-0 .run-toggle')).visibility === 'visible'
    );
    for (const open of [false, true]) {
      if (open)
        await page.evaluate((count) => {
          for (let index = 0; index < count; index++)
            window.chatPart(`#run-mark-${index} .run-toggle`).click();
          return true;
        }, marks.length);
      for (const [index, mark] of marks.entries()) {
        const wanted = mark === true ? `Step ${index} · Ran without asking` : `Step ${index}`;
        const button = await control(page, `window.chatPart('#run-mark-${index} .run-toggle')`);
        assert.deepEqual(button.slice(0, 2), ['button', wanted]);
      }
    }
    assert.deepEqual(page.errors, []);
  });
}

test('in the demo a guest can be switched on and off, invited, and has a marked call', async (t) => {
  const page = await start(t, { guests: 'work' }, { width: 420, height: 860 });
  await page.until(
    () =>
      window.chatPart('[data-id=gw-2] slicc-status-label')?.textContent ===
      'Ran without asking · Sort the notes by date'
  );
  await network(page, 'seat-lea');
  await rowIs(page, 'seat-mara', { on: true, text: null });
  await rowIs(page, 'seat-ole', { on: false });
  await flip(page, 'seat-ole');
  await rowIs(page, 'seat-ole', { on: true, pending: false });
  await again(page, 'seat-jon');
  await rowIs(page, 'seat-jon', { on: true, again: false, text: null });
  assert.equal(
    await page.evaluate(() => {
      const root = window.root.net().host;
      return root.scrollWidth <= root.clientWidth;
    }),
    true
  );
  await openInvite(page);
  await click(page, 'invite', '[data-action=create-guest-link]');
  await page.until(() => !!window.at('invite', '[data-guest-invite=link]'));
  assert.deepEqual(await page.evaluate(() => window.model.guests.list().at(-1).work), free);
  assert.deepEqual(page.errors, []);
});

for (const [scenario, on, text] of [
  [
    'work-note',
    true,
    'Changes to files there run right away. Each command needs approval in this browser.',
  ],
  ['work-off', false, 'Work without asking is turned off in this demo.'],
]) {
  test(`the demo’s ${scenario} shows its sentence in the invite`, async (t) => {
    const page = await start(t, { guests: scenario });
    await network(page, 'seat-lea');
    await openInvite(page);
    const now = await choice(page);
    assert.equal(now.on, on);
    assert.equal(now.disabled, !on);
    assert.equal(now.text, on ? `${text} ${always}` : text);
    assert.deepEqual(page.errors, []);
  });
}
