import '@adobe/spectrum-wc/components/action-button/swc-action-button.js';
import '@adobe/spectrum-wc/components/button/swc-button.js';
import '@adobe/spectrum-wc/components/text-field/swc-text-field.js';
import '@adobe/spectrum-wc-icons/swc-icon-alert-triangle.js';
import '@adobe/spectrum-wc-icons/swc-icon-copy.js';
import '@spectrum-web-components/alert-dialog/sp-alert-dialog.js';
import '@spectrum-web-components/field-label/sp-field-label.js';
import '@spectrum-web-components/help-text/sp-help-text.js';
import '@spectrum-web-components/menu/sp-menu-item.js';
import '@spectrum-web-components/picker/sp-picker.js';
import '@spectrum-web-components/switch/sp-switch.js';
import { css, html, LitElement, nothing, type TemplateResult } from 'lit';
import { live } from 'lit/directives/live.js';
import type {
  Agent,
  GuestDraft,
  GuestGate,
  GuestPort,
  GuestSeat,
  SliccModel,
} from '../model/types.ts';
import { controlStyles } from './command-display.ts';
import { dialogStyles, focused, focusField, themeOf } from './confirm.ts';
import { failure } from './files.ts';
import { baseOf, name } from './guest-files-view.ts';
import {
  adds,
  answered,
  busy,
  problemFact,
  ShareSteps,
  Silent,
  shareStyles,
  silentLine,
} from './guest-share.ts';
import { type Chosen, chosenLine, sharePort, takenBy } from './guest-share-view.ts';
import {
  describe,
  type OfferView,
  offerText,
  toolsLabel,
  workLabel,
  workOffer,
} from './guest-work.ts';
import { agentLabel, said, shownAgent, shownLabel } from './hidden-text.ts';

const hour = 3_600_000;
const day = 24 * hour;

export const guestExpiries: ReadonlyArray<readonly [string, string, number]> = [
  ['1h', '1 hour', hour],
  ['1d', '1 day', day],
  ['7d', '7 days', 7 * day],
  ['30d', '30 days', 30 * day],
];

export const guestNameLimit = 40;

export interface GuestCone {
  id: string;
  name: string;
  scoops: readonly string[];
}

export interface GateOption {
  value: GuestGate;
  label: string;
  description: string;
}

export type GateField = 'messages' | 'tools';

const approve = 'Any of your devices can approve, with or without Control.';

const defaultGates: Record<GateField, readonly GuestGate[]> = {
  messages: ['user', 'agent', 'cone', 'scoop:*', 'off'],
  tools: ['user', 'agent', 'scoop:*'],
};

function gateChoice(field: GateField, cone: GuestCone, gate: GuestGate): GateOption[] {
  if (gate === 'scoop:*')
    return cone.scoops.flatMap((name) => gateChoice(field, cone, `scoop:${name}`));
  if (gate.startsWith('scoop:')) {
    const name = gate.slice(6);
    const shown = agentLabel(name);
    return cone.scoops.includes(name)
      ? [{ value: gate, label: `${shown} decides`, description: `The scoop ${shown} decides.` }]
      : [];
  }
  const choices: Record<string, GateOption> = {
    user: { value: 'user', label: 'You approve each one', description: approve },
    agent: {
      value: 'agent',
      label: 'The automatic check decides',
      description: 'It decides by your intent, and asks a person when unsure.',
    },
    cone: {
      value: 'cone',
      label: `${agentLabel(cone.name)} decides`,
      description: 'The shared cone itself decides.',
    },
    off: {
      value: 'off',
      label: 'No review',
      description:
        field === 'messages'
          ? 'Messages go straight in as follow-ups.'
          : 'Tool calls run without review.',
    },
  };
  return choices[gate] ? [choices[gate]] : [];
}

export function gateOptions(
  field: GateField,
  cone: GuestCone,
  allowed: readonly GuestGate[] = defaultGates[field]
): GateOption[] {
  const options = allowed
    .flatMap((gate) => gateChoice(field, cone, gate))
    .filter((option, index, all) => all.findIndex(({ value }) => value === option.value) === index);
  return options.length ? options : gateChoice(field, cone, 'user');
}

