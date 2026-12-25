import '@adobe/spectrum-wc/components/action-button/swc-action-button.js';
import '@adobe/spectrum-wc/components/badge/swc-badge.js';
import '@adobe/spectrum-wc/components/button/swc-button.js';
import '@adobe/spectrum-wc/components/progress-bar/swc-progress-bar.js';
import '@adobe/spectrum-wc/components/status-light/swc-status-light.js';
import '@adobe/spectrum-wc/components/tooltip/swc-tooltip.js';
import '@adobe/spectrum-wc-icons/swc-icon-alert-triangle.js';
import '@adobe/spectrum-wc-icons/swc-icon-delete.js';
import '@adobe/spectrum-wc-icons/swc-icon-refresh.js';
import link from '@adobe/spectrum-wc/link.css';
import { css, html, nothing, type PropertyValues, type TemplateResult, unsafeCSS } from 'lit';
import { repeat } from 'lit/directives/repeat.js';
import type {
  InstallProgress,
  PackageAction,
  PackageInstall,
  PackageItem,
  PackagePin,
  PackageState,
  SliccModel,
  UpdateAction,
  UpdateItem,
  UpdateNpm,
  UpdateRelease,
  UpdateState,
  UpdatesPort,
} from '../model/types.ts';
import { ModelElement } from './base.ts';
import { chevron, disclosureStyles, smallChevron } from './disclosure.ts';
import { markdown, markdownCss } from './markdown.ts';
import { size } from './messages.ts';
import { ViewSet } from './view-state.ts';

const states = {
  current: ['neutral', 'Up to date'],
  queued: ['neutral', 'Waiting'],
  starting: ['info', 'Starting'],
  checking: ['info', 'Checking'],
  downloading: ['info', 'Downloading'],
  linking: ['info', 'Linking'],
  installed: ['positive', 'Installed'],
  available: ['notice', 'Update available'],
  ready: ['notice', 'Ready to apply'],
  failed: ['negative', 'Failed'],
} as const;

const actions: Record<UpdateAction, string> = {
  'restart-agent': 'Restart agent',
  reload: 'Reload',
  'update-now': 'Update now',
  retry: 'Retry',
  'install-beta': 'Install beta',
  'back-to-certified': 'Back to certified',
};

const resting: ReadonlySet<UpdateState> = new Set(['current', 'installed']);

const betaLight = ['notice', 'Beta installed'] as const;

const betaActions: ReadonlySet<UpdateAction> = new Set(['install-beta', 'back-to-certified']);

const folder = (label: string): string | null => /\((\/[^)]+)\)$/.exec(label)?.[1] ?? null;

const component = (label: string): string => label.replace(/\s*\(\/[^)]+\)$/, '');

export function betaText(items: readonly UpdateItem[]): string | null {
  const item = items.find((candidate) => candidate.beta);
  if (!item?.beta) return null;
  return `${component(item.label)} runs beta ${item.beta.version}, not certified`;
}

const release = (npm: UpdateNpm): string =>
  npm.latest ? `${npm.latest} on npm` : 'a newer release on npm';

const refused = (npm: UpdateNpm): string =>
  npm.reason ? `not offered: ${npm.reason}` : 'not offered';

const sentence = (text: string): string => text[0].toUpperCase() + text.slice(1);

export function npmMeta(item: UpdateItem): string | null {
  const npm = item.npm;
  const tried = item.to === npm?.latest && (!item.beta || item.state === 'failed');
  const target = item.to && item.to !== item.from && !tried ? ` → ${item.to}` : '';
  if (item.beta) return `${item.beta.version} beta · certified ${item.beta.certified}${target}`;
  const pinned = item.from ? `${item.from} (certified)${target}` : 'Not installed';
  if (npm?.state === 'offered') return `${pinned} · ${release(npm)}, not certified`;
  if (npm?.state === 'not-offered') return `${pinned} · ${release(npm)}, ${refused(npm)}`;
  return null;
}

function changed(item: UpdateItem, npm: UpdateNpm): string | null {
  const where = folder(item.label);
  const changes = npm.changes;
  const gated = changes?.gated ?? [];
  const count = changes
    ? `${changes.count} ${changes.count === 1 ? 'package changes' : 'packages change'}${where ? ` in ${where}` : ''}.`
    : '';
  const text = [
    item.beta ? `${sentence(release(npm))}, not certified.` : '',
    count,
    gated.length === 1 ? `${gated[0]} stays at its certified version.` : '',
    gated.length > 1 ? `${list(gated)} stay at their certified versions.` : '',
  ]
    .filter(Boolean)
    .join(' ');
  return text || null;
}

export function npmNote(item: UpdateItem): string | null {
  const npm = item.npm;
  if (npm?.state === 'current') return 'npm: no newer release';
  if (npm?.state === 'checking') return 'Checking npm…';
  if (npm?.state === 'failed') return npm.reason ?? 'Couldn’t check npm';
  if (npm?.state === 'offered') return changed(item, npm);
  if (npm?.state === 'not-offered' && item.beta)
    return `${sentence(release(npm))}, ${refused(npm)}`;
  return null;
}

const running: ReadonlySet<UpdateState> = new Set(['checking', 'downloading', 'linking']);

const packageStates: Record<PackageState, readonly [string, string] | null> = {
  available: null,
  queued: ['neutral', 'Waiting'],
  installing: ['info', 'Installing'],
  installed: ['positive', 'Installed'],
  outdated: ['notice', 'Update available'],
  updating: ['info', 'Updating'],
  removing: ['info', 'Removing'],
  failed: ['negative', 'Failed'],
};

const packageActions: Record<PackageAction, string> = {
  install: 'Install',
  update: 'Update',
  remove: 'Remove',
  retry: 'Retry',
  unpin: 'Unpin',
};

function packageLight(item: PackageItem): readonly [string, string] | null {
  if (item.pin && item.state === 'installed')
    return item.pin.base === null ? ['positive', 'Added'] : ['neutral', 'Pinned'];
  if (item.pin?.base && item.state === 'removing') return ['info', 'Unpinning'];
  return packageStates[item.state];
}

function pinVersion(item: PackageItem, pin: PackagePin): readonly string[] {
  const version = item.version ?? pin.range;
  if (pin.base === null) return [pin.range === version ? version : `${pin.range} → ${version}`];
  return [version, pin.base === version ? 'the version SLICC ships' : `SLICC ships ${pin.base}`];
}

function held(item: PackageItem): PackageItem {
  if (!item.withheld) return item;
  return {
    ...item,
    offered: item.version,
    state: item.state === 'outdated' ? 'installed' : item.state,
    actions: item.actions.filter((action) => action !== 'install' && action !== 'update'),
  };
}

function placed(item: PackageItem): PackageItem {
  const installs = item.installs ?? [];
  if (!installs.length) return held(item);
  const version = item.version ?? installs[0].version;
  const newer = item.offered !== null && item.offered !== version;
  const state = item.state === 'available' ? (newer ? 'outdated' : 'installed') : item.state;
  const owned = installs.some((install) => install.manager === 'panel');
  const hidden = new Set<PackageAction>(owned ? ['install'] : ['install', 'remove']);
  return held({
    ...item,
    version,
    state,
    actions: item.actions.filter((action) => !hidden.has(action)),
  });
}

const elsewhere = (item: PackageItem): readonly PackageInstall[] =>
  (item.installs ?? []).filter((install) => install.manager !== 'panel');

