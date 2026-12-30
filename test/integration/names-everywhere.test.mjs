import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import { launch } from './chrome.mjs';

const chrome = await launch();
after(() => chrome.close());

const wear = (cone, scoop, guest) => ({ cone, scoop, guest });
const hidden = wear('har\u200dbor', 'quiet\u00a0ot\u200bter', 'Ma\u2060ra');
const marked = wear('harU+200Dbor', 'quietU+00A0otU+200Bter', 'MaU+2060ra');
const plain = wear('harbor', 'quiet-otter', 'Mara');
const emoji = wear('\u{1F469}\u200d\u{1F4BB} dev', '\u2764\ufe0f care', '\u{1F469}\u200d\u{1F4BB}');

const cases = [
  ['hidden characters in names are marked', hidden, marked],
  ['ordinary names look the same', plain, plain],
  ['an emoji stays whole', emoji, emoji],
];

async function rename(page, names) {
  await page.evaluate((names) => {
    const { agent } = window.model;
    window.names = {
      'cone-harbor': names.cone,
      'scoop-otter': names.scoop,
      'cone-kv-spike': names.cone,
      'scoop-tide-check': names.scoop,
    };
    const named = (item) => {
      const name = window.names[item.id];
      return name ? { ...item, name } : item;
    };
    for (const method of ['list', 'frozen']) {
      const all = agent[method].bind(agent);
      agent[method] = () => all().map(named);
    }
    window.panel = (id) => window.app.dock.content(id)?.shadowRoot;
    window.squeeze = (node) => node?.textContent.replace(/[\t\n ]+/g, ' ').trim() ?? null;
    window.question = () => window.$('slicc-app', 'slicc-confirm')?.shadowRoot;
    window.tab = (id) => window.app.dock.api.getPanel(id)?.title ?? null;
    return true;
  }, names);
}

async function open(t, names, query = {}) {
  const page = await chrome.page(t);
  await page.goto(`/ui/?${new URLSearchParams({ delay: '5', color: 'light', ...query })}`);
  await page.until(() => window.ready === true && window.app.dock.api.panels.length > 0);
  await rename(page, names);
  await page.evaluate(() => {
    window.app.requestUpdate();
    window.model.agent.select('cone-harbor');
    return true;
  });
  await page.until(() => !!window.app.dock.api.getPanel('chat:cone-harbor'));
  return page;
}

const show = (page, id) =>
  page.evaluate((id) => {
    window.app.show(id);
    return true;
  }, id);

async function spoken(page) {
  const { nodes } = await page.send('Accessibility.getFullAXTree');
  return nodes
    .filter((node) => !node.ignored)
    .map((node) => `${node.role?.value}: ${node.name?.value ?? ''}`);
}

async function hears(page, line) {
  const lines = await spoken(page);
  assert.ok(lines.includes(line), `${line}\n${lines.join('\n')}`);
}

async function asked(page, title) {
  await page.until(() => window.question()?.querySelector('dialog')?.open);
  assert.equal(await page.evaluate(() => window.question().querySelector('h2').textContent), title);
  await hears(page, `alertdialog: ${title}`);
}

const answer = (page) =>
  page.evaluate(() => {
    window.question().querySelector('swc-button[data-action]').click();
    return true;
  });