export function defaultGate(options: readonly GateOption[]): GuestGate {
  return options.some(({ value }) => value === 'user') ? 'user' : (options[0] as GateOption).value;
}

export function guestCones(agents: readonly Agent[]): GuestCone[] {
  return agents
    .filter((agent) => agent.kind === 'cone' && !agent.frozen)
    .map((cone) => ({
      id: cone.id,
      name: cone.name,
      scoops: agents
        .filter((agent) => agent.kind === 'scoop' && agent.parentId === cone.id)
        .map((scoop) => scoop.name),
    }));
}

export function activeCone(agents: readonly Agent[], active: string): string {
  const agent = agents.find((item) => item.id === active);
  return (agent?.kind === 'scoop' ? agent.parentId : agent?.id) ?? '';
}

export function guestNameProblem(label: string): string | null {
  if (!label) return 'Enter a name for the guest.';
  if (label.length > guestNameLimit)
    return `Keep the name to ${guestNameLimit} characters or fewer.`;
  return null;
}

export function guestExpiry(seat: GuestSeat, now = Date.now()): string {
  if (seat.expiresAt === null) return 'No expiry';
  const hours = Math.max(1, Math.ceil((seat.expiresAt - now) / hour));
  if (hours < 24) return `Expires in ${hours} ${hours === 1 ? 'hour' : 'hours'}`;
  const days = Math.round(hours / 24);
  return `Expires in ${days} ${days === 1 ? 'day' : 'days'}`;
}

export interface Shared {
  folder: Chosen;
  state: 'waiting' | 'sending' | 'started' | 'failed';
  why: string;
}

type Minted = Awaited<ReturnType<GuestPort['mint']>>;

export function pendingLabel(count: number): string {
  return `${count} waiting for review`;
}

export class SliccGuestInvite extends LitElement {
  static properties = {
    cone: { state: true },
    label: { state: true },
    expiry: { state: true },
    messages: { state: true },
    tools: { state: true },
    work: { state: true },
    pending: { state: true },
    error: { state: true },
    problem: { state: true },
    url: { state: true },
    copied: { state: true },
    uncopied: { state: true },
    chosen: { state: true },
    dropped: { state: true },
    shared: { state: true },
  };
  declare cone: string;
  declare label: string;
  declare expiry: string;
  declare messages: GuestGate;
  declare tools: GuestGate;
  declare work: boolean;
  declare pending: boolean;
  declare error: string;
  declare problem: string;
  declare url: string;
  declare copied: boolean;
  declare uncopied: boolean;
  declare chosen: readonly Chosen[];
  declare dropped: string;
  declare shared: readonly Shared[];
  readonly steps: ShareSteps = new ShareSteps(this);
  model: SliccModel | null = null;
  port: GuestPort | null = null;
  cones: readonly GuestCone[] = [];
  trigger: HTMLElement | null = null;
  readonly #result = Promise.withResolvers<GuestSeat | null>();
  #seat: GuestSeat | null = null;
  #attempt: Promise<GuestSeat | null> | null = null;
  #trying: Chosen | null = null;
  #off: Array<() => void> = [];
  #offer: OfferView | null = null;

  constructor() {
    super();
    this.cone = '';
    this.label = '';
    this.expiry = '7d';
    this.messages = 'user';
    this.tools = 'user';
    this.work = true;
    this.pending = false;
    this.error = '';
    this.problem = '';
    this.url = '';
    this.copied = false;
    this.uncopied = false;
    this.chosen = [];
    this.dropped = '';
    this.shared = [];
  }

