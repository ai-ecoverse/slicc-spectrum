import '@adobe/spectrum-wc/components/button/swc-button.js';
import '@adobe/spectrum-wc/components/progress-circle/swc-progress-circle.js';
import '@adobe/spectrum-wc-icons/swc-icon-alert-diamond.js';
import '@adobe/spectrum-wc-icons/swc-icon-alert-triangle.js';
import '@adobe/spectrum-wc-icons/swc-icon-info-circle.js';
import { css, html, nothing, type PropertyValues, type TemplateResult } from 'lit';
import { keyed } from 'lit/directives/keyed.js';
import type { DiffDrawn } from '../components/code-view.ts';
import type { SliccModel, VaultPort } from '../model/types.ts';
import { shared, ThemedElement } from './base.ts';
import { Arming, Ends, end, layout, Watched } from './command.ts';
import { controlStyles, displayCommand } from './command-display.ts';
import { type ConfirmOptions, confirm } from './confirm.ts';
import { errorCss, errorLine, failure, panelCss, request } from './files.ts';
import { onWatch, watchOnly } from './follow.ts';
import { type Told, toldKey } from './guest-files.ts';
import {
  answerable,
  baseOf,
  blockedLine,
  deletion,
  type FileView,
  type FolderView,
  failures,
  foldersOf,
  type LookView,
  linked,
  linkedLine,
  listable,
  lookView,
  movedLine,
  name,
  placed,
  sizeOf,
  statusWords,
} from './guest-files-view.ts';
import { type Compared, compared, isolated, said, shownLabel } from './hidden-text.ts';
import type { PopupDetail } from './vault.ts';
import { ViewState } from './view-state.ts';

interface Shown {
  look: LookView;
  text: Compared;
  into: string | null;
  handle: string | null;
  mark: number;
}

interface Where {
  folder: FolderView;
  file: FileView;
}

interface Done {
  kind: 'accepted' | 'deleted' | 'discarded';
  versions: readonly (string | null)[];
  into: string | null;
  at: string;
}

const answers = (done: Done, { folder, file }: Where): boolean =>
  done.into === folder.into && done.versions.includes(file.version);

type Unshown = LookView['problem'] | 'too-long' | null;

type Effect = 'added' | 'replaced' | 'deleted';

const effects: Record<Effect, string> = {
  added: 'Accepting this makes a new file: ',
  replaced: 'Accepting this replaces your file: ',
  deleted: 'Accepting this deletes your file: ',
};

export function effectOf(file: FileView, look: LookView): Effect {
  if (file.status === 'deleted' || (look.after === null && look.before !== null)) return 'deleted';
  return file.status === 'modified' || look.before !== null ? 'replaced' : 'added';
}

const updatingLine =
  'The copy is being updated. Until it’s done you can read this file, but not accept or discard it.';

export function problemLine(problem: Exclude<Unshown, null>, size: string): string {
  const amount = size ? ` (${size})` : '';
  if (problem === 'too-large') return `This file is too large to show here${amount}.`;
  if (problem === 'too-long') return `This file has too many lines to show here${amount}.`;
  if (problem === 'not-text') return `This file isn’t text, so it can’t be shown here${amount}.`;
  if (problem === 'locked')
    return 'The vault is locked, so this file can’t be shown yet. Unlock the vault to see it.';
  return `This file can’t be shown here${amount}.`;
}

export function executableLine(
  executable: NonNullable<LookView['executable']>,
  effect: Effect
): string {
  if (effect === 'deleted') return '';
  if (!executable.after) return executable.before ? 'It stops being executable.' : '';
  if (executable.before) return '';
  return effect === 'added'
    ? 'It’s executable, so it can be run as a program.'
    : 'It becomes executable, so it can be run as a program.';
}