function installText(install: PackageInstall, version: string | null): string {
  const place = install.user ? `for ${install.user}` : `in ${install.where}`;
  const via = install.manager === 'pnpm' ? ', via pnpm' : '';
  return `${install.version === version ? '' : `${install.version} `}${place}${via}`;
}

function managedText(item: PackageItem): TemplateResult | string | null {
  const others = elsewhere(item);
  if (!others.length || others.length !== item.installs?.length) return null;
  return others.every((install) => install.manager === 'pnpm')
    ? html`Managed by pnpm. Remove it with <code>pnpm remove -g ${item.package}</code>.`
    : 'Installed outside this panel. Remove it where it was installed.';
}

const shared = (item: PackageItem): boolean =>
  elsewhere(item).length > 0 && elsewhere(item).length !== item.installs?.length;

function actionLabel(item: PackageItem, action: PackageAction): string {
  if (action === 'remove' && shared(item)) return `Remove the panel’s copy of ${item.label}`;
  return `${packageActions[action]} ${item.label}`;
}

export const plainLimit = 300;

const entities: Readonly<Record<string, string>> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: ' ',
  copy: '©',
  reg: '®',
  trade: '™',
  hellip: '…',
  ndash: '–',
  mdash: '—',
  lsquo: '‘',
  rsquo: '’',
  ldquo: '“',
  rdquo: '”',
};

const decoded = (text: string): string =>
  text.replace(/&(#x[\da-f]+|#\d+|[a-z]+);/gi, (entity, name: string) => {
    if (name[0] !== '#') return entities[name.toLowerCase()] ?? entity;
    const hex = /^#x/i.test(name);
    const code = Number.parseInt(name.slice(hex ? 2 : 1), hex ? 16 : 10);
    return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : entity;
  });

