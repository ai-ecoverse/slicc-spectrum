import '@adobe/spectrum-wc/components/button/swc-button.js';
import '@adobe/spectrum-wc/components/progress-circle/swc-progress-circle.js';
import '@adobe/spectrum-wc-icons/swc-icon-alert-triangle.js';
import '@spectrum-web-components/switch/sp-switch.js';
import {
  css,
  html,
  type LitElement,
  nothing,
  type ReactiveController,
  type ReactiveControllerHost,
  type TemplateResult,
} from 'lit';
import { live } from 'lit/directives/live.js';
import type { GuestPort, GuestSeat } from '../model/types.ts';
import { focused } from './confirm.ts';
import { failure } from './files.ts';
import { fields, oneOf, text } from './guest-files-view.ts';
import { answered, Silent } from './guest-share.ts';
import { said, shownLabel } from './hidden-text.ts';

export const workLabel = 'Work in their own folder without asking me';

const right =
  'Commands and changes there run right away, but can’t reach your files, the internet or your browser.';

const always =
  'Reading one of your files always asks you first, and nothing gets into your folders until you accept it.';

export const toolsLabel = (free: boolean): string =>
  free ? 'Their other tool calls' : 'Their tool calls';

const other = `What you chose under “${toolsLabel(false)}” also applies to commands and changes in their own folder.`;

export interface OfferView {
  state: 'offered' | 'off';
  text: string;
}

const offers: Record<OfferView['state'], true> = { offered: true, off: true };

export function workOffer(port: GuestPort | null | undefined): OfferView | null {
  if (typeof port?.work !== 'function') return null;
  try {
    const raw = fields(port.work());
    const state = oneOf(raw.state, offers);
    if (!state) return null;
    return { state, text: text(state === 'off' ? raw.why : raw.note) ?? '' };
  } catch {
    return null;
  }
}

export function offerText(offer: OfferView, free: boolean): string {
  if (offer.state === 'off') return offer.text;
  return free ? `${offer.text || right} ${always}` : other;
}

export interface WorkView {
  state: 'free' | 'asks' | 'held';
  text: string;
  again: boolean;
}

const states: Record<WorkView['state'], true> = { free: true, asks: true, held: true };

export function workView(seat: GuestSeat): WorkView | null {
  const raw = fields(seat.work);
  const state = oneOf(raw.state, states);
  if (!state) return null;
  const said = state === 'held' ? raw.why : state === 'free' ? raw.note : null;
  return { state, text: text(said) ?? '', again: state === 'held' && raw.again === true };
}

type Control = HTMLElement & { updateComplete: Promise<unknown>; focusElement?: HTMLElement };

export function describe(control: Control, by: Element | null): void {
  void control.updateComplete.then(() => {
    const inner = control.focusElement as
      | (HTMLElement & { ariaDescribedByElements: Element[] })
      | undefined;
    if (inner) inner.ariaDescribedByElements = by ? [by] : [];
  });
}

export const guestWorkStyles = css`
  .guest-work {
    display: grid;
    justify-items: start;
    gap: var(--swc-spacing-75);
    min-width: 0;
    overflow-wrap: anywhere;
  }
  .guest-work .toggle {
    display: flex;
    align-items: center;
    gap: var(--swc-spacing-100);
  }
  .guest-work strong {
    color: var(--swc-neutral-content-color-default);
    font-weight: var(--swc-bold-font-weight);
  }
  @container (max-width: 480px) {
    .device > .guest-work {
      order: 2;
    }
  }
`;

interface Ask {
  work: 'free' | 'asks';
  pending: boolean;
  again: boolean;
  error: string;
}

export class GuestWorkSwitches implements ReactiveController {
  #host: ReactiveControllerHost & LitElement;
  #asks = new Map<string, Ask>();
  #refocus = '';

  constructor(host: ReactiveControllerHost & LitElement) {
    this.#host = host;
    host.addController(this);
  }

  reset(): void {
    this.#asks.clear();
    this.#refocus = '';
  }

  seen(seats: readonly GuestSeat[]): void {
    for (const [id, ask] of this.#asks) {
      const seat = seats.find((one) => one.id === id);
      if (!seat || (!ask.pending && workView(seat)?.state === ask.work)) this.#asks.delete(id);
    }
  }

  hostUpdated(): void {
    const root = this.#host.renderRoot;
    for (const row of root.querySelectorAll<HTMLElement>('[data-guest-work]')) {
      const control = row.querySelector('[data-action=guest-work]') as Control;
      describe(control, row.querySelector('[data-work-text]'));
      if (row.dataset.guestWork !== this.#refocus) continue;
      if (row.querySelector('[data-action=guest-work-again]')) continue;
      this.#refocus = '';
      if (focused() === document.body) control.focus();
    }
  }

  async #set(port: GuestPort, id: string, work: Ask['work'], again: boolean): Promise<void> {
    if (this.#asks.get(id)?.pending) return;
    const ask: Ask = { work, again, pending: true, error: '' };
    this.#asks.set(id, ask);
    this.#refocus = again ? id : '';
    this.#host.requestUpdate();
    const settle = (error: string) => {
      if (this.#asks.get(id) !== ask) return;
      ask.pending = false;
      ask.error = error;
      if (error) this.#refocus = '';
      this.#host.requestUpdate();
    };
    const going = (async () => port.setWork?.(id, work))();
    try {
      await answered(going);
      settle('');
    } catch (error) {
      settle(failure(error));
      if (error instanceof Silent)
        void going.then(
          () => settle(''),
          (late) => settle(failure(late))
        );
    }
  }

  render(
    port: GuestPort,
    offer: OfferView | null,
    seat: GuestSeat
  ): TemplateResult | typeof nothing {
    const work = workView(seat);
    if (!offer || !work || typeof port.setWork !== 'function') return nothing;
    const on = work.state !== 'asks';
    const off = !on && offer.state === 'off';
    const words = off ? offer.text : work.text;
    const paused = work.state === 'held';
    const ask = this.#asks.get(seat.id);
    const pending = ask?.pending === true;
    return html`<div class="guest-work" data-guest-work=${seat.id} data-state=${work.state}>
      <div class="toggle">
        <sp-switch size="s" data-action="guest-work" .checked=${live(on)} ?disabled=${off} aria-busy=${pending ? 'true' : nothing} @change=${(
          event: Event
        ) => {
          event.preventDefault();
          void this.#set(port, seat.id, on ? 'asks' : 'free', false);
        }}>${workLabel}<span class="sr">: ${shownLabel(seat.label)}</span></sp-switch>
        ${pending && !ask.again ? html`<swc-progress-circle size="s" indeterminate label="Saving" data-pending></swc-progress-circle>` : nothing}
      </div>
      ${paused || words ? html`<p class="muted" data-work-text>${paused ? html`<strong>Paused.</strong>` : nothing}${said(paused && words ? ` ${words}` : words)}</p>` : nothing}
      ${work.again ? html`<swc-button size="s" variant="secondary" fill-style="outline" data-action="guest-work-again" accessible-label=${`Go on without asking: ${shownLabel(seat.label)}`} ?pending=${pending && ask.again} ?disabled=${pending && !ask.again} @click=${() => this.#set(port, seat.id, 'free', true)}>Go on without asking</swc-button>` : nothing}
      ${ask?.error ? html`<div class="error" role="alert" data-error="guest-work"><swc-icon-alert-triangle size="s" aria-hidden="true"></swc-icon-alert-triangle><span>${said(ask.error)}</span></div>` : nothing}
    </div>`;
  }
}
