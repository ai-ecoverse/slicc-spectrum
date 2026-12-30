import type { TemplateResult } from 'lit';
import type { DiffMark } from '../components/code-view.ts';
import { charLabel, commandText, displayCommand, labelText, notation } from './command-display.ts';

export const shownName = (text: string): Array<string | TemplateResult> =>
  commandText(text, false, { spaces: true });

export const shownLabel = (text: string): string =>
  displayCommand(text, { spaces: true }).replaceAll('\n', '');

export const said = (text: string): Array<string | TemplateResult> => commandText(text, false);

export const isolated = (text: string): string => `\u2068${shownLabel(text)}\u2069`;

const emoji = /(\p{RGI_Emoji})/v;

export const shownAgent = (text: string): Array<string | TemplateResult> =>
  text.split(emoji).flatMap((part, index) => (index % 2 ? labelText(part) : shownName(part)));

const hidden =
  /(?![\n\t])[\p{Cc}\p{Cf}\p{Default_Ignorable_Code_Point}\u2028\u2029\u2800]|(?! )\p{Zs}/gu;
const inEmoji =
  /(?![\u200D\uFE0F])[\p{Cc}\p{Cf}\p{Default_Ignorable_Code_Point}\u2028\u2029\u2800]/gu;

function replaceHidden(text: string, replace: (char: string) => string): string {
  if (!/[\u200D\uFE0F]/.test(text)) return text.replace(hidden, replace);
  return text
    .split(emoji)
    .map((part, index) => part.replace(index % 2 ? inEmoji : hidden, replace))
    .join('');
}

export const agentLabel = (text: string): string =>
  replaceHidden(text, shownLabel).replace(/[\n\t]/g, shownLabel);

function* spare(texts: readonly string[]): Generator<string, undefined> {
  const used = new Set(texts.flatMap((text) => text.match(/[\uE000-\uF8FF]/g) ?? []));
  for (let code = 0xe000; code < 0xf900; code++) {
    const char = String.fromCharCode(code);
    if (!used.has(char)) yield char;
  }
}

const unix = (text: string): string => text.replaceAll('\r\n', '\n');

function endings(text: string): Map<string, Set<boolean>> {
  const found = new Map<string, Set<boolean>>();
  for (const line of text.split('\n').slice(0, -1)) {
    const windows = line.endsWith('\r');
    const key = windows ? line.slice(0, -1) : line;
    const kinds = found.get(key) ?? new Set();
    found.set(key, kinds.add(windows));
  }
  return found;
}

function endingsDiffer(before: string, after: string): boolean {
  if (!before.includes('\r\n') && !after.includes('\r\n')) return false;
  const old = endings(before);
  return [...endings(after)].some(([line, kinds]) => {
    const had = old.get(line);
    return !!had && (had.size !== kinds.size || [...kinds].some((kind) => !had.has(kind)));
  });
}

export type Sameness = 'same' | 'endings' | 'alike' | null;

export interface Compared {
  before: string | null;
  after: string | null;
  marks: ReadonlyMap<string, DiffMark>;
  hidden: boolean;
  same: Sameness;
  endings: boolean;
}

function sameness(before: string, after: string, shown: readonly string[]): Sameness {
  if (before === after) return 'same';
  if (unix(before) === unix(after)) return 'endings';
  return shown[0].normalize() === shown[1].normalize() ? 'alike' : null;
}

export function compared(before: string | null, after: string | null): Compared {
  const texts = [before, after].filter((text) => text !== null).map(unix);
  const free = spare(texts);
  const places = new Map<string, string>();
  const marks = new Map<string, DiffMark>();
  const mark = (char: string): string => {
    const known = places.get(char);
    if (known) return known;
    const place = free.next().value;
    if (place) marks.set(place, { text: notation(char), label: charLabel(char) });
    places.set(char, place ?? notation(char));
    return places.get(char) as string;
  };
  const shown = texts.map((text) => replaceHidden(text, mark));
  const both = before !== null && after !== null;
  return {
    before: before === null ? null : shown[0],
    after: after === null ? null : (shown.at(-1) as string),
    marks,
    hidden: places.size > 0,
    same: both ? sameness(before, after, shown) : null,
    endings: both && endingsDiffer(before, after),
  };
}
