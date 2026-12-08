import { css, html, nothing, type PropertyValues, type TemplateResult } from 'lit';
import { keyed } from 'lit/directives/keyed.js';
import type { DipRef, SliccModel, SprinklePort } from '../model/types.ts';
import { type Color, ThemedElement } from './base.ts';
import style from './dip-theme.css';
import { onWatch, watchOnly } from './follow.ts';
import type { DipSurface } from './markdown.ts';
import { cgiRefusal, type FrameMessage, frameChrome, frameDocument } from './sprinkle.ts';

export const dipNoFiles = "A dip can't read files.";
export const dipNoCgi = 'A dip has no cgi-bin/.';
export const dipMaxHeight = 1600;
export const dipIconNames = 64;
export const dipIconName = 64;
export const dipIconRequests = 256;
export const dipHeights = 128;
export const dipLickGap = 500;

const heights = new Map<string, number>();

export function dipKey(source: string): string {
  let hash = 0x811c9dc5;
  for (let at = 0; at < source.length; at++) {
    hash = Math.imul(hash ^ source.charCodeAt(at), 0x01000193);
  }
  return `${source.length}:${(hash >>> 0).toString(36)}`;
}

function remember(key: string, height: number): void {
  heights.delete(key);
  heights.set(key, height);
  if (heights.size > dipHeights) heights.delete(heights.keys().next().value!);
}

export function dipHeight(value: unknown): number | undefined {
  if (typeof value !== 'number' || !Number.isFinite(value)) return undefined;
  return Math.min(Math.max(Math.ceil(value), 0), dipMaxHeight);
}

export function dipTitle(source: string, fallback = 'Dip'): string {
  return source.match(/<title[^>]*>([^<]*)<\/title>/i)?.[1].trim() || fallback;
}

export const dipActions = `<script>document.addEventListener('click', (event) => {
  const found = event.target instanceof Element && event.target.closest('[data-action]');
  if (!found) return;
  let data = found.dataset.actionData ?? null;
  try {
    data = data === null ? null : JSON.parse(data);
  } catch {}
  event.preventDefault();
  slicc.lick({ action: found.dataset.action, data });
});</script>`;

export const dipEscape = `<script>document.addEventListener('keydown', (event) => {
  if (event.key === 'Escape' && !event.defaultPrevented) parent.postMessage({ type: 'slicc-escape' }, '*');
});</script>`;

export const dipBodies: Record<DipSurface, string> = {
  inline: 'sprinkle-inline',
  composer: 'sprinkle-composer',
  toolbar: 'sprinkle-menu',
};

export function dipDocument(source: string, surface: DipSurface = 'inline'): string {
  const scripts = surface === 'inline' ? dipActions : dipActions + dipEscape;
  if (/^\s*<(!doctype|html)\b/i.test(source)) return source + scripts;
  return `<!DOCTYPE html><html><head><meta charset="utf-8">${scripts}</head><body class="${dipBodies[surface]}">${source}</body></html>`;
}

export const dipRelay = `(() => {
  const inner = document.querySelector('iframe').contentWindow;
  let icons = 0;
  addEventListener('message', (event) => {
    let message = event.data;
    if (event.source === parent) {
      if (message?.type === 'slicc-theme') document.documentElement.style.colorScheme = message.color === 'light' ? 'light' : 'dark';
      inner.postMessage(message, '*');
      return;
    }
    if (event.source !== inner) return;
    if (message?.type === 'slicc-lick' && !navigator.userActivation?.isActive) return;
    if (message?.type === 'slicc-icons') {
      if (!Array.isArray(message.names) || icons >= ${dipIconRequests}) return;
      icons++;
      message = { type: 'slicc-icons', names: message.names.slice(0, ${dipIconNames}).filter((name) => typeof name === 'string' && name.length <= ${dipIconName}) };
    }
    parent.postMessage(message, '*');
  });
})();`;

