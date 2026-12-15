import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import { launch } from './chrome.mjs';

const chrome = await launch();
after(() => chrome.close());

async function open(t, width, height) {
  const page = await chrome.page(t);
  await page.send('Emulation.setDeviceMetricsOverride', {
    width,
    height,
    deviceScaleFactor: 1,
    mobile: width <= 420,
  });
  t.after(() => page.send('Emulation.clearDeviceMetricsOverride').catch(() => {}));
  await page.goto(`/ui/?${new URLSearchParams({ delay: '0', color: 'light' })}`);
  await page.until(() => window.ready === true && window.app.dock.api.panels.length > 0);
  await page.evaluate(() => {
    window.sent = () =>
      window
        .$('slicc-app', 'slicc-dock', 'slicc-chat')
        ?.shadowRoot.querySelector('.message.user[data-id=k-u2]');
    window.shown = (node, found = []) => {
      if (node.nodeType === Node.TEXT_NODE) {
        const text = node.textContent.trim();
        const range = document.createRange();
        range.selectNodeContents(node);
        const box = range.getBoundingClientRect();
        const holder = node.parentElement;
        if (text && box.width > 0 && box.height > 0)
          found.push({
            text,
            width: Math.round(box.width),
            clipped: holder.scrollWidth > holder.clientWidth + 1,
          });
        return found;
      }
      if (node instanceof HTMLSlotElement) {
        const assigned = node.assignedNodes({ flatten: true });
        for (const child of assigned.length ? assigned : node.childNodes)
          window.shown(child, found);
        return found;
      }
      for (const child of (node.shadowRoot ?? node).childNodes) window.shown(child, found);
      return found;
    };
  });
  return page;
}

for (const [width, height] of [
  [1280, 800],
  [420, 860],
]) {
  test(`a sent message shows each attachment's name and its size, error or Secret label at ${width} px`, async (t) => {
    const page = await open(t, width, height);
    await page.evaluate(() => window.model.agent.select('cone-kitchen'));
    await page.until(() => window.sent()?.querySelectorAll('.attachment').length === 5);
    await page.until(() => {
      const box = window.sent().getBoundingClientRect();
      return box.width > 0 && box.right <= innerWidth;
    });
    const tiles = await page.evaluate(() =>
      [...window.sent().querySelectorAll('.attachment')].map((tile) => {
        const pieces = window.shown(tile);
        return {
          kind: tile.dataset.kind,
          error: tile.hasAttribute('data-error'),
          name: tile.querySelector('.name').textContent,
          detail: tile.querySelector('.size').textContent,
          seen: pieces.map((piece) => piece.text).join(''),
          narrowest: Math.min(...pieces.map((piece) => piece.width)),
          clipped: pieces.filter((piece) => piece.clipped).map((piece) => piece.text),
        };
      })
    );
    const expected = [
      ['image', false, 'forecast-card.png', '47 KB'],
      ['text', false, 'notes.txt', '214 B'],
      ['file', false, 'spec-v1.pdf', '1.1 MB'],
      ['secret', false, 'UPSTREAM_TOKEN', 'Secret'],
      ['file', true, 'recording.mov', 'Too large: attachments are limited to 100 MB'],
    ];
    assert.deepEqual(
      tiles.map(({ kind, error, name, detail, seen, clipped }) => ({
        kind,
        error,
        name,
        detail,
        seen: seen.replace(/\s+/g, ''),
        clipped,
      })),
      expected.map(([kind, error, name, detail]) => ({
        kind,
        error,
        name,
        detail,
        seen: `${name}${detail}`.replace(/\s+/g, ''),
        clipped: [],
      }))
    );
    for (const tile of tiles) assert.ok(tile.narrowest > 0, JSON.stringify(tile));
  });
}
