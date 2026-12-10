import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import { launch } from './chrome.mjs';

const chrome = await launch();
after(() => chrome.close());

async function open(t, color = 'light') {
  const page = await chrome.page(t);
  await page.goto(`/ui/?${new URLSearchParams({ delay: '5', color })}`);
  await page.until(() => window.ready === true && window.app.dock.api.panels.length > 0);
  return page;
}

test('the invented pictures and favicons are flat fills, with no violet', async (t) => {
  const page = await open(t);
  const images = await page.evaluate(() => {
    const data = JSON.stringify([
      window.model.agent.list().map((agent) => window.model.agent.messages(agent.id)),
      window.model.browser.list(),
    ]);
    return [...data.matchAll(/data:image\/svg\+xml;charset=utf-8,([^"\\]+)/g)].map((match) =>
      decodeURIComponent(match[1])
    );
  });
  assert.ok(images.length >= 7);
  const hue = (hex) => {
    const [r, g, b] = [1, 3, 5].map((at) => Number.parseInt(hex.slice(at, at + 2), 16) / 255);
    const max = Math.max(r, g, b);
    const range = max - Math.min(r, g, b);
    if (range < 0.1) return null;
    const turn =
      max === r ? (g - b) / range : max === g ? (b - r) / range + 2 : (r - g) / range + 4;
    return (turn * 60 + 360) % 360;
  };
  const violet = images.flatMap((svg) =>
    [...svg.matchAll(/fill="(#[0-9a-f]{6})"/gi)]
      .map((match) => match[1])
      .filter((hex) => {
        const h = hue(hex);
        return h !== null && h >= 240 && h <= 320;
      })
  );
  assert.deepEqual(
    images.filter((svg) => /gradient/i.test(svg)),
    []
  );
  assert.deepEqual(violet, []);
  assert.deepEqual(page.errors, []);
});

for (const color of ['light', 'dark']) {
  test(`the status sprinkle dots take the positive and notice colours of the ${color} theme`, async (t) => {
    const page = await open(t, color);
    await page.evaluate(() => {
      window.model.agent.select('cone-kitchen');
      return true;
    });
    await page.until(
      () =>
        !!window.app.dock
          .content('chat:cone-kitchen')
          ?.shadowRoot?.querySelector('slicc-sprinkle[sprinkle=status]')
          ?.shadowRoot?.querySelector('iframe')?.srcdoc
    );
    const probe = await page.evaluate(async () => {
      const frame = document.createElement('iframe');
      frame.srcdoc = window.app.dock
        .content('chat:cone-kitchen')
        .shadowRoot.querySelector('slicc-sprinkle[sprinkle=status]')
        .shadowRoot.querySelector('iframe').srcdoc;
      await new Promise((resolve) => {
        frame.onload = resolve;
        document.body.append(frame);
      });
      const doc = frame.contentDocument;
      const token = (name) => {
        const node = doc.createElement('div');
        node.style.background = `var(${name})`;
        doc.body.append(node);
        const value = getComputedStyle(node).backgroundColor;
        node.remove();
        return value;
      };
      const result = {
        dots: [...doc.querySelectorAll('.row > .dot')].map(
          (dot) => getComputedStyle(dot).backgroundColor
        ),
        positive: token('--s2-positive'),
        notice: token('--s2-notice'),
      };
      frame.remove();
      return result;
    });
    assert.notEqual(probe.positive, 'rgba(0, 0, 0, 0)');
    assert.notEqual(probe.notice, 'rgba(0, 0, 0, 0)');
    assert.deepEqual(probe.dots, [probe.positive, probe.notice, probe.positive]);
    assert.deepEqual(page.errors, []);
  });
}
