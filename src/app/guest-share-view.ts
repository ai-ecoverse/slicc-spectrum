import type {
  ChangeStatus,
  GuestFolderLeft,
  GuestFolderLeftReason,
  GuestFolderPick,
  GuestFoldersPort,
  SliccModel,
} from '../model/types.ts';
import type { ConfirmOptions } from './confirm.ts';
import { watchOnly } from './follow.ts';
import {
  baseOf,
  count,
  type FolderView,
  fields,
  files,
  filled,
  foldersOf,
  inside,
  items,
  number,
  oneOf,
  statusWords,
  text,
} from './guest-files-view.ts';
import { isolated } from './hidden-text.ts';
import { size } from './messages.ts';

type CopyMethod = 'offered' | 'preview' | 'add' | 'takeBack';

export type CopyPort = GuestFoldersPort & Required<Pick<GuestFoldersPort, CopyMethod>>;

export type SharePort = CopyPort & Required<Pick<GuestFoldersPort, 'update'>>;

const copying: readonly CopyMethod[] = ['offered', 'preview', 'add', 'takeBack'];

export function copies(model: SliccModel | null | undefined): boolean {
  const port = model?.guestFolders;
  return !!port && copying.every((method) => typeof port[method] === 'function');
}

export const copyPort = (model: SliccModel | null | undefined): CopyPort | null =>
  copies(model) && !watchOnly(model) ? (model?.guestFolders as CopyPort) : null;

function agrees(port: GuestFoldersPort): boolean {
  try {
    return port.shares?.() === true;
  } catch {
    return false;
  }
}

export function sharePort(model: SliccModel | null | undefined): SharePort | null {
  const port = copyPort(model);
  return typeof port?.update === 'function' && agrees(port) ? (port as SharePort) : null;
}

export interface LeftView {
  path: string;
  why: GuestFolderLeftReason | 'other';
  found: NonNullable<GuestFolderLeft['found']> | null;
  handle: string | null;
}

export interface NewerView {
  path: string;
  status: ChangeStatus | null;
}

export interface PreviewView {
  path: string;
  files: number;
  bytes: number;
  ignored: number;
  left: readonly LeftView[];
  more: number;
  newer: readonly NewerView[];
  moreNewer: number;
  handle: string | null;
  refused: string;
  locked: boolean;
}

const reasons: Record<LeftView['why'], string> = {
  secret: 'Files and folders that may hold secrets',
  link: 'Links that lead out of the folder',
  large: 'Files that are too large',
  special: 'Files that aren’t ordinary files',
  repository: 'Other repositories in the folder',
  unreadable: 'Files that couldn’t be read',
  hidden: 'Hidden files and folders',
  other: 'Other files',
};

const signs: Record<NonNullable<LeftView['found']>, string> = {
  name: 'Its name is one that files with secrets often have.',
  key: 'Something in it looks like a key or a password.',
  vault: 'It has a secret from your vault in it.',
};

export const foundLine = ({ found }: LeftView): string =>
  found ? signs[found] : 'It may hold a secret.';

const none = (value: unknown): boolean => value === undefined || value === null;

const optionalCount = (value: unknown): boolean => none(value) || count(value) !== null;

const optionalItems = (value: unknown): boolean => none(value) || Array.isArray(value);

const named = (entries: readonly unknown[]): boolean =>
  entries.every((entry) => text(fields(entry).path) !== null);

const unchecked = 'This folder can’t be checked here.';

function leftView(value: unknown, handles: readonly unknown[]): LeftView {
  const raw = fields(value);
  const why = oneOf(raw.why, reasons) ?? 'other';
  const handle = filled(raw.handle);
  const own = why === 'secret' && handles.filter((other) => other === handle).length === 1;
  return {
    path: raw.path as string,
    why,
    found: oneOf(raw.found, signs),
    handle: own ? handle : null,
  };
}