  static styles = [
    dialogStyles,
    controlStyles,
    ...shareStyles,
    css`
      sp-alert-dialog {
        --mod-alert-dialog-max-width: min(
          calc(var(--swc-alert-dialog-maximum-width) + var(--swc-spacing-600)),
          calc(100vw - 2 * var(--swc-spacing-300))
        );
      }
      .fields,
      .link,
      .from-invite,
      .once {
        inline-size: calc(var(--mod-alert-dialog-max-width) - 2 * var(--mod-alert-dialog-padding));
        box-sizing: border-box;
      }
      .fields {
        display: grid;
        gap: var(--swc-spacing-300);
        padding: var(--swc-spacing-75);
        container-type: inline-size;
        --mod-helptext-bottom-to-text: 0;
      }
      .pair {
        display: grid;
        align-items: start;
        gap: inherit;
      }
      @container (min-width: 432px) {
        .pair {
          grid-template-columns: repeat(2, minmax(0, 1fr));
        }
      }
      .field {
        display: grid;
        min-width: 0;
      }
      .own sp-switch {
        justify-self: start;
      }
      .own sp-help-text {
        overflow-wrap: anywhere;
      }
      .fields sp-field-label,
      .fields swc-text-field,
      .link swc-text-field {
        margin: 0;
        inline-size: 100%;
      }
      swc-text-field {
        --swc-field-input-max-inline-size: 100%;
      }
      sp-picker {
        inline-size: 100%;
      }
      .link {
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        gap: var(--swc-spacing-100);
        padding: var(--swc-spacing-75);
      }
      .link swc-text-field {
        flex: 1 1 200px;
        inline-size: auto;
      }
      .from-invite,
      .once {
        margin-block-start: var(--swc-spacing-200);
        padding-inline: var(--swc-spacing-75);
      }
      .from-invite {
        font-size: var(--swc-font-size-100);
        overflow-wrap: anywhere;
      }
      .folders {
        display: flex;
        flex-direction: column;
        align-items: flex-start;
        gap: var(--swc-spacing-200);
        font-size: var(--swc-font-size-100);
        overflow-wrap: anywhere;
      }
      .folders ul {
        align-self: stretch;
        gap: var(--swc-spacing-200);
      }
      .folders li {
        display: grid;
        grid-template-columns: minmax(0, 1fr) auto;
        align-items: center;
        gap: var(--swc-spacing-75) var(--swc-spacing-200);
      }
      .folders li > .fact {
        grid-column: 1;
      }
      .share.folders {
        margin-block-start: var(--swc-spacing-300);
      }
      .problem {
        display: flex;
        align-items: flex-start;
        gap: var(--swc-spacing-75);
        margin: var(--swc-spacing-200) var(--swc-spacing-75) 0;
        color: var(--swc-negative-content-color-default);
        overflow-wrap: anywhere;
        --swc-icon-color: var(--swc-negative-content-color-default);
      }
      .problem swc-icon-alert-triangle {
        flex: none;
        margin-block-start: var(--swc-spacing-50);
      }
    `,
  ];

  get result(): Promise<GuestSeat | null> {
    return this.#result.promise;
  }

