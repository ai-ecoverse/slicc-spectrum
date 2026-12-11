import '@adobe/spectrum-wc/components/button/swc-button.js';
import '@adobe/spectrum-wc/components/card/swc-card.js';
import '@adobe/spectrum-wc-icons/swc-icon-globe-grid.js';
import { css, html, LitElement, nothing, type PropertyValues, type TemplateResult } from 'lit';
import type { LinkPreview, PreviewPort } from '../model/types.ts';
import {
  type PrAction,
  prActions,
  prLabels,
  prMessage,
  pullRequest,
  unfurlable,
} from './unfurl.ts';

export type CardVariant = 'card' | 'compact' | 'hover';

export type PrSend = (text: string) => { queued: boolean; done: Promise<void> };

type Known = LinkPreview | null;

const known = new WeakMap<PreviewPort, Map<string, Known | Promise<Known>>>();

function shelf(port: PreviewPort): Map<string, Known | Promise<Known>> {
  const found = known.get(port) ?? new Map<string, Known | Promise<Known>>();
  known.set(port, found);
  return found;
}

export function cachedPreview(port: PreviewPort, url: string): Known | undefined {
  const entry = shelf(port).get(unfurlable(url)?.key ?? url);
  return entry instanceof Promise ? undefined : entry;
}

export function loadPreview(port: PreviewPort, url: string): Promise<Known> {
  const found = shelf(port);
  const key = unfurlable(url)?.key ?? url;
  const entry = found.get(key);
  if (entry !== undefined) return Promise.resolve(entry);
  const asked = port
    .preview(url)
    .catch(() => null)
    .then((preview) => {
      const kept = preview?.title ? preview : null;
      found.set(key, kept);
      return kept;
    });
  found.set(key, asked);
  return asked;
}

const images = /^(https:|blob:|data:image\/(png|jpeg|gif|webp|avif|svg\+xml)[;,])/i;

function image(src: string | undefined): string | null {
  return src && images.test(src) ? src : null;
}

function bytes(size: number): string {
  if (size < 1024) return `${size} B`;
  const units = ['KB', 'MB', 'GB'];
  let value = size / 1024;
  let unit = 0;
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024;
    unit++;
  }
  return `${value >= 10 ? Math.round(value) : value.toFixed(1)} ${units[unit]}`;
}

function day(value: string | undefined): string | null {
  const date = value ? new Date(value) : null;
  if (!date || Number.isNaN(date.getTime())) return null;
  return date.toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' });
}

function fileLabel(preview: LinkPreview): string | null {
  if (preview.kind !== 'file' && preview.kind !== 'image') return null;
  const type = preview.mediaType ?? '';
  const name =
    type === 'application/pdf'
      ? 'PDF'
      : type.startsWith('image/')
        ? type.slice(6).toUpperCase().replace('SVG+XML', 'SVG')
        : 'File';
  return [name, preview.size === undefined ? null : bytes(preview.size)]
    .filter(Boolean)
    .join(' · ');
}

function facts(preview: LinkPreview): string {
  return [preview.author, day(preview.published), preview.detail, fileLabel(preview)]
    .filter(Boolean)
    .join(' · ');
}

const watchers = new WeakMap<Element, IntersectionObserver>();
const watched = new WeakMap<Element, () => void>();
let page: IntersectionObserver | null = null;

function observer(root: Element | null): IntersectionObserver {
  return new IntersectionObserver(
    (entries, made) => {
      for (const entry of entries) {
        if (!entry.isIntersecting) continue;
        made.unobserve(entry.target);
        watched.get(entry.target)?.();
      }
    },
    { root, rootMargin: '200px' }
  );
}

function watcherFor(root: Element | null): IntersectionObserver {
  if (!root) {
    page ??= observer(null);
    return page;
  }
  const found = watchers.get(root) ?? observer(root);
  watchers.set(root, found);
  return found;
}

function whenSeen(element: Element, seen: () => void): () => void {
  if (typeof IntersectionObserver !== 'function') {
    seen();
    return () => undefined;
  }
  const observer = watcherFor(element.closest('.log'));
  watched.set(element, seen);
  observer.observe(element);
  return () => observer.unobserve(element);
}

type Act =
  | { kind: 'idle' }
  | { kind: 'armed'; action: PrAction }
  | { kind: 'sent'; action: PrAction; queued: boolean }
  | { kind: 'failed'; text: string };