for (const [title, names, shown] of cases) {
  test(`${title} when a cone is deleted, and that cone goes`, async (t) => {
    const page = await open(t, names);
    await page.evaluate(() => {
      const { agent } = window.model;
      const freeze = agent.freeze.bind(agent);
      window.gone = [];
      agent.freeze = (id) => {
        window.gone.push(id);
        freeze(id);
      };
      const picker = window.$('slicc-app', 'header sp-picker');
      picker.value = window
        .$('slicc-app')
        .shadowRoot.querySelector('sp-menu-item[data-action=delete-cone]').value;
      picker.dispatchEvent(new Event('change', { bubbles: true }));
      return true;
    });
    await asked(page, `Delete cone ${shown.cone}?`);
    await answer(page);
    await page.until(() => window.gone.length > 0);
    assert.deepEqual(await page.evaluate(() => window.gone), ['cone-harbor']);
    assert.deepEqual(page.errors, []);
  });

  test(`${title} in the Freezer, and Remove takes the right row`, async (t) => {
    const page = await open(t, names);
    await page.evaluate(() => {
      const { agent } = window.model;
      window.discarded = [];
      agent.discard = (id) => window.discarded.push(id);
      const frozen = agent.frozen;
      agent.frozen = () =>
        frozen().map((row) => {
          if (row.id === 'cone-kv-spike') return { ...row, title: '' };
          if (row.id === 'scoop-tide-check')
            return { ...row, title: row.name, thawedAs: 'cone-harbor' };
          return row;
        });
      window.app.show('freezer');
      window.frozenRow = (id) => window.panel('freezer')?.querySelector(`.row[data-id="${id}"]`);
      return true;
    });
    await page.until(() => !!window.frozenRow('cone-kv-spike'));
    assert.deepEqual(
      await page.evaluate(() => {
        const cone = window.frozenRow('cone-kv-spike');
        const scoop = window.frozenRow('scoop-tide-check');
        return {
          titles: [cone, scoop].flatMap((row) => {
            const title = row.querySelector('.title');
            return [title.textContent, title.title];
          }),
          thawed: scoop.querySelector('[data-meta=thawed]').textContent,
          actions: [...cone.querySelectorAll('swc-action-button')].map((button) =>
            button.getAttribute('accessible-label')
          ),
          tips: [...cone.querySelectorAll('swc-tooltip')].map((tip) => tip.textContent),
        };
      }),
      {
        titles: [shown.cone, shown.cone, shown.scoop, shown.scoop],
        thawed: `thawed as ${shown.cone}`,
        actions: [`Thaw ${shown.cone} (no messages yet)`, `Remove ${shown.cone} (no messages yet)`],
        tips: [`Thaw ${shown.cone} (no messages yet)`, `Remove ${shown.cone} (no messages yet)`],
      }
    );
    await page.evaluate(() =>
      window.frozenRow('cone-kv-spike').querySelector('[data-action=remove]').click()
    );
    await asked(page, `Remove ${shown.cone} (no messages yet) from the Freezer?`);
    await answer(page);
    await page.until(() => window.discarded.length > 0);
    assert.deepEqual(await page.evaluate(() => window.discarded), ['cone-kv-spike']);
    assert.deepEqual(page.errors, []);
  });

  test(`${title} in the browser panel, and Stop reaches that agent`, async (t) => {
    const page = await open(t, names, { browser: 'idle' });
    await page.evaluate(() => {
      window.stopped = [];
      window.model.agent.stop = (id) => window.stopped.push(id);
      window.app.show('browser');
      return true;
    });
    await page.until(
      () => !!window.panel('browser')?.querySelector('li[data-id=tab-pull] .driver')
    );
    assert.equal(
      await page.evaluate(() =>
        window.squeeze(window.panel('browser').querySelector('li[data-id=tab-pull] .driver'))
      ),
      `Last used by ${shown.scoop}`
    );
    await page.evaluate(() => {
      window.model.browser.record({ tabId: 'tab-pull', agentId: 'scoop-otter', kind: 'scroll' });
      return true;
    });
    await page.until(
      () => !!window.panel('browser').querySelector('li[data-id=tab-pull] [data-action=stop-agent]')
    );
    assert.deepEqual(
      await page.evaluate(() => {
        const card = window.panel('browser').querySelector('li[data-id=tab-pull]');
        const light = card.querySelector('.driving swc-status-light');
        return [
          window.squeeze(card.querySelector('[data-action=stop-agent]')),
          window.squeeze(light),
          light.title,
        ];
      }),
      [
        `Stop ${shown.scoop}`,
        `${shown.scoop} is using this tab`,
        `${shown.scoop} is using this tab`,
      ]
    );
    await hears(page, `button: Stop ${shown.scoop}`);
    await page.evaluate(() =>
      window.panel('browser').querySelector('li[data-id=tab-pull] .window').click()
    );
    await page.until(() => !!window.panel('browser').querySelector('.detail .driving'));
    assert.deepEqual(
      await page.evaluate(() => {
        const detail = window.panel('browser').querySelector('.detail');
        return [
          window.squeeze(detail.querySelector('.driving swc-status-light')),
          window.squeeze(detail.querySelector('.actions .who')).replace(/ \d+:\d+.*$/, ''),
        ];
      }),
      [`Watching ${shown.scoop}`, shown.scoop]
    );
    await page.evaluate(() =>
      window.panel('browser').querySelector('.detail [data-action=stop-agent]').click()
    );
    assert.deepEqual(await page.evaluate(() => window.stopped), ['scoop-otter']);
    assert.deepEqual(page.errors, []);
  });

  test(`${title} in the @ suggestions, and the message keeps the real name`, async (t) => {
    const page = await open(t, names);
    await page.evaluate(() => {
      window.composer = () =>
        window.app.dock.content('chat:cone-harbor')?.shadowRoot.querySelector('slicc-composer');
      window.area = () =>
        window
          .composer()
          ?.shadowRoot.querySelector('swc-prompt-field')
          ?.shadowRoot?.querySelector('textarea');
      window.options = () => [
        ...(window.composer().shadowRoot.querySelectorAll('.popup[data-kind=mention] .item') ?? []),
      ];
      return true;
    });
    await page.until(() => !!window.area() && window.area().getBoundingClientRect().width > 0);
    assert.equal(await page.evaluate(() => window.area().placeholder), `Message ${shown.cone}`);
    await page.evaluate(() => {
      window.area().focus();
      return true;
    });
    await page.insert('Ask @');
    await page.until(() => window.options().length > 0);
    const options = await page.evaluate(() =>
      window.options().map((item) => [item.dataset.value, item.querySelector('.label').textContent])
    );
    const at = options.findIndex(([value]) => value === names.scoop);
    assert.deepEqual(options[at], [names.scoop, `@${shown.scoop}`]);
    await hears(page, `option: @${shown.scoop} scoop`);
    for (let step = 0; step < at; step++) await page.press('ArrowDown');
    await page.press('Tab');
    await page.until((text) => window.area().value === text, `Ask @${names.scoop} `);
    await page.insert('to stop');
    await page.press('Enter');
    await page.until((text) => {
      const { agent } = window.model;
      return [...agent.messages('cone-harbor'), ...agent.queue('cone-harbor')].some(
        (message) => message.role === 'user' && message.text === text
      );
    }, `Ask @${names.scoop} to stop`);
    assert.deepEqual(page.errors, []);
  });

  test(`${title} where memories, terminals, files and changes name an agent`, async (t) => {
    const page = await open(t, names);
    await page.evaluate(() => {
      const { memory } = window.model;
      const scopes = memory.scopes.bind(memory);
      memory.scopes = () =>
        scopes().map((scope) => ({ ...scope, label: window.names[scope.id] ?? scope.label }));
      window.app.show('memory');
      return true;
    });
    await page.until(
      () => !!window.panel('memory')?.querySelector('sp-menu-item[value=cone-harbor]')
    );
    assert.equal(
      await page.evaluate(() =>
        window
          .panel('memory')
          .querySelector('sp-menu-item[value=cone-harbor]')
          .itemText.replace(/^\s+|[\t\n ]+$/g, '')
      ),
      shown.cone
    );
    await page.until(() => !!window.panel('memory').querySelector('.row [data-scope=cone-harbor]'));
    assert.equal(
      await page.evaluate(() =>
        window
          .panel('memory')
          .querySelector('.row [data-scope=cone-harbor]')
          .getAttribute('aria-label')
      ),
      `${shown.cone} only`
    );
    await page.evaluate(() => {
      const { terminals } = window.model;
      const list = terminals.list.bind(terminals);
      terminals.list = () => list().map((item) => ({ ...item, agentId: 'scoop-otter' }));
      window.app.show('terminal:term-1');
      window.app.show('changes');
      window.app.open('file', '/workspace/harbor/src/lib/retry.ts');
      window.app.open('diff', '/workspace/harbor/src/lib/retry.ts');
      return true;
    });
    const path = '/workspace/harbor/src/lib/retry.ts';
    await page.until(
      (path) =>
        !!window.panel('terminal:term-1')?.querySelector('.owner') &&
        !!window.panel('changes')?.querySelector(`li[data-path="${path}"]`) &&
        / by /.test(window.panel(`file:${path}`)?.querySelector('.bar')?.textContent) &&
        / by /.test(window.panel(`diff:${path}`)?.querySelector('.bar')?.textContent),
      path
    );
    assert.deepEqual(
      await page.evaluate((path) => {
        const row = window.panel('changes').querySelector(`li[data-path="${path}"]`);
        const by = (id) =>
          window
            .squeeze(window.panel(id).querySelector('.bar'))
            .match(/ by (.*?)(?= Diff| Unified|$)/)[1];
        return {
          owner: window.squeeze(window.panel('terminal:term-1').querySelector('.owner')),
          where: window.squeeze(row.querySelector('.where')).split(' · ').at(-1),
          row: row.title,
          file: by(`file:${path}`),
          diff: window.squeeze(window.panel(`diff:${path}`).querySelector('.bar > .label')),
        };
      }, path),
      {
        owner: `Driven by ${shown.scoop}`,
        where: shown.scoop,
        row: `${path}, added by ${shown.scoop}`,
        file: shown.scoop,
        diff: `Added by ${shown.scoop}`,
      }
    );
    assert.deepEqual(page.errors, []);
  });

  test(`${title} in panel tabs and rails, and panel list keeps the real names`, async (t) => {
    const page = await open(t, names);
    await page.evaluate(() => {
      const { agent, sprinkles } = window.model;
      const list = sprinkles.list.bind(sprinkles);
      sprinkles.list = () => [
        ...list(),
        {
          id: 'cone-harbor/tides',
          name: 'tides',
          title: 'Tides',
          icon: 'waves',
          agentId: 'cone-harbor',
          html: '<p>Low tide at noon</p>',
        },
      ];
      agent.select('cone-sliccy');
      window.app.requestUpdate();
      window.app.show('sprinkle:cone-harbor/tides');
      return true;
    });
    await page.until(() => !!window.tab('sprinkle:cone-harbor/tides'));
    assert.deepEqual(
      await page.evaluate(() => [
        window.tab('chat:cone-harbor'),
        window.tab('sprinkle:cone-harbor/tides'),
        window
          .$('slicc-app', '[data-surface="sprinkle:cone-harbor/tides"]')
          .getAttribute('accessible-label'),
      ]),
      [shown.cone, `${shown.cone} / Tides`, `${shown.cone} / Tides, shown`]
    );
    await hears(page, `tab: ${shown.cone}`);
    const listed = await page.evaluate(async () => {
      const { panelCommand } = await import('/dist/slicc-ui.js');
      const { stdout } = panelCommand(window.app, ['panel', 'list', '--json'], { agentId: null });
      return JSON.parse(stdout)
        .filter(({ id }) => id === 'chat:cone-harbor' || id === 'sprinkle:cone-harbor/tides')
        .map(({ title }) => title);
    });
    assert.deepEqual(listed.sort(), [names.cone, `${names.cone} / Tides`].sort());
    assert.deepEqual(page.errors, []);
  });

  test(`${title} in the chat of a cone`, async (t) => {
    const page = await open(t, names);
    await page.evaluate((names) => {
      const { agent } = window.model;
      const messages = agent.messages.bind(agent);
      const now = Date.now();
      agent.messages = (id) =>
        id === 'cone-harbor'
          ? [
              {
                id: 'n-guest',
                role: 'user',
                origin: 'guest',
                from: names.guest,
                seat: 'seat-mara',
                text: 'Is the pier open?',
                createdAt: now - 5000,
              },
              {
                id: 'n-agent',
                role: 'user',
                origin: 'agent',
                from: names.scoop,
                text: 'Check the tides',
                createdAt: now - 4000,
              },
              {
                id: 'n-reply',
                role: 'assistant',
                status: 'done',
                createdAt: now - 3000,
                parts: [
                  { type: 'delegation', kind: 'feed', scoop: names.scoop, text: 'Sent the tides' },
                  { type: 'delegation', kind: 'drop', scoop: `${names.scoop}!`, text: 'Done' },
                ],
              },
              {
                id: 'n-done',
                role: 'lick',
                channel: 'scoop-notify',
                title: `${names.scoop} (scout)`,
                text: `[scoop ${names.scoop} (scout) completed]`,
                createdAt: now - 2000,
              },
              {
                id: 'n-ask',
                role: 'lick',
                channel: 'sudo-request',
                title: names.scoop,
                text: 'wants to run this with sudo',
                body: 'apt install jq',
                state: 'pending',
                createdAt: now - 1000,
              },
            ]
          : messages(id);
      agent.emit('messages', 'cone-harbor');
      window.turn = (id) =>
        window.panel('chat:cone-harbor').querySelector(`swc-conversation-turn[data-id=${id}]`);
      return true;
    }, names);
    await page.until(() => ['n-guest', 'n-agent', 'n-reply', 'n-ask'].every(window.turn));
    assert.deepEqual(
      await page.evaluate(() => {
        const chat = window.panel('chat:cone-harbor');
        const labels = ['n-guest', 'n-agent', 'n-reply', 'n-ask'].map((id) =>
          window.turn(id).getAttribute('accessible-label')
        );
        const button = chat.querySelector('.delegation [data-action=open-scoop]');
        const event = chat.querySelector('[data-id=n-done]').closest('.event, .message');
        return {
          labels,
          who: ['n-guest', 'n-agent', 'n-ask'].map(
            (id) => window.turn(id).querySelector('.who').textContent
          ),
          scoop: [
            button.textContent,
            button.getAttribute('accessible-label'),
            button.dataset.target,
          ],
          gone: chat.querySelector('.delegation[data-kind=drop] code').textContent,
          done: [
            event.querySelector('.who').textContent,
            event.querySelector('.lick-head .text').textContent,
          ],
        };
      }),
      {
        labels: [
          `Message from ${shown.guest}`,
          `Request from ${shown.scoop}`,
          `Reply from ${shown.cone}`,
          `Permission request from ${shown.scoop}`,
        ],
        who: [`From ${shown.guest}`, shown.scoop, shown.scoop],
        scoop: [shown.scoop, `Open the ${shown.scoop} chat`, 'scoop-otter'],
        gone: `${shown.scoop}!`,
        done: [`${shown.scoop} (scout)`, `Scoop ${shown.scoop} finished`],
      }
    );
    assert.deepEqual(page.errors, []);
  });

  test(`${title} for guests in Network, and Revoke takes the right seat`, async (t) => {
    const page = await open(t, names, { guests: 'on', 'guest-files': 'on' });
    await page.evaluate((guest) => {
      const { guests } = window.model;
      const list = guests.list.bind(guests);
      guests.list = () =>
        list().map((seat) => (seat.id === 'seat-ole' ? { ...seat, label: guest } : seat));
      window.revoked = [];
      guests.revoke = async (id) => window.revoked.push(id);
      window.seat = () => window.panel('network')?.querySelector('[data-seat=seat-ole]');
      window.app.show('network');
      return true;
    }, names.guest);
    await page.until(() => !!window.seat());
    assert.deepEqual(
      await page.evaluate(() => {
        const name = window.seat().querySelector('.name');
        const label = (action) =>
          window.seat().querySelector(`[data-action=${action}]`).getAttribute('accessible-label');
        return [
          name.textContent,
          name.title,
          window.seat().querySelector('[data-seat-cone]').textContent,
          label('share-folder'),
          label('revoke-guest'),
        ];
      }),
      [
        shown.guest,
        shown.guest,
        `on ${shown.cone}`,
        `Share a folder with ${shown.guest}`,
        `Revoke ${shown.guest}`,
      ]
    );
    await page.evaluate(() => window.seat().querySelector('[data-action=revoke-guest]').click());
    await asked(page, `Revoke ${shown.guest}?`);
    await answer(page);
    await page.until(() => window.revoked.length > 0);
    assert.deepEqual(await page.evaluate(() => window.revoked), ['seat-ole']);
    assert.deepEqual(page.errors, []);
  });

  test(`${title} above the page and in Monitor`, async (t) => {
    const page = await open(t, names, { live: 'screen' });
    await page.evaluate((names) => {
      const { live, monitor } = window.model;
      live.add({ ...live.items()[0], asker: names.cone });
      const snapshot = monitor.snapshot.bind(monitor);
      monitor.snapshot = () => {
        const now = snapshot();
        const rows = [{ name: 'node', meta: '', status: 'warn', badges: [names.scoop] }];
        return { ...now, sections: [{ id: 'processes', label: 'Processes', rows }] };
      };
      window.app.show('monitor');
      return true;
    }, names);
    await page.until(() => !!window.panel('monitor')?.querySelector('.badges swc-badge'));
    assert.deepEqual(
      await page.evaluate(() => {
        const live = window.$('slicc-app', 'slicc-live').shadowRoot.querySelector('.text');
        return [
          live.querySelector('.detail').textContent,
          live.title.split(' · ')[2],
          window.panel('monitor').querySelector('.badges swc-badge').textContent,
        ];
      }),
      [` · Entire screen · ${shown.cone}`, shown.cone, shown.scoop]
    );
    assert.deepEqual(page.errors, []);
  });

  for (const [gate, note] of [
    ['off', `You’re chatting with ${shown.cone} as ${shown.guest}.`],
    ['cone', `${shown.cone} reviews what you send before it reaches the agent.`],
  ]) {
    test(`${title} in a guest’s own chat with the message gate ${gate}`, async (t) => {
      const page = await chrome.page(t);
      await page.goto(`/guest/?${new URLSearchParams({ delay: '5' })}`);
      await page.until(() => window.ready === true);
      await page.evaluate(
        (names, gate) => {
          const list = window.port.list.bind(window.port);
          window.port.list = () => list().map((agent) => ({ ...agent, name: names.cone }));
          const { seat } = window.model;
          const gates = { ...seat.gates, messages: gate };
          window.model.seat = { ...seat, label: names.guest, gates };
          window.composer = () => window.$('slicc-chat', 'slicc-composer');
          window.chat.requestUpdate();
          window.composer().requestUpdate();
          return true;
        },
        names,
        gate
      );
      await page.until(
        (text) =>
          window.composer().shadowRoot.querySelector('swc-prompt-field')?.placeholder === text,
        `Message ${shown.cone}`
      );
      const [cone, said] = await page.evaluate(() => [
        window.chat.shadowRoot.querySelector('[data-seat-cone]').textContent,
        window.composer().shadowRoot.querySelector('[data-seat-note]').textContent,
      ]);
      assert.equal(cone, shown.cone);
      assert.ok(said.startsWith(note), said);
      assert.deepEqual(page.errors, []);
    });
  }

  test(`${title} in the rest of the invite dialog and when a folder is shared`, async (t) => {
    const page = await open(t, names, { guests: 'from-invite', 'guest-files': 'on' });
    await page.evaluate(() => {
      window.invite = () => window.$('slicc-app', 'slicc-guest-invite');
      window.inInvite = (selector) => window.invite()?.shadowRoot.querySelector(selector);
      window.app.show('network');
      return true;
    });
    await page.until(
      () => !!window.panel('network')?.querySelector('[data-action=invite-guest]:not([disabled])')
    );
    await page.evaluate(() =>
      window.panel('network').querySelector('[data-action=invite-guest]').click()
    );
    await page.until(() => !!window.inInvite('[data-from-invite]'));
    await page.evaluate((names) => {
      const invite = window.invite();
      invite.dropped = names.cone;
      invite.label = names.guest;
      return invite.updateComplete.then(() => true);
    }, names);
    const [note, dropped] = await page.evaluate(() => [
      window.inInvite('[data-from-invite]').textContent,
      window.inInvite('[data-dropped]').textContent,
    ]);
    assert.ok(note.includes(`print. ${shown.cone} still knows what came before`), note);
    assert.equal(
      dropped,
      `The folders you chose were removed because they belong to ${shown.cone}.`
    );
    await page.evaluate(() => window.inInvite('[data-action=create-guest-link]').click());
    await page.until(() => !!window.inInvite('[data-guest-link]'));
    assert.equal(
      await page.evaluate(() => window.inInvite('#title').textContent),
      `Link for ${shown.guest}`
    );
    await page.evaluate(() => window.inInvite('[data-action=done-guest]').click());
    await page.until(() => !window.invite());
    assert.deepEqual(
      await page.evaluate((guest) => {
        const made = window.model.guests.list().find(({ label }) => label === guest);
        window
          .panel('network')
          .querySelector(`[data-seat="${made.id}"] [data-action=share-folder]`)
          .click();
        return made.agentId;
      }, names.guest),
      'cone-harbor'
    );
    await page.until(() => !!window.$('slicc-app', 'slicc-guest-share', 'dialog[open]'));
    assert.deepEqual(page.errors, []);
  });

  test(`${title} on the toolbar’s tools and when a program asks for a value`, async (t) => {
    const page = await open(t, names, { vault: 'request' });
    await page.evaluate((names) => {
      const { agent, vault } = window.model;
      const messages = agent.messages.bind(agent);
      const reply = {
        id: 'n-tool',
        role: 'assistant',
        status: 'done',
        parts: [
          {
            type: 'text',
            text: '```shtml=toolbar\n<title>Tides</title><p>Low tide at noon</p>\n```',
          },
        ],
        createdAt: Date.now(),
      };
      agent.messages = (id) => (id === 'cone-harbor' ? [...messages(id), reply] : messages(id));
      agent.emit('messages', 'cone-harbor');
      const status = vault.status.bind(vault);
      vault.status = () => {
        const now = status();
        const waiting = now.waiting.map((request) => ({ ...request, tag: names.scoop }));
        return { ...now, waiting };
      };
      window.asked = () => window.$('slicc-app', 'slicc-value-request', '[data-asked]');
      window.$('slicc-app', 'slicc-value-request').requestUpdate();
      return true;
    }, names);
    await page.until(
      (text) => window.asked()?.textContent.trim() === text,
      `${shown.scoop} asks for TIDE_STATION_TOKEN`
    );
    await page.until(() => !!window.$('slicc-app', 'slicc-dip-toolbar', '.tools'));
    assert.equal(
      await page.evaluate(() =>
        window.$('slicc-app', 'slicc-dip-toolbar', '.tools').getAttribute('aria-label')
      ),
      `Tools from ${shown.cone}`
    );
    assert.deepEqual(page.errors, []);
  });
}

