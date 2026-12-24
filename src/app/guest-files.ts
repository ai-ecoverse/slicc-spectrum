import '@adobe/spectrum-wc/components/action-button/swc-action-button.js';
import '@adobe/spectrum-wc/components/button/swc-button.js';
import '@adobe/spectrum-wc/components/text-field/swc-text-field.js';
import '@adobe/spectrum-wc-icons/swc-icon-alert-diamond.js';
import '@adobe/spectrum-wc-icons/swc-icon-alert-triangle.js';
import '@adobe/spectrum-wc-icons/swc-icon-files.js';
import '@adobe/spectrum-wc-icons/swc-icon-info-circle.js';
import '@spectrum-web-components/field-label/sp-field-label.js';
import { css, html, nothing, type PropertyValues, type TemplateResult } from 'lit';
import { live } from 'lit/directives/live.js';
import { repeat } from 'lit/directives/repeat.js';
import type { SliccModel } from '../model/types.ts';
import { ModelElement, shared } from './base.ts';
import { controlStyles } from './command-display.ts';
import { type ConfirmOptions, confirm, focusField } from './confirm.ts';
import { failure, panelCss } from './files.ts';
import { onWatch, watchOnly } from './follow.ts';
import {
  answerable,
  baseOf,
  blockedLine,
  changesIn,
  dateOf,
  deleteLabel,
  deletion,
  deletions,
  type FileView,
  type FolderView,
  failures,
  files,
  folderIn,
  foldersOf,
  linked,
  linkedLine,
  listable,
  movedLine,
  name,
  number,
  placed,
  type Section,
  sectionOf,
  sizeOf,
  statusWords,
  waitingFiles,
} from './guest-files-view.ts';
import { updateCopy } from './guest-share.ts';
import { copyPort, sharePort, takeBackQuestion } from './guest-share-view.ts';
import { isolated, said, shownLabel } from './hidden-text.ts';
import { list } from './vault.ts';
import { ViewScroll, ViewState } from './view-state.ts';

export const sectionTitles: Record<Section, string> = {
  steers: 'Files that guide the agent',
  runs: 'Files that run, or change what runs',
  rest: 'Other files',
  deleted: 'Deleted files',
};

export const hiddenLine = 'Hidden files at the top of their folder aren’t listed.';

export const partlyLinkedLine =
  'Some of these files go to a folder that is linked from outside SLICC. Accepting changes the real files there.';

export const partlyLinkedDeletions =
  'Some of these files are in a folder that is linked from outside SLICC. Accepting changes the real files there.';

export const discardedLine =
  'Discarded files aren’t deleted. A file comes back here when the guest changes it.';

export type Told = 'no' | 'showing' | 'said';

export const toldKey = 'guest-files:told';

const keyOf = (folder: string, path: string): string => JSON.stringify([folder, path]);

function moreLine(amount: number, listed: number): string {
  return listed
    ? `and ${number(amount)} more. They show once you’ve answered some of these.`
    : `${files(amount)}. They show once you’ve answered some of the others.`;
}

export function acceptQuestion(
  folder: FolderView,
  picked: readonly FileView[],
  left: number,
  outside = ''
): ConfirmOptions {
  const parts = (['added', 'modified'] as const)
    .map((status) => ({
      word: statusWords[status].toLowerCase(),
      amount: picked.filter((file) => file.status === status).length,
    }))
    .filter(({ amount }) => amount > 0)
    .map(
      ({ word, amount }, index) =>
        `${index ? amount : files(amount)} ${amount === 1 ? 'is' : 'are'} ${word}`
    );
  const stay =
    left === 0
      ? ''
      : left === 1
        ? ' 1 more file has to be opened first, so it stays here.'
        : ` ${left} more files have to be opened first, so they stay here.`;
  return {
    title: `Accept ${files(picked.length)}?`,
    body: `In ${isolated(folder.into as string)}, ${list(parts)}.${outside && ` ${outside}`}${stay}`,
    action: 'Accept all',
    variant: 'confirmation',
  };
}

