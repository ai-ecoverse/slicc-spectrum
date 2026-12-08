import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import { launch } from './chrome.mjs';

const chrome = await launch();
after(() => chrome.close());

const PNG = Uint8Array.from(
  atob(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg=='
  ),
  (char) => char.charCodeAt(0)
);

async function openUi(t, params = {}) {
  const page = await chrome.page(t);
  await page.goto(`/ui/?${new URLSearchParams({ delay: '0', color: 'light', ...params })}`);
  await page.until(() => window.ready === true);
  await page.until(() => window.$('slicc-app', 'slicc-dock')?.api.panels.length > 0);
  await page.evaluate(() => {
    const composer = () => window.$('slicc-app', 'slicc-dock', 'slicc-chat', 'slicc-composer');
    window.composer = composer;
    window.addButton = () =>
      composer()
        .shadowRoot.querySelector('swc-prompt-field')
        .shadowRoot.querySelector('.swc-PromptField-upload');
    window.addMenu = () => composer().shadowRoot.querySelector('swc-popover');
    window.spot = (element) => {
      const { left, top, width, height } = element.getBoundingClientRect();
      if (!width || !height) return null;
      const x = left + width / 2;
      const y = top + height / 2;
      let hit = document.elementFromPoint(x, y);
      while (hit?.shadowRoot) {
        const inner = hit.shadowRoot.elementFromPoint(x, y);
        if (!inner || inner === hit) break;
        hit = inner;
      }
      for (let node = hit; node; node = node.parentNode ?? node.host)
        if (node === element) return { x, y };
      return null;
    };
    window.menuSpot = (value) => {
      const menu = window.addMenu();
      const item = composer().shadowRoot.querySelector(`sp-menu-item[value=${value}]`);
      const surface = menu.shadowRoot.querySelector('.swc-Popover');
      const shown =
        menu.open &&
        menu.hasAttribute('actual-placement') &&
        surface.getAnimations({ subtree: true }).length === 0 &&
        item.getAttribute('role') === 'menuitem';
      return shown ? window.spot(item) : null;
    };
    window.popupValues = () => [...(composer().popup?.items ?? [])].map((item) => item.value);
    window.chips = () =>
      composer().attachments.map((attachment) => ({
        kind: attachment.kind,
        name: attachment.name,
        mimeType: attachment.mimeType,
        path: attachment.path,
        error: attachment.error ?? null,
      }));
  });
  return page;
}

async function click(page, where) {
  const { x, y } = await page.until(where);
  for (const type of ['mousePressed', 'mouseReleased'])
    await page.send('Input.dispatchMouseEvent', { type, x, y, button: 'left', clickCount: 1 });
}

async function attachFromSlicc(page) {
  await click(page, () => window.spot(window.addButton()));
  await click(page, () => window.menuSpot('file'));
  await page.until(() => window.composer().popup?.kind === 'file');
}

test('Attach a file from SLICC lists a file written after subscribe', async (t) => {
  const page = await openUi(t);
  await page.evaluate(() => window.model.files.write('/aaa-late-attach.txt', 'late'));
  await attachFromSlicc(page);
  await page.until(() => window.popupValues().includes('/aaa-late-attach.txt'));
  assert.ok((await page.evaluate(() => window.popupValues())).includes('/aaa-late-attach.txt'));
  assert.deepEqual(page.errors, []);
});

test('Attach a file from SLICC attaches a PNG as an image', async (t) => {
  const page = await openUi(t);
  await attachFromSlicc(page);
  await page.evaluate(() =>
    window.composer().pick({
      value: '/workspace/harbor/static/radar.png',
      label: 'radar.png',
      detail: '/workspace/harbor/static/radar.png',
    })
  );
  await page.until(() => window.chips().some((chip) => chip.kind === 'image'));
  assert.deepEqual(await page.evaluate(() => window.chips()[0]), {
    kind: 'image',
    name: 'radar.png',
    mimeType: 'image/png',
    path: '/workspace/harbor/static/radar.png',
    error: null,
  });
  assert.deepEqual(page.errors, []);
});

test('the OS file picker keeps a PNG as an image', async (t) => {
  const page = await openUi(t);
  await page.evaluate(
    (bytes) => {
      const file = new File([new Uint8Array(bytes)], 'os-pick.png', { type: 'image/png' });
      return window.composer().addFiles([file]);
    },
    [...PNG]
  );
  await page.until(() => window.chips().some((chip) => chip.name === 'os-pick.png'));
  assert.deepEqual(
    await page.evaluate(() => {
      const chip = window.chips()[0];
      return { kind: chip.kind, name: chip.name, mimeType: chip.mimeType, error: chip.error };
    }),
    { kind: 'image', name: 'os-pick.png', mimeType: 'image/png', error: null }
  );
  assert.deepEqual(page.errors, []);
});

test('Attach a file from SLICC keeps UTF-8 in an extensionless dummy file as text', async (t) => {
  const page = await openUi(t);
  await page.evaluate(() => window.model.files.write('/tmp/note', 'é'));
  await attachFromSlicc(page);
  await page.until(() => window.popupValues().includes('/tmp/note'));
  await page.evaluate(() =>
    window.composer().pick({
      value: '/tmp/note',
      label: 'note',
      detail: '/tmp/note',
    })
  );
  await page.until(() =>
    window.composer().attachments.some((attachment) => attachment.name === 'note')
  );
  assert.deepEqual(
    await page.evaluate(() => {
      const attachment = window.composer().attachments.find((item) => item.name === 'note');
      return {
        kind: attachment.kind,
        name: attachment.name,
        mimeType: attachment.mimeType,
        path: attachment.path,
        error: attachment.error ?? null,
        text: attachment.text ?? null,
      };
    }),
    {
      kind: 'text',
      name: 'note',
      mimeType: 'text/plain',
      path: '/tmp/note',
      error: null,
      text: 'é',
    }
  );
  assert.deepEqual(page.errors, []);
});