for (const [title, names, shown] of cases.slice(0, 2)) {
  test(`${title} when a folder is shared with a guest and in the secrets activity`, async (t) => {
    const page = await open(t, names, { guests: 'on', 'guest-files': 'on', vault: 'secrets' });
    await page.evaluate((names) => {
      const { guests, vault } = window.model;
      const seats = guests.list.bind(guests);
      guests.list = () => seats().map((seat) => ({ ...seat, label: names.guest }));
      const list = vault.list.bind(vault);
      vault.list = () => {
        const now = list();
        return { ...now, audit: now.audit.map((entry) => ({ ...entry, tag: names.scoop })) };
      };
      window.secrets = () =>
        window.panel('settings')?.querySelector('slicc-secrets')?.shadowRoot ?? null;
      window.app.show('network');
      window.app.show('settings');
      return true;
    }, names);
    await page.until(() => !!window.secrets()?.querySelector('li[data-seq] .by'));
    assert.deepEqual(
      await page.evaluate(() => [
        ...new Set(
          [...window.secrets().querySelectorAll('li[data-seq] .by')].map((by) => by.textContent)
        ),
      ]),
      [`by ${shown.scoop}`]
    );
    assert.ok(
      await page.evaluate(
        (name) => window.secrets().textContent.includes(`, last by ${name} with `),
        shown.scoop
      )
    );
    await page.until(() => !!window.panel('network')?.querySelector('[data-action=share-folder]'));
    await page.evaluate(() =>
      window.panel('network').querySelector('[data-action=share-folder]').click()
    );
    await page.until(() => !!window.$('slicc-app', 'slicc-guest-share', '#title'));
    assert.equal(
      await page.evaluate(() => window.$('slicc-app', 'slicc-guest-share', '#title').textContent),
      `Share a folder with ${shown.guest}`
    );
    assert.deepEqual(page.errors, []);
  });
}

