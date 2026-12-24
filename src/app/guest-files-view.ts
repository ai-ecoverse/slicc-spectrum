import { html, nothing, type TemplateResult } from 'lit';
import type {
  ChangeStatus,
  GuestFileBlock,
  GuestFileLook,
  GuestFilesOutcome,
  GuestFolderState,
  SliccModel,
} from '../model/types.ts';
import type { ConfirmOptions } from './confirm.ts';
import { isolated, shownName } from './hidden-text.ts';
import { size } from './messages.ts';

export interface FileView {
  path: string;
  status: ChangeStatus | null;
  size: number | null;
  version: string | null;
  look: GuestFileLook | null;
  blocked: GuestFileBlock | 'unknown' | null;
  handle: string | null;
  movedTo: string | null;
  movedFrom: string | null;
  arrived: boolean;
}

export type Section = 'steers' | 'runs' | 'rest' | 'deleted';

export interface FolderView {
  id: string;
  guest: string;
  seat: string;
  agentId: string;
  takenBack: boolean;
  path: string | null;
  into: string | null;
  state: GuestFolderState | 'unknown';
  progress: number | null;
  note: string;
  until: number | null;
  files: readonly FileView[];
  more: Record<Section, number>;
  odd: number;
}

export type LookProblem = 'too-large' | 'not-text' | 'locked' | 'unknown';

export interface LookView {
  version: string;
  before: string | null;
  after: string | null;
  handle: string | null;
  problem: LookProblem | null;
  executable: { before: boolean; after: boolean } | null;
  redacted: boolean;
}

export type Fields = Record<string, unknown>;

export const fields = (value: unknown): Fields =>
  typeof value === 'object' && value !== null ? (value as Fields) : {};
export const text = (value: unknown): string | null => (typeof value === 'string' ? value : null);
export const filled = (value: unknown): string | null => text(value) || null;
export const count = (value: unknown): number | null =>
  typeof value === 'number' && Number.isFinite(value) && value >= 0 ? value : null;
export const items = (value: unknown): readonly unknown[] => (Array.isArray(value) ? value : []);
export const oneOf = <T extends string>(value: unknown, known: Record<T, unknown>): T | null =>
  typeof value === 'string' && Object.hasOwn(known, value) ? (value as T) : null;

export const statusWords: Record<ChangeStatus, string> = {
  added: 'Added',
  modified: 'Changed',
  deleted: 'Deleted',
};

const blockedWords: Record<GuestFileBlock | 'unknown', string> = {
  'owner-changed': 'You’ve changed your own file since, so this version can’t be accepted.',
  'not-copied': 'You have a file with this name that wasn’t copied, so this one can’t be accepted.',
  link: 'It’s a link to another file or folder, so it can’t be accepted.',
  special: 'It isn’t an ordinary file, so it can’t be accepted.',
  git: 'It’s part of a .git folder, so it can’t be accepted.',
  name: 'Its name isn’t allowed, so it can’t be accepted.',
  clash:
    'Another file or folder there has this name, or differs only in upper and lower case, so it can’t be accepted.',
  large: 'It’s over 25 MB, so it can’t be accepted.',
  unreadable: 'It couldn’t be read, so it can’t be accepted.',
  unknown: 'It can’t be accepted here.',
};

export const blockedLine = (blocked: GuestFileBlock | 'unknown'): string => blockedWords[blocked];

const states = { copying: 1, updating: 1, ready: 1, failed: 1, kept: 1 };
const problems = { 'too-large': 1, 'not-text': 1, locked: 1 };