export function stripped(text: string): string {
  const target = String.raw`\(((?:[^()]|\([^()]*\))*)\)`;
  return decoded(text)
    .replace(/^[ \t]*(?:`{3,}|~{3,}).*$/gm, '')
    .replace(/^[ \t]*(?:#{1,6}[ \t]+|>[ \t]?|[-*+][ \t]+|\d+[.)][ \t]+)+/gm, '')
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/<\/?[a-z][^>]*>/gi, '')
    .replace(new RegExp(String.raw`!\[([^\]]*)\]${target}`, 'g'), '$1')
    .replace(new RegExp(String.raw`\[([^\]]*)\]${target}`, 'g'), '$1')
    .replace(/(`+)([^\n]+?)\1(?!`)/g, '$2')
    .replace(/(\*\*|__)(?=\S)(.+?)\1/g, '$2')
    .replace(/\*(?=\S)([^*\n]+?)\*/g, '$1')
    .replace(/(^|[^\w])_(?=\S)([^_\n]+?)_(?![\w])/g, '$1$2');
}

export function plain(text: string, limit = plainLimit): string {
  const flat = [...stripped(text).replace(/\s+/g, ' ').trim()];
  return flat.length > limit
    ? `${flat
        .slice(0, limit - 1)
        .join('')
        .trimEnd()}…`
    : flat.join('');
}

export function withheldText(reason: string, prefix = 'Not offered'): string {
  const text = plain(reason, 200).replace(/\.$/, '');
  return `${prefix}: ${text}${text.endsWith('…') ? '' : '.'}`;
}

const unreachable = (items: readonly PackageItem[]): boolean =>
  items.some((item) => item.registry === 'unreachable');

const logging: ReadonlySet<UpdateAction | PackageAction> = new Set([
  'update-now',
  'install-beta',
  'back-to-certified',
  'install',
  'update',
  'retry',
]);

const packageRunning: ReadonlySet<PackageState> = new Set(['installing', 'updating', 'removing']);

const list = (names: readonly string[]) =>
  new Intl.ListFormat('en', { type: 'conjunction' }).format(names);

export function requiresText(item: PackageItem, all: readonly PackageItem[]): string | null {
  const needs = (item.requires ?? []).map((id) => {
    const found = all.find((other) => other.id === id);
    return { label: found?.label ?? id, missing: found?.version === null };
  });
  const present = needs.filter((need) => !need.missing).map((need) => need.label);
  const missing = needs.filter((need) => need.missing).map((need) => need.label);
  const parts = [
    present.length ? `Uses ${list(present)}` : '',
    item.version === null && missing.length ? `Installs ${list(missing)} too` : '',
  ].filter(Boolean);
  return parts.length ? parts.join('; ') : null;
}

const fetched = (progress: InstallProgress) =>
  progress.phase === 'download' && (progress.bytes?.total ?? 0) > 0 ? progress.bytes : null;

const phased = (progress: InstallProgress): number => {
  const { done, total } = fetched(progress) ?? progress;
  const half = progress.phase === 'link' ? 1 : 0;
  return Math.round((half + (total ? Math.min(done / total, 1) : 0)) * 50);
};

const counted = (progress: InstallProgress, unit = ''): string => {
  const bytes = fetched(progress);
  if (bytes) return `${size(bytes.done)} of ${size(bytes.total)}`;
  return `${progress.done} of ${progress.total}${unit}`;
};

const itemBusy = (item: UpdateItem): boolean =>
  running.has(item.state) || item.state === 'starting' || item.progress !== null;

const packageBusy = (item: PackageItem): boolean =>
  packageRunning.has(item.state) || item.progress !== null;

const parts = (version: string): [string, string | null] => {
  const main = version.replace(/^v/, '').split('+')[0];
  const dash = main.indexOf('-');
  return dash < 0 ? [main, null] : [main.slice(0, dash), main.slice(dash + 1)];
};

const identifier = (a: string, b: string): number => {
  const numeric = [/^\d+$/.test(a), /^\d+$/.test(b)];
  if (numeric[0] && numeric[1]) return Math.sign(Number(a) - Number(b));
  if (numeric[0] !== numeric[1]) return numeric[0] ? -1 : 1;
  return a < b ? -1 : a > b ? 1 : 0;
};

const dotted = (a: string, b: string): number => {
  const left = a.split('.');
  const right = b.split('.');
  for (let index = 0; index < Math.min(left.length, right.length); index++) {
    const order = identifier(left[index], right[index]);
    if (order) return order;
  }
  return Math.sign(left.length - right.length);
};

const newer = (a: string, b: string): number => {
  const [coreA, preA] = parts(a);
  const [coreB, preB] = parts(b);
  const core = dotted(coreA, coreB);
  if (core || preA === preB) return core;
  if (preA === null) return 1;
  return preB === null ? -1 : dotted(preA, preB);
};

const certBlock = /<!--\s*cert-verify\s*-->([\s\S]*?)<!--\s*\/cert-verify\s*-->/g;

export const notesLimit = 8_192;

interface Notes {
  release: UpdateRelease;
  body: string;
  certified: boolean;
  cut: boolean;
}

const noted = new WeakMap<UpdateRelease, Map<string | undefined, Notes>>();

const bare = (version: string): string => version.replace(/^v/, '');

function trusted(url: string): boolean {
  try {
    const { protocol, host, username, password, pathname } = new URL(url);
    const [owner, repo, kind] = pathname.split('/').slice(1);
    return (
      protocol === 'https:' &&
      host === 'github.com' &&
      !username &&
      !password &&
      owner.toLowerCase() === 'ai-ecoverse' &&
      Boolean(repo) &&
      kind === 'releases'
    );
  } catch {
    return false;
  }
}

function vouches(inner: string, release: UpdateRelease, name: string | undefined): boolean {
  const token = /^certified\s+(\S+)/.exec(inner.trim())?.[1] ?? '';
  const at = token.lastIndexOf('@');
  const named = token.slice(0, at);
  return (
    at > 0 &&
    bare(token.slice(at + 1)) === bare(release.version) &&
    (name === undefined || named === name)
  );
}

export function releaseNotes(release: UpdateRelease, name?: string): Notes {
  const cache = noted.get(release) ?? new Map<string | undefined, Notes>();
  noted.set(release, cache);
  const known = cache.get(name);
  if (known) return known;
  const text = release.notes ?? '';
  const certified =
    trusted(release.url) &&
    [...text.matchAll(certBlock)].some(([, inner]) => vouches(inner, release, name));
  const lines = text.replace(certBlock, '').trim().split('\n');
  const heading = /^#{1,6}\s/.test(lines[0]) && lines[0].includes(bare(release.version));
  const full = lines
    .slice(heading ? 1 : 0)
    .join('\n')
    .trim();
  const cut = full.length > notesLimit;
  const head = full.slice(0, notesLimit);
  const line = head.lastIndexOf('\n');
  const body = cut ? `${(line > notesLimit / 2 ? head.slice(0, line) : head).trimEnd()}…` : full;
  const notes = { release, body, certified, cut };
  cache.set(name, notes);
  return notes;
}

export function whatsNew(
  releases: readonly UpdateRelease[] | undefined,
  from: string | null,
  to: string | null,
  name?: string
): readonly Notes[] {
  if (!releases || from === null || to === null || to === from) return [];
  const range = releases
    .filter((release) => newer(release.version, from) > 0 && newer(release.version, to) <= 0)
    .sort((a, b) => newer(b.version, a.version))
    .map((release) => releaseNotes(release, name));
  return range.some((entry) => entry.body) ? range : [];
}

export const npmPage = (name: string): string =>
  `https://www.npmjs.com/package/${name
    .split('/')
    .map((part) =>
      part.startsWith('@') ? `@${encodeURIComponent(part.slice(1))}` : encodeURIComponent(part)
    )
    .join('/')}`;

const secure = (url: string) => /^https:\/\//i.test(url);

const installed = (releases: readonly UpdateRelease[] | undefined, version: string) =>
  releases?.find((release) => newer(release.version, version) === 0 && secure(release.url));

type Tooltip = HTMLElement & { triggerElement: HTMLElement | null };
type Light = readonly [string, string];
type Failures = ReadonlyMap<string, string>;
type Snapshot = ReadonlyMap<string, { state: string; error: string | null }>;

const snapshot = (
  items: readonly { id: string; state: string; error: string | null }[]
): Snapshot => new Map(items.map(({ id, state, error }) => [id, { state, error }]));

function settled(failures: Failures, before: Snapshot, after: Snapshot): Failures {
  return new Map(
    [...failures].filter(([id]) => {
      const was = before.get(id);
      const is = after.get(id);
      return was && is && was.state === is.state && was.error === is.error;
    })
  );
}

function hint(port: UpdatesPort | undefined): string | null {
  if (!port) return 'Update information is not connected.';
  if (port.ready()) return null;
  return 'Preparing your agent. You can keep working; this panel closes when the agent is ready.';
}

export function updatesStatus(items: readonly UpdateItem[]): string | null {
  const failed = items.filter((item) => item.state === 'failed').length;
  if (failed) return `${failed} failed`;
  const busy = items.filter((item) => running.has(item.state)).length;
  if (busy) return `updating ${busy}`;
  if (items.some((item) => item.state === 'ready' || item.state === 'available')) {
    return 'update ready';
  }
  return items.some((item) => item.state === 'starting') ? 'starting' : null;
}

export class UpdateVisibility {
  #boot: boolean;
  #initial = true;
  #failed = new Set<string>();

  constructor(ready: boolean) {
    this.#boot = !ready;
  }

  change(port: UpdatesPort, layout = false): 'open' | 'close' | null {
    const failed = new Set(
      port
        .list()
        .filter((item) => item.state === 'failed')
        .map((item) => item.id)
    );
    const open =
      ((this.#initial || layout) && this.#boot) || [...failed].some((id) => !this.#failed.has(id));
    this.#initial = false;
    this.#failed = failed;
    if (this.#boot && port.ready() && failed.size === 0) {
      this.#boot = false;
      return 'close';
    }
    return open ? 'open' : null;
  }
}

export class SliccUpdates extends ModelElement {
  static properties = {
    ...ModelElement.properties,
    pending: { state: true },
    failures: { state: true },
    busy: { state: true },
    problems: { state: true },
    refreshing: { state: true },
    still: { state: true },
    updating: { state: true },
  };
  #logs = new ViewSet(this, 'updates');
  #reached = new Map<string, { value: number; label: string }>();
  #held = new Map<string, readonly string[]>();
  #settled = new Map<string, Light | null>();
  #retryHeld = false;
  #allHeld = false;
  declare pending: ReadonlyMap<string, UpdateAction>;
  declare failures: Failures;
  declare busy: ReadonlyMap<string, PackageAction>;
  declare problems: Failures;
  declare refreshing: boolean;
  declare still: boolean;
  declare updating: boolean;

  constructor() {
    super();
    this.pending = new Map();
    this.failures = new Map();
    this.busy = new Map();
    this.problems = new Map();
  }

  get busyReason(): string | null {
    const packages = this.model?.updates?.packages?.() ?? [];
    const running = this.busy.size > 0 || packages.some((item) => packageRunning.has(item.state));
    return running ? 'a package is installing' : null;
  }

  static styles = [
    unsafeCSS(link),
    disclosureStyles,
    markdownCss,
    css`
      :host {
        display: flex;
        flex-direction: column;
        height: 100%;
        overflow: hidden;
        container-type: inline-size;
        background: var(--swc-background-layer-2-color);
        color: var(--swc-neutral-content-color-default);
        font-size: var(--swc-font-size-100);
        line-height: var(--swc-line-height-100);
      }
      .scroll {
        flex: 1;
        min-block-size: 0;
        overflow: auto;
      }
      .all {
        display: flex;
        border-block-start: var(--swc-border-width-100) solid var(--swc-gray-200);
        padding: var(--swc-spacing-75) var(--swc-spacing-100);
      }
      .page {
        max-width: 800px;
        padding: var(--swc-spacing-400);
        margin: 0 auto;
      }
      .page:focus {
        outline: none;
      }
      .hint {
        margin: 0;
        color: var(--swc-neutral-subdued-content-color-default);
        line-height: var(--swc-line-height-200);
      }
      .page > .hint {
        margin-block-end: var(--swc-spacing-400);
      }
      section + section {
        margin-block-start: var(--swc-spacing-600);
      }
      h2 {
        margin: 0;
        font-size: var(--swc-font-size-300);
        font-weight: var(--swc-bold-font-weight);
        line-height: var(--swc-heading-line-height);
        color: var(--swc-heading-color);
      }
      section > h2,
      .heading {
        margin-block-end: var(--swc-spacing-100);
      }
      .heading {
        display: flex;
        flex-wrap: wrap;
        align-items: baseline;
        justify-content: space-between;
        gap: var(--swc-spacing-75) var(--swc-spacing-300);
      }
      .checked {
        color: var(--swc-neutral-subdued-content-color-default);
        font-size: var(--swc-font-size-75);
        line-height: var(--swc-line-height-200);
      }
      section > .hint {
        margin-block-end: var(--swc-spacing-100);
      }
      .rows {
        margin: 0;
        padding: 0;
        list-style: none;
      }
      .rows > * {
        padding-block: var(--swc-spacing-300);
      }
      .rows > * + * {
        border-block-start: var(--swc-border-width-100) solid var(--swc-gray-200);
      }
      article {
        display: grid;
        grid-template-columns: minmax(0, 1fr);
        gap: var(--swc-spacing-75);
      }
      .head {
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        gap: var(--swc-spacing-75) var(--swc-spacing-200);
        min-width: 0;
        min-block-size: var(--swc-component-height-75);
      }
      .name {
        flex: 1 1 var(--swc-spacing-800);
        display: flex;
        align-items: center;
        gap: var(--swc-spacing-100);
        min-width: 0;
      }
      .name > swc-badge {
        flex: none;
      }
      .buttons {
        display: flex;
        flex: none;
        align-items: center;
        block-size: var(--swc-component-height-75);
        gap: var(--swc-spacing-100);
        margin-inline-start: auto;
      }
      .buttons > span {
        display: inline-flex;
      }
      h3 {
        margin: 0;
        min-width: 0;
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
        font-size: var(--swc-font-size-100);
        font-weight: var(--swc-bold-font-weight);
        line-height: var(--swc-heading-line-height);
        color: var(--swc-heading-color);
      }
      .line {
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        column-gap: var(--swc-spacing-200);
        color: var(--swc-neutral-subdued-content-color-default);
        font-size: var(--swc-font-size-75);
        line-height: var(--swc-line-height-200);
      }
      .line[data-running] {
        display: grid;
        grid-template-columns: auto minmax(0, 1fr);
      }
      .line[data-running] > * {
        grid-row: 1;
      }
      .line > swc-status-light,
      .rest > swc-status-light {
        flex: none;
        white-space: nowrap;
      }
      .line[data-running] > swc-status-light {
        grid-column: 1;
        align-self: start;
        min-inline-size: var(--swc-spacing-900);
      }
      .line[data-running] > .rest {
        grid-column: 1 / -1;
        visibility: hidden;
      }
      .rest {
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        column-gap: var(--swc-spacing-200);
        min-width: 0;
      }
      .meta {
        display: flex;
        flex-wrap: wrap;
        align-items: baseline;
        min-width: 0;
        margin: 0;
        overflow-wrap: anywhere;
      }
      .meta > * + *::before {
        content: '·';
        margin-inline: var(--swc-spacing-100);
      }
      .running {
        grid-column: 2;
        display: flex;
        align-items: center;
        align-self: start;
        min-width: 0;
        block-size: 1lh;
      }
      .running > swc-progress-bar {
        flex: 1;
      }
      .toggle {
        display: inline-flex;
        flex: none;
        align-items: center;
        gap: var(--swc-spacing-50);
        margin: 0;
        padding: 0;
        border: 0;
        border-radius: var(--swc-corner-radius-small-default);
        background: none;
        color: var(--swc-neutral-subdued-content-color-default);
        font: inherit;
        cursor: pointer;
      }
      .toggle:hover {
        color: var(--swc-neutral-subdued-content-color-hover);
      }
      .toggle:focus-visible {
        outline: var(--swc-focus-indicator-thickness) solid var(--swc-focus-indicator-color);
        outline-offset: var(--swc-focus-ring-gap);
      }
      .toggle > .chevron {
        flex: none;
        color: inherit;
        transition: transform var(--swc-animation-duration-100);
      }
      .toggle[aria-expanded='true'] > .chevron {
        transform: rotate(90deg);
      }
      :host(:dir(rtl)) .toggle[aria-expanded='false'] > .chevron {
        transform: scaleX(-1);
      }
      @media (prefers-reduced-motion: reduce) {
        .toggle > .chevron {
          transition: none;
        }
      }
      .toggle[data-reserved] {
        visibility: hidden;
      }
      .split {
        display: grid;
        grid-template-columns: minmax(0, 1fr) auto;
        align-items: end;
        gap: var(--swc-spacing-75) var(--swc-spacing-200);
      }
      .toggles {
        grid-column: 2;
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        justify-content: end;
        gap: 0 var(--swc-spacing-200);
        font-size: var(--swc-font-size-75);
        line-height: var(--swc-line-height-200);
      }
      .npm {
        margin: 0;
        color: var(--swc-neutral-subdued-content-color-default);
        font-size: var(--swc-font-size-75);
        line-height: var(--swc-line-height-200);
        overflow-wrap: anywhere;
      }
      .version {
        font-family: var(--swc-code-font-family-stack);
      }
      .error {
        display: flex;
        align-items: flex-start;
        gap: var(--swc-spacing-100);
        margin-block-start: var(--swc-spacing-100);
        padding: var(--swc-spacing-200);
        border-radius: var(--swc-corner-radius-medium-default);
        background: var(--swc-negative-subtle-background-color-default);
        color: var(--swc-neutral-content-color-default);
        overflow-wrap: anywhere;
        line-height: var(--swc-line-height-200);
        --swc-icon-color: var(--swc-negative-content-color-default);
      }
      swc-icon-alert-triangle {
        flex: none;
        margin-block-start: var(--swc-spacing-50);
      }
      pre {
        margin: var(--swc-spacing-75) 0 0;
        padding: var(--swc-spacing-200);
        max-height: calc(var(--swc-spacing-1000) * 2);
        overflow: auto;
        background: var(--swc-background-layer-1-color);
        border-radius: var(--swc-corner-radius-medium-default);
        font-family: var(--swc-code-font-family-stack);
        font-size: var(--swc-font-size-75);
        line-height: var(--swc-line-height-200);
        white-space: pre-wrap;
        overflow-wrap: anywhere;
      }
      .rows > li {
        display: grid;
        grid-template-columns: minmax(0, 1fr);
        gap: var(--swc-spacing-75);
      }
      .rows > li > p {
        margin: 0;
      }
      .description {
        overflow: hidden;
        display: -webkit-box;
        -webkit-box-orient: vertical;
        -webkit-line-clamp: 2;
        overflow-wrap: anywhere;
      }
      [data-registry] > .description,
      .withheld {
        color: var(--swc-neutral-subdued-content-color-default);
      }
      .withheld {
        font-size: var(--swc-font-size-75);
        line-height: var(--swc-line-height-200);
        overflow-wrap: anywhere;
      }
      .registry {
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        gap: var(--swc-spacing-100) var(--swc-spacing-200);
        margin-block-end: var(--swc-spacing-100);
      }
      .registry .hint {
        margin: 0;
      }
      #packages:focus {
        outline: none;
      }
      .notes {
        display: flex;
        flex-direction: column;
        color: var(--swc-neutral-subdued-content-color-default);
        font-size: var(--swc-font-size-75);
        line-height: var(--swc-line-height-200);
        overflow-wrap: anywhere;
      }
      [data-managed] code {
        display: inline-block;
        max-width: 100%;
      }
      .warnings {
        display: flex;
        flex-direction: column;
        gap: var(--swc-spacing-75);
        font-size: var(--swc-font-size-75);
        line-height: var(--swc-line-height-200);
        overflow-wrap: anywhere;
        --swc-icon-color: var(--swc-notice-visual-color);
      }
      .warnings span {
        display: flex;
        align-items: flex-start;
        gap: var(--swc-spacing-75);
      }
      .commands {
        display: flex;
        flex-wrap: wrap;
        gap: var(--swc-spacing-75);
        margin: 0;
      }
      code {
        padding: 0 var(--swc-spacing-75);
        border-radius: var(--swc-corner-radius-small-default);
        background: var(--swc-background-layer-1-color);
        font-family: var(--swc-code-font-family-stack);
        font-size: var(--swc-font-size-75);
        color: var(--swc-code-color);
      }
      .hidden {
        position: absolute;
        width: 1px;
        height: 1px;
        overflow: hidden;
        clip-path: inset(50%);
        white-space: nowrap;
      }
      .package {
        color: var(--swc-neutral-subdued-content-color-default);
      }
      .swc-Link {
        font-size: inherit;
      }
      .releases[hidden] {
        display: none;
      }
      .title .swc-Link {
        font-weight: inherit;
      }
      .releases {
        display: grid;
        grid-template-columns: minmax(0, 1fr);
        gap: var(--swc-spacing-400);
        margin-block-start: var(--swc-spacing-200);
        padding: var(--swc-spacing-300);
        border: var(--swc-border-width-100) solid transparent;
        background: var(--swc-background-layer-1-color);
        border-radius: var(--swc-corner-radius-medium-default);
        overflow-wrap: anywhere;
      }
      .release {
        min-width: 0;
      }
      .older-releases {
        display: grid;
        grid-template-columns: minmax(0, 1fr);
        gap: var(--swc-spacing-200);
      }
      .older-releases > details > summary {
        width: 100%;
      }
      .older-releases > details[open]:not(:last-child) {
        margin-block-end: var(--swc-spacing-200);
      }
      .older-releases > .older,
      .older-releases > details > :not(summary) {
        padding-inline-start: calc(var(--swc-workflow-icon-small) + var(--swc-spacing-75));
      }
      .title {
        margin: 0;
        font-size: var(--swc-font-size-100);
        font-weight: var(--swc-bold-font-weight);
        color: var(--swc-heading-color);
        display: flex;
        align-items: center;
        flex-wrap: wrap;
        gap: var(--swc-spacing-100);
      }
      .cut {
        margin: var(--swc-spacing-100) 0 0;
      }
      .release > .markdown {
        margin-block-start: var(--swc-spacing-100);
        line-height: var(--swc-line-height-200);
      }
      .release .markdown .heading[aria-level] {
        font-size: var(--swc-font-size-100);
        font-weight: var(--swc-bold-font-weight);
        color: var(--swc-neutral-subdued-content-color-default);
        margin-block: var(--swc-spacing-200) var(--swc-spacing-75);
      }
      @container (max-width: 480px) {
        .page {
          padding: var(--swc-spacing-300);
        }
        .split[data-stacked] {
          grid-template-columns: minmax(0, 1fr);
        }
        .split[data-stacked] > .toggles {
          grid-column: 1;
        }
      }
    `,
  ];

  protected subscribe(model: SliccModel): Array<() => void> {
    this.pending = new Map();
    this.failures = new Map();
    this.busy = new Map();
    this.problems = new Map();
    this.refreshing = false;
    this.still = false;
    this.updating = false;
    this.#reached.clear();
    this.#settled.clear();
    this.#held.clear();
    const port = model.updates;
    if (!port) return [];
    let previous = snapshot(port.list());
    const subscriptions = [
      port.on('items', (items) => {
        const next = snapshot(items);
        this.failures = settled(this.failures, previous, next);
        previous = next;
        this.#prune('item', items, itemBusy);
        this.requestUpdate();
      }),
    ];
    if (!port.packages) return subscriptions;
    let packages = snapshot(port.packages());
    return [
      ...subscriptions,
      port.on('packages', (items) => {
        const next = snapshot(items);
        this.problems = settled(this.problems, packages, next);
        packages = next;
        this.#prune('package', items, packageBusy);
        this.requestUpdate();
      }),
    ];
  }

  focus(): void {
    this.focusOn('swc-button, .toggle:not([data-reserved])', '.page');
  }

  async act(id: string, action: UpdateAction): Promise<void> {
    const port = this.model?.updates;
    if (!port || this.pending.has(id)) return;
    this.pending = new Map([...this.pending, [id, action]]);
    this.failures = new Map([...this.failures].filter(([key]) => key !== id));
    try {
      await port.act(id, action);
    } catch (error) {
      if (this.model?.updates === port) {
        this.failures = new Map([
          ...this.failures,
          [id, error instanceof Error ? error.message : String(error)],
        ]);
      }
    } finally {
      if (this.model?.updates === port) {
        this.pending = new Map([...this.pending].filter(([key]) => key !== id));
      }
    }
  }

  async actPackage(id: string, action: PackageAction): Promise<void> {
    const port = this.model?.updates;
    if (!port?.actPackage || this.busy.has(id)) return;
    this.busy = new Map([...this.busy, [id, action]]);
    this.problems = new Map([...this.problems].filter(([key]) => key !== id));
    try {
      await port.actPackage(id, action);
    } catch (error) {
      if (this.model?.updates === port) {
        this.problems = new Map([
          ...this.problems,
          [id, error instanceof Error ? error.message : String(error)],
        ]);
      }
    } finally {
      if (this.model?.updates === port) {
        this.busy = new Map([...this.busy].filter(([key]) => key !== id));
        await this.updateComplete;
        const lost = !document.activeElement || document.activeElement === document.body;
        const row = [...this.renderRoot.querySelectorAll<HTMLElement>('li[data-id]')].find(
          (candidate) => candidate.dataset.id === id
        );
        if (lost) row?.querySelector<HTMLElement>('.buttons [data-action]')?.focus();
      }
    }
  }

  #updatable(): readonly { label: string; run: () => Promise<void> }[] {
    const port = this.model?.updates;
    if (!port) return [];
    const items = port
      .list()
      .filter((item) => item.actions.includes('update-now'))
      .map((item) => ({ label: item.label, run: () => this.act(item.id, 'update-now') }));
    const packages = port.actPackage ? (port.packages?.() ?? []) : [];
    return [
      ...items,
      ...packages
        .map(placed)
        .filter((item) => item.actions.includes('update'))
        .map((item) => ({ label: item.label, run: () => this.actPackage(item.id, 'update') })),
    ];
  }

  async updateAll(): Promise<void> {
    const port = this.model?.updates;
    if (this.updating) return;
    this.updating = true;
    await Promise.all(this.#updatable().map(({ run }) => run()));
    if (this.model?.updates === port) this.updating = false;
  }

  async refreshPackages(): Promise<void> {
    const port = this.model?.updates;
    if (!port?.refreshPackages || this.refreshing) return;
    this.refreshing = true;
    this.still = false;
    try {
      await port.refreshPackages();
    } catch {
    } finally {
      if (this.model?.updates === port) {
        this.refreshing = false;
        this.still = unreachable(port.packages?.() ?? []);
      }
    }
  }

  protected willUpdate(changed: PropertyValues): void {
    super.willUpdate(changed);
    const active = this.shadowRoot?.activeElement as HTMLElement | null | undefined;
    this.#retryHeld = active?.dataset.action === 'retry-registry';
    this.#allHeld = active?.dataset.action === 'update-all';
  }

  protected updated(changed: PropertyValues): void {
    super.updated(changed);
    if (this.#retryHeld && !this.renderRoot.querySelector('[data-action="retry-registry"]'))
      this.renderRoot.querySelector<HTMLElement>('#packages')?.focus();
    if (this.#allHeld && !this.renderRoot.querySelector('[data-action="update-all"]'))
      this.renderRoot.querySelector<HTMLElement>('.page')?.focus();
    for (const tip of this.renderRoot.querySelectorAll<Tooltip>('swc-tooltip'))
      tip.triggerElement = tip.previousElementSibling as HTMLElement;
    for (const row of this.renderRoot.querySelectorAll<HTMLElement>('li[data-id]')) {
      const description = row.querySelector('.description');
      for (const button of row.querySelectorAll<HTMLElement & { updateComplete: Promise<unknown> }>(
        '.buttons [data-action]'
      ))
        void button.updateComplete.then(() => {
          const inner = button.shadowRoot?.querySelector('button') as
            | (HTMLButtonElement & { ariaDescribedByElements: Element[] })
            | null;
          if (inner)
            inner.ariaDescribedByElements =
              description && !row.dataset.registry ? [description] : [];
        });
    }
  }

  #prune<T extends { id: string }>(
    kind: string,
    items: readonly T[],
    busy: (item: T) => boolean
  ): void {
    const live = new Set(items.filter(busy).map((item) => `${kind}:${item.id}`));
    for (const key of this.#reached.keys()) {
      if (key.startsWith(`${kind}:`) && !live.has(key)) this.#reached.delete(key);
    }
  }

  #bar(
    key: string,
    busy: boolean,
    progress: InstallProgress | null,
    count: string,
    accessible: string
  ): TemplateResult | typeof nothing {
    if (!busy) {
      this.#reached.delete(key);
      return nothing;
    }
    const before = this.#reached.get(key);
    const shown = progress
      ? { value: Math.max(before?.value ?? 0, phased(progress)), label: count }
      : before;
    if (!shown) {
      return html`<swc-progress-bar size="s" label-position="side" indeterminate accessible-label=${accessible}></swc-progress-bar>`;
    }
    this.#reached.set(key, shown);
    return html`<swc-progress-bar
      size="s"
      label-position="side"
      min-value="0"
      max-value="100"
      value=${shown.value}
      value-label=${shown.label}
      accessible-label=${accessible}
    ></swc-progress-bar>`;
  }

  #progress(item: UpdateItem): TemplateResult | typeof nothing {
    const progress = item.progress;
    const phase = progress ? (progress.phase === 'download' ? 'downloading' : 'linking') : null;
    return this.#bar(
      `item:${item.id}`,
      itemBusy(item),
      progress,
      progress ? counted(progress) : '',
      `${item.label}: ${phase ?? states[item.state][1].toLowerCase()}`
    );
  }

  #hold<T extends string>(key: string, busy: T | undefined, offered: readonly T[]): readonly T[] {
    if (!busy) this.#held.set(key, offered);
    return busy ? ((this.#held.get(key) as readonly T[] | undefined) ?? [busy]) : offered;
  }

  #actions(item: UpdateItem): TemplateResult | typeof nothing {
    const developer = typeof this.model?.updates?.setDeveloper === 'function';
    const pressed = this.pending.get(item.id);
    const offered = item.actions.filter(
      (action) =>
        !betaActions.has(action) ||
        (developer && (action !== 'install-beta' || item.npm?.state === 'offered'))
    );
    const shown = this.#hold(`item:${item.id}`, pressed, offered);
    if (!shown.length) return nothing;
    return html`<div class="buttons">${shown.map(
      (action) =>
        html`<swc-button
          size="s"
          variant="secondary"
          data-action=${action}
          accessible-label=${`${actions[action]}: ${item.label}`}
          ?pending=${pressed === action}
          ?disabled=${pressed !== undefined && pressed !== action}
          @click=${() => void this.act(item.id, action)}
        >${actions[action]}</swc-button>`
    )}</div>`;
  }

  #checked(items: readonly UpdateItem[]): TemplateResult | typeof nothing {
    const settled = items.filter((item) => item.state !== 'starting');
    if (!settled.length) return nothing;
    const times = settled.flatMap((item) => (item.checkedAt === null ? [] : [item.checkedAt]));
    if (!times.length) return html`<span class="checked">Not checked yet</span>`;
    const date = new Date(Math.min(...times));
    const shown = date.toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short' });
    return html`<span class="checked">Checked <time datetime=${date.toISOString()}>${shown}</time></span>`;
  }

  #line(
    key: string,
    light: Light | null,
    meta: TemplateResult | typeof nothing,
    bar: TemplateResult | typeof nothing,
    queued: boolean
  ): TemplateResult | typeof nothing {
    const running = bar !== nothing || (queued && this.#settled.has(key));
    if (!running) this.#settled.set(key, light);
    if (!running && !light && meta === nothing) return nothing;
    return html`<div class="line" ?data-running=${running}>
      ${this.#status(light)}
      ${
        running
          ? html`<div class="running">${bar}</div>
            <div class="rest">${this.#status(this.#settled.get(key) ?? null)}${meta}</div>`
          : meta
      }
    </div>`;
  }

  #status(light: Light | null): TemplateResult | typeof nothing {
    return light
      ? html`<swc-status-light size="s" variant=${light[0]}>${light[1]}</swc-status-light>`
      : nothing;
  }

  #toggle(key: string, action: string, label: string, controls: string): TemplateResult {
    const open = this.#logs.has(key);
    return html`<button type="button" class="toggle" data-action=${action} aria-expanded=${open ? 'true' : 'false'} aria-controls=${open ? controls : nothing} @click=${() => this.#logs.toggle(key)}>${smallChevron}${label}</button>`;
  }

  #toggles(
    key: string,
    link: TemplateResult | typeof nothing,
    entries: readonly Notes[],
    log: string | undefined,
    reserve: boolean
  ): TemplateResult | typeof nothing {
    if (link === nothing && !entries.length && !log && !reserve) return nothing;
    const notes = `releases:${key}`;
    return html`<div class="toggles">
      ${
        log
          ? this.#toggle(key, 'log', 'Install log', `log:${key}`)
          : reserve
            ? html`<span class="toggle" data-reserved aria-hidden="true">${smallChevron}Install log</span>`
            : nothing
      }
      ${link}
      ${entries.length ? this.#toggle(notes, 'whats-new', 'What’s new', notes) : nothing}
    </div>`;
  }

  #log(key: string, log: string | undefined, head: TemplateResult | typeof nothing = nothing) {
    return log && this.#logs.has(key) ? html`<pre id=${`log:${key}`}>${head}${log}</pre>` : nothing;
  }

  #title({ release, certified }: Notes, label: string): TemplateResult {
    return html`${secure(release.url) ? html`<a class="swc-Link swc-Link--standalone" href=${release.url} target="_blank" rel="noopener noreferrer" data-action="release-notes" aria-label=${`${label} ${release.version} release notes`}>${release.version}</a>` : release.version}${certified ? html`<swc-badge size="s" variant="positive" subtle data-certified>Certified</swc-badge>` : nothing}`;
  }

  #notes({ release, body, cut }: Notes, label: string, level: number): TemplateResult {
    return html`${body ? html`<div class="markdown">${markdown(body, { strict: true, level })}</div>` : nothing}
      ${cut && secure(release.url) ? html`<p class="cut" data-cut><a class="swc-Link swc-Link--standalone" href=${release.url} target="_blank" rel="noopener noreferrer" data-action="release-notes" aria-label=${`Read the full notes for ${label} ${release.version}`}>Read the full notes</a></p>` : nothing}`;
  }

  #older(key: string, entry: Notes, label: string, level: number): TemplateResult {
    const version = entry.release.version;
    if (!entry.body) {
      return html`<div class="release older" data-version=${version}><p class="title" role="heading" aria-level=${level}>${this.#title(entry, label)}</p></div>`;
    }
    const id = `${key}:${version}`;
    return html`<details class="release" data-version=${version} ?open=${this.#logs.has(id)} @toggle=${this.#logs.details(id)}>
      <summary data-action="release" aria-label=${`${label} ${version} notes${entry.certified ? ', certified' : ''}`}>${chevron}<span class="title" role="heading" aria-level=${level}>${this.#title(entry, label)}</span></summary>
      ${this.#notes(entry, label, level)}
    </details>`;
  }

  #whatsNew(
    key: string,
    label: string,
    entries: readonly Notes[],
    level: number
  ): TemplateResult | typeof nothing {
    if (!entries.length) return nothing;
    const [newest, ...older] = entries;
    return html`<div class="releases" role="region" aria-label=${`${label}: what’s new`} id=${key} data-releases ?hidden=${!this.#logs.has(key)}>
      <div class="release" data-version=${newest.release.version} data-newest>
        <p class="title" role="heading" aria-level=${level}>${this.#title(newest, label)}</p>
        ${this.#notes(newest, label, level)}
      </div>
      ${older.length ? html`<div class="older-releases">${older.map((entry) => this.#older(key, entry, label, level))}</div>` : nothing}
    </div>`;
  }

  #releaseLink(
    label: string,
    version: string,
    releases: readonly UpdateRelease[] | undefined,
    npm?: string
  ): TemplateResult | typeof nothing {
    const release = installed(releases, version);
    if (release) {
      return html`<a class="swc-Link swc-Link--standalone" href=${release.url} target="_blank" rel="noopener noreferrer" data-action="release-notes" aria-label=${`${label} ${version} release notes`}>Release notes</a>`;
    }
    if (!npm) return nothing;
    return html`<a class="swc-Link swc-Link--standalone" href=${npmPage(npm)} target="_blank" rel="noopener noreferrer" data-action="npm-page" aria-label=${`npm page for ${label} ${version}`}>npm page</a>`;
  }

  #version(item: UpdateItem, meta: string | null): TemplateResult {
    const text = meta
      ? html`<span data-npm-meta>${meta}</span>`
      : html`<span class="version">${item.from ?? 'Not installed'}${item.to && item.to !== item.from ? html` → ${item.to}` : nothing}</span>`;
    return html`<p class="meta">${text}</p>`;
  }

  #itemLink(item: UpdateItem): TemplateResult | typeof nothing {
    return item.from !== null && (item.to === null || item.to === item.from)
      ? this.#releaseLink(item.label, item.from, item.releases)
      : nothing;
  }

  #light(item: UpdateItem): Light | null {
    if (item.state === 'current' && !item.beta) return null;
    const [variant, state] = item.beta && resting.has(item.state) ? betaLight : states[item.state];
    const label = item.state === 'failed' && item.from !== null ? 'Update failed' : state;
    return [variant, label];
  }

  #item(item: UpdateItem): TemplateResult {
    const key = `item:${item.id}`;
    const error = this.failures.get(item.id) ?? item.error;
    const developer = typeof this.model?.updates?.setDeveloper === 'function';
    const shown = developer ? item : { ...item, npm: null };
    const meta = npmMeta(shown);
    const note = npmNote(shown);
    const ahead = shown.npm?.state === 'offered' ? (shown.npm.latest ?? null) : null;
    const bar = this.#progress(item);
    const actions = this.#actions(item);
    const offered = this.#held.get(key) ?? [];
    const busy = bar !== nothing || item.state === 'queued';
    const reserve = busy || offered.some((action) => logging.has(action as UpdateAction));
    const entries = whatsNew(item.releases, item.from, ahead ?? item.to);
    return html`<article data-id=${item.id} data-state=${item.state} data-npm=${item.npm?.state ?? nothing} aria-label=${item.label}>
      <div class="head">
        <div class="name">
          <h3 title=${item.label}>${item.label}</h3>
          ${item.beta ? html`<swc-badge size="s" variant="notice" subtle data-beta>Beta</swc-badge>` : nothing}
        </div>
        ${actions}
      </div>
      <div class="split" ?data-stacked=${actions !== nothing || busy || Boolean(item.log)}>
        ${this.#line(key, this.#light(item), this.#version(item, meta), bar, item.state === 'queued')}
        ${this.#toggles(key, this.#itemLink(item), entries, item.log, reserve)}
      </div>
      ${note ? html`<p class="npm" data-npm-note>${note}</p>` : nothing}
      ${
        error
          ? html`<div class="error" role="alert">
              <swc-icon-alert-triangle size="s" aria-hidden="true"></swc-icon-alert-triangle>
              <span>${error}</span>
            </div>`
          : nothing
      }
      ${this.#log(key, item.log)}
      ${this.#whatsNew(`releases:${key}`, item.label, entries, 4)}
    </article>`;
  }

  #packageMeta(item: PackageItem, all: readonly PackageItem[]): TemplateResult {
    if (item.pin) {
      const [version, ...rest] = pinVersion(item, item.pin);
      return html`<p class="meta" data-pin=${item.pin.base === null ? 'added' : 'pinned'}>
        <span class="version">${version}</span>
        ${rest.map((part) => html`<span>${part}</span>`)}
        <span>in ${item.pin.project}</span>
      </p>`;
    }
    const version =
      item.version === null
        ? item.offered
        : item.offered && item.offered !== item.version
          ? `${item.version} → ${item.offered}`
          : item.version;
    const download =
      item.size !== undefined && (item.version === null || item.offered !== item.version);
    const bytes = download ? `${size(item.size as number)}${item.unpacked ? ' on disk' : ''}` : '';
    const requires = requiresText(item, all);
    return html`<p class="meta">
      ${version ? html`<span class="version">${version}</span>` : nothing}
      ${shared(item) ? html`<span data-install="panel">the panel’s copy</span>` : nothing}
      ${elsewhere(item).map((install) => html`<span data-install>${installText(install, item.version)}</span>`)}
      ${download ? html`<span data-size>${bytes}</span>` : nothing}
      ${requires ? html`<span data-requires>${requires}</span>` : nothing}
    </p>`;
  }

  #packageLink(item: PackageItem): TemplateResult | typeof nothing {
    if (
      item.pin ||
      item.version === null ||
      (item.offered !== null && item.offered !== item.version)
    )
      return nothing;
    const npm = item.kind === 'project' ? undefined : item.package;
    return this.#releaseLink(item.label, item.version, item.releases, npm);
  }

  #packageProgress(item: PackageItem): TemplateResult | typeof nothing {
    const progress = item.progress;
    const phase = progress ? (progress.phase === 'download' ? 'downloading' : 'linking') : null;
    return this.#bar(
      `package:${item.id}`,
      packageBusy(item),
      progress,
      progress ? counted(progress, ' packages') : '',
      `${item.label}: ${phase ?? packageLight(item)?.[1].toLowerCase()}`
    );
  }

  #package(item: PackageItem, all: readonly PackageItem[], act: boolean): TemplateResult {
    const key = `package:${item.id}`;
    const light = packageLight(item);
    const busy = this.busy.get(item.id);
    const actions = item.registry
      ? item.actions.filter((action) => action !== 'retry')
      : item.actions;
    const shown = this.#hold(key, busy, act ? actions : []);
    const error = this.problems.get(item.id) ?? item.error;
    const managed = managedText(item);
    const meta =
      item.registry === 'unreachable' && item.version === null
        ? nothing
        : this.#packageMeta(item, all);
    const bar = this.#packageProgress(item);
    const queued = item.state === 'queued';
    const reserve = bar !== nothing || queued || shown.some((action) => logging.has(action));
    const entries = whatsNew(item.releases, item.version, item.offered, item.package);
    const link = meta === nothing ? nothing : this.#packageLink(item);
    const toggles = this.#toggles(key, link, entries, item.log, reserve);
    return html`<li data-id=${item.id} data-state=${item.state} data-registry=${item.registry ?? nothing}>
      <div class="head">
        <div class="name"><h3 title=${item.package}>${item.label}</h3></div>
        <div class="buttons">${shown.map((action) => this.#packageButton(item, action, busy))}</div>
      </div>
      ${item.registry === 'unreachable' ? nothing : html`<p class="description">${item.registry ? 'Checking npm…' : plain(item.description)}</p>`}
      ${item.withheld ? html`<p class="withheld" data-withheld>${withheldText(item.withheld)}</p>` : item.newer ? html`<p class="withheld" data-newer>${withheldText(item.newer.reason, `${item.newer.version} isn’t offered yet`)}</p>` : nothing}
      ${this.#line(key, light, meta, bar, queued)}
      ${item.notes?.length || managed ? html`<p class="notes" data-notes>${(item.notes ?? []).map((note) => html`<span>${plain(note)}</span>`)}${managed ? html`<span data-managed>${managed}</span>` : nothing}</p>` : nothing}
      ${
        item.warnings?.length
          ? html`<p class="warnings" data-warnings>${item.warnings.map(
              (warning) =>
                html`<span><swc-icon-alert-triangle size="s" aria-hidden="true"></swc-icon-alert-triangle>${warning}</span>`
            )}</p>`
          : nothing
      }
      ${
        error
          ? html`<div class="error" role="alert" data-error>
              <swc-icon-alert-triangle size="s" aria-hidden="true"></swc-icon-alert-triangle>
              <span>${error}</span>
            </div>`
          : nothing
      }
      ${
        item.commands.length || toggles !== nothing
          ? html`<div class="split">
              ${
                item.commands.length
                  ? html`<p class="commands"><span class="hidden">Commands: </span>${item.commands.map(
                      (command) => html`<code>${command}</code>`
                    )}</p>`
                  : nothing
              }
              ${toggles}
            </div>`
          : nothing
      }
      ${this.#log(key, item.log, html`<span class="package">${item.package}</span>\n`)}
      ${this.#whatsNew(`releases:${key}`, item.label, entries, 4)}
    </li>`;
  }

  #packageButton(
    item: PackageItem,
    action: PackageAction,
    busy: PackageAction | undefined
  ): TemplateResult {
    const label = actionLabel(item, action);
    const pending = busy === action;
    const disabled = busy !== undefined && !pending;
    const run = () => void this.actPackage(item.id, action);
    if (action === 'remove') {
      const id = `remove-${item.id}`;
      return html`<span><swc-action-button
          id=${id}
          size="s"
          quiet
          data-action="remove"
          accessible-label=${label}
          ?pending=${pending}
          ?disabled=${disabled}
          @click=${run}
        ><swc-icon-delete slot="icon"></swc-icon-delete></swc-action-button
        ><swc-tooltip for=${id} placement="start">${label}</swc-tooltip></span>`;
    }
    return html`<swc-button
      size="s"
      variant="secondary"
      data-action=${action}
      accessible-label=${label}
      ?pending=${pending}
      ?disabled=${disabled}
      @click=${run}
    >${packageActions[action]}</swc-button>`;
  }

  #list(
    items: readonly PackageItem[],
    all: readonly PackageItem[],
    port: UpdatesPort
  ): TemplateResult {
    return html`<ul class="rows">${repeat(
      items,
      (item) => item.id,
      (item) => this.#package(item, all, Boolean(port.actPackage))
    )}</ul>`;
  }

  #packagesHint(
    port: UpdatesPort,
    offered: readonly PackageItem[]
  ): TemplateResult | typeof nothing {
    if (!unreachable(offered) && !this.refreshing)
      return offered.length
        ? nothing
        : html`<p class="hint">No optional packages are offered right now.</p>`;
    return html`<div class="registry" data-registry="unreachable">
      <p class="hint">${this.refreshing ? 'Checking npm…' : 'Couldn’t reach npm, so versions and sizes aren’t shown.'}</p>
      ${
        port.refreshPackages
          ? html`<swc-button
              size="s"
              variant="secondary"
              data-action="retry-registry"
              accessible-label="Retry reaching npm"
              ?pending=${this.refreshing}
              @click=${() => void this.refreshPackages()}
            >Retry</swc-button>`
          : nothing
      }
      <span class="hidden" role="status" aria-live="polite" data-still>${this.still ? 'Still couldn’t reach npm.' : ''}</span>
    </div>`;
  }

  #packages(port: UpdatesPort | undefined): TemplateResult | typeof nothing {
    if (!port?.packages) return nothing;
    const all = port.packages().map(placed);
    const offered = all.filter((item) => item.origin !== 'user');
    const yours = all.filter((item) => item.origin === 'user');
    return html`<section data-section="packages" aria-labelledby="packages">
      <h2 id="packages" tabindex="-1">Optional packages</h2>
      ${this.#packagesHint(port, offered)}
      ${offered.length ? this.#list(offered, all, port) : nothing}
    </section>
    ${
      yours.length
        ? html`<section data-section="user-packages" aria-labelledby="user-packages">
            <h2 id="user-packages">Your packages</h2>
            <p class="hint">
              Packages you added with pnpm in /opt/user. SLICC’s updates keep them until you remove them.${yours.some((item) => item.actions.includes('unpin')) ? ' Pinned versions stay until you unpin them.' : ''}
            </p>
            ${this.#list(yours, all, port)}
          </section>`
        : nothing
    }`;
  }

  #all(): TemplateResult | typeof nothing {
    const names = this.#updatable().map(({ label }) => label);
    if (!names.length && !this.updating) return nothing;
    return html`<div class="all">
      <swc-action-button size="s" quiet data-action="update-all" accessible-label=${names.length ? `Update all: ${list(names)}` : 'Update all'} ?pending=${this.updating} @click=${() => void this.updateAll()}>
        <swc-icon-refresh slot="icon"></swc-icon-refresh>Update all
      </swc-action-button>
    </div>`;
  }

  render(): TemplateResult {
    const port = this.model?.updates;
    const text = hint(port);
    const items = port?.list() ?? [];
    return html`<div class="scroll"><div class="page" tabindex="-1">
      ${text ? html`<p class="hint">${text}</p>` : nothing}
      ${
        items.length
          ? html`<section data-section="components" aria-labelledby="components">
              <div class="heading">
                <h2 id="components">Components</h2>
                ${this.#checked(items)}
              </div>
              <div class="rows">${repeat(
                items,
                (item) => item.id,
                (item) => this.#item(item)
              )}</div>
            </section>`
          : nothing
      }
      ${this.#packages(port)}
    </div></div>${this.#all()}`;
  }
}
