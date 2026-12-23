import { css, html, type TemplateResult } from 'lit';

export const controlStyles = css`
  .control {
    display: inline-flex;
    align-items: baseline;
    gap: var(--swc-spacing-50);
    padding-inline: var(--swc-spacing-50);
    border-radius: var(--swc-corner-radius-75);
    background: var(--swc-gray-300);
    color: var(--swc-gray-900);
    font-size: var(--swc-font-size-100);
    font-weight: var(--swc-bold-font-weight);
  }
  .control[data-label]:not([data-label=''])::after {
    content: attr(data-label);
  }
`;

export type CommandDisplayOptions = { emoji?: boolean; spaces?: boolean };

const strict = /[\p{Cc}\p{Cf}\p{Default_Ignorable_Code_Point}\u2028\u2029]/u;
const soft = /(?![\u200D\uFE0E\uFE0F])[\p{Cc}\p{Cf}\p{Default_Ignorable_Code_Point}\u2028\u2029]/u;
const spaced = /[\p{Cc}\p{Cf}\p{Default_Ignorable_Code_Point}\u2028\u2029\u2800]|(?! )\p{Zs}/u;
const pattern = ({ emoji, spaces }: CommandDisplayOptions = {}) =>
  spaces ? spaced : emoji ? soft : strict;
export const notation = (char: string) =>
  `U+${(char.codePointAt(0) as number).toString(16).toUpperCase().padStart(4, '0')}`;
const names: Record<string, [string, string]> = {
  '\r': ['carriage return', 'CR'],
  '\n': ['line feed', 'LF'],
  '\t': ['tab', 'TAB'],
  '\x7f': ['delete', 'DEL'],
};

export function charLabel(char: string): string {
  const code = notation(char);
  return names[char] ? `${names[char][0]} (${code})` : code;
}

export function displayCommand(command: string, options: CommandDisplayOptions = {}): string {
  const controls = pattern(options);
  return command.replace(new RegExp(controls.source, 'gu'), (char) => {
    const code = char.codePointAt(0) as number;
    if (code < 0x20) return String.fromCodePoint(0x2400 + code) + (code === 10 ? '\n' : '');
    if (code === 0x7f) return '\u2421';
    return notation(char);
  });
}

export function commandText(
  command: string,
  multiline = true,
  options: CommandDisplayOptions = {}
): Array<string | TemplateResult> {
  const controls = pattern(options);
  return command.split(new RegExp(`(${controls.source})`, 'gu')).map((part) => {
    if (!controls.test(part)) return part;
    const code = notation(part);
    const short = names[part]?.[1] ?? '';
    const label = charLabel(part);
    const extra = (part.codePointAt(0) as number) < 0x20 ? short || code : short;
    return html`<span class="control" role="img" aria-label=${label} title=${label} data-label=${extra}>${displayCommand(part, options).trimEnd()}</span>${part === '\n' && multiline ? '\n' : ''}`;
  });
}

export const labelText = (text: string) => commandText(text, false, { emoji: true });
export const displayLabel = (text: string) => displayCommand(text, { emoji: true });