test('a tab restored from an older layout marks its name', async (t) => {
  const page = await open(t, plain);
  await page.evaluate((name) => {
    window.app.dock.api.getPanel('chat:cone-harbor').api.setTitle(name);
    return true;
  }, hidden.cone);
  await page.evaluate(() => {
    window.app.requestUpdate();
    return window.app.updateComplete.then(() => true);
  });
  await page.until((title) => window.tab('chat:cone-harbor') === title, marked.cone);
  assert.deepEqual(page.errors, []);
});

test('typing the mark in an @ mention finds no agent by it', async (t) => {
  const page = await open(t, hidden);
  await page.evaluate(() => {
    window.composer = () =>
      window.app.dock.content('chat:cone-harbor')?.shadowRoot.querySelector('slicc-composer');
    window.area = () =>
      window
        .composer()
        ?.shadowRoot.querySelector('swc-prompt-field')
        ?.shadowRoot?.querySelector('textarea');
    return true;
  });
  await page.until(() => !!window.area() && window.area().getBoundingClientRect().width > 0);
  await page.evaluate(() => {
    window.area().focus();
    return true;
  });
  await page.insert('@200');
  await page.until(() => window.composer().popup?.query === '200');
  assert.deepEqual(await page.evaluate(() => window.composer().popup.items), []);
  assert.deepEqual(page.errors, []);
});
