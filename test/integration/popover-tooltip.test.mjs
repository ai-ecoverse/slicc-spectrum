import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import { launch } from './chrome.mjs';

const chrome = await launch();
after(() => chrome.close());

const tools = `<title>Harbor tools</title>
<link rel="icon" href="anchor">
<button id="tides" data-action="tides" style="height:80px">Show the tides</button>`;

async function open(t, params = {}) {
  const page = await chrome.page(t);
  await page.goto(`/ui/?${new URLSearchParams({ delay: '5', color: 'light', ...params })}`);
  await page.until(() => window.ready === true);
  await page.until(() => window.$('slicc-app', 'slicc-dock')?.api.panels.length > 0);
  return page;
}

async function click(page, find) {
  const spot = await page.evaluate((find) => {
    const rect = new Function(`return ${find}`)().getBoundingClientRect();
    return { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 };
  }, find);
  for (const type of ['mousePressed', 'mouseReleased'])
    await page.send('Input.dispatchMouseEvent', {
      type,
      x: spot.x,
      y: spot.y,
      button: 'left',
      clickCount: 1,
    });
}

const tip = (root) => {
  const node = window.$('slicc-app', root);
  const popover = node.shadowRoot.querySelector('swc-popover');
  const tooltip = [...node.shadowRoot.querySelectorAll('swc-tooltip')].find(
    (item) => item.getAttribute('for') === popover.getAttribute('for')
  );
  return {
    popover: popover.open,
    tooltip: tooltip.open,
    shown: tooltip.matches(':popover-open'),
    disabled: tooltip.disabled,
  };
};

async function escapeFromSurface(page, root) {
  await page.evaluate((root) => {
    window
      .$('slicc-app', root)
      .shadowRoot.querySelector('swc-popover')
      .shadowRoot.querySelector('.swc-Popover')
      .focus();
    return true;
  }, root);
  await page.press('Escape');
  await page.until((root) => {
    const node = window.$('slicc-app', root);
    const popover = node.shadowRoot.querySelector('swc-popover');
    return !popover.open && !popover.shadowRoot.querySelector('.swc-Popover:popover-open');
  }, root);
  await page.evaluate(() => new Promise((resolve) => setTimeout(() => resolve(true), 600)));
}

test("a toolbar dip's tooltip stays shut while its dropdown is open and while Escape closes it from the surface", async (t) => {
  const page = await open(t);
  await page.until(() => !!window.$('slicc-app', 'slicc-dock', 'slicc-chat'));
  await page.evaluate((source) => {
    const agent = window.model.agent;
    const messages = agent.messages.bind(agent);
    const reply = {
      id: 'tip-a',
      role: 'assistant',
      status: 'done',
      parts: [{ type: 'text', text: `\`\`\`shtml=toolbar\n${source}\n\`\`\`` }],
      createdAt: Date.now(),
    };
    agent.messages = (id) => (id === 'cone-sliccy' ? [...messages(id), reply] : messages(id));
    agent.emit('messages', 'cone-sliccy');
    return true;
  }, tools);
  await page.until(
    () => !!window.$('slicc-app', 'slicc-dip-toolbar', '[data-action="toolbar-dip"]')
  );
  for (let round = 0; round < 2; round++) {
    await click(
      page,
      "window.$('slicc-app', 'slicc-dip-toolbar', '[data-action=\"toolbar-dip\"]')"
    );
    await page.until(
      () =>
        !!window
          .$('slicc-app', 'slicc-dip-toolbar', '.tool-menu slicc-dip')
          ?.shadowRoot.querySelector('iframe')
    );
    const opened = await page.evaluate(new Function(`return (${tip})('slicc-dip-toolbar')`));
    await escapeFromSurface(page, 'slicc-dip-toolbar');
    assert.deepEqual(page.errors, []);
    assert.deepEqual(opened, { popover: true, tooltip: false, shown: false, disabled: true });
    assert.deepEqual(await page.evaluate(new Function(`return (${tip})('slicc-dip-toolbar')`)), {
      popover: false,
      tooltip: false,
      shown: false,
      disabled: false,
    });
  }
  assert.deepEqual(page.errors, []);
});

