import '@adobe/spectrum-wc/components/popover/swc-popover.js';
import { html, nothing, type TemplateResult } from 'lit';
import { keyed } from 'lit/directives/keyed.js';
import type { LinkPreview, PreviewPort } from '../model/types.ts';
import { loadPreview, type PrSend } from './link-card.ts';
import { touchOnly, unfurlable } from './unfurl.ts';

export interface HoverContext {
  port: PreviewPort;
  origin?: string;
  send?: PrSend;
}

interface Shown {
  id: number;
  anchor: HTMLAnchorElement;
  url: string;
  host: string;
}

export class LinkHover {
  static openAfter = 400;
  static closeAfter = 250;
  #shown: Shown | null = null;
  #pending: HTMLAnchorElement | null = null;
  #opening: ReturnType<typeof setTimeout> | undefined;
  #closing: ReturnType<typeof setTimeout> | undefined;
  #count = 0;
  readonly #update: () => void;
  readonly #context: () => HoverContext | null;

  constructor(update: () => void, context: () => HoverContext | null) {
    this.#update = update;
    this.#context = context;
  }

  get shown(): string | null {
    return this.#shown?.url ?? null;
  }

  #eligible(anchor: HTMLAnchorElement, context: HoverContext): string | null {
    const turn = anchor.closest<HTMLElement>('.message.assistant');
    if (!turn || turn.dataset.status === 'streaming' || !anchor.closest('.markdown')) return null;
    if (anchor.closest('pre, code') || anchor.querySelector('img')) return null;
    const found = unfurlable(anchor.href, context.origin);
    if (!found) return null;
    const carded = [...turn.querySelectorAll<HTMLElement>('slicc-link-card')].some(
      (card) => card.dataset.key === found.key
    );
    return carded ? null : found.url;
  }

  over = (event: PointerEvent): void => {
    if (event.pointerType === 'touch' || touchOnly()) return;
    const anchor = (event.target as Element).closest?.('a[href]') as HTMLAnchorElement | null;
    if (!anchor) return;
    if (anchor === this.#shown?.anchor) {
      clearTimeout(this.#closing);
      return;
    }
    const context = this.#context();
    const url = context && this.#eligible(anchor, context);
    if (!url || anchor === this.#pending) return;
    clearTimeout(this.#opening);
    this.#pending = anchor;
    this.#opening = setTimeout(() => {
      void loadPreview((context as HoverContext).port, url).then((preview) =>
        this.#open(anchor, url, preview)
      );
    }, LinkHover.openAfter);
  };

  out = (event: PointerEvent): void => {
    const anchor = (event.target as Element).closest?.('a[href]');
    const to = event.relatedTarget as Element | null;
    if (!anchor || (to && anchor.contains(to))) return;
    if (anchor === this.#pending) {
      clearTimeout(this.#opening);
      this.#pending = null;
    }
    if (anchor === this.#shown?.anchor) this.#leave();
  };

  #open(anchor: HTMLAnchorElement, url: string, preview: LinkPreview | null): void {
    if (this.#pending !== anchor) return;
    this.#pending = null;
    if (!preview || !anchor.isConnected) return;
    clearTimeout(this.#closing);
    this.#count += 1;
    this.#shown = { id: this.#count, anchor, url, host: unfurlable(url)!.host };
    this.#update();
  }

  #leave = (): void => {
    clearTimeout(this.#closing);
    this.#closing = setTimeout(() => this.close(), LinkHover.closeAfter);
  };

  #stay = (): void => {
    clearTimeout(this.#closing);
  };

  close = (): void => {
    clearTimeout(this.#closing);
    clearTimeout(this.#opening);
    this.#pending = null;
    if (!this.#shown) return;
    this.#shown = null;
    this.#update();
  };

  render(): TemplateResult | typeof nothing {
    const shown = this.#shown;
    const context = this.#context();
    if (!shown || !context || !shown.anchor.isConnected) return nothing;
    const anchor = shown.anchor;
    const trigger = {
      getBoundingClientRect: () => anchor.getBoundingClientRect(),
      contextElement: anchor,
    };
    return html`${keyed(
      shown.id,
      html`<swc-popover open manual placement="bottom-start" hide-arrow class="link-hover" data-surface="link-preview" accessible-label=${`Preview of ${shown.host}`} .triggerElement=${trigger} @pointerenter=${this.#stay} @pointerleave=${this.#leave} @swc-close=${this.close}>
        <slicc-link-card variant="hover" url=${shown.url} .port=${context.port} .send=${context.send ?? null}></slicc-link-card>
      </swc-popover>`
    )}`;
  }
}