export class SliccGuestFiles extends ModelElement {
  static properties = {
    ...ModelElement.properties,
    busy: { state: true },
    errors: { state: true },
    groupErrors: { state: true },
    drafts: { state: true },
    placing: { state: true },
    placeErrors: { state: true },
    taking: { state: true },
  };
  declare busy: ReadonlySet<string>;
  declare errors: ReadonlyMap<string, ReadonlyMap<string, string>>;
  declare groupErrors: ReadonlyMap<string, string>;
  declare drafts: ReadonlyMap<string, string>;
  declare placing: ReadonlySet<string>;
  declare placeErrors: ReadonlyMap<string, string>;
  declare taking: ReadonlySet<string>;
  #told = new ViewState<Told>(this, toldKey, () => 'no');
  #scroll = new ViewScroll(this, 'guest-files:scroll', {
    scroller: () => this.renderRoot.querySelector<HTMLElement>('.list'),
    rows: 'li[data-path]',
  });

  constructor() {
    super();
    this.#reset();
  }

  static styles = [
    shared,
    panelCss,
    controlStyles,
    css`
      .control {
        font-size: inherit;
      }
      .list {
        display: flex;
        flex-direction: column;
        gap: var(--swc-spacing-400);
        flex: 1;
        min-height: 0;
        padding: var(--swc-spacing-200) 0 var(--swc-spacing-300);
        overflow-y: auto;
        overflow-wrap: anywhere;
      }
      h3,
      h4,
      p,
      ul {
        margin: 0;
        padding: 0;
      }
      ul {
        list-style: none;
      }
      .folder,
      .part {
        display: flex;
        flex-direction: column;
        gap: var(--swc-spacing-200);
      }
      .part {
        gap: var(--swc-spacing-50);
      }
      .who,
      .part-head,
      .line,
      .copy,
      .place,
      .told,
      .more {
        padding-inline: var(--swc-spacing-200);
      }
      .who h3 {
        font-size: var(--swc-font-size-100);
        font-weight: var(--swc-bold-font-weight);
      }
      .who [data-of],
      .line,
      .more,
      .hint,
      .where {
        color: var(--swc-neutral-subdued-content-color-default);
      }
      .who .linked {
        margin-block-start: var(--swc-spacing-75);
      }
      .copy {
        display: flex;
        flex-wrap: wrap;
        gap: var(--swc-spacing-100);
      }
      .part-head {
        display: flex;
        align-items: center;
        gap: var(--swc-spacing-100);
        min-height: var(--swc-component-height-75);
      }
      .part-head h4 {
        flex: 1;
        min-width: 0;
        font-size: var(--swc-font-size-75);
        font-weight: var(--swc-bold-font-weight);
      }
      .part-head swc-action-button {
        flex: none;
      }
      .part > .hint {
        padding-inline: var(--swc-spacing-200);
      }
      .place {
        display: flex;
        flex-direction: column;
        gap: var(--swc-spacing-75);
      }
      .place .field {
        display: flex;
        align-items: flex-start;
        gap: var(--swc-spacing-100);
      }
      .place swc-text-field {
        --swc-field-input-max-inline-size: 100%;
        flex: 1;
        min-width: 0;
        inline-size: auto;
      }
      .place .field swc-button {
        flex: none;
      }
      .place .set {
        display: flex;
        align-items: center;
        gap: var(--swc-spacing-100);
      }
      .place .set > span {
        flex: 1;
        min-width: 0;
      }
      .told,
      .linked,
      .why,
      .problem {
        display: flex;
        align-items: flex-start;
        gap: var(--swc-spacing-75);
      }
      .told swc-icon-info-circle,
      .linked swc-icon-alert-triangle,
      .why swc-icon-alert-triangle,
      .problem swc-icon-alert-diamond {
        flex: none;
      }
      .problem {
        color: var(--swc-negative-content-color-default);
      }
      .folder > .problem {
        padding-inline: var(--swc-spacing-200);
      }
      li[data-path] {
        display: grid;
        grid-template-columns: minmax(0, 1fr) auto;
        align-items: center;
        column-gap: var(--swc-spacing-100);
        padding-inline-end: var(--swc-spacing-75);
      }
      li[data-path]:hover,
      li[data-path]:focus-within {
        background: var(--swc-gray-100);
      }
      li > p {
        grid-column: 1 / -1;
        padding: 0 var(--swc-spacing-100) var(--swc-spacing-100) var(--swc-spacing-200);
      }
      .open {
        display: flex;
        flex-direction: column;
        gap: var(--swc-spacing-50);
        min-height: var(--swc-component-height-200);
        padding: var(--swc-spacing-100) 0 var(--swc-spacing-100) var(--swc-spacing-200);
        border: none;
        background: none;
        color: inherit;
        font: inherit;
        text-align: start;
        overflow-wrap: anywhere;
        cursor: pointer;
      }
      .open:focus-visible {
        outline: var(--swc-focus-indicator-thickness) solid var(--swc-focus-indicator-color);
        outline-offset: calc(-1 * var(--swc-focus-indicator-thickness));
      }
      .open .name {
        font-weight: var(--swc-bold-font-weight);
      }
      .open:hover .name {
        text-decoration: underline;
      }
      .status {
        min-width: 0;
        text-align: start;
        font-family: inherit;
      }
      .actions {
        display: flex;
      }
      @container (width < 280px) {
        li[data-path] {
          grid-template-columns: minmax(0, 1fr);
        }
        .actions {
          padding-inline-start: var(--swc-spacing-100);
          padding-block-end: var(--swc-spacing-75);
        }
      }
      :host {
        container-type: inline-size;
      }
    `,
  ];

  protected subscribe(model: SliccModel): Array<() => void> {
    const update = () => this.requestUpdate();
    return [
      ...(model.guestFolders ? [model.guestFolders.on('folders', update)] : []),
      model.files.on('mounts', update),
      ...onWatch(model, update),
    ];
  }

  protected willUpdate(changed: PropertyValues): void {
    super.willUpdate(changed);
    if (changed.get('model')) this.#reset();
  }

  #reset(): void {
    this.busy = new Set();
    this.errors = new Map();
    this.groupErrors = new Map();
    this.drafts = new Map();
    this.placing = new Set();
    this.placeErrors = new Map();
    this.taking = new Set();
  }

  focus(): void {
    this.focusOn('.open');
  }

  async #answer(
    kind: 'accept' | 'discard',
    folder: FolderView,
    picked: readonly FileView[]
  ): Promise<void> {
    const model = this.model;
    const port = model?.guestFolders;
    const { id } = folder;
    const keys = picked.map((file) => keyOf(id, file.path));
    if (!port || watchOnly(model) || keys.some((key) => this.busy.has(key))) return;
    const rows = () => [...this.renderRoot.querySelectorAll<HTMLElement>('.open')];
    const index = rows().findIndex(
      (row) => row.closest<HTMLElement>('li')?.dataset.path === picked[0].path
    );
    this.busy = new Set([...this.busy, ...keys]);
    this.errors = put(this.errors, id, null);
    this.groupErrors = put(this.groupErrors, id, null);
    let failed = new Map<string, string>();
    let refused = '';
    try {
      const outcome =
        kind === 'accept'
          ? await port.accept?.(
              id,
              picked.map(({ path, handle }) => ({ path, handle: handle as string }))
            )
          : await port.discard?.(
              id,
              picked.map(({ path, version }) => ({ path, version: version as string }))
            );
      failed = new Map(outcome ? failures(outcome).map(({ path, why }) => [path, why]) : []);
    } catch (error) {
      refused = failure(error);
    }
    if (this.model !== model) return;
    this.busy = new Set([...this.busy].filter((key) => !keys.includes(key)));
    if (failed.size) this.errors = put(this.errors, id, failed);
    if (refused) this.groupErrors = put(this.groupErrors, id, refused);
    else if (kind === 'discard' && failed.size < picked.length)
      this.#told.value = this.#told.value === 'no' ? 'showing' : 'said';
    await this.updateComplete;
    if (this.ownerDocument.activeElement !== this.ownerDocument.body) return;
    const left = rows();
    left[Math.min(index, left.length - 1)]?.focus();
  }

  async #accept(folder: FolderView, file: FileView): Promise<void> {
    if (file.status === 'deleted' && !(await confirm(deletion(folder, file)))) return;
    await this.#answer('accept', folder, [file]);
  }

  async #acceptAll(folder: FolderView): Promise<void> {
    const rest = folder.files.filter((file) => sectionOf(file) === 'rest');
    const picked = rest.filter((file) => file.handle);
    const left = rest.filter((file) => !file.handle && !file.blocked).length;
    if (await confirm(acceptQuestion(folder, picked, left, this.#outside(folder, picked))))
      await this.#answer('accept', folder, picked);
  }

  async #deleteAll(folder: FolderView, picked: readonly FileView[]): Promise<void> {
    const outside = this.#outside(folder, picked, partlyLinkedDeletions);
    if (await confirm(deletions(folder, picked, outside)))
      await this.#answer('accept', folder, picked);
  }

  #outside(
    folder: FolderView,
    picked: readonly FileView[],
    partly: string = partlyLinkedLine
  ): string {
    if (folder.into === null) return '';
    if (linked(this.model, folder.into)) return linkedLine;
    return picked.some((file) => linked(this.model, placed(folder, file.path))) ? partly : '';
  }

  #linked(folder: FolderView): TemplateResult | typeof nothing {
    const line = this.#outside(
      folder,
      folder.files.filter((file) => !file.blocked)
    );
    return line
      ? html`<p class="linked" data-linked><swc-icon-alert-triangle size="s" aria-hidden="true"></swc-icon-alert-triangle><span>${line}</span></p>`
      : nothing;
  }

  #draft(folder: FolderView, value: string | null): void {
    this.drafts = put(this.drafts, folder.id, value);
    this.placeErrors = put(this.placeErrors, folder.id, null);
  }

  async #place(folder: FolderView): Promise<void> {
    const { id } = folder;
    const model = this.model;
    const port = model?.guestFolders;
    const into = (this.drafts.get(id) ?? '').trim();
    if (!port?.place || this.placing.has(id) || watchOnly(model)) return;
    let refused = into ? '' : 'Enter a folder, starting with / or ~/.';
    if (into) {
      this.placing = new Set([...this.placing, id]);
      this.placeErrors = put(this.placeErrors, id, null);
      try {
        await port.place(id, into);
      } catch (error) {
        refused = failure(error);
      }
      if (this.model !== model) return;
      this.placing = new Set([...this.placing].filter((other) => other !== id));
    }
    if (refused) this.placeErrors = put(this.placeErrors, id, refused);
    else this.drafts = put(this.drafts, id, null);
    await this.updateComplete;
    const group = [...this.renderRoot.querySelectorAll<HTMLElement>('.folder')].find(
      (item) => item.dataset.folder === id
    );
    group
      ?.querySelector<HTMLElement>(refused ? 'swc-text-field' : '[data-action=change-place]')
      ?.focus();
  }

  #placeKey(event: KeyboardEvent, folder: FolderView): void {
    if (event.key === 'Enter') {
      event.preventDefault();
      void this.#place(folder);
    } else if (event.key === 'Escape' && folder.into !== null) {
      event.preventDefault();
      this.#draft(folder, null);
    }
  }

  async #takeBack(folder: FolderView, asks: boolean): Promise<void> {
    const { id } = folder;
    const model = this.model;
    if (asks && !(await confirm(takeBackQuestion(folder)))) return;
    const port = asks ? copyPort(model) : sharePort(model);
    if (!port || this.model !== model || this.taking.has(id)) return;
    this.taking = new Set([...this.taking, id]);
    this.groupErrors = put(this.groupErrors, id, null);
    try {
      await port.takeBack(id);
    } catch (error) {
      if (this.model === model) this.groupErrors = put(this.groupErrors, id, failure(error));
    }
    if (this.model !== model) return;
    this.taking = new Set([...this.taking].filter((other) => other !== id));
    await this.updateComplete;
    if (this.ownerDocument.activeElement === this.ownerDocument.body) this.focus();
  }

  #copy(folder: FolderView): TemplateResult | typeof nothing {
    const { id, path, state } = folder;
    if (path === null || !copyPort(this.model)) return nothing;
    const taking = this.taking.has(id);
    const at = shownLabel(baseOf(path));
    const whole = !!sharePort(this.model);
    if (state === 'copying' && !whole) return nothing;
    if (state === 'copying')
      return html`<div class="copy"><swc-button size="s" variant="secondary" fill-style="outline" data-action="cancel-copy" accessible-label=${`Cancel the copy of ${at}`} ?pending=${taking} @click=${() => this.#takeBack(folder, false)}>Cancel</swc-button></div>`;
    if (state !== 'ready' && state !== 'failed') return nothing;
    const updates = state === 'ready' && whole;
    return html`<div class="copy">
      ${updates ? html`<swc-button size="s" variant="secondary" fill-style="outline" data-action="update-copy" accessible-label=${`Update the copy of ${at}`} ?disabled=${taking} @click=${() => updateCopy(this.model as SliccModel, folder)}>Update the copy</swc-button>` : nothing}
      <swc-button size="s" variant="secondary" fill-style="outline" data-action="take-back" accessible-label=${`Take back the copy of ${at}`} ?pending=${taking} @click=${() => this.#takeBack(folder, true)}>Take back</swc-button>
    </div>`;
  }

  #placing(folder: FolderView): TemplateResult | typeof nothing {
    if (folder.path !== null || !answerable(folder)) return nothing;
    const { id, into } = folder;
    const placeable = !!this.model?.guestFolders?.place && !watchOnly(this.model);
    const draft = this.drafts.get(id);
    if (into !== null && (draft === undefined || !placeable))
      return html`<div class="place" data-place=${into}>
        <div class="set"><span>Accepted files go to ${name(into)}</span>${placeable ? html`<swc-action-button size="s" quiet data-action="change-place" accessible-label="Change where accepted files go" @click=${() => this.#draft(folder, into)}>Change</swc-action-button>` : nothing}</div>
        ${this.#linked(folder)}
      </div>`;
    const first = html`<p class="line" data-first>${placeable ? 'Choose a folder first. Until then you can open and read these files, but not accept them.' : 'These files can’t be accepted yet, because they have no folder to go to.'}</p>`;
    if (!placeable) return first;
    const pending = this.placing.has(id);
    const error = this.placeErrors.get(id);
    return html`<div class="place" data-place="">
        <sp-field-label id=${`place-${id}`} size="s" @click=${focusField}>Folder for accepted files</sp-field-label>
        <div class="field">
          <swc-text-field size="s" data-action="place-into" placeholder="~/from-guests" autocomplete="off" spellcheck="false" accessible-label="Folder for accepted files" .value=${live(draft ?? '')} field-status=${pending ? 'readonly' : error ? 'invalid' : nothing} @input=${(event: Event) => this.#draft(folder, (event.currentTarget as HTMLInputElement).value)} @keydown=${(event: KeyboardEvent) => this.#placeKey(event, folder)}>${error ? html`<span slot="error-text" data-place-error>${said(error)}</span>` : nothing}</swc-text-field>
          <swc-button size="s" variant="accent" data-action="place" ?pending=${pending} @click=${() => this.#place(folder)}>Use folder</swc-button>
          ${into === null ? nothing : html`<swc-button size="s" variant="secondary" fill-style="outline" data-action="cancel-place" ?disabled=${pending} @click=${() => this.#draft(folder, null)}>Cancel</swc-button>`}
        </div>
        ${this.#linked(folder)}
      </div>
      ${into === null ? first : nothing}`;
  }

  #open(folder: FolderView, file: FileView): void {
    this.dispatchEvent(
      new CustomEvent('open-guest-file', {
        detail: { folder: folder.id, path: file.path },
        bubbles: true,
        composed: true,
      })
    );
  }

  #row(folder: FolderView, file: FileView): TemplateResult {
    const { path, status, blocked } = file;
    const port =
      watchOnly(this.model) || !answerable(folder) ? undefined : this.model?.guestFolders;
    const error = this.errors.get(folder.id)?.get(path);
    const busy = this.busy.has(keyOf(folder.id, path));
    const label = shownLabel(baseOf(path));
    const where = folderIn(path);
    const size = sizeOf(file);
    const opens = file.look === null && !file.handle && !blocked && folder.into !== null;
    const moved = movedLine(file);
    return html`<li data-path=${path} data-blocked=${blocked ?? nothing}>
      <button type="button" class="open" data-action="open-guest-file" @click=${() => this.#open(folder, file)}>
        <span class="name">${name(baseOf(path))}</span>
        <span class="where"><span class="status" data-status=${status ?? 'unknown'}>${status ? statusWords[status] : 'Unknown change'}</span>${where ? html` · ${name(where)}` : nothing}${size ? ` · ${size}` : nothing}</span>
      </button>
      <span class="actions">
        ${port?.accept && file.handle ? html`<swc-action-button size="s" quiet data-action="accept" accessible-label=${`Accept ${label}`} ?disabled=${busy} @click=${() => this.#accept(folder, file)}>Accept</swc-action-button>` : nothing}
        ${port?.discard && file.version ? html`<swc-action-button size="s" quiet data-action="discard" accessible-label=${`Discard ${label}`} ?disabled=${busy} @click=${() => this.#answer('discard', folder, [file])}>Discard</swc-action-button>` : nothing}
      </span>
      ${moved === nothing ? nothing : html`<p class="hint" data-moved>${moved}</p>`}
      ${blocked ? html`<p class="why" data-why><swc-icon-alert-triangle size="s" aria-hidden="true"></swc-icon-alert-triangle><span>${blockedLine(blocked)}</span></p>` : nothing}
      ${opens && port?.accept ? html`<p class="hint" data-opens>Open it to accept it.</p>` : nothing}
      ${error ? html`<p class="problem" role="alert" data-error><swc-icon-alert-diamond size="s" aria-hidden="true"></swc-icon-alert-diamond><span>${said(error)}</span></p>` : nothing}
    </li>`;
  }

  #part(folder: FolderView, section: Section): TemplateResult | typeof nothing {
    const listed = folder.files.filter((file) => sectionOf(file) === section);
    const more = folder.more[section];
    if (!listed.length && !more) return nothing;
    const accepts =
      answerable(folder) &&
      !!this.model?.guestFolders?.accept &&
      !watchOnly(this.model) &&
      folder.into !== null;
    const picked = accepts ? listed.filter((file) => file.handle) : [];
    const busy = listed.some((file) => this.busy.has(keyOf(folder.id, file.path)));
    const alone = section === 'steers' || section === 'runs';
    const opened = accepts && alone && listed.some((file) => !file.blocked);
    const all =
      section === 'deleted'
        ? html`<swc-action-button size="s" quiet data-action="delete-files" ?disabled=${busy} @click=${() => this.#deleteAll(folder, picked)}>${deleteLabel(picked.length)}</swc-action-button>`
        : html`<swc-action-button size="s" quiet data-action="accept-all" ?disabled=${busy} @click=${() => this.#acceptAll(folder)}>Accept all</swc-action-button>`;
    return html`<section class="part" data-section=${section}>
      <div class="part-head"><h4>${sectionTitles[section]}</h4>${picked.length ? all : nothing}</div>
      ${opened ? html`<p class="hint" data-opens>Open a file to accept it.</p>` : nothing}
      <ul aria-label=${sectionTitles[section]}>${repeat(
        listed,
        (file) => file.path,
        (file) => this.#row(folder, file)
      )}</ul>
      ${more ? html`<p class="more" data-more=${more}>${moreLine(more, listed.length)}</p>` : nothing}
    </section>`;
  }

  #state(folder: FolderView): TemplateResult | typeof nothing {
    const { state, progress, note, until } = folder;
    const line = (content: unknown) => html`<p class="line" data-line=${state}>${content}</p>`;
    const noted = note ? html`<p class="line" data-note>${said(note)}</p>` : nothing;
    const kept = (what: string) =>
      until === null ? nothing : ` ${what} are kept until ${dateOf(until)}.`;
    if (state === 'copying')
      return html`${line(progress === null ? 'Copying the folder.' : `Copying the folder: ${progress}%.`)}${noted}`;
    if (state === 'updating')
      return html`${line(`${progress === null ? 'Updating the copy.' : `Updating the copy: ${progress}%.`} Until it’s done, files can be opened but not accepted.`)}${noted}`;
    if (state === 'failed') return line(said(note || 'These files couldn’t be read.'));
    if (state === 'unknown') return line('This folder can’t be shown here.');
    if (state === 'ready')
      return html`${folder.path !== null && !changesIn(folder) ? line('No changes are waiting.') : nothing}${noted}`;
    if (folder.takenBack)
      return line(html`You took this copy back.${kept('The changes you haven’t accepted')}`);
    return line(html`${name(folder.guest)}’s access has ended.${kept('Their files')}`);
  }

  #lost(folder: FolderView): TemplateResult[] {
    const listed = new Set(folder.files.map((file) => file.path));
    const refused = this.groupErrors.get(folder.id);
    const lines = [...(this.errors.get(folder.id) ?? [])]
      .filter(([path]) => !listed.has(path))
      .map(([path, why]) => html`${name(baseOf(path))}: ${said(why)}`);
    return [...(refused ? [html`${said(refused)}`] : []), ...lines].map(
      (content) =>
        html`<p class="problem" role="alert" data-error="group"><swc-icon-alert-diamond size="s" aria-hidden="true"></swc-icon-alert-diamond><span>${content}</span></p>`
    );
  }

  #folder(folder: FolderView): TemplateResult {
    const { id, path, odd } = folder;
    const shown = listable(folder);
    return html`<section class="folder" data-folder=${id} data-state=${folder.state}>
      <div class="who">
        <h3 data-guest>${name(folder.guest)}</h3>
        <p data-of>${path === null ? 'Their own folder' : html`Copy of ${name(path)}`}</p>
        ${shown && path !== null ? this.#linked(folder) : nothing}
      </div>
      ${this.#state(folder)}
      ${this.#copy(folder)}
      ${this.#placing(folder)}
      ${this.#lost(folder)}
      ${shown ? (['steers', 'runs', 'rest', 'deleted'] as const).map((section) => this.#part(folder, section)) : nothing}
      ${shown && path === null ? html`<p class="line" data-hidden-files>${hiddenLine}</p>` : nothing}
      ${shown && odd ? html`<p class="line" data-odd=${odd}>${files(odd)} can’t be shown here.</p>` : nothing}
    </section>`;
  }

  render(): TemplateResult {
    const waiting = waitingFiles(this.model);
    const folders = foldersOf(this.model).filter(
      (folder) =>
        !answerable(folder) ||
        (folder.state === 'ready' && folder.path !== null) ||
        changesIn(folder) > 0 ||
        this.errors.has(folder.id) ||
        this.groupErrors.has(folder.id)
    );
    return html`<div class="bar">
        <span class="summary">${files(waiting)} waiting</span>
        <span class="spacer"></span>
        ${watchOnly(this.model) ? html`<span data-watch-note>Watch only</span>` : nothing}
      </div>
      <div class="list">
        ${this.#told.value === 'showing' ? html`<p class="told" role="status" data-told><swc-icon-info-circle size="s" aria-hidden="true"></swc-icon-info-circle><span>${discardedLine}</span></p>` : nothing}
        ${repeat(
          folders,
          (folder) => folder.id,
          (folder) => this.#folder(folder)
        )}
        ${folders.length ? nothing : html`<p class="line" data-empty>No files are waiting. When a guest makes files, they show up here for you to accept or discard.</p>`}
      </div>`;
  }
}

function put<T>(map: ReadonlyMap<string, T>, key: string, value: T | null): Map<string, T> {
  const next = new Map(map);
  if (value === null) next.delete(key);
  else next.set(key, value);
  return next;
}
