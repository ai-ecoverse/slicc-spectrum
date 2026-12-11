import '@adobe/spectrum-wc/components/popover/swc-popover.js';
import { html, nothing, type TemplateResult } from 'lit';
import { keyed } from 'lit/directives/keyed.js';
import type { LinkPreview, PreviewPort } from '../model/types.ts';
import { loadPreview, type PrSend, type SliccLinkCard } from './link-card.ts';
import { pullRequest, touchOnly, unfurlable } from './unfurl.ts';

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
  hint: string;
  actions: boolean;
}

export const hintId = 'link-preview-hint';

function hintOf(preview: LinkPreview, host: string, actions: boolean): string {
  const lead = `Preview: ${preview.title}, ${host}.`;
  return actions ? `${lead} Press Tab to reach Merge and Close.` : lead;
}

export class LinkHover {
  static openAfter = 400;
  static focusAfter = 150;
  static closeAfter = 250;
  #shown: Shown | null = null;
  #pending: HTMLAnchorElement | null = null;
  #opening: ReturnType<typeof setTimeout> | undefined;
  #closing: ReturnType<typeof setTimeout> | undefined;
  #inside = false;
  #dismissed: HTMLAnchorElement | null = null;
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

  #anchor(event: Event): HTMLAnchorElement | null {
    return (event.target as Element).closest?.('a[href]') as HTMLAnchorElement | null;
  }

  #want(anchor: HTMLAnchorElement, delay: number): void {
    if (anchor === this.#dismissed) return;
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
        this.#open(anchor, url, preview, context as HoverContext)
      );
    }, delay);
  }

  #drop(anchor: Element, to: EventTarget | null): void {
    if (to instanceof Node && anchor.contains(to)) return;
    if (anchor === this.#pending) {
      clearTimeout(this.#opening);
      this.#pending = null;
    }
    if (anchor === this.#shown?.anchor && !this.#inside) this.#leave();
  }

  over = (event: PointerEvent): void => {
    if (event.pointerType === 'touch' || touchOnly()) return;
    const anchor = this.#anchor(event);
    if (anchor) this.#want(anchor, LinkHover.openAfter);
  };

  out = (event: PointerEvent): void => {
    const anchor = this.#anchor(event);
    const focused = (anchor?.getRootNode() as ShadowRoot | Document | undefined)?.activeElement;
    if (anchor && anchor !== focused) this.#drop(anchor, event.relatedTarget);
  };

  focus = (event: FocusEvent): void => {
    if (touchOnly()) return;
    const anchor = this.#anchor(event);
    if (anchor) this.#want(anchor, LinkHover.focusAfter);
  };

  blur = (event: FocusEvent): void => {
    const anchor = this.#anchor(event);
    if (!anchor) return;
    if (anchor === this.#dismissed) this.#dismissed = null;
    this.#drop(anchor, event.relatedTarget);
  };

  key = (event: KeyboardEvent): void => {
    const shown = this.#shown;
    if (!shown || event.target !== shown.anchor) return;
    if (event.key === 'Escape') {
      event.preventDefault();
      this.#dismiss(shown.anchor);
      return;
    }
    if (event.key !== 'Tab' || event.shiftKey || !shown.actions) return;
    if (this.#card()?.focusActions()) event.preventDefault();
  };

  #card(): SliccLinkCard | null {
    const root = this.#shown?.anchor.getRootNode() as ParentNode | undefined;
    return root?.querySelector<SliccLinkCard>('swc-popover.link-hover slicc-link-card') ?? null;
  }

  #open(
    anchor: HTMLAnchorElement,
    url: string,
    preview: LinkPreview | null,
    context: HoverContext
  ): void {
    if (this.#pending !== anchor) return;
    this.#pending = null;
    if (!preview || !anchor.isConnected) return;
    clearTimeout(this.#closing);
    this.#unhint();
    this.#count += 1;
    const host = unfurlable(url)!.host;
    const actions = !!context.send && !!pullRequest(url);
    this.#shown = {
      id: this.#count,
      anchor,
      url,
      host,
      actions,
      hint: hintOf(preview, host, actions),
    };
    anchor.setAttribute('aria-describedby', hintId);
    this.#update();
  }

  #unhint(): void {
    this.#shown?.anchor.removeAttribute('aria-describedby');
  }

  #leave = (): void => {
    clearTimeout(this.#closing);
    this.#closing = setTimeout(this.#hide, LinkHover.closeAfter);
  };

  #stay = (): void => {
    clearTimeout(this.#closing);
  };

  #enter = (): void => {
    this.#inside = true;
    this.#stay();
  };

  #exit = (event: FocusEvent): void => {
    const popover = event.currentTarget as HTMLElement;
    const to = event.relatedTarget;
    if (to instanceof Node && popover.contains(to)) return;
    this.#inside = false;
    if (to !== this.#shown?.anchor) this.#leave();
  };

  #pointerLeave = (): void => {
    if (!this.#inside) this.#leave();
  };

  #inner = (event: KeyboardEvent): void => {
    const shown = this.#shown;
    if (!shown) return;
    const card = this.#card();
    const back =
      event.key === 'Escape' ||
      (event.key === 'Tab' && !!card?.edgeAction(event.shiftKey ? 'first' : 'last'));
    if (!back) return;
    event.preventDefault();
    event.stopPropagation();
    this.#inside = false;
    if (event.key === 'Tab' && event.shiftKey) shown.anchor.focus();
    else this.#dismiss(shown.anchor);
  };

  #dismiss(anchor: HTMLAnchorElement): void {
    this.#dismissed = anchor;
    this.close();
    anchor.focus();
  }

  #closed = (): void => {
    const anchor = this.#shown?.anchor;
    if (this.#inside && anchor) this.#dismiss(anchor);
    else this.close();
  };

  close = (): void => {
    clearTimeout(this.#opening);
    this.#pending = null;
    this.#hide();
  };

  #hide = (): void => {
    clearTimeout(this.#closing);
    this.#inside = false;
    if (!this.#shown) return;
    this.#unhint();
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
    return html`<span class="sr" id=${hintId}>${shown.hint}</span>${keyed(
      shown.id,
      html`<swc-popover open manual placement="bottom-start" hide-arrow class="link-hover" data-surface="link-preview" accessible-label=${`Preview of ${shown.host}`} .triggerElement=${trigger} @pointerenter=${this.#stay} @pointerleave=${this.#pointerLeave} @focusin=${this.#enter} @focusout=${this.#exit} @keydown=${this.#inner} @swc-close=${this.#closed}>
        <slicc-link-card variant="hover" url=${shown.url} .port=${context.port} .send=${context.send ?? null}></slicc-link-card>
      </swc-popover>`
    )}`;
  }
}