export class SliccLinkCard extends LitElement {
  static properties = {
    url: {},
    variant: { reflect: true },
    port: { attribute: false },
    send: { attribute: false },
    preview: { state: true },
    act: { state: true },
  };
  static armedFor = 4000;
  declare url: string;
  declare variant: CardVariant;
  declare port: PreviewPort | null;
  declare send: PrSend | null;
  declare preview: Known | undefined;
  declare act: Act;
  #unwatch: () => void = () => undefined;
  #disarm: ReturnType<typeof setTimeout> | undefined;

  constructor() {
    super();
    this.url = '';
    this.variant = 'card';
    this.port = null;
    this.send = null;
    this.preview = undefined;
    this.act = { kind: 'idle' };
  }

  static styles = css`
    :host {
      display: block;
      margin-block: var(--swc-spacing-200);
    }
    :host([data-state='none']) {
      display: none;
    }
    :host([variant='hover']) {
      margin: 0;
    }
    swc-card {
      --swc-card-base-max-inline-size: 100%;
      inline-size: min(100%, var(--swc-card-maximum-width-large));
    }
    :host([variant='compact']) swc-card {
      inline-size: 100%;
    }
    :host([variant='hover']) swc-card {
      inline-size: var(--swc-card-maximum-width-large);
      max-inline-size: 100%;
    }
    img[slot='preview'] {
      display: block;
      inline-size: 100%;
      block-size: 100%;
      object-fit: cover;
    }
    a[slot='title'] {
      color: inherit;
      text-decoration: none;
      overflow-wrap: anywhere;
      display: -webkit-box;
      -webkit-box-orient: vertical;
      -webkit-line-clamp: 2;
      overflow: hidden;
    }
    [slot='description'] {
      overflow-wrap: anywhere;
      display: -webkit-box;
      -webkit-box-orient: vertical;
      -webkit-line-clamp: 3;
      overflow: hidden;
    }
    .site {
      display: flex;
      align-items: center;
      gap: var(--swc-spacing-75);
      min-inline-size: 0;
      font-size: var(--swc-font-size-75);
      color: var(--swc-neutral-subdued-content-color-default);
    }
    .site > span {
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    .site .name {
      color: var(--swc-neutral-content-color-default);
      font-weight: var(--swc-medium-font-weight);
      flex: none;
      max-inline-size: 50%;
    }
    .favicon,
    .site swc-icon-globe-grid {
      flex: none;
      inline-size: var(--swc-spacing-300);
      block-size: var(--swc-spacing-300);
      border-radius: var(--swc-corner-radius-75);
      object-fit: contain;
    }
    .facts {
      margin-block-start: var(--swc-spacing-75);
      font-size: var(--swc-font-size-75);
      color: var(--swc-neutral-subdued-content-color-default);
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    .actions {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: var(--swc-spacing-100);
      margin-block-start: var(--swc-spacing-200);
    }
    .note {
      font-size: var(--swc-font-size-75);
      color: var(--swc-neutral-subdued-content-color-default);
    }
    .note[data-failed] {
      color: var(--swc-negative-content-color-default);
    }
  `;

  get key(): string {
    return unfurlable(this.url)?.key ?? this.url;
  }

  connectedCallback(): void {
    super.connectedCallback();
    if (this.hasUpdated) this.#watch();
  }