function fileView(raw: Fields, path: string, placed: boolean): FileView {
  const status = oneOf(raw.status, statusWords);
  const bytes = count(raw.size);
  const version = filled(raw.version);
  const whole = status !== null && bytes !== null && version !== null;
  const look = raw.look === null ? null : raw.look === 'steers' ? 'steers' : 'runs';
  const known = oneOf(raw.blocked, blockedWords) ?? 'unknown';
  const blocked = (raw.blocked === undefined || raw.blocked === null) && whole ? null : known;
  const handle = look === null && !blocked && placed ? filled(raw.handle) : null;
  const movedTo = status === 'deleted' ? filled(raw.movedTo) : null;
  return {
    path,
    status,
    size: bytes,
    version,
    look,
    blocked,
    handle,
    movedTo,
    movedFrom: status === 'added' ? filled(raw.movedFrom) : null,
    arrived: movedTo !== null && raw.arrived === true,
  };
}

function folderView(value: unknown): FolderView | null {
  const raw = fields(value);
  const id = text(raw.id);
  if (id === null) return null;
  const into = filled(raw.into);
  const seat = fields(raw.seat);
  const state = oneOf(raw.state, states) ?? 'unknown';
  const more = fields(raw.more);
  const progress = fields(raw.progress);
  const [done, total] = [count(progress.done), count(progress.total)];
  const listed = items(raw.changes).map(fields);
  const files = listed.flatMap((change) => {
    const path = filled(change.path);
    return path === null ? [] : [fileView(change, path, into !== null && state !== 'updating')];
  });
  return {
    id,
    guest: text(seat.label)?.trim() || 'A guest',
    seat: text(seat.id) ?? '',
    agentId: text(seat.agentId) ?? '',
    takenBack: seat.ended === null,
    path: raw.path === null ? null : (text(raw.path) ?? ''),
    into,
    state,
    progress: total && done !== null ? Math.min(100, Math.floor((done / total) * 100)) : null,
    note: text(raw.note) ?? '',
    until: count(raw.until),
    files,
    more: {
      steers: count(more.steers) ?? 0,
      runs: count(more.runs) ?? 0,
      rest: count(more.rest) ?? 0,
      deleted: count(more.deleted) ?? 0,
    },
    odd: listed.length - files.length,
  };
}

export const foldersOf = (model: SliccModel | null | undefined): FolderView[] =>
  items(model?.guestFolders?.list())
    .map(folderView)
    .filter((folder) => folder !== null);

export const sectionOf = (file: FileView): Section =>
  file.look ?? (file.status === 'deleted' ? 'deleted' : 'rest');

export function waitingFiles(model: SliccModel | null | undefined): number {
  return foldersOf(model)
    .filter(listable)
    .reduce((sum, folder) => sum + changesIn(folder), 0);
}

export const changesIn = ({ files, more, odd }: FolderView): number =>
  files.length + odd + more.steers + more.runs + more.rest + more.deleted;

export const answerable = (folder: FolderView): boolean =>
  folder.state === 'ready' || folder.state === 'kept';

export const listable = (folder: FolderView): boolean =>
  answerable(folder) || folder.state === 'updating';

const optional = (value: unknown, valid: (value: unknown) => boolean): boolean =>
  value === undefined || valid(value);

const flags = (value: unknown): boolean => {
  const { before, after } = fields(value);
  return typeof before === 'boolean' && typeof after === 'boolean';
};

export function lookView(value: unknown): LookView {
  const raw = fields(value);
  const version = text(raw.version);
  const before = text(raw.before);
  const after = text(raw.after);
  const whole =
    version !== null &&
    [raw.before, raw.after].every((side) => side === null || typeof side === 'string') &&
    optional(raw.executable, flags) &&
    optional(raw.redacted, (redacted) => typeof redacted === 'boolean');
  const named = raw.problem !== undefined && raw.problem !== null;
  const shown = whole && !named && (before !== null || after !== null);
  const problem = shown ? null : (oneOf(raw.problem, problems) ?? 'unknown');
  return {
    version: version ?? '',
    before: shown ? before : null,
    after: shown ? after : null,
    handle: whole && problem !== 'locked' ? filled(raw.handle) : null,
    problem,
    executable: flags(raw.executable) ? (raw.executable as LookView['executable']) : null,
    redacted: raw.redacted === true,
  };
}

