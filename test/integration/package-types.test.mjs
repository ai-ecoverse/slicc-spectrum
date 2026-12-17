import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { test } from 'node:test';

const root = resolve(import.meta.dirname, '../..');
const tsc = join(root, 'node_modules/typescript/bin/tsc');

const CONSUMER = `import * as terminal from '@ai-ecoverse/slicc-spectrum';
import * as ui from '@ai-ecoverse/slicc-spectrum/ui';
import * as dummy from '@ai-ecoverse/slicc-spectrum/dummy';
import * as kernel from '@ai-ecoverse/slicc-spectrum/kernel';
import type { TerminalBackend, TerminalKernel } from '@ai-ecoverse/slicc-spectrum';
import type { AgentPort, SliccModel } from '@ai-ecoverse/slicc-spectrum/ui';
import type { DummyModel } from '@ai-ecoverse/slicc-spectrum/dummy';
import type { KernelModel } from '@ai-ecoverse/slicc-spectrum/kernel';

type IsAny<T> = 0 extends 1 & T ? true : false;
export const typed: [
  IsAny<AgentPort>,
  IsAny<SliccModel>,
  IsAny<TerminalBackend>,
  IsAny<DummyModel>,
  IsAny<KernelModel>,
  IsAny<ui.SliccApp>,
  IsAny<ui.SliccApp['updateComplete']>,
  IsAny<ui.SliccDock['api']>,
  IsAny<terminal.SliccTerminal['ready']>,
] = [false, false, false, false, false, false, false, false, false];

export async function attach(element: terminal.SliccTerminal, source: TerminalKernel) {
  terminal.SliccTerminal.wasmUrl = '/ghostty-vt.wasm';
  element.backend = terminal.kernelBackend(source, { cwd: '/home' });
  const ready: terminal.SliccTerminal = await element.ready;
  ready.focus();
}

export async function embed(app: ui.SliccApp, source: TerminalKernel, root: FileSystemDirectoryHandle) {
  const element: HTMLElement = app;
  app.model = dummy.createDummyModel({ storage: localStorage });
  const settled: boolean = await app.updateComplete;
  app.surfaces = ui.surfaces.filter((item) => item.id === 'files' || item.id === 'terminal');
  const model: KernelModel = kernel.createKernelModel({ kernel: source, root, storage: localStorage, files: { skip: ['/node_modules'] } });
  app.model = model;
  const mixed: SliccModel = { ...dummy.createDummyModel(), files: new kernel.KernelFiles(root) };
  app.model = mixed;
  const port: AgentPort = mixed.agent;
  const output: ui.PanelOutput = ui.panelCommand(app, ['panel', 'list'], { agentId: null });
  const removed: boolean = await ui.confirm({ title: 'Delete harbor?', body: 'It is gone for good.', action: 'Delete' });
  return [element, settled, port, output, removed, app.panels.list()];
}
`;

const TSCONFIG = {
  compilerOptions: {
    target: 'ES2024',
    module: 'NodeNext',
    moduleResolution: 'NodeNext',
    lib: ['ES2024', 'DOM', 'DOM.Iterable'],
    types: [],
    strict: true,
    skipLibCheck: false,
    noEmit: true,
  },
  files: ['consumer.ts'],
};

test('a TypeScript consumer with only the packed package installed type-checks every public entry and the README hand-offs between them without skipLibCheck, and their types are not any', {
  timeout: 300_000,
}, (t) => {
  const scratch = mkdtempSync(join(tmpdir(), 'slicc-spectrum-pack-'));
  t.after(() => rmSync(scratch, { recursive: true, force: true }));
  const packed = spawnSync(
    'npm',
    ['pack', '--ignore-scripts', '--json', '--pack-destination', scratch],
    { cwd: root, encoding: 'utf8', timeout: 120_000 }
  );
  assert.equal(packed.status, 0, packed.stderr);
  const listed = JSON.parse(packed.stdout);
  const [tarball] = Array.isArray(listed) ? listed : Object.values(listed);
  const consumer = join(scratch, 'consumer');
  mkdirSync(consumer);
  writeFileSync(join(consumer, 'package.json'), '{ "private": true, "type": "module" }\n');
  const installed = spawnSync(
    'npm',
    [
      'install',
      '--prefix',
      consumer,
      '--no-audit',
      '--no-fund',
      '--ignore-scripts',
      '--no-package-lock',
      join(scratch, tarball.filename),
    ],
    { cwd: consumer, encoding: 'utf8', timeout: 120_000 }
  );
  assert.equal(installed.status, 0, installed.stderr);
  const visible = (dir) => readdirSync(join(consumer, dir)).filter((name) => !name.startsWith('.'));
  assert.deepEqual(visible('node_modules'), ['@ai-ecoverse']);
  assert.deepEqual(visible('node_modules/@ai-ecoverse'), ['slicc-spectrum']);
  writeFileSync(join(consumer, 'consumer.ts'), CONSUMER);
  writeFileSync(join(consumer, 'tsconfig.json'), JSON.stringify(TSCONFIG));
  const checked = spawnSync(process.execPath, [tsc, '-p', consumer], {
    cwd: consumer,
    encoding: 'utf8',
    timeout: 120_000,
  });
  assert.equal(checked.error, undefined);
  assert.equal(checked.status, 0, `${checked.stdout}${checked.stderr}`);
});