  disconnectedCallback(): void {
    super.disconnectedCallback();
    this.#unwatch();
    clearTimeout(this.#disarm);
  }

  protected willUpdate(changed: PropertyValues<this>): void {
    if (changed.has('url') || changed.has('port')) {
      this.dataset.key = this.key;
      this.#watch();
    }
    this.dataset.state = this.preview === undefined ? 'loading' : this.preview ? 'ready' : 'none';
  }

  #watch(): void {
    this.#unwatch();
    const port = this.port;
    if (!port || !this.url || !this.isConnected) return;
    const url = this.url;
    const ready = cachedPreview(port, url);
    this.preview = ready;
    if (ready !== undefined) return;
    this.#unwatch = whenSeen(this, () => {
      void loadPreview(port, url).then((preview) => {
        if (this.port === port && this.url === url) this.preview = preview;
      });
    });
  }

  #press(action: PrAction, event: Event): void {
    event.preventDefault();
    event.stopPropagation();
    const act = this.act;
    const send = this.send as PrSend;
    const pr = pullRequest(this.url)!;
    clearTimeout(this.#disarm);
    if (act.kind !== 'armed' || act.action !== action) {
      this.act = { kind: 'armed', action };
      this.#disarm = setTimeout(() => {
        this.act = { kind: 'idle' };
      }, SliccLinkCard.armedFor);
      return;
    }
    const { queued, done } = send(prMessage(action, pr));
    const focused = !!(this.renderRoot as ShadowRoot).activeElement;
    this.act = { kind: 'sent', action, queued };
    if (focused) void this.updateComplete.then(() => this.focusActions());
    done.catch((error: unknown) => {
      this.act = {
        kind: 'failed',
        text: error instanceof Error && error.message ? error.message : 'Couldn’t tell the agent',
      };
      this.#disarm = setTimeout(() => {
        this.act = { kind: 'idle' };
      }, SliccLinkCard.armedFor);
    });
  }

  #actions(): TemplateResult | typeof nothing {
    const pr = this.send ? pullRequest(this.url) : null;
    if (!pr) return nothing;
    const act = this.act;
    if (act.kind === 'sent')
      return html`<div class="actions" slot="footer"><span class="note" role="status" tabindex="-1" data-stop data-sent=${act.action}>${prLabels[act.action].sent}${act.queued ? ' after the current turn' : ''}</span></div>`;
    return html`<div class="actions" slot="footer" role="group" aria-label=${`Pull request ${pr.owner}/${pr.repo}#${pr.number}`}>
      ${prActions.map((action) => {
        const armed = act.kind === 'armed' && act.action === action;
        return html`<swc-button size="s" data-stop data-action=${`pr-${action}`} variant=${armed ? 'negative' : 'secondary'} fill-style=${armed ? 'fill' : 'outline'} accessible-label=${armed ? `${prLabels[action].confirm}: press again to ask the agent` : `${prLabels[action].label} this pull request`} @click=${(event: Event) => this.#press(action, event)}>${armed ? prLabels[action].confirm : prLabels[action].label}</swc-button>`;
      })}
      ${act.kind === 'failed' ? html`<span class="note" role="status" data-failed>${act.text}</span>` : nothing}
    </div>`;
  }

  #stops(): HTMLElement[] {
    return [...this.renderRoot.querySelectorAll<HTMLElement>('.actions [data-stop]')];
  }

  focusActions(): boolean {
    const first = this.#stops()[0];
    first?.focus();
    return !!first;
  }

  edgeAction(edge: 'first' | 'last'): boolean {
    const stops = this.#stops();
    const active = (this.renderRoot as ShadowRoot).activeElement;
    return !!active && active === (edge === 'first' ? stops[0] : stops.at(-1));
  }

  #site(preview: LinkPreview): TemplateResult {
    const host = unfurlable(preview.url)?.host ?? unfurlable(this.url)?.host ?? '';
    const site = preview.site && preview.site.toLowerCase() !== host ? preview.site : null;
    const favicon = image(preview.favicon);
    return html`<div class="site" slot="footer">
      ${favicon ? html`<img class="favicon" src=${favicon} alt="" referrerpolicy="no-referrer" @error=${this.#broken} />` : html`<swc-icon-globe-grid size="s" aria-hidden="true"></swc-icon-globe-grid>`}
      ${site ? html`<span class="name">${site}</span><span aria-hidden="true">·</span>` : nothing}
      <span class="host">${host}</span>
    </div>`;
  }

  #broken = (event: Event): void => {
    (event.target as HTMLElement).remove();
  };

  render(): TemplateResult | typeof nothing {
    const preview = this.preview;
    if (!preview) return nothing;
    const compact = this.variant === 'compact';
    const picture = compact || preview.large === false ? null : image(preview.image?.src);
    const { width, height } = preview.image ?? {};
    const ratio = width && height ? `${width} / ${height}` : '16 / 9';
    const about = facts(preview);
    return html`<swc-card size=${compact ? 's' : 'm'} density="compact" variant="secondary" title-as-link data-kind=${preview.kind ?? 'page'} style=${picture ? `--swc-card-base-preview-aspect-ratio: ${ratio}` : nothing}>
      ${picture ? html`<img slot="preview" src=${picture} alt=${preview.image?.alt ?? ''} loading="lazy" decoding="async" referrerpolicy="no-referrer" @error=${this.#broken} />` : nothing}
      <a slot="title" href=${this.url} target="_blank" rel="noopener noreferrer" title=${preview.title}>${preview.title}</a>
      ${!compact && preview.description ? html`<span slot="description">${preview.description}</span>` : nothing}
      ${this.#site(preview)}
      ${!compact && about ? html`<div class="facts" slot="footer">${about}</div>` : nothing}
      ${this.#actions()}
    </swc-card>`;
  }
}
