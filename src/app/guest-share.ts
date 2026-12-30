import '@adobe/spectrum-wc/components/button/swc-button.js';
import '@adobe/spectrum-wc/components/progress-circle/swc-progress-circle.js';
import '@adobe/spectrum-wc-icons/swc-icon-alert-diamond.js';
import '@adobe/spectrum-wc-icons/swc-icon-alert-triangle.js';
import '@adobe/spectrum-wc-icons/swc-icon-folder.js';
import '@spectrum-web-components/alert-dialog/sp-alert-dialog.js';
import '@spectrum-web-components/switch/sp-switch.js';
import {
  css,
  html,
  LitElement,
  nothing,
  type ReactiveController,
  type ReactiveControllerHost,
  type TemplateResult,
} from 'lit';
import { live } from 'lit/directives/live.js';
import type { GuestFoldersPort, SliccModel } from '../model/types.ts';
import { type Color, resolveColor } from './base.ts';
import { Arming } from './command.ts';
import { controlStyles } from './command-display.ts';
import { confirm, dialogStyles, focused, themeOf } from './confirm.ts';
import { chevron, disclosureStyles } from './disclosure.ts';
import { failure } from './files.ts';
import { onWatch } from './follow.ts';
import {
  baseOf,
  type FolderView,
  folderIn,
  linked,
  name,
  number,
  statusWords,
} from './guest-files-view.ts';
import {
  amountOf,
  available,
  type Chosen,
  copiesOf,
  foldersIn,
  foundLine,
  ignoredLine,
  type LeftGroup,
  type LeftView,
  leftGroups,
  type PreviewView,
  previewView,
  secretQuestion,
  secretsLine,
  sharePort,
  stopsLine,
} from './guest-share-view.ts';
import { said, shownName } from './hidden-text.ts';
import type { PopupDetail } from './vault.ts';

export const uncheckedLine =
  'No check finds every secret, so look through the folder yourself first.';

export const shareLinkedLine =
  'This folder is linked from outside SLICC. If you accept changes later, the real files there change.';