export function previewView(value: unknown): PreviewView {
  const raw = fields(value);
  const left = items(raw.left);
  const newer = items(raw.newer);
  const [amount, bytes, ignored] = [raw.files, raw.bytes, raw.ignored].map(count);
  const whole =
    filled(raw.path) !== null &&
    [amount, bytes, ignored].every((one) => one !== null) &&
    Array.isArray(raw.left) &&
    optionalItems(raw.newer) &&
    [raw.more, raw.moreNewer].every(optionalCount) &&
    named(left) &&
    named(newer);
  const refused = filled(raw.refused) ?? (whole ? '' : unchecked);
  const handles = left.map((entry) => fields(entry).handle);
  return {
    path: text(raw.path) ?? '',
    files: amount ?? 0,
    bytes: bytes ?? 0,
    ignored: ignored ?? 0,
    left: refused ? [] : left.map((entry) => leftView(entry, handles)),
    more: count(raw.more) ?? 0,
    newer: refused
      ? []
      : newer.map(fields).map((entry) => ({
          path: entry.path as string,
          status: oneOf(entry.status, statusWords),
        })),
    moreNewer: count(raw.moreNewer) ?? 0,
    handle: refused ? null : filled(raw.handle),
    refused,
    locked: raw.locked === true,
  };
}

export interface LeftGroup {
  why: LeftView['why'];
  title: string;
  files: readonly LeftView[];
}

export const leftGroups = ({ left }: PreviewView): LeftGroup[] =>
  (Object.keys(reasons) as LeftView['why'][])
    .map((why) => ({ why, title: reasons[why], files: left.filter((file) => file.why === why) }))
    .filter((group) => group.files.length > 0);

export const foldersIn = (value: unknown): string[] => [
  ...new Set(
    items(value)
      .map(filled)
      .filter((path) => path !== null)
  ),
];

const overlap = (a: string, b: string): boolean => inside(a, b) || inside(b, a);

export const available = (offered: readonly string[], taken: readonly string[] = []): string[] =>
  offered.filter((path) => !taken.some((other) => overlap(path, other)));

export const copiesOf = (model: SliccModel | null | undefined, seat: string): FolderView[] =>
  foldersOf(model).filter(
    (folder) => folder.seat === seat && folder.path !== null && folder.state !== 'kept'
  );

export interface Chosen {
  picked: string;
  path: string;
  files: number;
  bytes: number;
  pick: Required<GuestFolderPick>;
}

export const takenBy = (chosen: readonly Chosen[]): string[] =>
  chosen.flatMap(({ picked, path }) => [picked, path]);

export const secrets = (amount: number): string =>
  `${number(amount)} ${amount === 1 ? 'secret' : 'secrets'}`;

export const amountOf = ({ files: amount, bytes }: { files: number; bytes: number }): string =>
  `${files(amount)} (${size(bytes)})`;

export function chosenLine(folder: Chosen): string {
  const on = folder.pick.secrets.length;
  return on ? `${amountOf(folder)} and ${secrets(on)}` : amountOf(folder);
}

export function secretsLine(on: number): string {
  return on === 1
    ? 'You turned on 1 secret. It’s copied too.'
    : `You turned on ${secrets(on)}. They’re copied too.`;
}

export const ignoredLine = (amount: number): string =>
  amount === 1
    ? '1 file or folder stays out because git ignores it or it holds installed packages.'
    : `${number(amount)} files and folders stay out because git ignores them or they hold installed packages.`;

export function secretQuestion(guest: string, folder: string, path: string): ConfirmOptions {
  const at = isolated(`${folder.replace(/\/+$/, '')}/${path}`);
  const who = isolated(guest);
  return {
    title: `Copy ${isolated(baseOf(path))} too?`,
    body: `${who} can read ${at} and take it along. What’s in it can also reach the model’s provider.`,
    action: 'Copy it too',
    cancel: 'Leave it out',
    variant: 'destructive',
  };
}

const stopping = (guest: string, stop = 'stop'): string =>
  `The programs that ${isolated(guest)} is running ${stop}`;

export const stopsLine = (guest: string): string => `${stopping(guest)}.`;

export function takeBackQuestion(folder: FolderView): ConfirmOptions {
  const stops = stopping(folder.guest, folder.state === 'failed' ? 'may stop' : 'stop');
  return {
    title: `Take back the copy of ${isolated(baseOf(folder.path as string))}?`,
    body: `${stops}, and the copy goes away. Changes you haven’t accepted are kept for 7 days.`,
    action: 'Take back',
    variant: 'destructive',
  };
}