test("the follow chip's tooltip stays shut while its popover is open and while Escape closes it from the surface", async (t) => {
  const page = await open(t, { follow: 'control' });
  await page.until(() => !!window.$('slicc-app', 'slicc-follow', '#chip'));
  await click(page, "window.$('slicc-app', 'slicc-follow', '#chip')");
  await page.until(() => window.$('slicc-app', 'slicc-follow', 'swc-popover').open);
  const opened = await page.evaluate(new Function(`return (${tip})('slicc-follow')`));
  await escapeFromSurface(page, 'slicc-follow');
  assert.deepEqual(page.errors, []);
  assert.deepEqual(opened, { popover: true, tooltip: false, shown: false, disabled: true });
  assert.deepEqual(await page.evaluate(new Function(`return (${tip})('slicc-follow')`)), {
    popover: false,
    tooltip: false,
    shown: false,
    disabled: false,
  });
  assert.deepEqual(page.errors, []);
});

const nested = (root, inside) => {
  const node = window.$('slicc-app', root).shadowRoot.querySelector(inside);
  for (const type of ['swc-open', 'swc-after-open', 'swc-close', 'swc-after-close'])
    node.dispatchEvent(new CustomEvent(type, { bubbles: true, composed: true }));
  return true;
};

test("open/close events from inside a popover leave its trigger's tooltip and the dropdown alone", async (t) => {
  const page = await open(t);
  await page.until(() => !!window.$('slicc-app', 'slicc-dock', 'slicc-chat'));
  await page.evaluate((source) => {
    const agent = window.model.agent;
    const messages = agent.messages.bind(agent);
    const reply = {
      id: 'tip-n',
      role: 'assistant',
      status: 'done',
      parts: [{ type: 'text', text: `\`\`\`shtml=toolbar\n${source}\n\`\`\`` }],
      createdAt: Date.now(),
    };
    agent.messages = (id) => (id === 'cone-sliccy' ? [...messages(id), reply] : messages(id));
    agent.emit('messages', 'cone-sliccy');
    return true;
  }, tools);
  await page.until(
    () => !!window.$('slicc-app', 'slicc-dip-toolbar', '[data-action="toolbar-dip"]')
  );
  await click(page, "window.$('slicc-app', 'slicc-dip-toolbar', '[data-action=\"toolbar-dip\"]')");
  await page.until(
    () =>
      !!window
        .$('slicc-app', 'slicc-dip-toolbar', '.tool-menu slicc-dip')
        ?.shadowRoot.querySelector('iframe')
  );
  await page.evaluate((tip) => {
    window.tipState = tip;
    return true;
  }, tip.toString());
  await page.evaluate(nested, 'slicc-dip-toolbar', '.tool-foot');
  await page.evaluate(() => new Promise((resolve) => setTimeout(() => resolve(true), 300)));
  assert.deepEqual(
    await page.evaluate(() => ({
      ...new Function(`return (${window.tipState})('slicc-dip-toolbar')`)(),
      menu: !!window.$('slicc-app', 'slicc-dip-toolbar', '.tool-menu'),
    })),
    { popover: true, tooltip: false, shown: false, disabled: true, menu: true }
  );
  await escapeFromSurface(page, 'slicc-dip-toolbar');
  assert.deepEqual(
    await page.evaluate(() => new Function(`return (${window.tipState})('slicc-dip-toolbar')`)()),
    { popover: false, tooltip: false, shown: false, disabled: false }
  );
  await page.goto(`/ui/?${new URLSearchParams({ delay: '5', color: 'light', follow: 'control' })}`);
  await page.until(() => window.ready === true && !!window.$('slicc-app', 'slicc-follow', '#chip'));
  await click(page, "window.$('slicc-app', 'slicc-follow', '#chip')");
  await page.until(() => window.$('slicc-app', 'slicc-follow', 'swc-popover').open);
  await page.evaluate(nested, 'slicc-follow', 'swc-popover .panel');
  assert.deepEqual(
    await page.evaluate((tip) => new Function(`return (${tip})('slicc-follow')`)(), tip.toString()),
    { popover: true, tooltip: false, shown: false, disabled: true }
  );
  assert.deepEqual(page.errors, []);
});