function attribute(value: string): string {
  return value.replace(/&/g, '&amp;').replace(/"/g, '&quot;');
}

export function dipScheme(color: Color): Color {
  return color === 'light' ? 'light' : 'dark';
}

export function dipWrapper(doc: string, title: string, color: Color): string {
  return `<!DOCTYPE html><html style="color-scheme:${dipScheme(color)}"><head><meta charset="utf-8"><style>html,body{margin:0;height:100%;overflow:hidden;background:transparent}iframe{display:block;border:0;width:100%;height:100%}</style></head><body><iframe sandbox="allow-scripts allow-forms" title="${attribute(title)}" srcdoc="${attribute(doc)}"></iframe><script>${dipRelay}</script></body></html>`;
}

interface Held {
  port: SprinklePort | null;
  key: string;
  ready: boolean;
  value: unknown;
}

export class SliccDip extends ThemedElement {
  static properties = {
    ...ThemedElement.properties,
    agent: {},
    message: {},
    index: { type: Number },
    surface: { reflect: true },
    source: { attribute: false },
    preview: { type: Boolean },
    readonly: { type: Boolean, reflect: true },
    height: { state: true },
  };
  declare agent: string;
  declare message: string;
  declare index: number;
  declare surface: DipSurface;
  declare source: string;
  declare preview: boolean;
  declare readonly: boolean;
  declare height: number;

  constructor() {
    super();
    this.agent = '';
    this.message = '';
    this.index = 0;
    this.surface = 'inline';
    this.source = '';
    this.preview = false;
    this.readonly = false;
    this.height = 0;
  }

  static styles = css`
    :host {
      display: block;
    }
    .frame {
      border: var(--swc-border-width-100) solid var(--swc-gray-200);
      border-radius: var(--swc-corner-radius-medium-default);
      background: var(--swc-background-layer-1-color);
      overflow: hidden;
    }
    iframe {
      display: block;
      width: 100%;
      border: 0;
    }
    :host([surface='composer']) iframe {
      max-height: min(50vh, 480px);
    }
    :host([surface='toolbar']) iframe {
      max-height: min(60vh, 520px);
    }
    iframe:focus-visible {
      outline: var(--swc-focus-indicator-thickness) solid var(--swc-focus-indicator-color);
      outline-offset: calc(-1 * var(--swc-focus-indicator-thickness));
    }
    .view-only {
      margin-block-start: var(--swc-spacing-75);
      color: var(--swc-neutral-subdued-content-color-default);
      font-size: var(--swc-font-size-75);
    }
  `;

  get #ref(): DipRef {
    return { agentId: this.agent, messageId: this.message, index: this.index };
  }

  #watch(): boolean {
    return !!this.model?.seat || !!watchOnly(this.model);
  }

  #readOnly(): boolean {
    return this.readonly || this.preview || this.#watch();
  }

  #message = async (event: MessageEvent) => {
    const frame = this.renderRoot.querySelector('iframe');
    if (!frame || event.source !== frame.contentWindow) return;
    const source = event.source as Window;
    const data = (event.data ?? {}) as FrameMessage;
    const port = (this.model as SliccModel).sprinkles;
    if (data.type === 'slicc-lick') {
      if (!this.#readOnly() && this.#gesture()) this.#lick(port, String(data.action), data.data);
    } else if (data.type === 'slicc-escape') {
      if (this.surface !== 'inline') this.#tell('dip-escape', null);
    } else if (data.type === 'slicc-size') {
      const height = dipHeight(data.height);
      const key = this.#key();
      if (height === undefined || (height === this.height && heights.get(key) === height)) return;
      this.height = height;
      remember(key, height);
    } else if (data.type === 'slicc-call') {
      await this.#call(source, data, port);
    } else if (data.type === 'slicc-cgi') {
      source.postMessage(
        { type: 'slicc-cgi-head', id: data.id, head: cgiRefusal(404, dipNoCgi) },
        '*'
      );
    } else await this.#chrome(source, data);
  };

  #lick(port: SprinklePort, action: string, data: unknown): void {
    port.dip?.(this.#ref, { action, data });
    this.#tell('dip-lick', { action, data });
  }

  #tell(type: string, detail: unknown): void {
    this.dispatchEvent(new CustomEvent(type, { detail, bubbles: true, composed: true }));
  }

  #licked = Number.NEGATIVE_INFINITY;

  #gesture(): boolean {
    const now = performance.now();
    if (!navigator.userActivation?.isActive || now - this.#licked < dipLickGap) return false;
    this.#licked = now;
    return true;
  }

  #hashed = { source: '', key: dipKey('') };

  #key(): string {
    if (this.#hashed.source !== this.source)
      this.#hashed = { source: this.source, key: dipKey(this.source) };
    return this.#hashed.key;
  }

  #served = { fonts: false, icons: 0 };

  async #chrome(source: Window, data: FrameMessage): Promise<void> {
    if (data.type === 'slicc-icons') {
      if (!Array.isArray(data.names) || this.#served.icons >= dipIconRequests) return;
      this.#served.icons++;
      const names = [
        ...new Set(
          data.names
            .slice(0, dipIconNames)
            .filter((name) => typeof name === 'string' && name.length <= dipIconName)
        ),
      ];
      await frameChrome(source, { type: 'slicc-icons', names }, this.color);
    } else if (data.type === 'slicc-ready' && this.#served.fonts) {
      source.postMessage({ type: 'slicc-theme', color: this.color }, '*');
    } else if (data.type === 'slicc-ready') {
      this.#served.fonts = true;
      await frameChrome(source, data, this.color);
    }
  }

  async #call(source: Window, data: FrameMessage, port: SprinklePort): Promise<void> {
    const reply = (message: Record<string, unknown>) =>
      source.postMessage({ type: 'slicc-result', id: data.id, ...message }, '*');
    if (data.method !== 'setState' || !port.dipCall) return reply({ error: dipNoFiles });
    if (this.#readOnly()) return reply({ error: 'read-only' });
    const args = Array.isArray(data.args) ? data.args : [];
    this.#held.value = args[0] ?? null;
    try {
      reply({ value: await port.dipCall(this.#ref, 'setState', args) });
    } catch (error) {
      reply({ error: error instanceof Error ? error.message : String(error) });
    }
  }

  #held: Held = { port: null, key: '', ready: false, value: null };

  #stateful(): boolean {
    return !!this.model?.sprinkles.dipCall && !this.preview;
  }

  protected willUpdate(changed: PropertyValues): void {
    super.willUpdate(changed);
    if (!this.#stateful()) return;
    const port = (this.model as SliccModel).sprinkles;
    const key = `${this.agent}\n${this.message}\n${this.index}`;
    if (this.#held.port === port && this.#held.key === key) return;
    const held: Held = { port, key, ready: false, value: null };
    this.#held = held;
    this.#frame = { key: '', doc: '' };
    const settle = (value: unknown) => {
      held.value = value ?? null;
      held.ready = true;
      if (this.#held === held) this.requestUpdate();
    };
    port.dipCall!(this.#ref, 'getState', []).then(settle, () => settle(null));
  }

  #mounts = 0;

  connectedCallback(): void {
    this.#frame = { key: '', doc: '' };
    this.#mounts++;
    super.connectedCallback();
  }

  protected subscribe(model: SliccModel): Array<() => void> {
    globalThis.addEventListener('message', this.#message);
    return [
      ...super.subscribe(model),
      () => globalThis.removeEventListener('message', this.#message),
      ...onWatch(model, () => this.requestUpdate()),
    ];
  }

  #frame = { key: '', doc: '' };

  #document(state?: { value: unknown }): string {
    const key = `${!!state}\n${this.surface}\n${this.source}`;
    if (this.#frame.key !== key) {
      const doc = dipWrapper(
        frameDocument(dipDocument(this.source, this.surface), this.color, 'dip', state, style),
        dipTitle(this.source),
        this.color
      );
      this.#frame = { key, doc };
      this.#served = { fonts: false, icons: 0 };
    }
    return this.#frame.doc;
  }

  #focusLater = false;

  focus(): void {
    const frame = this.shadowRoot?.querySelector('iframe');
    if (frame) frame.focus();
    else this.#focusLater = true;
  }

  protected updated(changed: PropertyValues): void {
    super.updated(changed);
    const frame = this.renderRoot.querySelector('iframe');
    frame?.contentWindow?.postMessage({ type: 'slicc-theme', color: this.color }, '*');
    if (!frame || !this.#focusLater) return;
    this.#focusLater = false;
    frame.focus();
  }

  render(): TemplateResult {
    const stateful = this.#stateful();
    const height = this.height || heights.get(this.#key()) || 120;
    if (stateful && !this.#held.ready)
      return html`<div class="frame" part="frame" style=${`height:${height}px`}></div>`;
    const watch = this.#watch();
    const frame = html`<iframe title=${dipTitle(this.source)} sandbox="allow-scripts allow-forms" ?inert=${this.#readOnly()} style=${`color-scheme:${dipScheme(this.color)};height:${height}px;`} .srcdoc=${this.#document(stateful ? this.#held : undefined)}></iframe>`;
    return html`<div class="frame" part="frame">${keyed(this.#mounts, frame)}</div>
      ${watch ? html`<div class="view-only" data-view-only>View only on this device</div>` : nothing}`;
  }
}
