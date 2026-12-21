import { css, html, LitElement, type PropertyValues, type TemplateResult, unsafeCSS } from 'lit';
import type {
  ButtonConfig,
  ButtonEvent,
  ExecGrant,
  ExecMode,
  ExitName,
  LinkedDevice,
  PolicyChange,
  PopupIntent,
  PopupState,
  Rule,
  SliccModel,
  ValueConfig,
  ValueEvent,
  VaultButton,
  VaultPort,
  VaultValueFrame,
  Widening,
} from '../model/types.ts';
import { isVaultFailure } from '../model/values.ts';

const exitNames: Record<string, string> = {
  page: 'This page',
  proxy: 'slicc on this computer',
  'vault-direct': 'Straight from the vault',
  'local-proxy': 'slicc on this computer',
  'cli-v': 'Local SLICC, direct',
  tailscale: 'Tailscale',
  'local-link': 'Linked SLICC, through this page',
};

export function devicesOf(model: SliccModel | null): readonly LinkedDevice[] {
  return model?.network?.status().links?.devices ?? [];
}

export function deviceName(id: string, devices: readonly LinkedDevice[]): string {
  return (devices.find((device) => device.id === id)?.name ?? id).replace(/^slicc\b/i, 'SLICC');
}

export function exitLabel(exit: ExitName, devices: readonly LinkedDevice[]): string {
  if (exit.startsWith('device:')) return deviceName(exit.slice('device:'.length), devices);
  return exitNames[exit];
}

export function list(items: readonly string[]): string {
  if (items.length < 2) return items.join('');
  return `${items.slice(0, -1).join(', ')} and ${items[items.length - 1]}`;
}

export function ruleLine(rule: Rule): string {
  const methods = rule.methods.length ? rule.methods.join(' or ') : 'any method';
  const paths = rule.paths.length ? rule.paths.join(' or ') : 'any path';
  return `${rule.domain}, in ${rule.header}, ${methods}, ${paths}`;
}

export function shellWord(word: string): string {
  return /^[\w@%+=:,./-]+$/.test(word) ? word : `'${word.replace(/'/g, "'\\''")}'`;
}

export function execLine(
  exec: ExecMode | ExecGrant,
  argv: readonly string[][] = []
): string | null {
  if (typeof exec === 'object') return execLine('argv', exec.argv);
  if (exec === 'any' || exec === true) return 'Revealed to any command';
  if (exec === 'shell') return 'Revealed in every bash';
  if (exec === false) return null;
  if (!argv.length) return 'Revealed only to listed commands';
  return `Revealed only to ${list(argv.map((words) => words.map(shellWord).join(' ')))}`;
}

function lower(line: string): string {
  return `${line[0].toLowerCase()}${line.slice(1)}`;
}

function mode(exec: ExecMode | ExecGrant): string {
  return lower(execLine(exec) ?? 'Never revealed to commands');
}

export function changeLine(change: PolicyChange, devices: readonly LinkedDevice[]): string {
  switch (change.kind) {
    case 'rule':
      return `${change.secret} ${change.change === 'added' ? 'may now' : 'may no longer'} be sent to ${ruleLine(change.rule)}`;
    case 'exec':
      return `${change.secret} was ${mode(change.from)}, now ${mode(change.to)}`;
    case 'exits':
      if (change.to?.length === 0) return `${change.secret} now has no exit`;
      return `${change.secret} now leaves through ${change.to ? list(change.to.map((exit) => exitLabel(exit, devices))) : 'any exit'}`;
    case 'reveal':
      return change.to
        ? 'Programs an agent runs may ask for a secret’s plaintext again, in a dialog each time'
        : 'Programs an agent runs may no longer ask for a secret’s plaintext';
    default:
      return `The limit ${change.field} changed from ${change.from} to ${change.to}`;
  }
}

const codeTexts: Partial<Record<string, string>> = {
  EACCES: 'Unlock the vault first',
  ENOTSUP: 'This arrives with a later vault version',
  EIO: "The vault couldn't finish that",
};

const causeTexts: Partial<Record<string, string>> = {
  'policy-paused': 'Secrets are paused until the missing policy file is back',
  'oauth-reauth-required': 'Sign in again',
  'oauth-refresh-failed': "Couldn't refresh this sign-in",
  'config-entry':
    "This secret's [secrets] entry in /etc/fnox/config.toml needs its placeholder as its value",
  'record-uid': 'This secret is bound to other users',
};

