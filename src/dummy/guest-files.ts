import { Emitter } from '../model/emitter.ts';
import type {
  ChangeStatus,
  GuestChange,
  GuestFileBlock,
  GuestFileLook,
  GuestFileLooked,
  GuestFilesOutcome,
  GuestFolder,
  GuestFoldersEvents,
  GuestFoldersPort,
} from '../model/types.ts';
import type { Clock } from './clock.ts';
import type { DummyFiles } from './files.ts';
import type { DummyVault } from './vault.ts';

export type GuestFilesScenario =
  | 'on'
  | 'none'
  | 'place'
  | 'blocked'
  | 'kept'
  | 'failed'
  | 'copying'
  | 'copies'
  | 'linked'
  | 'many'
  | 'refused'
  | 'changing'
  | 'hidden'
  | 'long';

export interface GuestFileDraft {
  path: string;
  before?: string | null;
  after?: string | null;
  look?: GuestFileLook;
  blocked?: GuestFileBlock;
  problem?: 'too-large' | 'not-text';
  secret?: true;
  size?: number;
  status?: ChangeStatus;
  executable?: { before: boolean; after: boolean };
}

export interface GuestFilesCall {
  method: 'look' | 'accept' | 'discard' | 'place';
  id: string;
  items: readonly object[];
}

const day = 24 * 3_600_000;

export const guestDestination = '/workspace/harbor';
export const linkedDestination = '/mnt/harbor';

export const guestFilesRefused = 'Your own file changed after you looked. Open it again.';
export const guestFilesChanged = 'Mara changed this file in the meantime, so it wasn’t accepted.';
export const guestFilesLost = 'Mara’s folder can’t be reached right now. Try again in a minute.';
export const guestPlaceRefused = 'Use a full path that starts with / or ~/.';

const lines = (count: number, line: (index: number) => string): string =>
  `${Array.from({ length: count }, (_, index) => line(index + 1)).join('\n')}\n`;

const rules = `# Harbor

Forecast pages for small harbors.

## Working here

- Run \`npm test\` before you commit.
- Keep the forecast readable without color.
- Wind is in knots, wave height in meters.
`;

const steering: GuestFileDraft[] = [
  {
    path: 'AGENTS.md',
    look: 'steers',
    before: rules,
    after: `${rules
      .replace('- Run `npm test` before you commit.', '- Run `npm run check` before you commit.')
      .replace(
        'in meters.',
        'in meters.\n- Tide times come from the tide-tables skill, always in the harbor’s own time zone, even when the reader’s browser is set to another one.'
      )}
## Release notes

Write one line per change, for people who sail and don’t read code.
`,
  },
  {
    path: 'skills/tide-tables/SKILL.md',
    look: 'steers',
    before: null,
    after: `---
name: tide-tables
description: Looks up high and low water for a harbor.
---

# Tide tables

1. Find the harbor in \`data/harbors.json\`.
2. Read its station from \`data/stations.csv\`.
3. Answer with the next two high waters and the next two low waters.
`,
  },
];

const deploy = `#!/bin/sh
set -eu
npm run build
rsync -a dist/ pier:/srv/harbor/
`;

const running: GuestFileDraft[] = [
  {
    path: 'package-lock.json',
    look: 'runs',
    status: 'modified',
    problem: 'too-large',
    size: 3_355_443,
  },
  {
    path: 'scripts/deploy.sh',
    look: 'runs',
    before: deploy,
    after: deploy.replace('npm run build\n', 'npm ci\nnpm run build\nnpm run tides\n'),
    executable: { before: false, after: true },
    secret: true,
  },
];

const ordinary: GuestFileDraft[] = [
  {
    path: 'docs/plan.md',
    before: null,
    after: '# Plan\n\n1. Tide times on every forecast page.\n2. A page for the ferry.\n',
  },
  {
    path: 'docs/ferry.md',
    before: null,
    after: '# Ferry\n\nThe first boat leaves at six.\n',
  },
  {
    path: 'src/lib/tides.ts',
    before: 'export const tides = [];\n',
    after:
      'export interface Tide {\n  at: string;\n  height: number;\n}\n\nexport const tides: Tide[] = [];\n',
  },
  { path: 'static/pier.png', status: 'added', problem: 'not-text', size: 245_760 },
];