export const shareStyles = [
  controlStyles,
  disclosureStyles,
  css`
    .control {
      font-size: inherit;
    }
    #title:focus {
      outline: none;
    }
    .share {
      display: flex;
      flex-direction: column;
      gap: var(--swc-spacing-300);
      box-sizing: border-box;
      inline-size: calc(var(--mod-alert-dialog-max-width) - 2 * var(--mod-alert-dialog-padding));
      padding-inline: var(--swc-spacing-75);
      font-size: var(--swc-font-size-100);
      overflow-wrap: anywhere;
    }
    :is(.share, .folders) :is(h3, h4, p, ul) {
      margin: 0;
      padding: 0;
    }
    :is(.share, .folders) ul {
      display: flex;
      flex-direction: column;
      list-style: none;
    }
    :is(.share, .folders) h3 {
      font-size: var(--swc-font-size-200);
      font-weight: var(--swc-bold-font-weight);
      line-height: var(--swc-heading-line-height);
      color: var(--swc-heading-color);
    }
    :is(.share, .folders) h4 {
      font-size: var(--swc-font-size-100);
      font-weight: var(--swc-bold-font-weight);
    }
    :is(.share, .folders) .part,
    :is(.share, .folders) .group {
      display: flex;
      flex-direction: column;
      gap: var(--swc-spacing-200);
    }
    :is(.share, .folders) .group {
      gap: var(--swc-spacing-75);
    }
    :is(.share, .folders) .secrets {
      gap: var(--swc-spacing-200);
    }
    :is(.share, .folders) .paths {
      gap: var(--swc-spacing-50);
      margin-block-start: var(--swc-spacing-75);
      padding-inline-start: var(--swc-spacing-300);
    }
    :is(.share, .folders) .muted {
      color: var(--swc-neutral-subdued-content-color-default);
    }
    :is(.share, .folders) .wait {
      display: flex;
      align-items: center;
      gap: var(--swc-spacing-100);
    }
    :is(.share, .folders, .last) .fact {
      display: flex;
      align-items: flex-start;
      gap: var(--swc-spacing-75);
    }
    :is(.share, .folders, .last) .fact > :first-child {
      flex: none;
      margin-block-start: var(--swc-spacing-50);
    }
    :is(.share, .folders, .last) .fact[data-tone='negative'] {
      color: var(--swc-negative-content-color-default);
      --swc-icon-color: var(--swc-negative-content-color-default);
    }
    :is(.share, .folders, .last) .fact[data-tone='notice'] {
      --swc-icon-color: var(--swc-notice-visual-color);
    }
    :is(.share, .folders) .answers {
      display: flex;
      flex-wrap: wrap;
      gap: var(--swc-spacing-100);
    }
    :is(.share, .folders) .pick {
      display: flex;
      align-items: center;
      gap: var(--swc-spacing-100);
      box-sizing: border-box;
      inline-size: 100%;
      min-block-size: var(--swc-component-height-200);
      padding: var(--swc-spacing-100);
      border: none;
      border-radius: var(--swc-corner-radius-medium-default);
      background: none;
      color: inherit;
      font: inherit;
      text-align: start;
      overflow-wrap: anywhere;
      cursor: pointer;
    }
    :is(.share, .folders) .pick:hover {
      background: var(--swc-gray-100);
    }
    :is(.share, .folders) .pick:focus-visible {
      outline: var(--swc-focus-indicator-thickness) solid var(--swc-focus-indicator-color);
      outline-offset: calc(-1 * var(--swc-focus-indicator-thickness));
    }
    :is(.share, .folders) .pick swc-icon-folder {
      flex: none;
    }
    :is(.share, .folders) .two {
      display: flex;
      flex-direction: column;
      min-inline-size: 0;
    }
    :is(.share, .folders) .two > :first-child {
      font-weight: var(--swc-bold-font-weight);
    }
    :is(.share, .folders) .two > :not(:first-child) {
      font-size: var(--swc-font-size-75);
      color: var(--swc-neutral-subdued-content-color-default);
    }
    :is(.share, .folders) sp-switch {
      align-self: flex-start;
    }
    .last {
      flex: 1 0 100%;
      display: flex;
      flex-direction: column;
      box-sizing: border-box;
      padding-inline: var(--swc-spacing-75);
      font-size: var(--swc-font-size-100);
      line-height: var(--swc-line-height-200);
    }
    .last p {
      margin: 0;
    }
    .last p + p:not(:empty) {
      margin-block-start: var(--swc-spacing-75);
    }
    .last .on {
      font-weight: var(--swc-bold-font-weight);
    }
    .sr {
      position: absolute;
      width: 1px;
      height: 1px;
      margin: -1px;
      padding: 0;
      overflow: hidden;
      clip-path: inset(50%);
      white-space: nowrap;
      border: 0;
    }
  `,
];

const patience = 60_000;

export const silentLine = 'SLICC didn’t answer. Try again.';

export class Silent extends Error {}

export function answered<T>(going: Promise<T>): Promise<T> {
  const { promise, resolve, reject } = Promise.withResolvers<T>();
  const timer = setTimeout(() => reject(new Silent(silentLine)), patience);
  void going.then(resolve, reject).then(() => clearTimeout(timer));
  return promise;
}

export const problemFact = (content: unknown, key: string): TemplateResult =>
  html`<p class="fact" data-tone="negative" role="alert" data-error=${key}><swc-icon-alert-diamond size="s" aria-hidden="true"></swc-icon-alert-diamond><span>${content}</span></p>`;

const warningFact = (content: unknown, key: string): TemplateResult =>
  html`<p class="fact" data-tone="notice" data-fact=${key}><swc-icon-alert-triangle size="s" aria-hidden="true"></swc-icon-alert-triangle><span>${content}</span></p>`;

export const busy = (text: string): TemplateResult =>
  html`<span class="wait"><swc-progress-circle size="s" indeterminate label=${text} aria-hidden="true"></swc-progress-circle><span>${text}</span></span>`;

const waits = (text: string): TemplateResult => html`<p role="status" data-wait>${busy(text)}</p>`;

export interface StepsOptions {
  model: SliccModel;
  agentId: string;
  guest: string;
  title: string;
  action: string;
  nested?: true;
  start?: string;
  copy?: string;
  taken?(): readonly string[];
  send(folder: Chosen): Promise<void>;
  closed(sent: boolean): void;
}

export class ShareSteps implements ReactiveController {
  arming = 500;
  picked: string | null = null;
  folders: readonly string[] | null = null;
  view: PreviewView | null = null;
  error = '';
  refused = '';
  on: ReadonlySet<string> = new Set();
  sending = false;
  popup = false;
  #host: ReactiveControllerHost & LitElement;
  #options: StepsOptions | null = null;
  #off: Array<() => void> = [];
  #asked = 0;
  #locked = false;
  #turnedOff = false;
  #worked: string | null = null;
  #arming = new Arming(() => this.arming);