  get #dialog(): HTMLDialogElement {
    return this.renderRoot.querySelector('dialog') as HTMLDialogElement;
  }

  #focus(selector: string): void {
    void this.updateComplete.then(async () => {
      const target =
        this.renderRoot.querySelector<LitElement>(selector) ??
        this.renderRoot.querySelector<LitElement>('swc-button[slot=button]');
      await target?.updateComplete;
      target?.focus();
    });
  }

  protected firstUpdated(): void {
    const update = () => this.requestUpdate();
    this.#off = [
      this.model?.guestFolders?.on('folders', update),
      this.port?.on('seats', update),
    ].filter((off) => off !== undefined);
    this.#dialog.showModal();
    this.#focus('#guest-name');
  }

  disconnectedCallback(): void {
    super.disconnectedCallback();
    for (const off of this.#off) off();
    this.url = '';
    this.#result.resolve(this.#seat);
  }

  get #current(): GuestCone {
    return this.cones.find((cone) => cone.id === this.cone) ?? (this.cones[0] as GuestCone);
  }

  get #fromInvite(): boolean {
    return !this.url && this.port?.fromInvite?.() === true;
  }

  #options(field: GateField, cone: GuestCone): GateOption[] {
    return gateOptions(field, cone, this.port?.gates?.()[field]);
  }

  #keep(gate: GuestGate, field: GateField, cone: GuestCone): GuestGate {
    const options = this.#options(field, cone);
    return options.some((option) => option.value === gate) ? gate : defaultGate(options);
  }

  #settle(): void {
    this.messages = this.#keep(this.messages, 'messages', this.#current);
    this.tools = this.#keep(this.tools, 'tools', this.#current);
  }

  #pick(event: Event): string {
    return (event.target as HTMLElement & { value: string }).value;
  }

  #setCone(event: Event): void {
    const { name } = this.#current;
    this.cone = this.#pick(event);
    if (!this.chosen.length) return;
    this.chosen = [];
    this.dropped = name;
  }

  get #guest(): string {
    return this.#seat?.label ?? (this.label.trim() || 'Your guest');
  }

  #choose(): void {
    const model = this.model as SliccModel;
    this.steps.start({
      model,
      agentId: this.#current.id,
      guest: this.#guest,
      title: 'Choose a folder to share',
      action: 'Add folder',
      nested: true,
      taken: () => takenBy(this.chosen),
      send: async (folder) => {
        this.chosen = [...this.chosen, folder];
        this.dropped = '';
      },
      closed: () => this.#focus('[data-action=choose-folder]'),
    });
  }

  #drop(folder: Chosen): void {
    this.chosen = this.chosen.filter((other) => other !== folder);
    this.#focus('[data-action=choose-folder]');
  }

  #mark(folder: Chosen, change: Partial<Shared>): void {
    this.shared = this.shared.map((one) => (one.folder === folder ? { ...one, ...change } : one));
  }

  #refused(folder: Chosen, error: unknown): void {
    if (this.shared.some((one) => one.folder === folder && one.state === 'failed'))
      this.#mark(folder, { why: failure(error) });
  }

  async #add(seat: GuestSeat, folder: Chosen): Promise<void> {
    const started = () => this.#mark(folder, { state: 'started', why: '' });
    const going = adds(this.model as SliccModel, seat.id, folder.pick);
    try {
      await answered(going);
      started();
    } catch (error) {
      if (error instanceof Silent)
        void going.then(
          () => {
            started();
            if (this.#trying === folder) this.steps.arrived(folder.picked);
          },
          (late) => {
            this.#refused(folder, late);
          }
        );
      throw error;
    }
  }

  async #share(seat: GuestSeat): Promise<void> {
    let silent = false;
    for (const { folder } of this.shared) {
      if (silent) {
        this.#mark(folder, { state: 'failed', why: silentLine });
        continue;
      }
      this.#mark(folder, { state: 'sending' });
      try {
        await this.#add(seat, folder);
      } catch (error) {
        this.#mark(folder, { state: 'failed', why: failure(error) });
        silent = error instanceof Silent;
      }
    }
  }

  get #sharing(): boolean {
    return this.shared.some(({ state }) => state === 'waiting' || state === 'sending');
  }

  #again(folder: Chosen): void {
    const model = this.model as SliccModel;
    const seat = this.#seat as GuestSeat;
    this.#trying = folder;
    this.steps.start({
      model,
      agentId: seat.agentId,
      guest: this.#guest,
      title: '',
      action: 'Share copy',
      nested: true,
      start: folder.picked,
      send: async (next) => {
        try {
          await adds(model, seat.id, next.pick);
        } catch (error) {
          this.#refused(folder, error);
          throw error;
        }
        this.#mark(folder, { folder: next, state: 'started', why: '' });
        if (this.#trying === folder) this.steps.arrived(folder.picked);
      },
      closed: () => {
        this.#trying = null;
        this.#focus('[data-action=done-guest]');
      },
    });
  }

  protected willUpdate(): void {
    this.#settle();
    this.#offer = workOffer(this.port);
  }

  protected updated(): void {
    const choice = this.renderRoot.querySelector<LitElement>('[data-action=guest-work]');
    if (choice) describe(choice, this.renderRoot.querySelector('#guest-work-text'));
  }

  get #free(): boolean {
    return this.work && this.#offer?.state === 'offered';
  }

  #input(event: Event): void {
    this.label = (event.currentTarget as HTMLInputElement).value;
    this.problem = '';
  }

  #key(event: KeyboardEvent): void {
    if (event.key !== 'Enter') return;
    event.preventDefault();
    void this.create();
  }

  async create(): Promise<void> {
    if (this.pending) return;
    const label = this.label.trim();
    const problem = guestNameProblem(label);
    this.problem = problem ?? '';
    this.error = '';
    if (problem) {
      this.#focus('#guest-name');
      return;
    }
    this.#settle();
    const ms = (guestExpiries.find(([key]) => key === this.expiry) as (typeof guestExpiries)[0])[2];
    this.pending = true;
    this.#attempt = this.#mint(this.#current.id, {
      label,
      expiresAt: Date.now() + ms,
      gates: { messages: this.messages, tools: this.tools },
      ...(this.#free && workOffer(this.port)?.state === 'offered' ? { work: 'free' } : {}),
    });
    const seat = await this.#attempt;
    if (seat) await this.#share(seat);
  }

  async #mint(agentId: string, draft: GuestDraft): Promise<GuestSeat | null> {
    const going = (this.port as GuestPort).mint(agentId, draft);
    try {
      const made = await answered(going);
      this.#show(made, 'waiting');
      return made.seat;
    } catch (error) {
      this.pending = false;
      this.error = failure(error);
      if (error instanceof Silent)
        void going.then(
          (made) => this.#late(made),
          () => {}
        );
      return null;
    }
  }

  #show({ seat, url }: Minted, state: Shared['state'], why = ''): void {
    this.#seat = seat;
    this.url = url;
    this.error = '';
    this.shared = this.chosen.map((folder) => ({ folder, state, why }));
    this.pending = false;
    this.#focus('[data-action=copy-guest-url]');
  }

  async #late(made: Minted): Promise<void> {
    while (this.pending) await this.#attempt;
    if (!this.isConnected || this.url) return;
    if (this.steps.open) this.steps.stop();
    if (made.seat.agentId !== this.#current.id) this.chosen = [];
    this.#show(made, 'failed', silentLine);
  }

  async copy(): Promise<void> {
    try {
      await globalThis.navigator.clipboard.writeText(this.url);
      this.copied = true;
      this.uncopied = false;
    } catch {
      this.copied = false;
      this.uncopied = true;
    }
  }

  #cancel(event: Event): void {
    if (this.pending || this.#sharing || this.steps.open) event.preventDefault();
  }

  #escape(event: KeyboardEvent): void {
    if (event.key !== 'Escape' || !(this.steps.open || this.#sharing)) return;
    event.preventDefault();
    if (this.steps.open) this.steps.back();
  }

  #closed(): void {
    this.url = '';
    this.remove();
    if (this.trigger?.isConnected) this.trigger.focus();
  }

  #gate(field: GateField, title: string, value: GuestGate): TemplateResult {
    const options = this.#options(field, this.#current);
    const chosen = options.find((option) => option.value === value) as GateOption;
    const id = `guest-${field}`;
    return html`<div class="field">
      <sp-field-label for=${id} size="m">${title}</sp-field-label>
      <sp-picker id=${id} size="m" label=${title} data-action=${`guest-${field}`} .value=${live(value)} ?disabled=${this.pending} @change=${(
        event: Event
      ) => {
        this[field] = this.#pick(event) as GuestGate;
      }}>
        ${options.map((option) => html`<sp-menu-item value=${option.value}>${option.label}<span slot="description">${option.description}</span></sp-menu-item>`)}
      </sp-picker>
      <sp-help-text size="m" data-help=${field}>${chosen.description}</sp-help-text>
    </div>`;
  }

  #own(): TemplateResult | typeof nothing {
    const offer = this.#offer;
    if (!offer) return nothing;
    return html`<div class="field own" data-work=${offer.state}>
      <sp-switch size="m" data-action="guest-work" .checked=${live(this.#free)} ?disabled=${this.pending || offer.state === 'off'} @change=${(
        event: Event
      ) => {
        this.work = (event.target as HTMLInputElement).checked;
      }}>${workLabel}</sp-switch>
      <sp-help-text id="guest-work-text" size="m" aria-live="polite">${said(offerText(offer, this.#free))}</sp-help-text>
    </div>`;
  }

  #folders(): TemplateResult | typeof nothing {
    if (!sharePort(this.model)) return nothing;
    return html`<div class="field" data-folders=${this.chosen.length}>
      <sp-field-label id="guest-folders" size="m">Folders</sp-field-label>
      <div class="folders">
        ${this.dropped ? html`<p role="status" data-dropped>The folders you chose were removed because they belong to ${shownAgent(this.dropped)}.</p>` : nothing}
        ${
          this.chosen.length
            ? html`<ul aria-labelledby="guest-folders">${this.chosen.map(
                (folder) => html`<li data-path=${folder.path}>
                  <span class="two"><span>${name(baseOf(folder.path))}</span><span data-amount>${chosenLine(folder)}</span></span>
                  <swc-action-button size="s" quiet data-action="drop-folder" accessible-label=${`Remove ${shownLabel(baseOf(folder.path))}`} ?disabled=${this.pending} @click=${() => this.#drop(folder)}>Remove</swc-action-button>
                </li>`
              )}</ul>`
            : nothing
        }
        <swc-button size="s" variant="secondary" fill-style="outline" data-action="choose-folder" ?disabled=${this.pending} @click=${() => this.#choose()}>Add a folder</swc-button>
      </div>
      <sp-help-text size="m">Optional. Your guest gets a copy of each folder you add.</sp-help-text>
    </div>`;
  }

  #started(): TemplateResult | typeof nothing {
    if (!this.shared.length) return nothing;
    return html`<div class="share folders" data-shared>
      <h3 id="shared-folders">Folders</h3>
      <ul aria-labelledby="shared-folders">${this.shared.map(
        ({ folder, state, why }) => html`<li data-path=${folder.path} data-state=${state}>
          <span class="two"><span>${name(baseOf(folder.path))}</span><span data-amount>${chosenLine(folder)}</span></span>
          ${state === 'failed' ? (sharePort(this.model) ? html`<swc-button size="s" variant="secondary" fill-style="outline" data-action="share-folder-again" accessible-label=${`Try again with ${shownLabel(baseOf(folder.path))}`} ?disabled=${this.#sharing} @click=${() => this.#again(folder)}>Try again</swc-button>` : nothing) : html`<span class="muted" role="status">${state === 'started' ? 'Copying started' : state === 'sending' ? busy('Starting the copy') : 'Waiting'}</span>`}
          ${state === 'failed' ? problemFact(said(why), 'folder') : nothing}
        </li>`
      )}</ul>
    </div>`;
  }

  #form(): TemplateResult {
    const cone = this.#current;
    return html`<h2 id="title" slot="heading">Invite a guest</h2>
      <div class="fields">
        <div class="field">
          <sp-field-label id="guest-name-label" size="m" @click=${focusField}>Name</sp-field-label>
          <swc-text-field id="guest-name" size="m" data-action="guest-name" autocomplete="off" accessible-labelledby="guest-name-label" .value=${live(this.label)} field-status=${this.pending ? 'readonly' : this.problem ? 'invalid' : nothing} @input=${this.#input} @keydown=${this.#key}>
            <span slot="description">Shown to you and in the cone, never set by the guest.</span>
            ${this.problem ? html`<span slot="error-text">${this.problem}</span>` : nothing}
          </swc-text-field>
        </div>
        <div class="pair">
          <div class="field">
            <sp-field-label for="guest-cone" size="m">Cone</sp-field-label>
            <sp-picker id="guest-cone" size="m" label="Cone" data-action="guest-cone" .value=${live(cone.id)} ?disabled=${this.pending} @change=${this.#setCone}>
              ${this.cones.map((item) => html`<sp-menu-item value=${item.id}>${agentLabel(item.name)}</sp-menu-item>`)}
            </sp-picker>
          </div>
          <div class="field">
            <sp-field-label for="guest-expiry" size="m">Link expires</sp-field-label>
            <sp-picker id="guest-expiry" size="m" label="Link expires" data-action="guest-expiry" .value=${live(this.expiry)} ?disabled=${this.pending} @change=${(
              event: Event
            ) => {
              this.expiry = this.#pick(event);
            }}>
              ${guestExpiries.map(([key, label]) => html`<sp-menu-item value=${key}>${label}</sp-menu-item>`)}
            </sp-picker>
          </div>
        </div>
        <div class="pair">
          ${this.#gate('messages', 'Their messages', this.messages)}
          ${this.#gate('tools', toolsLabel(this.#free), this.tools)}
        </div>
        ${this.#own()}
        ${this.#folders()}
      </div>
      ${this.#fromInvite ? html`<p id="from-invite" class="from-invite" aria-live="polite" aria-atomic="true" data-from-invite>They see everything from now on, including what your commands print. ${shownAgent(cone.name)} still knows what came before, so they can ask about it. To keep that apart, start a new conversation first.</p>` : nothing}
      ${this.error ? html`<p class="problem" role="alert" data-error="guest"><swc-icon-alert-triangle size="s" aria-hidden="true"></swc-icon-alert-triangle><span>${this.error}</span></p>` : nothing}
      <swc-button slot="button" variant="secondary" fill-style="outline" data-cancel data-action="cancel-guest" ?disabled=${this.pending} @click=${() => this.#dialog.close()}>Cancel</swc-button>
      <swc-button slot="button" variant="accent" data-action="create-guest-link" ?pending=${this.pending} @click=${() => this.create()}>Create link</swc-button>`;
  }

  #link(): TemplateResult {
    const label = agentLabel(this.#seat?.label ?? '');
    return html`<h2 id="title" slot="heading">Link for ${label}</h2>
      <div class="link" data-guest-link>
        <swc-text-field size="m" field-status="readonly" accessible-label="Guest link" data-copy="guest-url" .value=${this.url}></swc-text-field>
        <swc-action-button size="m" data-action="copy-guest-url" accessible-label=${this.copied ? 'Copied' : 'Copy guest link'} @click=${() => this.copy()}>
          <swc-icon-copy slot="icon"></swc-icon-copy>${this.copied ? 'Copied' : 'Copy'}
        </swc-action-button>
      </div>
      <p class="once" data-once>This link is shown only once. Copy it now.</p>
      ${this.#started()}
      ${this.uncopied ? html`<p class="problem" role="alert" data-error="guest-copy"><swc-icon-alert-triangle size="s" aria-hidden="true"></swc-icon-alert-triangle><span>Couldn’t copy. Select the link and copy it.</span></p>` : nothing}
      <swc-button slot="button" variant="accent" data-action="done-guest" ?disabled=${this.#sharing} @click=${() => this.#dialog.close()}>Done</swc-button>`;
  }

  render(): TemplateResult {
    return html`<dialog aria-labelledby="title" aria-describedby=${this.#fromInvite && !this.steps.open ? 'from-invite' : nothing} data-guest-invite=${this.url ? 'link' : 'form'} @keydown=${this.#escape} @cancel=${this.#cancel} @close=${this.#closed}>
      <sp-alert-dialog variant="confirmation">${this.steps.open ? this.steps.render() : this.url ? this.#link() : this.#form()}</sp-alert-dialog>
    </dialog>`;
  }
}

export interface InviteOptions {
  model?: SliccModel;
  port: GuestPort;
  agents: readonly Agent[];
  active: string;
  trigger?: HTMLElement | null;
}

export function invite(options: InviteOptions): Promise<GuestSeat | null> {
  const trigger = options.trigger ?? focused();
  const element = document.createElement('slicc-guest-invite') as SliccGuestInvite;
  const cones = guestCones(options.agents);
  const active = activeCone(options.agents, options.active);
  element.model = options.model ?? null;
  element.port = options.port;
  element.cones = cones;
  element.cone = cones.some((cone) => cone.id === active) ? active : (cones[0]?.id ?? '');
  element.trigger = trigger;
  themeOf(trigger).append(element);
  return element.result;
}