export function widening(change: Widening, devices: readonly LinkedDevice[]): string {
  switch (change.kind) {
    case 'rule':
      return `${change.secret} may now be sent to ${ruleLine(change.rule)}`;
    case 'methods':
      return `${change.secret} may now use ${list(change.methods)} on ${change.domain}`;
    case 'paths':
      return `${change.secret} may now reach ${list(change.paths)} on ${change.domain}`;
    case 'exec':
      return `${change.secret} is now ${mode(change.grant)}`;
    case 'exit':
      return `${change.secret} may now leave through ${exitLabel(change.exit, devices)}`;
    default:
      return `The limit ${change.field} rose from ${change.from} to ${change.to}`;
  }
}

export function failureText(error: unknown): string {
  if (isVaultFailure(error) && error.cause === 'record-uid' && error.message) return error.message;
  const cause = isVaultFailure(error) && error.cause ? causeTexts[error.cause] : undefined;
  if (cause) return cause;
  const text = isVaultFailure(error) ? codeTexts[error.code] : undefined;
  return text ?? (error instanceof Error ? error.message : 'The vault did not answer');
}

export function fieldOf(error: unknown, field: string): string | null {
  return isVaultFailure(error) && error.code === 'EINVAL' ? field : null;
}

export function away(vault: VaultPort): boolean {
  const state = vault.availability?.() ?? (vault.status() ? 'ready' : 'waiting');
  return state === 'connecting' || state === 'waiting';
}

export function take(input: HTMLInputElement): string {
  const value = input.value;
  input.value = '';
  return value;
}

export function clearValues(root: ParentNode): void {
  for (const input of root.querySelectorAll<HTMLInputElement>('input[type=password]'))
    input.value = '';
}

export const fieldStyles = css`
  .field {
    display: grid;
    gap: var(--swc-spacing-75);
    min-width: 0;
  }
  .field > span {
    font-size: var(--swc-font-size-75);
    color: var(--swc-neutral-subdued-content-color-default);
  }
  .field input:not([type='checkbox']) {
    box-sizing: border-box;
    inline-size: 100%;
    font: inherit;
    min-height: var(--swc-component-height-100);
    padding: 0 var(--swc-spacing-100);
    border: var(--swc-border-width-100) solid var(--swc-neutral-visual-color);
    border-radius: var(--swc-corner-radius-small-default);
    background: var(--swc-background-layer-2-color);
    color: inherit;
  }
  .field input[aria-invalid='true'] {
    border-color: var(--swc-negative-border-color-default);
  }
  .field input[type='file'] {
    padding: var(--swc-spacing-75) var(--swc-spacing-100);
  }
  .field input[type='file']::file-selector-button {
    font: inherit;
    font-weight: var(--swc-bold-font-weight);
    margin-inline-end: var(--swc-spacing-200);
    padding: var(--swc-spacing-50) var(--swc-spacing-300);
    border: none;
    border-radius: var(--swc-corner-radius-full);
    background: var(--swc-gray-200);
    color: inherit;
  }
  .field input:focus-visible,
  input[type='checkbox']:focus-visible {
    outline: var(--swc-focus-indicator-thickness) solid var(--swc-focus-indicator-color);
    outline-offset: var(--swc-focus-ring-gap);
  }
`;

function shown(element: HTMLElement, style = getComputedStyle(element)): boolean {
  return !element.hidden && !element.inert && style.display !== 'none';
}

function disabled(element: HTMLElement): boolean {
  if (element.matches(':disabled')) return true;
  if (!element.matches('button, input, select, textarea')) return false;
  let fieldset = element.closest('fieldset[disabled]');
  while (fieldset) {
    if (!fieldset.querySelector(':scope > legend')?.contains(element)) return true;
    fieldset = fieldset.parentElement?.closest('fieldset[disabled]') ?? null;
  }
  return false;
}

function reachable(element: HTMLElement): boolean {
  const radio = element as HTMLInputElement;
  if (radio.localName !== 'input' || radio.type !== 'radio' || !radio.name) return true;
  const root = radio.getRootNode() as ParentNode;
  const group = Array.from(root.querySelectorAll<HTMLInputElement>('input[type=radio]')).filter(
    (other) => other.name === radio.name && other.form === radio.form
  );
  const checked = group.find((other) => other.checked);
  return checked ? checked === radio : radio === group[0] || radio === group.at(-1);
}