export function failures(value: GuestFilesOutcome): Array<{ path: string; why: string }> {
  return items(fields(value).failed).flatMap((item) => {
    const path = text(fields(item).path);
    const why = filled(fields(item).why);
    return path === null ? [] : [{ path, why: why ?? 'That didn’t work. Try again.' }];
  });
}

export function placed(folder: FolderView, path: string): string {
  return folder.into === null ? path : `${folder.into.replace(/\/+$/, '')}/${path}`;
}

const parts = (path: string): string => `${path.replace(/\/+$/, '')}/`;

export const inside = (path: string, folder: string): boolean =>
  parts(path).startsWith(parts(folder));

export const linkedLine =
  'This folder is linked from outside SLICC. Accepting changes the real files there.';

export function linked(model: SliccModel | null | undefined, path: string): boolean {
  return (model?.files.mounts?.() ?? []).some((mount) => inside(path, mount));
}

export const baseOf = (path: string): string => path.slice(path.lastIndexOf('/') + 1) || path;

export const folderIn = (path: string): string => path.slice(0, Math.max(0, path.lastIndexOf('/')));

export const name = (value: string): TemplateResult => html`<bdi>${shownName(value)}</bdi>`;

export const number = (amount: number): string => amount.toLocaleString('en-US');

export const files = (amount: number): string =>
  `${number(amount)} ${amount === 1 ? 'file' : 'files'}`;

export const sizeOf = (file: FileView): string => (file.size === null ? '' : size(file.size));

export const dateOf = (at: number): string =>
  new Date(at).toLocaleDateString('en-GB', { day: 'numeric', month: 'long' });

export function movedLine({
  movedTo,
  movedFrom,
  arrived,
}: FileView): TemplateResult | typeof nothing {
  if (movedTo !== null)
    return html`Moved to ${name(movedTo)}${arrived ? ', which is already in your folder' : nothing}`;
  return movedFrom === null ? nothing : html`Moved from ${name(movedFrom)}`;
}

const missing = (file: FileView): boolean => file.movedTo !== null && !file.arrived;

const missingLine = (amount: number): string =>
  amount === 1
    ? 'The new file is only in your folder once you’ve accepted it.'
    : 'The new files are only in your folder once you’ve accepted them.';

export function deletion(
  folder: FolderView,
  file: FileView
): { title: string; body: string; action: string } {
  const at = placed(folder, file.path);
  const moved = missing(file)
    ? ` It was moved to ${isolated(file.movedTo as string)}. ${missingLine(1)}`
    : '';
  return {
    title: `Delete ${isolated(baseOf(at))}?`,
    body: `Accepting this deletes your file ${isolated(at)}.${moved}`,
    action: 'Delete',
  };
}

export const deleteLabel = (amount: number): string => `Delete ${files(amount)}`;

export function deletions(
  folder: FolderView,
  picked: readonly FileView[],
  outside: string
): ConfirmOptions {
  const moved = picked.filter(missing);
  const one = picked.length === 1;
  const count =
    moved.length === 1 ? 'One of these files was' : `${number(moved.length)} of these files were`;
  return {
    title: `${deleteLabel(picked.length)}?`,
    body: [
      `Accepting this deletes ${one ? 'this file' : 'these files'} in ${isolated(folder.into as string)}.`,
      outside,
      moved.length ? `${one ? 'It was' : count} moved. ${missingLine(moved.length)}` : '',
    ]
      .filter(Boolean)
      .join(' '),
    items: [...moved, ...picked.filter((file) => !missing(file))].map((file) => ({
      text: isolated(file.path),
      ...(missing(file) ? { note: `Moved to ${isolated(file.movedTo as string)}` } : {}),
    })),
    action: deleteLabel(picked.length),
    variant: 'destructive',
  };
}