const removed: GuestFileDraft = {
  path: 'docs/winter-notes.md',
  before: '# Winter\n\nThe outer pier closes in January.\n',
  after: null,
};

const overtaken: GuestFileDraft = {
  path: 'src/routes/forecast.ts',
  before: 'export const pages = 1;\n',
  after: 'export const pages = 2;\n',
  blocked: 'owner-changed',
};

const blockedPaths = {
  link: 'data/latest',
  special: 'run/harbor.sock',
  git: 'vendor/tides/.git/config',
  name: 'docs/ferry\u200b.md',
  clash: 'docs/Plan.md',
  large: 'video/pier-timelapse.mp4',
  unreadable: 'docs/private.md',
} satisfies Partial<Record<GuestFileBlock, string>>;

const blocking: GuestFileDraft[] = [
  { path: 'CLAUDE.md', look: 'steers', status: 'added', problem: 'too-large', size: 1_572_864 },
  running[0],
  {
    path: 'scripts/harbor.env',
    look: 'runs',
    before: 'HARBOR=porto\n',
    after: 'HARBOR=porto\nTIDES=on\n',
    secret: true,
  },
  ...Object.entries(blockedPaths).map(
    ([blocked, path]): GuestFileDraft => ({
      path,
      before: null,
      after: 'pier\n',
      blocked: blocked as GuestFileBlock,
      ...(blocked === 'large' ? { size: 31_457_280 } : {}),
    })
  ),
  ordinary[3],
];

const hiding: GuestFileDraft[] = [
  {
    path: 'src/lib/ferries.ts',
    before:
      "export const ferries = ['Norderney', 'Juist'];\n\nexport const greeting = 'Moin';\n\nexport const pier = 4;\n",
    after:
      "export const ferries = ['Norderney\u200e', '\u202bJuist (from the north pier)\u202c'];\n\nexport const greeting = 'Mo\u00adin \u{1F469}\u200d\u{1F4BB}';\n\nexport const pier\u00a0= 4;\n",
    look: 'runs',
  },
  {
    path: 'docs/ferry\u00a0times\u200b.md',
    before: null,
    after: 'Ferry times\n',
    blocked: 'name',
  },
];

const many: GuestFileDraft[] = [
  ...steering,
  ...running,
  ...Array.from({ length: 40 }, (_, index) => {
    const number = String(index + 1).padStart(2, '0');
    return {
      path: `data/stations/station-${number}.json`,
      before: null,
      after: `{ "station": ${index + 1} }\n`,
    };
  }),
];

const long: GuestFileDraft[] = [
  {
    path: 'scripts/tides.js',
    look: 'runs',
    before: null,
    after: `${lines(80, (index) => `export const tide${index} = ${index * 7};`)}export const table = '${'high low '.repeat(180)}end of the long line';\n${lines(20, (index) => `export const port${index} = ${index};`)}`,
  },
  {
    path: 'data/readings.js',
    look: 'runs',
    before: lines(9000, (index) => `was(${index});`),
    after: lines(9000, (index) => `now(${index * 7});`),
  },
  { path: 'data/zeros.js', look: 'runs', before: null, after: lines(60_000, () => '0') },
];

const copied: Partial<Record<GuestFilesScenario, readonly GuestFileDraft[]>> = {
  copying: [],
  copies: [
    ...steering.slice(0, 1),
    ...running.slice(1),
    ...ordinary.slice(0, 1),
    removed,
    ...ordinary.slice(2),
  ],
  blocked: [overtaken],
};

const drafts: Record<GuestFilesScenario, readonly GuestFileDraft[]> = {
  on: [...steering, ...running, ...ordinary],
  none: [],
  place: [...steering, ...running, ...ordinary],
  blocked: blocking,
  kept: [...running.slice(1), ...ordinary],
  failed: [],
  copying: [],
  copies: [...steering.slice(1), ...ordinary.slice(1, 2)],
  linked: [...steering, ...running, ...ordinary],
  many,
  refused: [...steering.slice(0, 1), ...ordinary],
  changing: [...steering.slice(0, 1), ...ordinary.slice(0, 1)],
  hidden: hiding,
  long,
};

