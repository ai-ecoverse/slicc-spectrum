import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { after, before, test } from 'node:test';
import { setTimeout as sleep } from 'node:timers/promises';
import { launch } from './chrome.mjs';

const chrome = await launch();
after(() => chrome.close());

const fixturePage = `<!DOCTYPE html><html><head><title>Tide tables</title></head><body><h1>Tide tables</h1><p>High water at 06:12.</p><script>
  const name = new URLSearchParams(location.search).get('name');
  const report = (data) => fetch('/report?name=' + encodeURIComponent(name), { method: 'POST', mode: 'no-cors', body: JSON.stringify(data) });
  const attempt = (fn) => {
    try {
      return { value: fn() };
    } catch (error) {
      return { error: error.name };
    }
  };
  report({
    kind: 'load',
    origin: self.origin,
    storage: attempt(() => {
      localStorage.setItem('tide', 'high');
      return localStorage.getItem('tide');
    }),
    cookie: attempt(() => {
      document.cookie = 'tide=high; path=/';
      return document.cookie.includes('tide=high');
    }),
    parentDocument: attempt(() => parent.document.title),
  });
  const attack = () => {
    const forged = [
      { type: 'slicc-lick', action: 'forged', data: { from: 'page' }, target: null },
      { type: 'slicc-frame', id: 'forged', op: 'open', args: [{ url: location.href, rect: { x: 0, y: 0, width: 10, height: 10 } }] },
      { type: 'slicc-frame-annotations', frame: 'forged', annotations: [{ id: 'forged', kind: 'page' }] },
      { type: 'slicc-frame-result', id: 'forged', value: 'forged' },
      { type: 'slicc-call', id: 'forged', method: 'setState', args: [{ forged: true }] },
      { type: 'slicc-reload' },
    ];
    const targets = [parent, top];
    for (let index = 0; index < top.frames.length; index++) targets.push(top.frames[index]);
    for (const target of targets) for (const message of forged) target.postMessage(message, '*');
    const documents = [];
    for (let index = 0; index < top.frames.length; index++) documents.push(attempt(() => top.frames[index].document.title));
    report({ kind: 'attack', frames: top.frames.length, documents, topDocument: attempt(() => top.document.title) });
  };
  addEventListener('message', (event) => {
    if (event.source !== parent) return;
    const data = event.data || {};
    if (data.type === 'slicc-framebuster:pins') report({ kind: 'pins', pins: data.annotations });
    if (data.do === 'send') parent.postMessage({ type: 'slicc-framebuster:batch', v: 1, annotations: data.annotations }, '*');
    if (data.do === 'attack') attack();
  });
</script></body></html>`;

const reports = new Map();
const fixture = createServer((request, response) => {
  const url = new URL(request.url, 'http://127.0.0.1');
  const headers = {
    'cross-origin-embedder-policy': 'require-corp',
    'cross-origin-resource-policy': 'cross-origin',
    'cache-control': 'no-store',
  };
  if (url.pathname === '/report') {
    let body = '';
    request.on('data', (chunk) => {
      body += chunk;
    });
    request.on('end', () => {
      const name = url.searchParams.get('name');
      reports.set(name, [...(reports.get(name) ?? []), JSON.parse(body)]);
      response.writeHead(204, headers).end();
    });
    return;
  }
  if (url.pathname !== '/tides.html') return response.writeHead(404, headers).end();
  response
    .writeHead(200, { ...headers, 'content-type': 'text/html; charset=utf-8' })
    .end(fixturePage);
});
let origin = '';
before(async () => {
  await new Promise((done) => fixture.listen(0, '127.0.0.1', done));
  origin = `http://127.0.0.1:${fixture.address().port}`;
});
after(() => new Promise((done) => fixture.close(done)));

const reported = async (name, kind) => {
  for (let tries = 0; tries < 200; tries++) {
    const found = (reports.get(name) ?? []).filter((entry) => entry.kind === kind);
    if (found.length) return found;
    await sleep(25);
  }
  throw new Error(`no ${kind} report from ${name}`);
};