export class SliccGuestFile extends ThemedElement {
  static properties = {
    ...ThemedElement.properties,
    folder: {},
    path: {},
    shown: { state: true },
    refused: { state: true },
    failed: { state: true },
    drawn: { state: true },
    changed: { state: true },
    done: { state: true },
    busy: { state: true },
    popup: { state: true },
  };
  declare folder: string;
  declare path: string;
  declare shown: Shown | null;
  declare refused: string;
  declare failed: string;
  declare drawn: DiffDrawn;
  declare changed: boolean;
  declare done: Done | null;
  declare busy: '' | 'accept' | 'discard';
  declare popup: boolean;
  arming = 500;
  #arming = new Arming(() => this.arming);
  #ends = new Ends(
    () => this.renderRoot,
    () => this.requestUpdate()
  );
  #moved = (): void => this.#settle();
  #moves = new Watched(new ResizeObserver(this.#moved));
  #told = new ViewState<Told>(this, toldKey, () => 'no');
  #asked = '';
  #request = 0;
  #last: Shown | null = null;
  #mark = 0;
  #locked = false;
  #again = false;

  constructor() {
    super();
    this.folder = '';
    this.path = '';
    this.#reset();
  }

  static styles = [
    shared,
    panelCss,
    controlStyles,
    errorCss,
    css`
      .control {
        font-size: inherit;
      }
      .bar {
        flex-wrap: wrap;
        padding-block: var(--swc-spacing-75);
        overflow-wrap: anywhere;
        white-space: normal;
      }
      .bar .path {
        min-width: 0;
        overflow: visible;
      }
      .status {
        min-width: 0;
        font-family: inherit;
      }
      .scroll {
        display: flex;
        flex-direction: column;
        flex: 1;
        min-height: 0;
        overflow: auto;
        overscroll-behavior: contain;
        overflow-wrap: anywhere;
      }
      .scroll:focus-visible {
        outline: var(--swc-focus-indicator-thickness) solid var(--swc-focus-indicator-color);
        outline-offset: calc(-1 * var(--swc-focus-indicator-thickness));
      }
      .scroll > * {
        flex: none;
      }
      .facts {
        display: flex;
        flex-direction: column;
        align-items: flex-start;
        gap: var(--swc-spacing-100);
        padding: var(--swc-spacing-200);
      }
      p {
        margin: 0;
      }
      .note-line {
        display: flex;
        align-items: flex-start;
        gap: var(--swc-spacing-75);
      }
      .note-line > :first-child {
        flex: none;
      }
      .at {
        font-family: var(--swc-code-font-family-stack);
      }
      slicc-diff-view {
        block-size: auto;
        overflow: visible;
      }
      .end {
        display: block;
        inline-size: var(--swc-border-width-100);
        block-size: var(--swc-border-width-100);
      }
      .wait {
        display: flex;
        align-items: center;
        gap: var(--swc-spacing-100);
        padding: var(--swc-spacing-200);
      }
      .foot {
        display: flex;
        flex: none;
        flex-wrap: wrap;
        align-items: center;
        justify-content: flex-end;
        gap: var(--swc-spacing-100);
        padding: var(--swc-spacing-100) var(--swc-spacing-200);
        background: var(--swc-background-layer-1-color);
      }
      .foot .hint {
        flex: 1 1 calc(var(--swc-spacing-1000) * 2);
        color: var(--swc-neutral-subdued-content-color-default);
        overflow-wrap: anywhere;
      }
      .foot:empty {
        display: none;
      }
    `,
  ];

  #reset(): void {
    this.shown = null;
    this.refused = '';
    this.failed = '';
    this.drawn = 'pending';
    this.changed = false;
    this.done = null;
    this.busy = '';
    this.popup = false;
    this.#asked = '';
    this.#again = false;
    this.#last = null;
    this.#request += 1;
  }

  protected subscribe(model: SliccModel): Array<() => void> {
    const update = () => this.requestUpdate();
    this.#locked = model.vault?.status()?.locked ?? false;
    return [
      ...super.subscribe(model),
      ...(model.guestFolders ? [model.guestFolders.on('folders', update)] : []),
      model.files.on('mounts', update),
      ...(model.vault ? [model.vault.on('status', () => this.#vault(model.vault))] : []),
      ...onWatch(model, update),
    ];
  }

  connectedCallback(): void {
    super.connectedCallback();
    globalThis.addEventListener('resize', this.#moved);
  }

  disconnectedCallback(): void {
    super.disconnectedCallback();
    this.#ends.disconnect();
    this.#moves.disconnect();
    globalThis.removeEventListener('resize', this.#moved);
  }

  #vault(vault: VaultPort | undefined): void {
    const locked = vault?.status()?.locked ?? false;
    const opened = this.#locked && !locked;
    this.#locked = locked;
    if (opened && this.shown?.look.problem === 'locked') void this.load();
    else this.requestUpdate();
  }

  focus(): void {
    this.focusOn('.scroll');
  }

  #where(): Where | null {
    const folder = foldersOf(this.model).find(({ id }) => id === this.folder);
    const file = folder?.files.find(({ path }) => path === this.path);
    return folder && file && listable(folder) ? { folder, file } : null;
  }

  #going(): string {
    const state = foldersOf(this.model).find(({ id }) => id === this.folder)?.state;
    if (state === 'copying')
      return 'The folder is being copied. If this file is still waiting afterwards, it shows here again.';
    return state === 'updating'
      ? 'The copy is being updated. If this file is still waiting afterwards, it shows here again.'
      : '';
  }

  protected willUpdate(changed: PropertyValues): void {
    super.willUpdate(changed);
    if (changed.has('model') || changed.has('folder') || changed.has('path')) this.#reset();
    this.#check();
  }

  #check(): void {
    const at = this.#where();
    if (!at) {
      if (this.#asked) this.#request += 1;
      this.#asked = '';
      this.shown = null;
      return;
    }
    const { folder, file } = at;
    if (this.done && answers(this.done, at)) return;
    const { shown } = this;
    const { version, handle, blocked, status, look } = file;
    const updating = folder.state === 'updating';
    if (updating && shown) {
      this.#asked = '';
      this.#again = true;
      return;
    }
    const asked = JSON.stringify([version, folder.into, handle, blocked, status, look, updating]);
    if (asked === this.#asked) return;
    const again = this.#again;
    this.#asked = asked;
    this.#again = false;
    this.done = null;
    if (
      !again &&
      shown &&
      shown.look.version === version &&
      shown.into === folder.into &&
      shown.handle === handle
    )
      return;
    void this.load();
  }

  async load(): Promise<void> {
    const at = this.#where();
    const port = this.model?.guestFolders;
    const asked = ++this.#request;
    this.shown = null;
    this.failed = '';
    this.drawn = 'pending';
    if (!at || !port) return;
    const { into } = at.folder;
    const { handle } = at.file;
    try {
      const look = lookView(await port.look(this.folder, this.path));
      if (asked !== this.#request) return;
      const last = this.#last;
      const same =
        !!last && last.into === into && JSON.stringify(last.look) === JSON.stringify(look);
      if (last && last.look.version !== look.version) this.changed = true;
      if (!same) this.#mark += 1;
      this.shown = {
        look,
        text: compared(look.before, look.after),
        into,
        handle,
        mark: this.#mark,
      };
      this.#last = this.shown;
      this.#arming.arm();
    } catch (error) {
      if (asked === this.#request) this.failed = failure(error);
    }
  }

  protected updated(changed: PropertyValues): void {
    super.updated(changed);
    this.#ends.observe();
    this.#moves.sync(this.renderRoot.querySelectorAll('.scroll, .foot, .foot swc-button'));
    this.#settle();
  }

  #settle(): void {
    const buttons = [...this.renderRoot.querySelectorAll<HTMLElement>('.foot swc-button')];
    this.#arming.watch(layout(buttons, [this.shown?.mark ?? null]));
  }

  #unshown(shown: Shown): Unshown {
    if (shown.look.problem) return shown.look.problem;
    if (this.drawn === 'too-long') return 'too-long';
    return this.drawn === 'failed' ? 'unknown' : null;
  }

  #refusal(folder: FolderView, file: FileView, shown: Shown): string {
    if (!answerable(folder)) return updatingLine;
    if (file.blocked) return blockedLine(file.blocked);
    if (folder.into === null) return 'Choose a folder for accepted files first.';
    const unshown = this.#unshown(shown);
    if (unshown === 'locked') return 'Unlock the vault to accept this file.';
    if (unshown && file.look === 'steers')
      return 'Files that guide the agent can only be accepted once they’ve been shown in full.';
    return shown.look.handle ? '' : 'This file can’t be accepted as it is.';
  }

  #read(file: FileView, shown: Shown): boolean {
    const listed =
      file.look === null && file.handle !== null && file.version === shown.look.version;
    return listed || this.#ends.has(String(shown.mark));
  }

  #question(folder: FolderView, file: FileView, shown: Shown): ConfirmOptions | null {
    const at = placed(folder, file.path);
    const effect = effectOf(file, shown.look);
    const unshown = this.#unshown(shown);
    if (!unshown) return effect === 'deleted' ? deletion(folder, file) : null;
    const seen = 'It couldn’t be shown here, so you haven’t seen what’s in it.';
    if (effect === 'deleted') {
      const asked = deletion(folder, file);
      return { ...asked, body: `${seen} ${asked.body}` };
    }
    return {
      title: `Accept ${isolated(baseOf(file.path))} without seeing it?`,
      body: `${seen} ${effects[effect]}${isolated(at)}`,
      action: 'Accept',
      variant: 'confirmation',
    };
  }

  async accept(): Promise<void> {
    const at = this.#where();
    const { shown } = this;
    const port = this.model?.guestFolders;
    if (!at || !shown || !port?.accept || this.busy || watchOnly(this.model)) return;
    const { folder, file } = at;
    if (this.#refusal(folder, file, shown) || !this.#read(file, shown)) return;
    if (!this.#arming.settled()) return;
    const question = this.#question(folder, file, shown);
    if (question && !(await confirm(question))) return;
    const now = this.#where();
    if (this.shown !== shown || this.busy || watchOnly(this.model)) return;
    if (!now || !answerable(now.folder)) return;
    const { handle } = shown.look;
    const items = [{ path: this.path, handle: handle as string }];
    await this.#answer('accept', () => port.accept?.(this.folder, items), {
      kind: effectOf(file, shown.look) === 'deleted' ? 'deleted' : 'accepted',
      versions: [shown.look.version, file.version],
      into: folder.into,
      at: placed(folder, file.path),
    });
  }

  async discard(): Promise<void> {
    const at = this.#where();
    const port = this.model?.guestFolders;
    const version = this.shown?.look.version || at?.file.version;
    if (!at || !version || !port?.discard || this.busy || watchOnly(this.model)) return;
    if (!answerable(at.folder)) return;
    const items = [{ path: this.path, version }];
    await this.#answer('discard', () => port.discard?.(this.folder, items), {
      kind: 'discarded',
      versions: [version, at.file.version],
      into: at.folder.into,
      at: '',
    });
  }

  async #answer(
    kind: 'accept' | 'discard',
    send: () => Promise<Parameters<typeof failures>[0]> | undefined,
    done: Done
  ): Promise<void> {
    const { model, folder, path } = this;
    const here = () => this.model === model && this.folder === folder && this.path === path;
    this.busy = kind;
    this.refused = '';
    this.changed = false;
    try {
      const [failed] = failures((await send()) ?? { failed: [] });
      if (!here()) return;
      const now = this.#where();
      if (failed) {
        this.refused = failed.why;
        void this.load();
      } else {
        if (kind === 'discard') this.#told.value = 'said';
        if (now && !answers(done, now)) return;
        this.done = done;
        this.shown = null;
        if ((this.renderRoot as ShadowRoot).activeElement)
          void this.updateComplete.then(() => this.focusOn('.scroll'));
      }
    } catch (error) {
      if (here()) this.refused = failure(error);
    } finally {
      if (here()) this.busy = '';
    }
  }

  #click(event: MouseEvent, run: () => Promise<void>): void {
    if (this.#arming.counts(event)) void run();
  }

  #line(icon: TemplateResult, content: unknown, key: string): TemplateResult {
    return html`<p class="note-line" data-fact=${key}>${icon}<span>${content}</span></p>`;
  }

  #info(content: unknown, key: string): TemplateResult {
    return this.#line(
      html`<swc-icon-info-circle size="s" aria-hidden="true"></swc-icon-info-circle>`,
      content,
      key
    );
  }

  #warn(content: unknown, key: string): TemplateResult {
    return this.#line(
      html`<swc-icon-alert-triangle size="s" aria-hidden="true"></swc-icon-alert-triangle>`,
      content,
      key
    );
  }

  #facts(folder: FolderView, file: FileView, shown: Shown): TemplateResult {
    const { look, text } = shown;
    const effect = effectOf(file, look);
    const executable = look.executable ? executableLine(look.executable, effect) : '';
    return html`<div class="facts">
      ${this.changed ? this.#warn('The guest changed this file while it was open. This is the new version.', 'changed') : nothing}
      ${
        folder.into === null
          ? html`<p data-fact="place">Choose a folder for accepted files first. Until then you can read this file, but not accept it.</p>
            <swc-button size="s" variant="secondary" fill-style="outline" data-action="choose-place" @click=${this.#choose}>Choose a folder</swc-button>`
          : html`<p data-fact="place" data-effect=${effect}>${effects[effect]}<span class="at">${name(placed(folder, file.path))}</span></p>`
      }
      ${folder.into !== null && linked(this.model, placed(folder, file.path)) ? this.#warn(linkedLine, 'linked') : nothing}
      ${file.movedTo === null ? nothing : this.#info(movedLine(file), 'moved')}
      ${executable ? this.#warn(executable, 'executable') : nothing}
      ${look.redacted ? this.#info('Secrets are replaced in this view. If a secret changed, that doesn’t show as a change.', 'redacted') : nothing}
      ${text.hidden ? this.#info('This file has hidden characters or unusual spaces. They’re marked in the text.', 'hidden') : nothing}
      ${text.endings && text.same !== 'endings' ? this.#info('Some line endings change too. The comparison doesn’t show that.', 'endings') : nothing}
    </div>`;
  }

  #choose = (): void => {
    this.dispatchEvent(
      new CustomEvent('show-surface', {
        detail: { id: 'guest-files' },
        bubbles: true,
        composed: true,
      })
    );
  };

  #problem(problem: Exclude<Unshown, null>, file: FileView): TemplateResult {
    const vault = this.model?.vault;
    const unlock = problem === 'locked' && vault && this.#locked;
    return html`<div class="facts" data-problem=${problem}>
      ${this.#warn(problemLine(problem, sizeOf(file)), 'problem')}
      ${
        unlock
          ? html`<slicc-vault-button
              data-action="unlock-vault"
              .vault=${vault}
              .config=${{ intent: { kind: 'unlock' }, label: 'Unlock', size: 's', variant: 'accent', theme: this.color }}
              @vault-popup=${(event: CustomEvent<PopupDetail>) => {
                this.popup = event.detail.state === 'blocked';
              }}
            ></slicc-vault-button>`
          : problem === 'locked'
            ? this.#retry()
            : nothing
      }
      ${unlock && this.popup ? this.#warn('The browser blocked the vault window. Allow pop-ups for this site, then try again.', 'popup') : nothing}
    </div>`;
  }

  #retry(): TemplateResult {
    return html`<swc-button size="s" variant="secondary" fill-style="outline" data-action="look-again" @click=${() => this.load()}>Try again</swc-button>`;
  }

  #waits(text: string): TemplateResult {
    return html`<div class="wait" role="status" data-wait><swc-progress-circle size="s" indeterminate label=${text} aria-hidden="true"></swc-progress-circle><span>${text}</span></div>`;
  }

  #comparison(shown: Shown): TemplateResult {
    const { text, look } = shown;
    const secrets = look.redacted ? 'Apart from secrets, the' : 'The';
    const say = (line: string, key: string) =>
      html`<div class="facts"><p data-same=${key}>${line}</p></div>`;
    if (text.same === 'same') return say(`${secrets} text hasn’t changed.`, 'same');
    if (text.same === 'endings') return say('Only the line endings change.', 'endings');
    if (!text.before && !text.after)
      return say(text.after === null ? 'Your file is empty.' : 'The file is empty.', 'empty');
    return html`${text.same === 'alike' ? say('The two versions differ only in characters that look the same.', 'alike') : nothing}
      ${this.drawn === 'pending' ? this.#waits('Comparing') : nothing}
      <slicc-diff-view
        whole
        path=${shownLabel(baseOf(this.path))}
        color=${this.color}
        .oldText=${text.before}
        .newText=${text.after}
        .marks=${text.marks}
        @diff-drawn=${(event: CustomEvent<DiffDrawn>) => {
          this.drawn = event.detail;
        }}
      ></slicc-diff-view>`;
  }

  #body(folder: FolderView, file: FileView, shown: Shown): TemplateResult {
    const unshown = this.#unshown(shown);
    const { text } = shown;
    const drawing =
      !unshown && text.same !== 'same' && text.same !== 'endings' && !!(text.before || text.after);
    const whole = !drawing || this.drawn === 'drawn';
    return html`${this.#facts(folder, file, shown)}
      ${shown.look.problem ? nothing : this.#comparison(shown)}
      ${unshown ? this.#problem(unshown, file) : nothing}
      ${whole ? keyed(shown.mark, end(String(shown.mark))) : nothing}`;
  }

  #result(done: Done): TemplateResult {
    if (done.kind === 'discarded')
      return html`<div class="facts" role="status" data-done="discarded"><p>You discarded this version. The file comes back when the guest changes it.</p></div>`;
    if (done.kind === 'deleted')
      return html`<div class="facts" role="status" data-done="deleted"><p>Accepted. This file is deleted: <span class="at">${name(done.at)}</span></p></div>`;
    return html`<div class="facts" role="status" data-done="accepted">
      <p>Accepted. The file is now here: <span class="at">${name(done.at)}</span></p>
      <swc-button size="s" variant="secondary" fill-style="outline" data-action="open-accepted" @click=${() => request(this, 'open-file', done.at)}>Open the file</swc-button>
    </div>`;
  }

  #content(at: Where | null): TemplateResult {
    if (this.done) return this.#result(this.done);
    const going = at ? '' : this.#going();
    if (going) return html`<div class="facts" role="status" data-going><p>${going}</p></div>`;
    if (!at)
      return html`<div class="facts" role="status" data-gone><p>This file isn’t waiting any more. The guest removed it, or it was answered somewhere else.</p></div>`;
    if (this.failed)
      return html`<div class="facts" data-failed>${this.#warn(said(this.failed), 'failed')}${this.#retry()}</div>`;
    return this.shown
      ? this.#body(at.folder, at.file, this.shown)
      : this.#waits('Opening the file');
  }

  #foot(folder: FolderView, file: FileView): TemplateResult {
    const port = this.model?.guestFolders;
    const { shown, busy } = this;
    if (watchOnly(this.model)) return html`<span class="hint" data-watch-note>Watch only</span>`;
    const refusal = shown
      ? this.#refusal(folder, file, shown)
      : !answerable(folder)
        ? updatingLine
        : file.blocked
          ? blockedLine(file.blocked)
          : '';
    const accepts = !!port?.accept && !!shown && !refusal;
    const read = !!shown && this.#read(file, shown);
    const hint = accepts && !read && this.#ends.hidden(String(shown.mark));
    return html`${refusal ? html`<span class="hint" data-refusal>${refusal}</span>` : hint ? html`<span class="hint" data-allow-hint>Scroll to the end to accept it.</span>` : nothing}
      ${port?.discard && file.version && answerable(folder) ? html`<swc-button size="s" variant="secondary" fill-style="outline" data-action="discard" ?pending=${busy === 'discard'} ?disabled=${busy === 'accept'} @click=${(event: MouseEvent) => this.#click(event, () => this.discard())}>Discard</swc-button>` : nothing}
      ${accepts ? html`<swc-button size="s" variant="accent" data-action="accept" ?pending=${busy === 'accept'} ?disabled=${busy === 'discard' || !read} @click=${(event: MouseEvent) => this.#click(event, () => this.accept())}>Accept</swc-button>` : nothing}`;
  }

  render(): TemplateResult {
    const at = this.#where();
    const open = at && !this.done;
    const status = open ? at.file.status : null;
    return html`<div class="bar">
        ${status ? html`<span class="status" data-status=${status}>${statusWords[status]}</span>` : nothing}
        <span class="path" data-path>${name(this.path)}</span>
        ${at ? html`<span class="by" data-by>by ${name(at.folder.guest)}</span>` : nothing}
      </div>
      ${errorLine(displayCommand(this.refused))}
      <div class="scroll" tabindex="0" role="group" aria-label="What changes">${this.#content(at)}</div>
      <div class="foot" @pointerdown=${this.#arming.press}>${open ? this.#foot(at.folder, at.file) : nothing}</div>`;
  }
}