  constructor(host: ReactiveControllerHost & LitElement) {
    this.#host = host;
    host.addController(this);
  }

  get open(): boolean {
    return this.#options !== null;
  }

  hostDisconnected(): void {
    this.#drop();
  }

  start(options: StepsOptions): void {
    this.#drop();
    this.#options = options;
    const { model } = options;
    const update = () => this.#host.requestUpdate();
    const check = () => {
      if (sharePort(model) || this.sending) update();
      else this.#close(false);
    };
    const vault = model.vault;
    this.#locked = vault?.status()?.locked ?? false;
    this.#off = [
      (model.guestFolders as GuestFoldersPort).on('folders', check),
      ...(vault ? [vault.on('status', () => this.#vault())] : []),
      ...onWatch(model, check),
      model.files.on('mounts', update),
    ];
    this.#show(options.start ?? null);
  }

  #drop(): void {
    for (const off of this.#off) off();
    this.#off = [];
    this.#options = null;
    this.#asked += 1;
    this.sending = false;
  }

  #close(sent: boolean): void {
    const options = this.#options;
    this.#drop();
    this.#host.requestUpdate();
    options?.closed(sent);
  }

  #vault(): void {
    const { model } = this.#options as StepsOptions;
    const locked = model.vault?.status()?.locked ?? false;
    const opened = this.#locked && !locked;
    this.#locked = locked;
    if (opened && !this.sending && (this.error || this.view?.locked)) void this.load();
    else this.#host.requestUpdate();
  }