export function tabbables(
  root: ParentNode,
  stop: Element,
  out: Array<HTMLElement | null> = []
): Array<HTMLElement | null> {
  for (const child of Array.from(root.children) as HTMLElement[]) {
    if (child === stop) {
      out.push(null);
      continue;
    }
    const style = getComputedStyle(child);
    if (!shown(child, style)) continue;
    if (child.localName === 'details' && !(child as HTMLDetailsElement).open) {
      const summary = child.querySelector<HTMLElement>(':scope > summary');
      if (
        summary &&
        shown(summary) &&
        getComputedStyle(summary).visibility !== 'hidden' &&
        !(summary.hasAttribute('tabindex') && summary.tabIndex < 0)
      )
        out.push(summary);
      continue;
    }
    if (
      child.tabIndex >= 0 &&
      !disabled(child) &&
      style.visibility !== 'hidden' &&
      reachable(child)
    )
      out.push(child);
    if (child.shadowRoot) tabbables(child.shadowRoot, stop, out);
    tabbables(child, stop, out);
  }
  return out;
}

export function sequential(order: Array<HTMLElement | null>): Array<HTMLElement | null> {
  const rank = (element: HTMLElement | null) =>
    element && element.tabIndex > 0 ? element.tabIndex : Number.POSITIVE_INFINITY;
  return [...order].sort((a, b) => rank(a) - rank(b) || 0);
}

export interface PopupDetail {
  intent: PopupIntent;
  state: PopupState;
}

export class SliccVaultButton extends LitElement {
  static properties = {
    vault: { attribute: false },
    config: { attribute: false },
  };
  declare vault: VaultPort | null | undefined;
  declare config: ButtonConfig | null;
  #button: VaultButton | null = null;
  #off: (() => void) | null = null;
  #ready = false;
  #sent = '';

  static styles = css`
    :host {
      display: inline-flex;
      vertical-align: middle;
    }
    iframe {
      border: 0;
      background: transparent;
    }
  `;

  constructor() {
    super();
    this.vault = null;
    this.config = null;
  }

  connectedCallback(): void {
    super.connectedCallback();
    this.requestUpdate();
  }

  disconnectedCallback(): void {
    super.disconnectedCallback();
    this.#drop();
  }

  focus(): void {
    this.#button?.post({ type: 'slicc-vault', v: 1, op: 'focus' });
  }

  protected updated(changed: PropertyValues): void {
    if (changed.has('vault')) this.#drop();
    if (!this.#button && this.vault) this.#mount(this.vault);
    this.#send();
  }

  #mount(vault: VaultPort): void {
    const button = vault.button();
    this.#button = button;
    this.#off = button.listen((event) => this.#event(event));
    this.renderRoot.append(button.element);
  }