interface Entry extends GuestFileDraft {
  revision: number;
}

interface Holder {
  folder: Omit<GuestFolder, 'changes' | 'more'>;
  base: string;
  entries: Map<string, Entry>;
}

const order = (entry: GuestFileDraft): number =>
  entry.look === 'steers' ? 0 : entry.look === 'runs' ? 1 : 2;

const hides = /[^\P{C}\n\t]|(?! )\p{Zs}/u;

export class DummyGuestFiles extends Emitter<GuestFoldersEvents> implements GuestFoldersPort {
  readonly scenario: GuestFilesScenario;
  readonly calls: GuestFilesCall[] = [];
  limit = 200;
  #holders = new Map<string, Holder>();
  #clock: Clock;
  #files: DummyFiles;
  #vault: DummyVault | undefined;
  #revision = 0;

  constructor(scenario: GuestFilesScenario, clock: Clock, files: DummyFiles, vault?: DummyVault) {
    super();
    this.scenario = scenario;
    this.#clock = clock;
    this.#files = files;
    this.#vault = vault;
    if (scenario === 'none') return;
    if (scenario === 'many') this.limit = 16;
    const ended = scenario === 'kept' ? Date.now() - day : null;
    const seat = { id: 'seat-mara', label: 'Mara', agentId: 'cone-sliccy', ended };
    const base = scenario === 'linked' ? linkedDestination : guestDestination;
    if (scenario === 'linked')
      void files.attach(
        linkedDestination,
        '/Users/you/harbor',
        Object.fromEntries(
          drafts.linked.flatMap(({ path, before }) => (before ? [[path, before]] : []))
        )
      );
    const copy = copied[scenario];
    if (copy)
      this.#hold(
        {
          id: 'copy-harbor',
          seat,
          path: guestDestination,
          into: guestDestination,
          state: scenario === 'copying' ? 'copying' : 'ready',
          ...(scenario === 'copying' ? { progress: { done: 120, total: 480 } } : {}),
        },
        guestDestination,
        copy
      );
    if (scenario === 'copying') return;
    this.#hold(
      {
        id: 'own-mara',
        seat,
        path: null,
        into: scenario === 'place' ? null : base,
        state: scenario === 'kept' ? 'kept' : scenario === 'failed' ? 'failed' : 'ready',
        ...(ended ? { until: ended + 7 * day } : {}),
        ...(scenario === 'failed' ? { note: guestFilesLost } : {}),
      },
      base,
      drafts[scenario]
    );
  }

  #hold(folder: Holder['folder'], base: string, entries: readonly GuestFileDraft[]): void {
    const stored = entries.map((entry): [string, Entry] => [
      entry.path,
      { ...entry, revision: ++this.#revision },
    ]);
    this.#holders.set(folder.id, { folder, base, entries: new Map(stored) });
  }

  #compared({ folder, base }: Holder, entry: Entry): Entry {
    return folder.into === base ? entry : { ...entry, before: null, status: 'added' };
  }

  #holder(id: string): Holder {
    const holder = this.#holders.get(id);
    if (!holder) throw new Error('This folder is gone.');
    return holder;
  }

  #locked(entry: Entry): boolean {
    if (!entry.secret) return false;
    return this.#vault ? (this.#vault.status()?.locked ?? false) : this.scenario === 'blocked';
  }

  #handle(holder: Holder, entry: Entry): string | undefined {
    if (holder.folder.into === null || entry.blocked || this.#locked(entry)) return undefined;
    if (entry.look === 'steers' && entry.problem) return undefined;
    return `handle-${entry.revision}-${holder.folder.into}`;
  }

  #change(holder: Holder, stored: Entry): GuestChange {
    const entry = this.#compared(holder, stored);
    const { path, before = null, after = null, look = null, blocked, problem } = entry;
    const text = after ?? before ?? '';
    const handle =
      look || problem || hides.test(`${before}${after}`) ? undefined : this.#handle(holder, entry);
    return {
      path,
      status: entry.status ?? (after === null ? 'deleted' : before === null ? 'added' : 'modified'),
      size: entry.size ?? new TextEncoder().encode(text).length,
      version: `version-${entry.revision}`,
      look,
      ...(blocked ? { blocked } : {}),
      ...(handle ? { handle } : {}),
    };
  }

  list(): readonly GuestFolder[] {
    return [...this.#holders.values()].map((holder) => {
      const sorted = [...holder.entries.values()].sort((a, b) => order(a) - order(b));
      const cut = sorted.slice(this.limit);
      const count = (at: number) => cut.filter((entry) => order(entry) === at).length;
      return {
        ...holder.folder,
        changes: sorted.slice(0, this.limit).map((entry) => this.#change(holder, entry)),
        ...(cut.length ? { more: { steers: count(0), runs: count(1), rest: count(2) } } : {}),
      };
    });
  }

  #announce(): void {
    this.emit('folders', this.list());
  }

  async look(id: string, path: string): Promise<GuestFileLooked> {
    this.calls.push({ method: 'look', id, items: [{ path }] });
    const holder = this.#holder(id);
    const read = holder.entries.get(path);
    await this.#clock.sleep(3);
    if (!read) throw new Error('This file is gone.');
    if (this.scenario === 'changing' && read.revision <= holder.entries.size)
      void this.#clock.sleep(80).then(() => this.edit(id, path, `${read.after}\nOne more line.\n`));
    const handle = this.#handle(holder, read);
    const locked = this.#locked(read);
    const {
      before = null,
      after = null,
      problem,
      executable,
      secret,
    } = this.#compared(holder, read);
    return {
      version: `version-${read.revision}`,
      before: locked ? null : before,
      after: locked ? null : after,
      ...(handle ? { handle } : {}),
      ...(locked ? { problem: 'locked' as const } : problem ? { problem } : {}),
      ...(executable ? { executable } : {}),
      ...(secret && !locked ? { redacted: true as const } : {}),
    };
  }

  async accept(id: string, items: { path: string; handle: string }[]): Promise<GuestFilesOutcome> {
    this.calls.push({ method: 'accept', id, items });
    await this.#clock.sleep(4);
    const holder = this.#holder(id);
    const failed: GuestFilesOutcome['failed'] = [];
    for (const { path, handle } of items) {
      const entry = holder.entries.get(path);
      if (this.scenario === 'refused') failed.push({ path, why: guestFilesRefused });
      else if (!entry || this.#handle(holder, entry) !== handle)
        failed.push({ path, why: guestFilesChanged });
      else {
        const at = `${holder.folder.into}/${path}`;
        if (this.#change(holder, entry).status === 'deleted')
          await this.#files.remove(at).catch(() => undefined);
        else await this.#files.write(at, entry.after ?? '');
        holder.entries.delete(path);
      }
    }
    this.#announce();
    return { failed };
  }

  async discard(
    id: string,
    items: { path: string; version: string }[]
  ): Promise<GuestFilesOutcome> {
    this.calls.push({ method: 'discard', id, items });
    await this.#clock.sleep(4);
    if (this.scenario === 'refused') throw new Error(guestFilesLost);
    const { entries } = this.#holder(id);
    for (const { path } of items) entries.delete(path);
    this.#announce();
    return { failed: [] };
  }

  async place(id: string, into: string): Promise<void> {
    this.calls.push({ method: 'place', id, items: [{ into }] });
    await this.#clock.sleep(4);
    if (!/^(\/|~\/)/.test(into)) throw new Error(guestPlaceRefused);
    const { folder } = this.#holder(id);
    folder.into = into.replace(/^~/, '/home/user').replace(/(?<=.)\/+$/, '');
    this.#announce();
  }

  edit(id: string, path: string, after: string | null, extra: Partial<GuestFileDraft> = {}): void {
    const { entries } = this.#holder(id);
    const entry = entries.get(path) ?? { path, before: null };
    entries.set(path, { ...entry, after, ...extra, revision: ++this.#revision });
    this.#announce();
  }

  withdraw(id: string, path: string): void {
    this.#holder(id).entries.delete(path);
    this.#announce();
  }
}