  #show(picked: string | null): void {
    this.picked = picked;
    this.refused = '';
    this.#turnedOff = false;
    void this.load();
    void this.#host.updateComplete.then(() =>
      this.#host.renderRoot.querySelector<HTMLElement>('#title')?.focus({ focusVisible: false })
    );
  }

  stop(): void {
    this.#close(false);
  }

  arrived(picked: string): void {
    if (this.picked !== picked) return;
    if (this.sending) this.#worked = picked;
    else this.#close(true);
  }

  #answered(options: StepsOptions, picked: string, going: Promise<void>): void {
    const here = () => this.#options === options && this.picked === picked;
    void going.then(
      () => {
        if (here()) this.arrived(picked);
      },
      (error) => {
        if (!here() || this.sending || !this.refused) return;
        this.refused = failure(error);
        this.#host.requestUpdate();
      }
    );
  }

  back(): void {
    if (this.sending) return;
    if (this.picked === null || this.#options?.start !== undefined) this.#close(false);
    else this.#show(null);
  }

  async load(failed = false): Promise<void> {
    const { model, agentId, copy } = this.#options as StepsOptions;
    const { picked } = this;
    const port = sharePort(model);
    if (!port && !failed) return this.#close(false);
    const asked = ++this.#asked;
    this.folders = null;
    this.view = null;
    this.error = '';
    this.on = new Set();
    this.popup = false;
    this.#host.requestUpdate();
    try {
      if (picked === null) {
        const offered = foldersIn(await port?.offered(agentId));
        if (asked === this.#asked) this.folders = offered;
      } else {
        const answer =
          copy === undefined
            ? await port?.preview(agentId, picked)
            : await port?.preview(agentId, picked, copy);
        if (asked !== this.#asked) return;
        this.view = previewView(answer);
        this.#arming.arm();
      }
    } catch (error) {
      if (asked === this.#asked) this.error = failure(error);
    }
    this.#host.requestUpdate();
  }

  async turn(secret: LeftView, event: Event): Promise<void> {
    event.preventDefault();
    const { view } = this;
    const handle = secret.handle as string;
    const options = this.#options as StepsOptions;
    if (!view || this.sending) return;
    if (this.on.has(handle)) {
      this.on = new Set([...this.on].filter((other) => other !== handle));
      this.#host.requestUpdate();
      return;
    }
    const trigger = event.currentTarget as HTMLElement;
    const question = secretQuestion(options.guest, view.path, secret.path);
    if (!(await confirm({ ...question, trigger }))) return;
    if (this.view !== view || this.sending) return;
    this.on = new Set([...this.on, handle]);
    this.#host.requestUpdate();
  }

  #ready(view: PreviewView | null): view is PreviewView & { handle: string } {
    const updates = this.#options?.copy !== undefined;
    return !!view?.handle && (updates || view.files > 0 || this.on.size > 0);
  }

  async send(): Promise<void> {
    const { view } = this;
    const picked = this.picked as string;
    const options = this.#options;
    if (!options || !this.#ready(view) || this.sending || !sharePort(options.model)) return;
    const secrets = view.left.flatMap(({ handle }) =>
      handle !== null && this.on.has(handle) ? [handle] : []
    );
    const { path, files, bytes, handle: preview } = view;
    this.sending = true;
    this.refused = '';
    this.#turnedOff = false;
    this.#worked = null;
    this.#host.requestUpdate();
    const going = options.send({ picked, path, files, bytes, pick: { preview, secrets } });
    try {
      await answered(going);
      if (this.#options === options) this.#close(true);
    } catch (error) {
      if (this.#options !== options) return;
      if (this.#worked === picked) return this.#close(true);
      if (error instanceof Silent) this.#answered(options, picked, going);
      this.sending = false;
      this.refused = failure(error);
      this.#turnedOff = secrets.length > 0;
      await this.load(true);
    }
  }

  get #color(): Color {
    const { model } = this.#options as StepsOptions;
    const dark = globalThis.matchMedia?.('(prefers-color-scheme: dark)').matches ?? false;
    return resolveColor(model.settings.get().color, dark);
  }

  #stopped(why: string, locked: boolean): TemplateResult {
    const vault = (this.#options as StepsOptions).model.vault;
    const again = html`<swc-button size="s" variant="secondary" fill-style="outline" data-action="share-again" @click=${() => this.load()}>Try again</swc-button>`;
    return html`${problemFact(said(why), 'share')}
      <div class="answers">${
        locked && vault
          ? html`<slicc-vault-button
              data-action="unlock-vault"
              .vault=${vault}
              .config=${{ intent: { kind: 'unlock' }, label: 'Unlock', size: 's', variant: 'accent', theme: this.#color }}
              @vault-popup=${(event: CustomEvent<PopupDetail>) => {
                this.popup = event.detail.state === 'blocked';
                this.#host.requestUpdate();
              }}
            ></slicc-vault-button>`
          : again
      }</div>
      ${this.popup ? warningFact('The browser blocked the vault window. Allow pop-ups for this site, then try again.', 'popup') : nothing}`;
  }

  #choice(options: StepsOptions): TemplateResult {
    const folders = this.folders && available(this.folders, options.taken?.());
    return html`<p>They get a copy to work on. Your own files only change when you accept something.</p>
      ${this.error ? this.#stopped(this.error, this.#locked) : folders ? nothing : waits('Looking for folders')}
      ${
        folders?.length
          ? html`<ul aria-label="Folders">${folders.map(
              (
                path
              ) => html`<li><button type="button" class="pick" data-action="pick-folder" data-path=${path} @click=${() => this.#show(path)}>
                <swc-icon-folder size="s" aria-hidden="true"></swc-icon-folder>
                <span class="two"><span>${name(baseOf(path))}</span><span>${name(path)}</span></span>
              </button></li>`
            )}</ul>`
          : folders
            ? html`<p data-none>${this.folders?.length ? 'There are no other folders to share.' : 'There are no folders to share.'}</p>`
            : nothing
      }`;
  }

  #where(options: StepsOptions, picked: string, view: PreviewView | null): TemplateResult {
    const path = view?.refused === '' ? view.path : picked;
    return html`${
      path === picked
        ? html`<p data-folder-path>${name(picked)}</p>`
        : html`<p data-folder-path>You picked ${name(picked)}. It leads to ${name(path)}, so that folder is copied.</p>`
    }
    ${linked(options.model, path) || linked(options.model, picked) ? warningFact(shareLinkedLine, 'linked') : nothing}`;
  }

  #newer(options: StepsOptions, view: PreviewView): TemplateResult {
    return html`<section class="part" data-newer=${view.newer.length + view.moreNewer}>
      <h3>Newer in your folder</h3>
      <p>If ${name(options.guest)} changed one of these files too, it isn’t replaced. Your version is put beside it.</p>
      <ul class="secrets" aria-label="Newer in your folder">${view.newer.map(
        ({ path, status }) =>
          html`<li class="two" data-path=${path}><span>${name(baseOf(path))}</span><span><span data-status=${status ?? 'unknown'}>${status ? statusWords[status] : 'Unknown change'}</span>${folderIn(path) ? html` · ${name(folderIn(path))}` : nothing}</span></li>`
      )}</ul>
      ${view.moreNewer ? html`<p class="muted" data-more-newer=${view.moreNewer}>and ${number(view.moreNewer)} more</p>` : nothing}
    </section>`;
  }

  #copied(options: StepsOptions, view: PreviewView): TemplateResult {
    if (!view.handle)
      return html`<p data-count="0">${options.copy === undefined ? 'There is nothing to copy in this folder.' : 'Nothing in your folder is newer than the copy.'}</p>`;
    if (view.files)
      return html`<p data-count=${view.files}>${amountOf(view)} ${view.files === 1 ? 'is' : 'are'} copied.</p>`;
    return options.copy !== undefined
      ? html`<p data-count="0">No files are copied. Some are only deleted from the copy.</p>`
      : html`<p data-count="0">There are only files here that may hold secrets. Turn one on to copy it.</p>`;
  }

  #secret(secret: LeftView, copies: boolean): TemplateResult {
    const { path, handle } = secret;
    const on = handle !== null && this.on.has(handle);
    return html`<li class="group" data-secret=${path} data-on=${on ? 'true' : 'false'}>
      <span class="two"><span>${name(path)}</span><span data-found=${secret.found ?? 'unknown'}>${foundLine(secret)}${handle === null ? ' It’s never copied.' : nothing}</span></span>
      ${handle !== null && copies ? html`<sp-switch size="s" data-action="copy-secret" .checked=${live(on)} ?disabled=${this.sending} @change=${(event: Event) => this.turn(secret, event)}>Copy it anyway<span class="sr">: ${name(path)}</span></sp-switch>` : nothing}
    </li>`;
  }

  #group({ why, title, files }: LeftGroup, copies: boolean): TemplateResult {
    if (why === 'secret')
      return html`<section class="part" data-why="secret">
        <h4>${title} (${number(files.length)})</h4>
        <ul class="secrets" aria-label=${title}>${files.map((file) => this.#secret(file, copies))}</ul>
      </section>`;
    return html`<details data-why=${why}>
      <summary>${chevron}${title} (${number(files.length)})</summary>
      <ul class="paths" aria-label=${title}>${files.map(({ path }) => html`<li data-path=${path}>${path ? name(path) : 'The folder itself'}</li>`)}</ul>
    </details>`;
  }

  #out(view: PreviewView): TemplateResult | typeof nothing {
    const groups = leftGroups(view);
    if (!groups.length && !view.more && !view.ignored) return nothing;
    return html`<section class="part" data-left=${view.left.length + view.more}>
      <h3>What stays out</h3>
      ${groups.map((group) => this.#group(group, view.handle !== null))}
      ${view.more ? html`<p class="muted" data-more=${view.more}>${number(view.more)} more ${view.more === 1 ? 'file stays' : 'files stay'} out.</p>` : nothing}
      ${view.ignored ? html`<p class="muted" data-ignored=${view.ignored}>${ignoredLine(view.ignored)}</p>` : nothing}
    </section>`;
  }

  #last({ copy, guest }: StepsOptions): TemplateResult {
    return html`<div slot="button" class="last">
      ${warningFact(uncheckedLine, 'unchecked')}
      ${copy === undefined ? nothing : warningFact(stopsLine(guest), 'stops')}
      <p class="on" role="status" data-secrets-on=${this.on.size}>${this.on.size ? secretsLine(this.on.size) : nothing}</p>
    </div>`;
  }

  #shown(options: StepsOptions, view: PreviewView): TemplateResult {
    if (view.refused) return this.#stopped(view.refused, view.locked && this.#locked);
    const newer = view.newer.length + view.moreNewer;
    return html`${view.handle && newer ? this.#newer(options, view) : nothing}
      ${this.#copied(options, view)}
      ${this.#out(view)}`;
  }

  #look(options: StepsOptions, picked: string): TemplateResult {
    const { view } = this;
    return html`${this.refused ? problemFact(html`${said(this.refused)}${this.#turnedOff ? ' The secrets you turned on are off again.' : nothing}`, 'send') : nothing}
      ${this.#where(options, picked, view)}
      ${this.error ? this.#stopped(this.error, this.#locked) : view ? this.#shown(options, view) : waits('Checking what’s in the folder. This can take a while.')}`;
  }

  render(): TemplateResult {
    const options = this.#options as StepsOptions;
    const { picked, view } = this;
    const title =
      picked === null
        ? shownName(options.title)
        : html`${options.copy === undefined ? 'Share a copy of ' : 'Update the copy of '}${name(baseOf(picked))}`;
    const sends = picked !== null && !this.error && (!view || !!view.handle);
    const leaves = !options.nested && (picked === null || options.start !== undefined);
    return html`<h2 id="title" slot="heading" tabindex="-1">${title}</h2>
      <div class="share" data-step=${picked === null ? 'choose' : 'preview'}>${picked === null ? this.#choice(options) : this.#look(options, picked)}</div>
      ${view?.handle ? this.#last(options) : nothing}
      <swc-button slot="button" variant="secondary" fill-style="outline" data-action="share-back" ?disabled=${this.sending} @click=${() => this.back()}>${leaves ? 'Cancel' : 'Back'}</swc-button>
      ${
        sends
          ? html`<swc-button slot="button" variant="accent" data-action="share-send" ?pending=${this.sending} ?disabled=${!this.sending && !this.#ready(view)} @pointerdown=${this.#arming.press} @click=${(
              event: MouseEvent
            ) => {
              if (this.#arming.counts(event)) void this.send();
            }}>${options.action}</swc-button>`
          : nothing
      }`;
  }
}

export type ShareOptions = Omit<StepsOptions, 'closed'>;

export class SliccGuestShare extends LitElement {
  static properties = { options: { attribute: false } };
  declare options: ShareOptions | null;
  readonly steps: ShareSteps = new ShareSteps(this);
  trigger: HTMLElement | null = null;
  readonly #result = Promise.withResolvers<boolean>();
  #sent = false;

  constructor() {
    super();
    this.options = null;
  }

  static styles = [dialogStyles, ...shareStyles];

  get result(): Promise<boolean> {
    return this.#result.promise;
  }

  get #dialog(): HTMLDialogElement {
    return this.renderRoot.querySelector('dialog') as HTMLDialogElement;
  }

  protected firstUpdated(): void {
    this.#dialog.showModal();
    this.steps.start({
      ...(this.options as ShareOptions),
      closed: (sent) => {
        this.#sent = sent;
        this.#dialog.close();
      },
    });
  }

  disconnectedCallback(): void {
    super.disconnectedCallback();
    this.#result.resolve(this.#sent);
  }

  #cancel(event: Event): void {
    if (this.steps.sending) event.preventDefault();
  }

  #closed(): void {
    this.remove();
    if (this.trigger?.isConnected) this.trigger.focus();
  }

  render(): TemplateResult {
    return html`<dialog aria-labelledby="title" data-guest-share @cancel=${this.#cancel} @close=${this.#closed}>
      <sp-alert-dialog variant="confirmation">${this.steps.open ? this.steps.render() : nothing}</sp-alert-dialog>
    </dialog>`;
  }
}