  #drop(): void {
    this.#off?.();
    this.#button?.element.remove();
    this.#button = null;
    this.#off = null;
    this.#ready = false;
    this.#sent = '';
  }

  #send(): void {
    if (this.#button) this.#button.element.style.colorScheme = this.config?.theme ?? '';
    if (!(this.#ready && this.#button && this.config)) return;
    const sent = JSON.stringify(this.config);
    if (sent === this.#sent) return;
    this.#sent = sent;
    this.#button.post({ type: 'slicc-vault', v: 1, op: 'button', button: this.config });
  }

  #event(event: ButtonEvent): void {
    const element = this.#button?.element as HTMLElement;
    if (event.event === 'ready') {
      this.#ready = true;
      this.#send();
    } else if (event.event === 'size') {
      element.style.width = `${event.width}px`;
      element.style.height = `${event.height}px`;
      element.style.margin = `${-event.inset}px`;
    } else if (event.event === 'label') {
      element.title = event.label;
    } else if (event.event === 'focus') {
      const order = sequential(tabbables(this.ownerDocument, this));
      const at = order.indexOf(null);
      order[event.direction === 'next' ? at + 1 : at - 1]?.focus();
    } else if (event.event === 'popup') {
      const { intent, state } = event;
      this.dispatchEvent(
        new CustomEvent<PopupDetail>('vault-popup', {
          detail: { intent, state },
          bubbles: true,
          composed: true,
        })
      );
    }
  }
}

export type ValueDetail = Extract<ValueEvent, { event: 'done' | 'gone' | 'error' | 'escape' }>;

export function valueConfig(doc: Document, theme: 'light' | 'dark'): ValueConfig {
  const lang = doc.documentElement.lang;
  return {
    theme,
    dir: doc.documentElement.dir === 'rtl' ? 'rtl' : 'ltr',
    ...(lang ? { lang } : {}),
  };
}

export function enters(vault: VaultPort | null | undefined): boolean {
  return !!(vault?.enter && vault.valueFrame);
}

export function ours(detail: ValueDetail, request: string, open: string | undefined): boolean {
  if (request !== open) return false;
  return !('request' in detail) || detail.request === undefined || detail.request === request;
}

export function drop(vault: VaultPort | null | undefined, request: string): void {
  void vault?.cancel?.(request).catch(() => {});
}

export function goneText(state: string): string {
  return state === 'expired'
    ? 'The vault’s field timed out. Try again.'
    : 'The vault’s field closed. Try again.';
}

export function valueField(
  vault: VaultPort,
  request: string,
  config: ValueConfig,
  on: (detail: ValueDetail, request: string) => void
): TemplateResult {
  return html`<div class="value-field" data-value-frame><slicc-vault-value .vault=${vault} .request=${request} .config=${config} @vault-value=${(event: CustomEvent<ValueDetail>) => on(event.detail, request)}></slicc-vault-value></div>`;
}

export const frameHeight = 480;
export const frameInset = 4;

const between = (value: unknown, most: number): number =>
  typeof value === 'number' && Number.isFinite(value) ? Math.min(Math.max(value, 0), most) : 0;

const picked = [
  'event',
  'request',
  'state',
  'code',
  'message',
  'name',
  'placeholder',
  'record',
] as const;

function pick(event: ValueEvent): ValueDetail {
  const fields = event as unknown as Record<string, unknown>;
  return Object.fromEntries(
    picked.filter((key) => typeof fields[key] === 'string').map((key) => [key, fields[key]])
  ) as unknown as ValueDetail;
}

export class SliccVaultValue extends LitElement {
  static properties = {
    vault: { attribute: false },
    request: { attribute: false },
    config: { attribute: false },
  };
  declare vault: VaultPort | null | undefined;
  declare request: string;
  declare config: ValueConfig;
  #frame: VaultValueFrame | null = null;
  #focusing = false;
  #off: (() => void) | null = null;
  #ready = false;
  #sent = '';

  static styles = css`
    :host {
      display: block;
      min-inline-size: 0;
      padding-block: ${unsafeCSS(frameInset)}px;
      margin-block: -${unsafeCSS(frameInset)}px;
      overflow: hidden;
      contain: paint;
    }
    iframe {
      display: block;
      inline-size: 100%;
      border: 0;
      background: transparent;
    }
  `;

  constructor() {
    super();
    this.vault = null;
    this.request = '';
    this.config = {};
  }

  connectedCallback(): void {
    super.connectedCallback();
    this.requestUpdate();
  }

  disconnectedCallback(): void {
    super.disconnectedCallback();
    this.#drop();
  }

  focus(): void {
    this.#focusing = !this.#ready;
    if (this.#ready) this.#frame?.post({ type: 'slicc-vault', v: 1, op: 'focus' });
  }

  protected updated(changed: PropertyValues): void {
    if (changed.has('vault') || changed.has('request')) this.#drop();
    if (!this.#frame && this.vault?.valueFrame && this.request) this.#mount(this.vault);
    this.#send();
  }

  #mount(vault: VaultPort): void {
    const frame = (vault.valueFrame as (request: string) => VaultValueFrame)(this.request);
    this.#frame = frame;
    this.#off = frame.listen((event) => this.#event(event));
    this.renderRoot.append(frame.element);
  }

  #drop(): void {
    this.#off?.();
    this.#frame?.element.remove();
    this.#frame = null;
    this.#off = null;
    this.#ready = false;
    this.#sent = '';
  }

  #send(): void {
    if (this.#frame) this.#frame.element.style.colorScheme = this.config.theme ?? '';
    if (!(this.#ready && this.#frame)) return;
    const message = {
      type: 'slicc-vault',
      v: 1,
      op: 'value',
      request: this.request,
      config: this.config,
    } as const;
    const sent = JSON.stringify(message);
    if (sent === this.#sent) return;
    this.#sent = sent;
    this.#frame.post(message);
  }

  #event(event: ValueEvent): void {
    const element = this.#frame?.element as HTMLElement;
    if (event.event === 'ready') {
      this.#ready = true;
      this.#send();
      if (this.#focusing) this.focus();
    } else if (event.event === 'size') {
      const inset = between(event.inset, frameInset);
      element.style.blockSize = `${between(event.height, frameHeight)}px`;
      element.style.maxBlockSize = '45dvh';
      element.style.overflow = 'auto';
      element.style.inlineSize = '100%';
      element.style.marginBlock = `${-inset}px`;
    } else if (event.event === 'focus') {
      const root = this.closest('dialog') ?? this.ownerDocument;
      const order = sequential(tabbables(root, this));
      const at = order.indexOf(null);
      const forward = event.direction === 'next';
      const others = order.filter((item) => item !== null);
      const next = forward ? order[at + 1] : order[at - 1];
      (next ?? (forward ? others[0] : others.at(-1)))?.focus();
    } else {
      this.dispatchEvent(
        new CustomEvent<ValueDetail>('vault-value', {
          detail: pick(event),
          bubbles: true,
          composed: true,
        })
      );
    }
  }
}