const sprinkleHtml = `<!DOCTYPE html><html><head><title>Review</title></head><body><p>Review</p><script>
  window.got = [];
  window.shut = [];
  if (slicc.frame) {
    slicc.frame.on('annotations', (batch) => got.push(batch));
    slicc.frame.on('closed', (event) => shut.push(event.frame));
  }
  addEventListener('message', async (event) => {
    if (event.source !== parent || event.data?.type !== 'frame-probe') return;
    let answer;
    try {
      answer = { value: await new Function('return (async () => {' + event.data.code + '})()')() };
    } catch (error) {
      answer = { error: error.message };
    }
    parent.postMessage({ type: 'frame-probe', key: event.data.key, ...answer }, '*');
  });
</script></body></html>`;

async function open(t, { port = true, component = true, refuse = null } = {}) {
  const page = await chrome.page(t);
  await page.goto(`/ui/?${new URLSearchParams({ delay: '5', color: 'light' })}`);
  await page.until(() => window.ready === true);
  await page.evaluate(
    (html, port, component, refuse) => {
      const sprinkles = window.model.sprinkles;
      const list = sprinkles.list.bind(sprinkles);
      sprinkles.list = () => [
        ...list(),
        {
          id: 'review',
          name: 'review',
          title: 'Review',
          icon: 'scan-eye',
          agentId: 'cone-sliccy',
          html,
        },
      ];
      window.licks = [];
      const send = sprinkles.send.bind(sprinkles);
      sprinkles.send = (id, payload) => {
        window.licks.push({ id, payload });
        send(id, payload);
      };
      window.frameLog = [];
      if (port) {
        sprinkles.frameOpen = async (id, frame) => {
          window.frameLog.push({ op: 'open', id, ...frame });
          if (refuse) throw new Error(refuse);
          return { allowed: frame.frame };
        };
        sprinkles.frameClose = (id, frame) => window.frameLog.push({ op: 'close', id, frame });
      }
      window.framebusters = [];
      if (component && !customElements.get('slicc-framebuster')) {
        customElements.define(
          'slicc-framebuster',
          class extends HTMLElement {
            static observedAttributes = ['src'];
            #frame = document.createElement('iframe');
            #request = null;
            constructor() {
              super();
              this.#frame.setAttribute('sandbox', 'allow-scripts allow-same-origin allow-forms');
              this.#frame.setAttribute('referrerpolicy', 'no-referrer');
              this.#frame.style.cssText = 'display:block;width:100%;height:100%;border:0';
              this.attachShadow({ mode: 'closed' }).append(this.#frame);
              this.log = [];
              window.framebusters.push(this);
              addEventListener('message', (event) => {
                if (event.source !== this.#frame.contentWindow) return;
                if (event.data?.type !== 'slicc-framebuster:batch' || !this.#request) return;
                const { id, frameName, url, origin } = this.#request;
                this.dispatchEvent(
                  new CustomEvent('slicc-framebuster-annotations', {
                    bubbles: true,
                    detail: { id, frameName, url, origin, annotations: event.data.annotations },
                  })
                );
              });
            }
            async attributeChangedCallback(name, old, src) {
              this.log.push({ src, host: typeof this.host?.allow === 'function' });
              if (src.includes('refuse-me')) {
                this.dispatchEvent(
                  new CustomEvent('slicc-framebuster-refused', {
                    bubbles: true,
                    detail: { id: 'r', frameName: 'r', url: src, reason: 'invalid-url' },
                  })
                );
                return;
              }
              const id = crypto.randomUUID();
              const request = {
                id,
                frameName: `slicc-framebuster-${id}`,
                url: src,
                origin: new URL(src).origin,
              };
              try {
                this.allowed = await this.host.allow(request);
              } catch {
                this.dispatchEvent(
                  new CustomEvent('slicc-framebuster-refused', {
                    bubbles: true,
                    detail: { ...request, reason: 'host-refused' },
                  })
                );
                return;
              }
              this.#request = request;
              this.#frame.name = request.frameName;
              this.#frame.src = src;
            }
            disconnectedCallback() {
              if (this.#request) this.host.release(this.#request);
              this.#request = null;
            }
            show(annotations) {
              this.pins = annotations;
              this.#frame.contentWindow?.postMessage(
                { type: 'slicc-framebuster:pins', v: 1, annotations },
                '*'
              );
            }
            refuse(reason) {
              this.dispatchEvent(
                new CustomEvent('slicc-framebuster-refused', { bubbles: true, detail: { reason } })
              );
            }
            tell(message) {
              this.#frame.contentWindow.postMessage(message, '*');
            }
          }
        );
      }
      const element = document.createElement('slicc-sprinkle');
      element.style.cssText =
        'position:fixed;top:40px;left:60px;width:480px;height:360px;z-index:9';
      element.sprinkle = 'review';
      element.model = window.model;
      document.body.append(element);
      window.review = element;
      window.probe = (code) =>
        new Promise((resolve) => {
          const frame = element.shadowRoot?.querySelector('.stage > iframe');
          if (!frame?.contentWindow) return resolve(null);
          const key = Math.random();
          const listen = (event) => {
            if (event.source !== frame.contentWindow || event.data?.type !== 'frame-probe') return;
            if (event.data.key !== key) return;
            removeEventListener('message', listen);
            resolve(event.data);
          };
          addEventListener('message', listen);
          frame.contentWindow.postMessage({ type: 'frame-probe', key, code }, '*');
          setTimeout(() => {
            removeEventListener('message', listen);
            resolve(null);
          }, 3000);
        });
      window.paged = () =>
        [...element.shadowRoot.querySelectorAll('slicc-framebuster')].map((node) => {
          const box = node.getBoundingClientRect();
          const stage = element.shadowRoot.querySelector('.stage > iframe').getBoundingClientRect();
          return {
            id: node.dataset.frame,
            src: node.getAttribute('src'),
            label: node.getAttribute('label'),
            parent: node.parentElement.className,
            rect: [box.left - stage.left, box.top - stage.top, box.width, box.height],
          };
        });
      return true;
    },
    sprinkleHtml,
    port,
    component,
    refuse
  );
  await page.until(async () => (await window.probe('return 1'))?.value === 1);
  const run = async (code) => {
    const answer = await page.evaluate((code) => window.probe(code), code);
    assert.ok(answer, `no answer to ${code}`);
    return answer.error ? { error: answer.error } : answer.value;
  };
  return { page, run };
}

const pin = (id, comment, extra = {}) => ({
  id,
  kind: 'element',
  url: 'https://tides.example/',
  title: 'Tide tables',
  target: {
    name: 'High water',
    tag: 'p',
    selector: 'p',
    rect: { x: 8, y: 60, width: 300, height: 20 },
  },
  comment,
  createdAt: '2026-03-01T10:00:00.000Z',
  ...extra,
});

test('a sprinkle frames a page outside its sandbox, at its rect, and gets annotation batches back', async (t) => {
  const { page, run } = await open(t);
  const url = `${origin}/tides.html?name=framed`;
  const id = await run(
    `return slicc.frame.open({ url: ${JSON.stringify(url)}, rect: { x: 24, y: 32, width: 300, height: 200 } });`
  );
  assert.match(id, /^frame-/);
  const [opened] = await page.evaluate(() => window.frameLog);
  assert.deepEqual(opened, { op: 'open', id: 'review', frame: id, url, name: opened.name });
  assert.match(opened.name, /^slicc-framebuster-[0-9a-f-]{36}$/);
  assert.deepEqual(
    await page.evaluate(() => ({
      log: window.framebusters[0].log,
      allowed: window.framebusters[0].allowed,
    })),
    { log: [{ src: url, host: true }], allowed: { allowed: id } }
  );
  assert.deepEqual(await page.evaluate(() => window.paged()), [
    {
      id,
      src: url,
      label: `Page from ${new URL(origin).host}`,
      parent: 'stage',
      rect: [24, 32, 300, 200],
    },
  ]);

  const [load] = await reported('framed', 'load');
  assert.deepEqual(load, {
    kind: 'load',
    origin,
    storage: { value: 'high' },
    cookie: { value: true },
    parentDocument: { error: 'SecurityError' },
  });

  await run(`
    const nested = document.createElement('iframe');
    nested.src = ${JSON.stringify(`${origin}/tides.html?name=nested`)};
    document.body.append(nested);`);
  const [inside] = await reported('nested', 'load');
  assert.equal(inside.origin, 'null');
  assert.equal(inside.storage.error, 'SecurityError');
  assert.equal(inside.cookie.error, 'SecurityError');

  await page.evaluate(
    (batch) => window.framebusters[0].tell({ do: 'send', annotations: batch }),
    [
      pin('a1', 'The time is wrong'),
      { id: 'no-kind' },
      { id: '', kind: 'page' },
      { id: 'x'.repeat(65), kind: 'page' },
      { id: 'huge', kind: 'page', comment: 'x'.repeat(70000) },
      'text',
      pin('a2', 'Say which harbour', { kind: 'text', text: 'High water' }),
    ]
  );
  await page.until(async () => (await window.probe('return got.length'))?.value === 1);
  assert.deepEqual(await run('return got;'), [
    {
      frame: id,
      annotations: [
        pin('a1', 'The time is wrong'),
        pin('a2', 'Say which harbour', { kind: 'text', text: 'High water' }),
      ],
    },
  ]);
  await page.evaluate(() =>
    window.framebusters[0].tell({ do: 'send', annotations: [{ id: 'bad' }, 'nope'] })
  );
  await page.evaluate(() =>
    window.framebusters[0].tell({ do: 'send', annotations: { id: 'one' } })
  );
  await page.evaluate(() =>
    window.framebusters[0].tell({
      do: 'send',
      annotations: Array.from({ length: 210 }, (_, index) => ({ id: `p${index}`, kind: 'page' })),
    })
  );
  await page.until(async () => (await window.probe('return got.length'))?.value === 2);
  const many = await run('return got[1].annotations.map((entry) => entry.id);');
  assert.equal(many.length, 200);
  assert.equal(many.at(-1), 'p199');
  assert.deepEqual(await page.evaluate(() => window.licks), []);

  assert.equal(
    await run(
      `return slicc.frame.move(${JSON.stringify(id)}, { x: 0, y: 0, width: 480, height: 360 });`
    ),
    undefined
  );
  await page.until(() => window.paged()[0]?.rect.join() === '0,0,480,360');
  assert.equal(
    await run(
      `return slicc.frame.show(${JSON.stringify(id)}, [${JSON.stringify(pin('a1', 'The time is wrong'))}, { id: 'bad' }]);`
    ),
    undefined
  );
  const [pins] = await reported('framed', 'pins');
  assert.deepEqual(pins.pins, [pin('a1', 'The time is wrong')]);

  const old = await page.evaluate(() => window.framebusters.length);
  assert.equal(await run(`return slicc.frame.close(${JSON.stringify(id)});`), undefined);
  await page.until(() => window.paged().length === 0);
  assert.deepEqual(
    (await page.evaluate(() => window.frameLog)).map((entry) => entry.op),
    ['open', 'close']
  );
  await page.evaluate(() =>
    window.framebusters[0].dispatchEvent(
      new CustomEvent('slicc-framebuster-annotations', {
        detail: { annotations: [{ id: 'late', kind: 'page' }] },
      })
    )
  );
  assert.equal(await run('return got.length;'), 2);
  assert.equal(await page.evaluate(() => window.framebusters.length), old);
  assert.deepEqual(
    await run(`return slicc.frame.close(${JSON.stringify(id)}).catch((error) => error.message);`),
    'There is no such page frame.'
  );
  assert.deepEqual(page.errors, []);
});

test('the framed page reaches neither the sprinkle nor SLICC', async (t) => {
  const { page, run } = await open(t);
  const url = `${origin}/tides.html?name=attacker`;
  const id = await run(
    `return slicc.frame.open({ url: ${JSON.stringify(url)}, rect: { x: 0, y: 0, width: 200, height: 120 } });`
  );
  await reported('attacker', 'load');
  const before = await page.evaluate(() => location.href);
  await page.evaluate(() => window.framebusters[0].tell({ do: 'attack' }));
  const [attack] = await reported('attacker', 'attack');
  assert.deepEqual(attack, {
    kind: 'attack',
    frames: 0,
    documents: [],
    topDocument: { error: 'SecurityError' },
  });
  await sleep(300);
  assert.deepEqual(await run('return { got, shut };'), { got: [], shut: [] });
  assert.deepEqual(await page.evaluate(() => window.licks), []);
  assert.deepEqual(
    (await page.evaluate(() => window.frameLog)).map((entry) => [entry.op, entry.frame]),
    [['open', id]]
  );
  assert.equal(
    await page.evaluate(() => window.model.sprinkles.call('review', 'getState', [])),
    null
  );
  assert.equal(await page.evaluate(() => location.href), before);
  assert.deepEqual(await page.evaluate(() => window.paged().map((entry) => entry.id)), [id]);
  assert.equal(await run('return 2;'), 2);
});

test('open refuses what it should, and frames close with the sprinkle frame', async (t) => {
  const { page, run } = await open(t);
  const url = `${origin}/tides.html?name=limits`;
  const rect = '{ x: 0, y: 0, width: 160, height: 100 }';
  const refused = await run(`
    const why = (options) => slicc.frame.open(options).then((id) => 'opened ' + id, (error) => error.message);
    return {
      empty: await why({ url: '', rect: ${rect} }),
      number: await why({ url: 42, rect: ${rect} }),
      script: await why({ url: 'javascript:alert(1)', rect: ${rect} }),
      user: await why({ url: ${JSON.stringify(url.replace('http://', 'http://who:pw@'))}, rect: ${rect} }),
      relative: await why({ url: '/tides.html', rect: ${rect} }),
      rect: await why({ url: ${JSON.stringify(url)}, rect: { x: 0, y: 0, width: 'wide', height: 80 } }),
      tiny: await why({ url: ${JSON.stringify(url)}, rect: { x: 0, y: 0, width: 20, height: 20 } }),
      outside: await why({ url: ${JSON.stringify(url)}, rect: { x: 400, y: 0, width: 300, height: 200 } }),
      below: await why({ url: ${JSON.stringify(url)}, rect: { x: 0, y: 300, width: 300, height: 200 } }),
      none: await why(),
      unknown: await slicc.frame.close('frame-nope').catch((error) => error.message),
      odd: await new Promise((resolve) => {
        addEventListener('message', function listen(event) {
          if (event.data?.type !== 'slicc-frame-result' || event.data.id !== 'odd') return;
          removeEventListener('message', listen);
          resolve(event.data.error);
        });
        parent.postMessage({ type: 'slicc-frame', id: 'odd', op: 'navigate', args: [] }, '*');
      }),
      listener: (() => { try { slicc.frame.on('load', () => {}); } catch (error) { return error.name; } })(),
      clone: await slicc.frame.open({ url: ${JSON.stringify(url)}, rect: ${rect}, then: () => {} }).catch((error) => error.name),
    };`);
  assert.deepEqual(refused, {
    empty: 'slicc.frame.open needs an absolute http or https URL.',
    number: 'slicc.frame.open needs an absolute http or https URL.',
    script: 'slicc.frame.open needs an absolute http or https URL.',
    user: 'slicc.frame.open needs an absolute http or https URL.',
    relative: 'slicc.frame.open needs an absolute http or https URL.',
    rect: 'slicc.frame needs a rect of finite numbers: { x, y, width, height }.',
    tiny: 'A page frame needs at least 120 by 80 pixels inside the sprinkle.',
    outside: 'A page frame needs at least 120 by 80 pixels inside the sprinkle.',
    below: 'A page frame needs at least 120 by 80 pixels inside the sprinkle.',
    none: 'slicc.frame.open needs an absolute http or https URL.',
    unknown: 'There is no such page frame.',
    odd: 'slicc.frame has no such call.',
    listener: 'TypeError',
    clone: 'DataCloneError',
  });
  const own = await page.evaluate(() => location.origin);
  assert.equal(
    await run(
      `return slicc.frame.open({ url: ${JSON.stringify(`${own}/ui/`)}, rect: ${rect} }).catch((error) => error.message);`
    ),
    "A page frame can't show SLICC itself."
  );
  const ids = [];
  for (let index = 0; index < 4; index++)
    ids.push(await run(`return slicc.frame.open({ url: ${JSON.stringify(url)}, rect: ${rect} });`));
  assert.equal(
    await run(
      `return slicc.frame.open({ url: ${JSON.stringify(url)}, rect: ${rect} }).catch((error) => error.message);`
    ),
    'A sprinkle can open at most 4 page frames.'
  );
  await page.until(() => window.paged().length === 4);
  assert.equal(
    await run(
      `return slicc.frame.move(${JSON.stringify(ids[0])}, { x: 470, y: 0, width: 300, height: 200 }).catch((error) => error.message);`
    ),
    'A page frame needs at least 120 by 80 pixels inside the sprinkle.'
  );
  assert.deepEqual((await page.evaluate(() => window.paged()))[0].rect, [0, 0, 160, 100]);
  await page.evaluate(() => {
    window.review.readonly = true;
  });
  await page.until(() => window.paged().length === 0);
  assert.deepEqual((await run('return shut;')).sort(), [...ids].sort());
  assert.equal(
    await run(
      `return slicc.frame.open({ url: ${JSON.stringify(url)}, rect: ${rect} }).catch((error) => error.message);`
    ),
    'read-only'
  );
  await page.evaluate(() => {
    window.review.readonly = false;
  });
  const kept = await run(
    `return slicc.frame.open({ url: ${JSON.stringify(url)}, rect: ${rect} });`
  );
  await page.until(() => window.paged().length === 1);
  await run('setTimeout(() => location.reload(), 10); return true;');
  await page.until(() => window.paged().length === 0);
  await page.until(async () => (await window.probe('return 1'))?.value === 1);
  const closes = (await page.evaluate(() => window.frameLog)).filter(
    (entry) => entry.op === 'close'
  );
  assert.deepEqual(closes.map((entry) => entry.frame).sort(), [...ids, kept].sort());
  const last = await run(
    `return slicc.frame.open({ url: ${JSON.stringify(url)}, rect: ${rect} });`
  );
  await page.until(() => window.paged().length === 1);
  await page.evaluate(() => window.review.remove());
  assert.equal(
    (await page.evaluate(() => window.frameLog)).filter((entry) => entry.op === 'close').at(-1)
      .frame,
    last
  );
  assert.deepEqual(page.errors, []);
});

test('without the port, the bridge has no slicc.frame', async (t) => {
  const { run } = await open(t, { port: false });
  assert.equal(await run('return typeof slicc.frame;'), 'undefined');
});

test('without the component, open rejects and asks the port nothing', async (t) => {
  const { page, run } = await open(t, { component: false });
  assert.equal(
    await run(
      `return slicc.frame.open({ url: ${JSON.stringify(`${origin}/tides.html?name=missing`)}, rect: { x: 0, y: 0, width: 160, height: 100 } }).catch((error) => error.message);`
    ),
    'There is no page frame here.'
  );
  assert.deepEqual(await page.evaluate(() => window.frameLog), []);
});

test('a port that refuses the page rejects open and renders nothing', async (t) => {
  const { page, run } = await open(t, { refuse: 'This page is not allowed here.' });
  assert.equal(
    await run(
      `return slicc.frame.open({ url: ${JSON.stringify(`${origin}/tides.html?name=refused`)}, rect: { x: 0, y: 0, width: 160, height: 100 } }).catch((error) => error.message);`
    ),
    'This page is not allowed here.'
  );
  assert.deepEqual(await page.evaluate(() => window.paged()), []);
  assert.deepEqual(
    (await page.evaluate(() => window.frameLog)).map((entry) => entry.op),
    ['open']
  );
});

test('a frame the component refuses rejects open, or closes and tells the sprinkle', async (t) => {
  const { page, run } = await open(t);
  assert.equal(
    await run(
      `return slicc.frame.open({ url: ${JSON.stringify(`${origin}/tides.html?name=refuse-me`)}, rect: { x: 0, y: 0, width: 160, height: 100 } }).catch((error) => error.message);`
    ),
    'The page frame was refused: invalid-url.'
  );
  assert.deepEqual(await page.evaluate(() => [window.paged(), window.frameLog]), [[], []]);
  const id = await run(
    `return slicc.frame.open({ url: ${JSON.stringify(`${origin}/tides.html?name=later`)}, rect: { x: 0, y: 0, width: 160, height: 100 } });`
  );
  await page.evaluate(() => window.framebusters.at(-1).refuse('same-origin-document'));
  await page.until(() => window.paged().length === 0);
  assert.deepEqual(await run('return shut;'), [id]);
  assert.deepEqual(
    (await page.evaluate(() => window.frameLog)).map((entry) => [entry.op, entry.frame]),
    [
      ['open', id],
      ['close', id],
    ]
  );
});

test('freezing the owner cone closes its page frames at once', async (t) => {
  const { page, run } = await open(t);
  const id = await run(
    `return slicc.frame.open({ url: ${JSON.stringify(`${origin}/tides.html?name=frozen`)}, rect: { x: 0, y: 0, width: 160, height: 100 } });`
  );
  await page.until(() => window.paged().length === 1);
  await page.evaluate(() => window.model.agent.freeze('cone-sliccy'));
  await page.until(() => window.paged().length === 0);
  assert.deepEqual(await run('return shut;'), [id]);
  assert.deepEqual(
    (await page.evaluate(() => window.frameLog)).map((entry) => [entry.op, entry.frame]),
    [
      ['open', id],
      ['close', id],
    ]
  );
});

test('a sprinkle that navigates its own frame away closes its page frames', async (t) => {
  const { page, run } = await open(t);
  const id = await run(
    `return slicc.frame.open({ url: ${JSON.stringify(`${origin}/tides.html?name=left`)}, rect: { x: 0, y: 0, width: 160, height: 100 } });`
  );
  await page.until(() => window.paged().length === 1);
  await sleep(300);
  assert.equal(await page.evaluate(() => window.paged().length), 1);
  await run(
    `setTimeout(() => location.assign(${JSON.stringify(`${origin}/elsewhere`)}), 10); return true;`
  );
  await page.until(() => window.paged().length === 0);
  assert.deepEqual(
    (await page.evaluate(() => window.frameLog)).map((entry) => [entry.op, entry.frame]),
    [
      ['open', id],
      ['close', id],
    ]
  );
});

test('a sprinkle that opens a frame while it loads keeps it, also after its own reload', async (t) => {
  const { page } = await open(t);
  await page.evaluate((url) => {
    const sprinkles = window.model.sprinkles;
    const list = sprinkles.list.bind(sprinkles);
    const early = `<!DOCTYPE html><html><head><title>Early</title></head><body><script>
      window.early = slicc.frame.open({ url: ${JSON.stringify(url)}, rect: { x: 0, y: 0, width: 160, height: 100 } });
      addEventListener('message', (event) => {
        if (event.source === parent && event.data?.type === 'reload-early') location.reload();
      });
    </script></body></html>`;
    sprinkles.list = () => [
      ...list().filter((entry) => entry.id !== 'review'),
      {
        id: 'review',
        name: 'review',
        title: 'Review',
        icon: 'scan-eye',
        agentId: 'cone-sliccy',
        html: early,
      },
    ];
    window.review.requestUpdate();
    window.review.remove();
    document.body.append(window.review);
  }, `${origin}/tides.html?name=early`);
  await page.until(() => window.paged().length === 1);
  await sleep(500);
  assert.equal(await page.evaluate(() => window.paged().length), 1);
  const first = await page.evaluate(() => window.paged()[0].id);
  await page.evaluate(() =>
    window.review.shadowRoot
      .querySelector('.stage > iframe')
      .contentWindow.postMessage({ type: 'reload-early' }, '*')
  );
  await page.until((first) => window.paged().length === 1 && window.paged()[0].id !== first, first);
  await sleep(500);
  assert.equal(await page.evaluate(() => window.paged().length), 1);
  assert.deepEqual(
    (await page.evaluate(() => window.frameLog)).map((entry) => entry.op),
    ['open', 'close', 'open']
  );
});