function show(options: ShareOptions, trigger: HTMLElement | null): Promise<boolean> {
  const element = document.createElement('slicc-guest-share') as SliccGuestShare;
  element.options = options;
  element.trigger = trigger;
  themeOf(trigger).append(element);
  return element.result;
}

export function shareFolder(
  model: SliccModel,
  seat: { id: string; label: string; agentId: string },
  trigger: HTMLElement | null = focused()
): Promise<boolean> {
  return show(
    {
      model,
      agentId: seat.agentId,
      guest: seat.label,
      title: `Share a folder with ${seat.label}`,
      action: 'Share copy',
      taken: () => copiesOf(model, seat.id).map((folder) => folder.path as string),
      send: ({ pick }) => adds(model, seat.id, pick),
    },
    trigger
  );
}

export async function adds(model: SliccModel, seat: string, pick: Chosen['pick']): Promise<void> {
  const port = sharePort(model);
  if (!port) throw new Error('Folders can’t be shared from this page right now.');
  await port.add(seat, pick);
}

export function updateCopy(
  model: SliccModel,
  folder: FolderView,
  trigger: HTMLElement | null = focused()
): Promise<boolean> {
  return show(
    {
      model,
      agentId: folder.agentId,
      guest: folder.guest,
      title: '',
      action: 'Update copy',
      start: folder.path as string,
      copy: folder.id,
      send: async ({ pick }) => {
        const port = sharePort(model);
        if (!port) throw new Error('Copies can’t be updated from this page right now.');
        await port.update(folder.id, pick);
      },
    },
    trigger
  );
}