async function bootKernel(page) {
  await page.goto('/kernel-ui/');
  await page.until(() => typeof window.boot === 'function');
  await page.evaluate(() => window.boot());
  await page.until(() => window.$('slicc-app', 'slicc-dock')?.api.panels.length > 0);
  await page.until(() => window.screen().includes('slicc:~$'));
}

test('kernel-ui Attach from SLICC lists a new OPFS file and attaches text and PNG', async (t) => {
  const page = await chrome.page(t);
  await bootKernel(page);
  await page.evaluate(() => window.terminal().focus());
  await page.type('printf "kernel note\\n" > attach-me.txt');
  await page.press('Enter');
  await page.until(() =>
    window
      .$('slicc-app', 'slicc-dock', 'slicc-files', 'slicc-file-tree')
      .paths.includes('home/attach-me.txt')
  );
  await page.evaluate(
    async (bytes) => {
      const home = await (await navigator.storage.getDirectory()).getDirectoryHandle('home', {
        create: true,
      });
      const write = async (name, data) => {
        const handle = await home.getFileHandle(name, { create: true });
        const writable = await handle.createWritable();
        await writable.write(data);
        await writable.close();
      };
      await write('radar.png', new Uint8Array(bytes));
      await write('review.py', 'print(1)\n');
      await write('.bashrc', 'export PATH\n');
      await window.model.files.refresh();
    },
    [...PNG]
  );
  await page.until(async () =>
    (await window.model.files.list()).some((entry) => entry.path === '/home/radar.png')
  );
  await page.until(async () =>
    (await window.model.files.list()).some((entry) => entry.path === '/home/review.py')
  );
  await page.evaluate(async () => {
    const host = document.createElement('slicc-composer');
    host.model = window.model;
    document.body.append(host);
    window.host = host;
    await host.updateComplete;
  });
  await page.until(() => !!window.host?.updateComplete);
  await page.evaluate(() => window.host.openPopup('file'));
  await page.until(() =>
    window.host.popup?.items.some((item) => item.value === '/home/attach-me.txt')
  );
  await page.until(() => window.host.popup?.items.some((item) => item.value === '/home/radar.png'));
  await page.evaluate(() => window.host.attachPath('/home/attach-me.txt'));
  await page.until(() => window.host.attachments.some((item) => item.name === 'attach-me.txt'));
  await page.evaluate(() => window.host.attachPath('/home/radar.png'));
  await page.until(() => window.host.attachments.some((item) => item.name === 'radar.png'));
  await page.evaluate(() => window.host.attachPath('/home/review.py'));
  await page.until(() => window.host.attachments.some((item) => item.name === 'review.py'));
  await page.evaluate(() => window.host.attachPath('/home/.bashrc'));
  await page.until(() => window.host.attachments.some((item) => item.name === '.bashrc'));
  assert.deepEqual(
    await page.evaluate(() =>
      window.host.attachments.map((attachment) => ({
        kind: attachment.kind,
        name: attachment.name,
        mimeType: attachment.mimeType,
        path: attachment.path,
        error: attachment.error ?? null,
        text: attachment.text ?? null,
      }))
    ),
    [
      {
        kind: 'text',
        name: 'attach-me.txt',
        mimeType: 'text/plain',
        path: '/home/attach-me.txt',
        error: null,
        text: 'kernel note\n',
      },
      {
        kind: 'image',
        name: 'radar.png',
        mimeType: 'image/png',
        path: '/home/radar.png',
        error: null,
        text: null,
      },
      {
        kind: 'text',
        name: 'review.py',
        mimeType: 'text/plain',
        path: '/home/review.py',
        error: null,
        text: 'print(1)\n',
      },
      {
        kind: 'text',
        name: '.bashrc',
        mimeType: 'text/plain',
        path: '/home/.bashrc',
        error: null,
        text: 'export PATH\n',
      },
    ]
  );
  assert.deepEqual(page.errors, []);
});

test('kernel-ui Attach from SLICC keeps incomplete UTF-8 as a file', async (t) => {
  const page = await chrome.page(t);
  await bootKernel(page);
  await page.evaluate(async () => {
    const home = await (await navigator.storage.getDirectory()).getDirectoryHandle('home', {
      create: true,
    });
    const handle = await home.getFileHandle('blob.bin', { create: true });
    const writable = await handle.createWritable();
    await writable.write(Uint8Array.of(0x61, 0xe2, 0x82));
    await writable.close();
    await window.model.files.refresh();
  });
  await page.until(async () =>
    (await window.model.files.list()).some((entry) => entry.path === '/home/blob.bin')
  );
  await page.evaluate(async () => {
    const host = document.createElement('slicc-composer');
    host.model = window.model;
    document.body.append(host);
    window.host = host;
    await host.updateComplete;
  });
  await page.until(() => !!window.host?.updateComplete);
  await page.evaluate(() => window.host.attachPath('/home/blob.bin'));
  await page.until(() => window.host.attachments.some((item) => item.name === 'blob.bin'));
  assert.deepEqual(
    await page.evaluate(() => {
      const attachment = window.host.attachments.find((item) => item.name === 'blob.bin');
      return {
        kind: attachment.kind,
        name: attachment.name,
        mimeType: attachment.mimeType,
        path: attachment.path,
        error: attachment.error ?? null,
        text: attachment.text ?? null,
      };
    }),
    {
      kind: 'file',
      name: 'blob.bin',
      mimeType: 'application/octet-stream',
      path: '/home/blob.bin',
      error: null,
      text: null,
    }
  );
  assert.deepEqual(page.errors, []);
});
