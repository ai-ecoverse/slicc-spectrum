import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import { launch } from './chrome.mjs';

const chrome = await launch();
after(() => chrome.close());

async function open(t, params = {}) {
  const page = await chrome.page(t);
  await page.goto(`/ui/?${new URLSearchParams({ delay: '0', color: 'light', ...params })}`);
  await page.until(() => window.ready === true && window.app.dock.api.panels.length > 0);
  await page.evaluate(() => {
    window.drag = (target, file) => {
      const data = new DataTransfer();
      data.items.add(file);
      for (const type of ['dragenter', 'dragover'])
        target.dispatchEvent(
          new DragEvent(type, {
            dataTransfer: data,
            bubbles: true,
            composed: true,
            cancelable: true,
            clientX: 10,
            clientY: 10,
          })
        );
      return true;
    };
    window.insets = (zone) => {
      const box = zone.getBoundingClientRect();
      const pane = zone.offsetParent.getBoundingClientRect();
      return [
        box.left - pane.left,
        box.top - pane.top,
        pane.right - box.right,
        pane.bottom - box.bottom,
      ].map(Math.round);
    };
  });
  return page;
}

test('dragging files over the chat shows a drop zone that covers the pane with an even inset', async (t) => {
  const page = await open(t);
  await page.evaluate(() =>
    window.drag(
      window.$('slicc-app', 'slicc-dock', 'slicc-chat', '.log'),
      new File(['tide tables\n'], 'tides.txt', { type: 'text/plain' })
    )
  );
  await page.until(
    () => !!window.$('slicc-app', 'slicc-dock', 'slicc-chat', 'swc-dropzone[dragged]')
  );
  assert.deepEqual(
    await page.evaluate(() =>
      window.insets(window.$('slicc-app', 'slicc-dock', 'slicc-chat', 'swc-dropzone'))
    ),
    [8, 8, 8, 8]
  );
});

test('dragging a zip over the Freezer shows a drop zone that covers the pane with an even inset', async (t) => {
  const page = await open(t, { import: 'v6' });
  await page.evaluate(() => window.app.show('freezer'));
  await page.until(() => !!window.app.dock.content('freezer')?.shadowRoot?.querySelector('.list'));
  await page.evaluate(() =>
    window.drag(
      window.app.dock.content('freezer').shadowRoot.querySelector('.list'),
      new File(['PK'], 'slicc-6.zip', { type: 'application/zip' })
    )
  );
  await page.until(
    () => !!window.app.dock.content('freezer').shadowRoot.querySelector('swc-dropzone[dragged]')
  );
  assert.deepEqual(
    await page.evaluate(() =>
      window.insets(window.app.dock.content('freezer').shadowRoot.querySelector('swc-dropzone'))
    ),
    [8, 8, 8, 8]
  );
});
