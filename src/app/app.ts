import { css, html, type LitElement, nothing, type PropertyValues, type TemplateResult } from 'lit';
import { ifDefined } from 'lit/directives/if-defined.js';
import { keyed } from 'lit/directives/keyed.js';
import { html as staticHtml, unsafeStatic } from 'lit/static-html.js';
import type {
  IDockviewPanel,
  PanelParams,
  SerializedDockview,
  SliccDock,
} from '../components/dock.ts';
import type { Agent, AgentPort, SliccModel, Sprinkle, UpdatesPort } from '../model/types.ts';
import { creatable, createCone } from './agents.ts';
import { changesOf, type DocumentHold, holdDocument, shared, ThemedElement } from './base.ts';
import { flushStarting } from './composer.ts';
import { DipAway } from './dip-places.ts';
import type { SliccDipToolbar } from './dip-toolbar.ts';
import { Dips, dipType } from './dips.ts';
import { followPage, terminalsAllowed, watchOnly } from './follow.ts';
import { defaultFontBase, defaultVariableFont, installFonts } from './fonts.ts';
import { deleteCone } from './freezer.ts';
import { waitingFiles } from './guest-files-view.ts';
import { agentLabel } from './hidden-text.ts';
import { keep } from './keep.ts';
import { settleModels } from './models.ts';
import { agentTitle, untitled, watchTitles } from './names.ts';
import { networkHealth, networkIcon, networkLabel, networkStatus, remoteLight } from './network.ts';
import { Panels } from './panel-command.ts';
import {
  carried,
  chatAgent,
  chatId,
  chats,
  create,
  type DocumentKind,
  defaultLayout,
  documents,
  dropPlacement,
  guestFileComponent,
  openChat,
  openDocument,
  openGuestFile,
  openSprinkle,
  openSurface,
  openTerminal,
  type Placement,
  reshow,
  type ScreenClass,
  type Seen,
  type Surface,
  screenClass,
  seen,
  shown,
  sprinkleSurface,
  surface,
  surfaces,
  terminalOf,
  terminalPanels,
} from './panels.ts';
import { installProperties } from './properties.ts';
import { unreadLabel } from './support.ts';
import { alone, tabsLight } from './tabs.ts';
import { deepActive, TerminalPanels } from './terminals.ts';
import { theme } from './theme.ts';
import { betaText, UpdateVisibility, updatesStatus } from './updates.ts';

function railIcon(icon: string): TemplateResult {
  if (icon.startsWith('swc-icon-')) {
    return staticHtml`<${unsafeStatic(icon)} slot="icon"></${unsafeStatic(icon)}>`;
  }
  return html`<slicc-lucide slot="icon" name=${icon}></slicc-lucide>`;
}

export function changeCount(count: number): string {
  return `${count} ${count === 1 ? 'change' : 'changes'}`;
}

export function guestFileCount(count: number): string {
  return `${count} guest ${count === 1 ? 'file' : 'files'}`;
}

export const allAgents = 'slicc:all-agents';

export const newCone = 'slicc:new-cone';
export const deleteActiveCone = 'slicc:delete-cone';

export const railPitch = 52;

export const phoneRail = ['chat', 'agents', 'files', 'changes', 'terminal', 'browser'];

export const sideRailPitch = 36;

export const coneGap = 5;

export function railCapacity(width: number, count: number): number {
  if (!width) return count;
  const slots = Math.max(1, Math.floor((width - 16 + 4) / railPitch));
  return count <= slots ? count : Math.max(0, slots - 1);
}

export function railSeparators(cones: readonly (string | undefined)[]): number {
  if (new Set(cones.filter(Boolean)).size < 2) return 0;
  return cones.filter((cone, index) => index > 0 && cones[index - 1] !== cone).length;
}

export function railFit(
  cones: readonly (string | undefined)[],
  size: number,
  pitch: number
): number {
  if (!size) return cones.length;
  const room = size - 16 + 4;
  const fits = (count: number): boolean =>
    (count + (count < cones.length ? 1 : 0)) * pitch +
      railSeparators(cones.slice(0, count)) * coneGap <=
    room;
  let count = cones.length;
  while (count > 0 && !fits(count)) count -= 1;
  return count;
}

export function updatesVariant(status: string): 'negative' | 'info' | 'notice' | 'neutral' {
  if (status.endsWith('failed')) return 'negative';
  if (status.startsWith('updating')) return 'info';
  if (status === 'starting') return 'neutral';
  return 'notice';
}

const overscrollLocks = new WeakMap<Document, { count: number; restore: () => void }>();

function lockOverscroll(document: Document): () => void {
  const lock = overscrollLocks.get(document) ?? { count: 0, restore: () => {} };
  overscrollLocks.set(document, lock);
  if (lock.count === 0) {
    const saved = [document.documentElement, document.body].flatMap(({ style }) =>
      ['overscroll-behavior-x', 'overscroll-behavior-y'].map((name) => {
        const value = style.getPropertyValue(name);
        const priority = style.getPropertyPriority(name);
        style.setProperty(name, 'none', 'important');
        return () => style.setProperty(name, value, priority);
      })
    );
    lock.restore = () => {
      for (const restore of saved) restore();
    };
  }
  lock.count += 1;
  return () => {
    lock.count -= 1;
    if (lock.count === 0) lock.restore();
  };
}

export function finishTransitions(root: ShadowRoot): void {
  for (const animation of root.getAnimations())
    if ('transitionProperty' in animation) animation.finish();
  for (const element of root.querySelectorAll('*'))
    if (element.shadowRoot) finishTransitions(element.shadowRoot);
}

function editable(node: EventTarget | null | undefined): node is HTMLElement {
  return (
    node instanceof HTMLElement &&
    (node.isContentEditable || node.tagName === 'TEXTAREA' || node.tagName === 'INPUT')
  );
}

export const keyboardGap = 120;

export const crampedHeight = 560;

export interface Visible {
  top: number;
  height: number;
}

interface Viewport {
  offsetTop: number;
  height: number;
  scale: number;
}

export function keyboardArea(
  box: { top: number; bottom: number },
  layout: number,
  visual: Viewport | null | undefined
): Visible | null {
  if (!visual || Math.abs(visual.scale - 1) > 0.01 || layout - visual.height < keyboardGap)
    return null;
  const top = Math.max(box.top, visual.offsetTop);
  const bottom = Math.min(box.bottom, visual.offsetTop + visual.height);
  return bottom > top ? { top: top - box.top, height: bottom - top } : null;
}

const slimWidth = 880;

export class SliccApp extends ThemedElement {
  static properties = {
    ...ThemedElement.properties,
    screen: { reflect: true },
    slim: { state: true },
    surfaces: { attribute: false },
  };
  declare screen: ScreenClass;
  declare slim: boolean;
  declare surfaces: readonly Surface[];
  storage: Storage | null = globalThis.localStorage ?? null;
  layoutKey = 'slicc-ui.layout.v2';
  readonly dips = new Dips();
  readonly dipAway = new DipAway();
  readonly terminalPanels = new TerminalPanels();
  readonly panels = new Panels({
    dock: () => this.dock,
    screen: () => this.screen,
    model: () => this.model,
    surfaces: () => this.#available(),
    sprinkles: () => this.#sprinkles((name) => name),
    open: (id, focus, section) => this.#open(id, focus, section),
    reset: () => this.resetLayout(),
    typing: () => this.#typing(),
  });
  #typedAt = Number.NEGATIVE_INFINITY;
  #fontBase: string | null = defaultFontBase;
  #variableFont: string | null = defaultVariableFont;
  #resize: ResizeObserver | null = null;
  #width = 0;
  #height = 0;
  #main: Element | null = null;
  #started: ScreenClass | null = null;
  #painted = '';
  #saving = false;
  #updatesPort: UpdatesPort | undefined;
  #unlock!: () => void;
  #hold!: DocumentHold;
  #updatesVisibility: UpdateVisibility | null = null;
  #quietBoot = false;
  #seen = new WeakMap<AgentPort, Set<string>>();
  #settled = new WeakSet<AgentPort>();
  #visible: Visible | null = null;
  #cramped = false;
  #railed = '';

  constructor() {
    super();
    const width = globalThis.innerWidth ?? 1280;
    this.screen = screenClass(width);
    this.slim = width < slimWidth;
    this.surfaces = surfaces;
  }

  static styles = [
    theme,
    shared,
    css`
    :host {
      display: block;
      height: 100%;
    }
    .swc-theme {
      display: block;
      height: 100%;
      --swc-sans-font-family-stack:
        adobe-clean-spectrum-vf, 'Adobe Clean Spectrum VF', adobe-clean, 'Adobe Clean',
        'Source Sans Pro', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Ubuntu,
        'Trebuchet MS', 'Lucida Grande', sans-serif;
    }
    sp-theme {
      --spectrum-sans-font-family-stack: var(--swc-sans-font-family-stack);
      display: block;
      height: 100%;
      background: var(--spectrum-background-base-color);
      color: var(--spectrum-neutral-content-color-default);
    }
    .shell {
      display: flex;
      flex-direction: column;
      height: 100%;
    }
    .shell slicc-live {
      flex: none;
    }
    .shell[data-cramped] > header,
    .shell[data-cramped] .rail.bottom {
      display: none;
    }
    .shell[data-cramped] slicc-dock {
      --slicc-panel-header-display: none;
    }
    .shell[data-alone] header > :not(.brand),
    .shell[data-alone] main,
    .shell[data-alone] .rail.bottom {
      display: none;
    }
    .alone {
      display: flex;
      flex: 1;
      align-items: center;
      justify-content: center;
      padding: var(--swc-spacing-400);
      text-align: center;
      font-size: var(--swc-font-size-300);
      color: var(--swc-neutral-subdued-content-color-default);
    }
    .alone p {
      margin: 0;
    }
    header .tabs {
      display: inline-flex;
      align-self: center;
      padding-inline: var(--swc-spacing-75);
      border-radius: var(--swc-corner-radius-small-default);
    }
    .update-status {
      display: inline-flex;
      align-items: center;
      gap: var(--swc-spacing-75);
      white-space: nowrap;
    }
    header .tabs:focus-visible {
      outline: var(--swc-focus-indicator-thickness) solid var(--swc-focus-indicator-color);
    }
    main {
      display: grid;
      grid-template-columns: auto minmax(0, 1fr) auto;
      flex: 1;
      min-height: 0;
    }
    .rail {
      display: flex;
      flex-direction: column;
      align-items: center;
      gap: var(--swc-spacing-75);
      width: calc(var(--swc-component-height-100) + var(--swc-spacing-100));
      padding: var(--swc-spacing-100) 0;
      box-sizing: border-box;
      background: var(--swc-background-layer-1-color);
    }
    .rail.drop {
      background: var(--swc-gray-200);
      outline: var(--swc-focus-indicator-thickness) solid var(--swc-focus-indicator-color);
      outline-offset: calc(-1 * var(--swc-focus-indicator-thickness));
    }
    .rail.left {
      grid-column: 1;
      border-right: var(--swc-border-width-100) solid var(--swc-gray-200);
    }
    .rail.right {
      grid-column: 3;
      border-left: var(--swc-border-width-100) solid var(--swc-gray-200);
    }
    main slicc-dock {
      grid-column: 2;
      grid-row: 1;
    }
    .rail.bottom {
      flex: none;
      flex-direction: row;
      justify-content: space-evenly;
      width: auto;
      height: calc(var(--swc-component-height-300) + var(--swc-spacing-100));
      padding: 0 var(--swc-spacing-100);
      border-top: var(--swc-border-width-100) solid var(--swc-gray-200);
    }
    .rail.bottom swc-action-button {
      --swc-action-button-min-block-size: var(--swc-component-height-300);
      min-inline-size: var(--swc-component-height-300);
    }
    .rail.bottom sp-action-menu {
      --mod-actionbutton-height: var(--swc-component-height-300);
      --mod-actionbutton-min-width: var(--swc-component-height-300);
    }
    .rail:empty {
      display: none;
    }
    .rail .cones {
      flex: none;
      inline-size: var(--swc-component-height-75);
      border-block-start: var(--swc-border-width-100) solid var(--swc-gray-300);
    }
    .rail swc-action-button.selected {
      --swc-action-button-background-color-default: var(--swc-neutral-background-color-selected-default);
      --swc-action-button-background-color-hover: var(--swc-neutral-background-color-selected-hover);
      --swc-action-button-background-color-down: var(--swc-neutral-background-color-selected-down);
      --swc-action-button-background-color-focus: var(--swc-neutral-background-color-selected-key-focus);
      --swc-action-button-content-color-default: var(--swc-gray-25);
      --swc-action-button-content-color-hover: var(--swc-gray-25);
      --swc-action-button-content-color-down: var(--swc-gray-25);
      --swc-action-button-content-color-focus: var(--swc-gray-25);
    }
    .badged {
      position: relative;
      display: inline-flex;
    }
    .badged swc-badge {
      --swc-badge-height: var(--swc-spacing-300);
      --swc-badge-padding-block: var(--swc-spacing-50);
      --swc-badge-padding-inline: var(--swc-spacing-75);
      --swc-badge-corner-radius: var(--swc-spacing-100);
      --swc-badge-line-height: 1;
      position: absolute;
      inset-block-start: calc(-1 * var(--swc-spacing-50));
      inset-inline-end: calc(-1 * var(--swc-spacing-75));
      pointer-events: none;
    }
    .badged .dot {
      position: absolute;
      inset-block-start: var(--swc-spacing-75);
      inset-inline-end: var(--swc-spacing-75);
      width: var(--swc-spacing-100);
      height: var(--swc-spacing-100);
      border-radius: 50%;
      background: var(--swc-informative-visual-color);
      box-shadow: 0 0 0 var(--swc-border-width-200) var(--swc-background-layer-1-color);
      pointer-events: none;
    }
    header swc-status-light {
      align-self: center;
    }
    header > swc-action-button {
      flex: none;
    }
    header .status {
      display: flex;
      align-items: center;
      flex: 0 1000 auto;
      min-width: 0;
      margin-inline-start: calc(-1 * var(--swc-spacing-100));
      overflow: hidden;
      font-size: var(--swc-font-size-75);
      color: var(--swc-neutral-subdued-content-color-default);
    }
    header .status ::slotted(*) {
      flex: 0 1 auto;
      min-width: 0;
      max-inline-size: calc(var(--swc-spacing-1000) * 4);
      margin-inline-start: var(--swc-spacing-100);
      overflow: hidden;
      white-space: nowrap;
      text-overflow: ellipsis;
    }
    header .status ::slotted([hidden]) {
      display: none;
    }
    :host([screen='phone']) header .status {
      display: none;
    }
    header slicc-tray {
      flex: 0 1 auto;
      min-width: 0;
      margin-inline-end: var(--swc-spacing-200);
    }
    :host([screen='phone']) header sp-picker {
      min-width: calc(var(--swc-spacing-400) * 4);
      width: 0;
      flex: 1;
    }
    :host([screen='tablet']) header sp-picker {
      flex-shrink: 1000;
      min-width: calc(var(--swc-spacing-400) * 3);
    }
    :host([screen='tablet']) header sp-action-menu {
      flex-shrink: 0;
    }
    :host([screen='phone']) header .spacer,
    header[data-slim] .view-label {
      display: none;
    }
    :host([screen='tablet']) header slicc-dip-toolbar[data-tools] ~ sp-action-menu .view-label {
      display: none;
    }
    header {
      display: flex;
      flex: none;
      align-items: center;
      gap: var(--swc-spacing-100);
      height: calc(var(--swc-component-height-100) + var(--swc-spacing-100));
      padding: 0 var(--swc-spacing-100) 0 var(--swc-spacing-200);
      border-bottom: var(--swc-border-width-100) solid var(--swc-gray-200);
      background: var(--swc-background-layer-1-color);
    }
    .brand {
      font-weight: var(--swc-extra-bold-font-weight);
      font-size: var(--swc-font-size-100);
      margin-inline-end: var(--swc-spacing-100);
    }
    .spacer {
      flex: 1;
    }
    sp-picker {
      min-width: calc(var(--swc-spacing-400) * 8);
    }
    header sp-menu-item [slot='description'] {
      display: block;
      max-inline-size: calc(var(--swc-spacing-1000) * 4);
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    slicc-dock {
      height: 100%;
    }
  `,
  ];

  get dock(): SliccDock {
    return this.renderRoot.querySelector('slicc-dock') as SliccDock;
  }

  protected subscribe(model: SliccModel): Array<() => void> {
    const update = () => this.requestUpdate();
    const settle = () => settleModels(model);
    queueMicrotask(settle);
    return [
      ...super.subscribe(model),
      model.settings.on('settings', settle),
      model.settings.on('accounts', settle),
      model.agent.on('agents', () => {
        settle();
        this.#prune();
        update();
      }),
      model.agent.on('active', () => {
        const agent = this.#active();
        if (this.#started && agent && this.#offers('chat')) {
          openChat(this.dock, agent, this.screen, false);
        }
        update();
      }),
      changesOf(model).on('changes', update),
      watchTitles(model, update),
      model.terminals.on('terminals', () => {
        this.#prune();
        update();
      }),
      model.sprinkles.on('sprinkles', update),
      model.browser.on('tabs', update),
      this.dips.on('change', update),
      ...(model.updates ? [model.updates.on('items', update)] : []),
      ...(model.guestFolders ? [model.guestFolders.on('folders', update)] : []),
      ...(model.network ? [model.network.on('network', update)] : []),
      ...(model.tabs ? [model.tabs.on('tabs', update)] : []),
      ...(model.support
        ? [model.support.on('status', update), model.support.on('threads', update)]
        : []),
      ...(model.agent.readOnly
        ? [
            model.agent.on('readOnly', () => {
              settle();
              update();
            }),
          ]
        : []),
      ...(model.agent.starting
        ? [
            model.agent.on('starting', () => {
              this.#prune();
              update();
            }),
          ]
        : []),
      ...(model.follow
        ? [
            model.follow.on('follow', () => {
              settle();
              this.#followed(model);
              update();
            }),
          ]
        : []),
      flushStarting(this, model),
    ];
  }

  connectedCallback(): void {
    super.connectedCallback();
    this.ownerDocument.addEventListener('keydown', this.#keydown, true);
    this.#fonts();
    installProperties(this.ownerDocument);
    this.#unlock = lockOverscroll(this.ownerDocument);
    this.#hold = holdDocument(this.ownerDocument);
    this.#painted = '';
    this.requestUpdate();
    this.#resize = new ResizeObserver(() => this.#measure());
    this.#resize.observe(this);
    this.#watchViewport(true);
  }

  disconnectedCallback(): void {
    super.disconnectedCallback();
    this.ownerDocument.removeEventListener('keydown', this.#keydown, true);
    this.#unlock();
    this.#hold.release();
    this.#resize?.disconnect();
    this.#main = null;
    this.#watchViewport(false);
  }

  #watchViewport(on: boolean): void {
    const method = on ? 'addEventListener' : 'removeEventListener';
    for (const type of ['resize', 'scroll'])
      globalThis.visualViewport?.[method](type, this.#viewport);
    globalThis[method]('scroll', this.#viewport);
    this[method]('focusin', this.#viewport);
    this[method]('focusout', this.#blurred);
    if (on) this.#viewport();
  }

  #blurred = (): void => {
    setTimeout(this.#viewport);
  };

  #viewport = (): void => {
    const visual = globalThis.visualViewport;
    const visible = keyboardArea(
      this.getBoundingClientRect(),
      this.ownerDocument.documentElement.clientHeight,
      visual
    );
    const active = deepActive(this.renderRoot as ShadowRoot);
    const cramped =
      editable(active) &&
      !!globalThis.matchMedia?.('(pointer: coarse)').matches &&
      (visual?.height ?? globalThis.innerHeight) < crampedHeight;
    if (
      cramped === this.#cramped &&
      visible?.top === this.#visible?.top &&
      visible?.height === this.#visible?.height
    )
      return;
    this.#visible = visible;
    this.#cramped = cramped;
    this.toggleAttribute('keyboard', !!visible || cramped);
    this.requestUpdate();
  };

  get fontBase(): string | null {
    return this.#fontBase;
  }

  set fontBase(value: string | null) {
    this.#fontBase = value;
    if (this.isConnected) this.#fonts();
  }

  get variableFont(): string | null {
    return this.#variableFont;
  }

  set variableFont(value: string | null) {
    this.#variableFont = value;
    if (this.isConnected) this.#fonts();
  }

  #fonts(): void {
    installFonts(
      this.ownerDocument,
      this.#fontBase,
      new URL('./fonts/', import.meta.url).href,
      this.#variableFont
    );
  }

  #measure(): void {
    const width = this.getBoundingClientRect().width;
    const height = this.#main?.getBoundingClientRect().height ?? 0;
    if (width > 0) {
      this.screen = screenClass(width);
      this.slim = width < slimWidth;
      if (width !== this.#width || height !== this.#height) {
        this.#width = width;
        this.#height = height;
        this.requestUpdate();
      }
    }
  }

  protected updated(changed: PropertyValues<this>): void {
    const main = this.renderRoot.querySelector('main');
    if (main !== this.#main) {
      this.#main = main;
      if (main) this.#resize?.observe(main);
    }
    const color = this.color;
    if (this.#painted && this.#painted !== color) {
      const root = this.renderRoot as ShadowRoot;
      finishTransitions(root);
      requestAnimationFrame(() => finishTransitions(root));
    }
    if (this.#painted !== color) this.#hold.paint(color);
    this.#painted = color;
    const model = this.model;
    if (!model) return;
    if (changed.has('surfaces') && this.#started) this.#resurface(model);
    this.panels.quietly(() => {
      const layout = this.#started !== this.screen;
      if (layout) this.#start(model);
      else if (changed.has('model')) this.#rebind(model);
      this.#updates(layout);
      this.#retitle();
    });
    this.#refit();
  }

  #refit(): void {
    const rails = this.renderRoot.querySelectorAll('.rail:not(:empty)').length;
    const railed = `${this.screen} ${rails}`;
    if (railed === this.#railed) return;
    this.#railed = railed;
    this.dock.measure();
  }

  #resurface(model: SliccModel): void {
    this.dock.factories = this.#factories(model);
    for (const id of chats(this.dock)) (this.dock.content(id) as LitElement).requestUpdate();
  }

  #retitle(): void {
    for (const sprinkle of this.#sprinkles()) {
      const panel = this.dock.api.getPanel(`sprinkle:${sprinkle.id}`);
      if (panel && panel.title !== sprinkle.title) panel.api.setTitle(sprinkle.title);
    }
    for (const id of chats(this.dock)) {
      const panel = this.dock.api.getPanel(id) as IDockviewPanel;
      const title = agentLabel(panel.title ?? '');
      if (panel.title !== title) panel.api.setTitle(title);
    }
  }

  #updates(layout: boolean): void {
    const port = this.model?.updates;
    if (port !== this.#updatesPort) {
      this.#updatesPort = port;
      this.#quietBoot = port?.opensAtBoot?.() === false;
      this.#updatesVisibility = port ? new UpdateVisibility(port.ready() || this.#quietBoot) : null;
    }
    if (!port || !this.#offers('updates')) return;
    const change = this.#updatesVisibility?.change(port, layout);
    if (change === 'open') {
      const restored = this.dock.api.getPanel('updates');
      if (restored) this.dock.reveal('updates');
      else this.show('updates');
      const panel = this.dock.api.getPanel('updates');
      if (!(port.ready() || this.#quietBoot) && restored?.params?.boot !== false)
        panel?.api.updateParameters({ boot: true });
      else if (!restored) panel?.api.updateParameters({ boot: undefined });
      this.#save();
    } else if (
      this.dock.api.getPanel('updates')?.params?.boot &&
      (port.ready() || this.#quietBoot) &&
      !port.list().some((item) => item.state === 'failed')
    ) {
      this.dock.close('updates');
      this.#save();
    }
  }

  #factories(model: SliccModel): SliccDock['factories'] {
    return {
      ...Object.fromEntries(
        this.#available(model).map((item) => [
          item.id,
          (params: PanelParams) => create(item.tag, model, params),
        ])
      ),
      ...Object.fromEntries(
        Object.entries(documents).map(([kind, document]) => [
          kind,
          (params) => create(document.tag, model, params),
        ])
      ),
      ...(this.#offers('chat')
        ? { chat: (params: PanelParams) => create('slicc-chat', model, params) }
        : {}),
      ...(this.#available(model).some((item) => item.id === 'guest-files')
        ? {
            [guestFileComponent]: (params: PanelParams) =>
              create('slicc-guest-file', model, params),
          }
        : {}),
      sprinkle: (params) => create('slicc-sprinkle', model, params),
    };
  }

  #rebind(model: SliccModel): void {
    const dock = this.dock;
    dock.factories = this.#factories(model);
    for (const panel of dock.api.panels) {
      const element = dock.content(panel.id) as (HTMLElement & { model?: SliccModel }) | undefined;
      if (element && 'model' in element) element.model = model;
    }
    if (!model.network && !model.guests && dock.has('network')) dock.close('network');
    if (!model.approvals?.history && dock.has('approvals')) dock.close('approvals');
    if (!model.support && dock.has('support')) dock.close('support');
    if (!model.guestFolders)
      for (const { id } of dock.api.panels)
        if (id === 'guest-files' || id.startsWith(`${guestFileComponent}:`)) dock.close(id);
    this.#prune();
    const agent = this.#active();
    if (agent && this.#offers('chat')) openChat(dock, agent, this.screen, false, false);
  }

  #followed(model: SliccModel): void {
    if (!this.#started) return;
    const dock = this.dock;
    dock.factories = this.#factories(model);
    if (!terminalsAllowed(model))
      this.panels.quietly(() => {
        for (const id of terminalPanels(dock)) dock.close(id);
      });
  }

  #start(model: SliccModel): void {
    const dock = this.dock;
    const before = this.#started ? seen(dock) : null;
    this.#saving = false;
    dock.factories = this.#factories(model);
    dock.accepts = [dipType];
    this.terminalPanels.attach(
      dock,
      () => this.model?.terminals,
      () => this.screen
    );
    this.dips.load(this.storage);
    this.dipAway.load(this.storage);
    const saved = this.#saved();
    const restored = this.#offered(saved, dock.factories) && dock.restore(saved);
    if (!restored) {
      defaultLayout(
        dock,
        this.screen,
        this.#active(),
        this.#available(),
        model.terminals.list(),
        !!model.agent.starting?.()
      );
    }
    this.#started = this.screen;
    this.#prune();
    if (!(this.#active() || chats(dock).length || dock.has('chat')) && model.agent.starting?.())
      this.#open('chat', false);
    if (before) this.#keep(before);
    this.#saving = true;
    this.#save();
  }

  #keep(before: Seen): void {
    const active = before.active;
    if (active && !this.dock.has(active.id) && carried(active.id, this.screen, this.#available())) {
      this.#open(active.id, false);
      this.dock.api.getPanel(active.id)?.api.updateParameters(active.params);
    }
    reshow(this.dock, before);
  }

  #offered(layout: SerializedDockview | null, factories: SliccDock['factories']): boolean {
    return Object.values(layout?.panels ?? {}).every(
      (panel) => ((panel as { contentComponent?: string }).contentComponent ?? '') in factories
    );
  }

  get storageKey(): string {
    return `${this.layoutKey}.${this.screen}`;
  }

  #saved(): SerializedDockview | null {
    try {
      return JSON.parse(this.storage?.getItem(this.storageKey) ?? 'null');
    } catch {
      return null;
    }
  }

  #save(): void {
    if (this.#saving) keep(this.storage, this.storageKey, JSON.stringify(this.dock.toJSON()));
    this.requestUpdate();
  }

  #active(): Agent | null {
    const model = this.model;
    return model?.agent.list().find((agent) => agent.id === model.agent.active()) ?? null;
  }

  #prune(): void {
    const dock = this.renderRoot.querySelector('slicc-dock') as SliccDock | null;
    if (!dock || !this.#started) return;
    const port = (this.model as SliccModel).agent;
    const known = new Set(port.list().map((agent) => agent.id));
    const seen = this.#seen.get(port) ?? this.#watch(port);
    for (const id of known) seen.add(id);
    const settled = this.#settled.has(port) && !port.starting?.();
    const agent = this.#active();
    const held = !!agent && !!dock.content('chat')?.shadowRoot?.activeElement;
    this.panels.quietly(() => {
      for (const id of chats(dock)) {
        const of = chatAgent(id) as string;
        if (known.size && !known.has(of) && (settled || seen.has(of))) dock.close(id);
      }
      if (agent && dock.has('chat')) {
        if (this.#offers('chat') && !dock.has(chatId(agent.id)))
          dock.open({
            id: chatId(agent.id),
            component: 'chat',
            title: agentLabel(agent.name),
            params: { agent: agent.id },
            inactive: true,
            position: { referencePanel: 'chat', direction: 'within' },
          });
        dock.close('chat');
      }
      if (this.model && this.#offers('terminal'))
        this.terminalPanels.sync(dock, this.model.terminals, this.screen);
    });
    if (agent && held && this.#offers('chat')) openChat(dock, agent, this.screen, true);
  }

  #watch(port: AgentPort): Set<string> {
    const seen = new Set<string>();
    this.#seen.set(port, seen);
    port.ready().then(
      () => {
        this.#settled.add(port);
        if (this.model?.agent === port) this.#prune();
      },
      () => undefined
    );
    return seen;
  }

  #activated(event: Event): void {
    const { id } = (event as CustomEvent<{ id: string | null }>).detail;
    this.requestUpdate();
    this.terminalPanels.activated(id);
    const agent = chatAgent(id);
    if (agent && agent !== this.model?.agent.active()) this.model?.agent.select(agent);
  }

  resetLayout(): void {
    const terminals = this.model?.terminals.list();
    this.panels.quietly(() =>
      defaultLayout(
        this.dock,
        this.screen,
        this.#active(),
        this.#available(),
        terminals,
        !!this.model?.agent.starting?.()
      )
    );
    this.#save();
  }

  #showSurface(event: Event): void {
    const { id, section } = (event as CustomEvent<{ id: string; section?: string }>).detail;
    this.show(id, section);
  }

  #openTool = (event: Event): void => {
    const { key, agentId } = (event as CustomEvent<{ key: string; agentId: string }>).detail;
    if (agentId !== this.#cone()) this.model?.agent.select(agentId);
    void this.updateComplete.then(() =>
      this.renderRoot.querySelector<SliccDipToolbar>('slicc-dip-toolbar')?.open(key)
    );
  };

  #offersSurface = (event: Event): void => {
    const { detail } = event as CustomEvent<{ id: string; offered: boolean }>;
    detail.offered = this.#offers(detail.id);
  };

  show(id: string, section?: string): void {
    this.#open(id, true, section);
  }

  #open(id: string, focus: boolean, section?: string): void {
    const agent =
      id === 'chat'
        ? this.#active()
        : this.model?.agent.list().find((candidate) => `chat:${candidate.id}` === id);
    if (agent && this.#offers('chat')) {
      openChat(this.dock, agent, this.screen, focus);
      return;
    }
    const sprinkle = this.#sprinkles().find((candidate) => `sprinkle:${candidate.id}` === id);
    if (sprinkle) {
      this.dips.detach(sprinkle.id);
      openSprinkle(this.dock, sprinkle, this.screen, null, focus);
      return;
    }
    const terminal = this.model?.terminals.list().find((info) => info.id === terminalOf(id));
    if (terminal && this.#offers('terminal')) {
      this.#reveal(openTerminal(this.dock, terminal, this.screen), focus);
      return;
    }
    const document = id.match(/^(file|diff):(.+)$/);
    if (document) {
      openDocument(this.dock, document[1] as DocumentKind, document[2], this.screen, focus);
      return;
    }
    const item = surface(id, this.#available());
    if (!item) return;
    if (item.id === 'terminal') {
      if (this.model) this.terminalPanels.show(this.dock, this.model.terminals, this.screen);
      return;
    }
    openSurface(this.dock, item, this.screen, focus);
    if (id === 'updates') this.dock.api.getPanel(id)?.api.updateParameters({ boot: false });
    this.#reveal(id, focus);
    if (section)
      (
        this.dock.content(id) as (HTMLElement & { reveal?(name: string): void }) | undefined
      )?.reveal?.(section);
  }

  #reveal(id: string, focus: boolean): void {
    if (focus) this.dock.focusPanel(id);
    else this.dock.reveal(id);
  }

  #typing(): boolean {
    if (Date.now() - this.#typedAt < 3000) return true;
    let active = this.ownerDocument.activeElement;
    while (active?.shadowRoot?.activeElement) active = active.shadowRoot.activeElement;
    if (!editable(active)) return false;
    const value = 'value' in active ? String(active.value) : active.textContent;
    return (value ?? '').trim() !== '';
  }

  #sprinkle(id: string): Sprinkle | undefined {
    return this.#sprinkles().find((candidate) => candidate.id === id);
  }

  #sprinkles(named = agentLabel): Sprinkle[] {
    const model = this.model;
    if (!model) return [];
    const selected = this.#cone();
    const cones = model.agent.list().filter((agent) => agent.kind === 'cone');
    const list = model.sprinkles.list();
    const order = [selected, ...cones.map((cone) => cone.id), ...list.map((item) => item.agentId)];
    return list
      .map((sprinkle) => {
        const cone = cones.find((agent) => agent.id === sprinkle.agentId && agent.id !== selected);
        return cone ? { ...sprinkle, title: `${named(cone.name)} / ${sprinkle.title}` } : sprinkle;
      })
      .sort((a, b) => order.indexOf(a.agentId) - order.indexOf(b.agentId));
  }

  #panelClosed = (event: Event): void => {
    const id = (event as CustomEvent<{ id: string }>).detail.id;
    this.panels.closed(id);
    if (id.startsWith('sprinkle:')) this.dips.attach(id.slice('sprinkle:'.length));
  };

  #detach(id: string, place: Placement | null, open: boolean): void {
    const sprinkle = this.#sprinkle(id);
    if (!sprinkle) return;
    this.dips.detach(id);
    if (open) openSprinkle(this.dock, sprinkle, this.screen, place);
  }

  #dropped(event: Event): void {
    const { type, data, panel, position } = (
      event as CustomEvent<{ type: string; data: string; panel: string | null; position: string }>
    ).detail;
    if (type === dipType) this.#detach(data, dropPlacement(panel, position), true);
  }

  #railOver(event: DragEvent): void {
    if (!event.dataTransfer?.types.includes(dipType)) return;
    event.preventDefault();
    (event.currentTarget as HTMLElement).classList.add('drop');
  }

  #railLeave(event: DragEvent): void {
    (event.currentTarget as HTMLElement).classList.remove('drop');
  }

  #railDrop(event: DragEvent): void {
    (event.currentTarget as HTMLElement).classList.remove('drop');
    const id = event.dataTransfer?.getData(dipType);
    if (!id) return;
    event.preventDefault();
    this.#detach(id, null, false);
  }

  #railClick(event: PointerEvent, id: string): void {
    if (event.pointerType === 'touch' || event.pointerType === 'pen')
      (
        [...this.renderRoot.querySelectorAll('swc-tooltip')].find(
          (tip) => tip.getAttribute('for') === `rail-${id}`
        ) as HTMLElement & { open: boolean }
      ).open = false;
    this.show(id);
  }

  #railButton(item: Surface, side: string): TemplateResult {
    const { count, words } = this.#waiting([item]);
    const driven =
      item.id === 'browser' && !!this.model?.browser.list().some((tab) => tab.controlled);
    const visible = shown(this.dock, item.id);
    const label = `${visible ? `${item.title}, shown` : `Open ${item.title}`}${
      count ? `, ${words}` : driven ? ', a tab is in use' : ''
    }`;
    const button = staticHtml`<swc-action-button id=${`rail-${item.id}`} class=${visible ? 'selected' : ''} quiet size="m" accessible-label=${label} data-surface=${item.id} data-cone=${ifDefined(item.cone)} ?data-visible=${visible} @click=${(event: PointerEvent) => this.#railClick(event, item.id)}>${railIcon(item.icon)}</swc-action-button>`;
    const tooltip = html`<swc-tooltip for=${`rail-${item.id}`} placement=${{ left: 'end', right: 'start', bottom: 'top' }[side]}>${item.title}</swc-tooltip>`;
    return count
      ? html`<span class="badged">${button}<swc-badge size="s" variant="neutral" aria-hidden="true" data-count=${count}>${count}</swc-badge></span>${tooltip}`
      : driven
        ? html`<span class="badged">${button}<span class="dot" data-driven aria-hidden="true"></span></span>${tooltip}`
        : html`${button}${tooltip}`;
  }

  #unread(): number {
    return this.model?.support?.unread() ?? 0;
  }

  #changes(): number {
    const port = this.model ? changesOf(this.model) : null;
    return port && !port.unavailable?.() ? port.changes().length : 0;
  }

  #waiting(items: readonly Surface[]): { count: number; words: string } {
    const has = (id: string) => items.some((item) => item.id === id);
    const changes = has('changes') ? this.#changes() : 0;
    const files = has('guest-files') ? waitingFiles(this.model) : 0;
    return {
      count: changes + files,
      words: [changes ? changeCount(changes) : '', files ? guestFileCount(files) : '']
        .filter(Boolean)
        .join(', '),
    };
  }

  #more(items: readonly Surface[], placement: string): TemplateResult | typeof nothing {
    if (!items.length) return nothing;
    const { count, words } = this.#waiting(items);
    const label = count ? `More panels, ${words}` : 'More panels';
    const menu = staticHtml`<sp-action-menu quiet size="m" label=${label} placement=${placement} @change=${(event: Event) => this.show((event.target as HTMLElement & { value: string }).value)}>
      <swc-icon-more slot="icon"></swc-icon-more>
      ${items.map((item) => staticHtml`<sp-menu-item value=${item.id}>${railIcon(item.icon)}${item.title}</sp-menu-item>`)}
    </sp-action-menu>`;
    return count
      ? html`<span class="badged">${menu}<swc-badge size="s" variant="neutral" aria-hidden="true">${count}</swc-badge></span>`
      : menu;
  }

  #rail(items: readonly Surface[], side: string): TemplateResult {
    const bottom = side === 'bottom';
    const primary = bottom ? items.filter((item) => phoneRail.includes(item.id)) : items;
    const fit = !bottom
      ? railFit(
          items.map((item) => item.cone),
          this.screen === 'tablet' ? this.#height : 0,
          sideRailPitch
        )
      : primary.length < items.length
        ? Math.min(primary.length, railCapacity(this.#width, Infinity))
        : railCapacity(this.#width, items.length);
    const shown = primary.slice(0, fit);
    const grouped = new Set(shown.map((item) => item.cone).filter(Boolean)).size > 1;
    return html`<nav class=${`rail ${side}`} aria-label=${`Panels, ${side}`} @dragover=${this.#railOver} @dragleave=${this.#railLeave} @drop=${this.#railDrop}>${shown.map(
      (item, index) =>
        html`${grouped && index && shown[index - 1].cone !== item.cone ? html`<span class="cones" aria-hidden="true"></span>` : nothing}${this.#railButton(item, side)}`
    )}${this.#more(
      items.filter((item) => !shown.includes(item)),
      bottom ? 'top-end' : 'right-end'
    )}</nav>`;
  }

  #rails(): {
    left: TemplateResult;
    right: TemplateResult;
    bottom: TemplateResult | typeof nothing;
  } {
    const dock = this.renderRoot.querySelector('slicc-dock') as SliccDock | null;
    const sprinkles = this.#sprinkles()
      .filter((sprinkle) => !sprinkle.inline || this.dips.has(sprinkle.id))
      .map(sprinkleSurface);
    const all =
      dock && this.#started
        ? [...sprinkles, ...this.#available().filter((item) => item.rail !== false)]
        : [];
    const phone = this.screen === 'phone';
    const tablet = this.screen === 'tablet';
    const right = all.filter((item) => item.side === 'right');
    const left = all.filter((item) => item.side !== 'right');
    return {
      left: this.#rail(phone ? [] : tablet ? [...left, ...right] : left, 'left'),
      right: this.#rail(phone || tablet ? [] : right, 'right'),
      bottom: phone ? this.#rail(all, 'bottom') : nothing,
    };
  }

  newTerminal(): void {
    if (!this.model || !this.#offers('terminal')) return;
    this.terminalPanels.create(this.dock, this.model.terminals, this.screen);
  }

  open(kind: DocumentKind, path: string): void {
    openDocument(this.dock, kind, path, this.screen);
  }

  #request(kind: DocumentKind, event: Event): void {
    event.stopPropagation();
    this.open(kind, (event as CustomEvent<{ path: string }>).detail.path);
  }

  #openGuestFile = (event: Event): void => {
    event.stopPropagation();
    const { detail } = event as CustomEvent<{ folder: string; path: string }>;
    openGuestFile(this.dock, detail, this.screen);
  };

  toggleColor(): void {
    this.model?.settings.update({ color: this.color === 'dark' ? 'light' : 'dark' });
  }

  #keydown = (event: KeyboardEvent) => {
    if (editable(event.composedPath()[0])) this.#typedAt = Date.now();
    if (!event.altKey || event.ctrlKey || event.metaKey) return;
    const digit = event.code.match(/^Digit([1-9])$/)?.[1] ?? event.key.match(/^[1-9]$/)?.[0];
    const surface = digit ? this.#available()[Number(digit) - 1] : undefined;
    if (surface) {
      event.preventDefault();
      this.show(surface.id);
    } else if (event.code === 'KeyT' && event.shiftKey) {
      event.preventDefault();
      this.toggleColor();
    }
  };

  #view(event: Event): void {
    const value = (event.target as HTMLElement & { value: string }).value;
    if (value === 'reset') this.resetLayout();
    else if (value === 'new-terminal') this.newTerminal();
    else if (value === 'next-group') this.dock.cycleGroup(1);
    else if (value === 'theme') this.toggleColor();
    else this.show(value);
  }

  #deletable(): boolean {
    const cone = this.model?.agent.list().find((agent) => agent.id === this.#cone());
    return Boolean(cone && !cone.frozen && this.model?.agent.freeze && !watchOnly(this.model));
  }

  #creatable(): boolean {
    return creatable(this.model);
  }

  #cone(): string {
    const agent = this.#active() as Agent | null;
    return agent?.kind === 'scoop' ? (agent.parentId ?? '') : (agent?.id ?? '');
  }

  #pick(event: Event): void {
    const picker = event.target as HTMLElement & { value: string };
    if (picker.value === allAgents) {
      picker.value = this.#cone();
      this.show('agents');
      return;
    }
    if (picker.value === newCone) {
      picker.value = this.#cone();
      void this.#newCone(picker);
      return;
    }
    if (picker.value === deleteActiveCone) {
      picker.value = this.#cone();
      void this.#deleteCone(picker);
      return;
    }
    this.model?.agent.select(picker.value);
  }

  async #deleteCone(trigger: HTMLElement): Promise<void> {
    const model = this.model as SliccModel;
    const cone = model.agent.list().find((agent) => agent.id === this.#cone()) as Agent;
    if (!(await deleteCone(model, cone, trigger))) return;
    await this.updateComplete;
    this.renderRoot.querySelector<HTMLElement>('header sp-picker')?.focus();
  }

  async #newCone(trigger: HTMLElement): Promise<void> {
    if (!(await createCone(this.model as SliccModel, trigger))) return;
    await this.updateComplete;
    this.renderRoot.querySelector<HTMLElement>('header sp-picker')?.focus();
  }

  #menuItem(surface: Surface, index: number): TemplateResult {
    return html`<sp-menu-item value=${surface.id}>
      ${surface.title}${index < 9 ? html`<kbd slot="value">Alt+${index + 1}</kbd>` : nothing}
    </sp-menu-item>`;
  }

  #offers(id: string): boolean {
    return this.#available().some((item) => item.id === id);
  }

  #available(model = this.model): readonly Surface[] {
    const terminals = terminalsAllowed(model);
    return this.surfaces.filter(
      (item) =>
        (item.id !== 'network' || model?.network || model?.guests) &&
        (item.id !== 'approvals' || model?.approvals?.history) &&
        (item.id !== 'support' || model?.support) &&
        (item.id !== 'guest-files' || model?.guestFolders) &&
        (item.id !== 'terminal' || terminals)
    );
  }

  #updatesIndicator(): TemplateResult | typeof nothing {
    const items = this.#offers('updates') ? (this.model?.updates?.list() ?? []) : [];
    const updates = updatesStatus(items);
    const beta = betaText(items);
    if (!updates && !beta) return nothing;
    const text = updates ? updates[0].toUpperCase() + updates.slice(1) : null;
    const said = [updates, beta].filter(Boolean).join('. ');
    const tip = [text, beta].filter(Boolean).join('. ');
    return html`<swc-action-button id="updates" quiet size="s" data-updates accessible-label=${`Install / Update: ${said}`} @click=${() => this.show('updates')}>
        <span class="update-status">
          ${updates ? html`<swc-status-light size="s" variant=${updatesVariant(updates)}>${this.screen === 'phone' ? nothing : text}</swc-status-light>` : nothing}
          ${beta ? html`<swc-badge size="s" variant="notice" subtle data-beta>Beta</swc-badge>` : nothing}
        </span>
      </swc-action-button>
      <swc-tooltip for="updates" placement="bottom">${tip}</swc-tooltip>`;
  }

  #tabsIndicator(): TemplateResult | typeof nothing {
    const state = this.model?.tabs?.state();
    const light = tabsLight(state);
    if (!state || !light) return nothing;
    return html`<span id="tabs" class="tabs" tabindex="0" role="img" data-tabs data-role=${state.role} ?data-stalled=${state.stalled} data-skew=${state.skew ?? nothing} aria-label=${`${light.text}. ${light.tooltip}`}>
        <swc-status-light size="s" variant=${light.variant}>${this.slim ? nothing : light.text}</swc-status-light>
      </span>
      <swc-tooltip for="tabs" placement="bottom">${light.tooltip}</swc-tooltip>`;
  }

  #remoteIndicator(): TemplateResult | typeof nothing {
    const port = this.model?.network;
    if (!port || !this.#offers('network')) return nothing;
    const light = remoteLight(networkStatus(port));
    if (!light) return nothing;
    return html`<swc-action-button id="remote" quiet size="s" data-remote=${light.mode} accessible-label=${light.tooltip} @click=${() => this.show('network')}>
        <swc-status-light size="s" variant=${light.variant}>${this.slim ? nothing : light.text}</swc-status-light>
      </swc-action-button>
      <swc-tooltip for="remote" placement="bottom">${light.tooltip}</swc-tooltip>`;
  }

  #networkIndicator(): TemplateResult | typeof nothing {
    const port = this.model?.network;
    if (!port || !this.#offers('network')) return nothing;
    const status = networkStatus(port);
    const [variant, state] = networkHealth[status.health];
    const label = networkLabel(status);
    const content = this.slim
      ? networkIcon[status.health]
      : status.health === 'ok'
        ? 'Network'
        : html`<swc-status-light size="s" variant=${variant}>Network<span class="state"> ${state.toLowerCase()}</span></swc-status-light>`;
    return html`<swc-action-button id="network" quiet size="s" data-network data-health=${status.health} accessible-label=${label} @click=${() => this.show('network')}>${content}</swc-action-button>
      <swc-tooltip for="network" placement="bottom">${status.detail ?? label}${status.tailnet?.state === 'running' ? ' Tailscale is connected.' : ''}</swc-tooltip>`;
  }

  #headerButton(
    id: string,
    label: string,
    icon: TemplateResult,
    click: () => void
  ): TemplateResult {
    return html`<swc-action-button id=${id} size="s" quiet accessible-label=${label} @click=${click}>${icon}</swc-action-button>
      <swc-tooltip for=${id} placement="bottom">${label}</swc-tooltip>`;
  }

  #supportButton(): TemplateResult | typeof nothing {
    if (!this.#offers('support')) return nothing;
    const unread = this.#unread();
    const label = unread ? `Support, ${unreadLabel(unread)}` : 'Support';
    const button = html`<swc-action-button id="support" size="s" quiet data-surface="support" accessible-label=${label} @click=${() => this.show('support')}><swc-icon-help-circle slot="icon"></swc-icon-help-circle></swc-action-button>`;
    const tooltip = html`<swc-tooltip for="support" placement="bottom">${label}</swc-tooltip>`;
    return unread
      ? html`<span class="badged">${button}<swc-badge size="s" variant="informative" aria-hidden="true" data-count=${unread}>${unread}</swc-badge></span>${tooltip}`
      : html`${button}${tooltip}`;
  }

  render(): TemplateResult {
    const color = this.color;
    const cones = (this.model?.agent.list() ?? []).filter((agent) => agent.kind === 'cone');
    const rails = this.#rails();
    const lonely = this.model?.tabs?.state().role === 'alone';
    const paused = followPage(this.model?.follow?.state());
    return html`<div class=${`swc-theme swc-theme--sizeM swc-theme--${color}`}><sp-theme system="spectrum-two" color=${color} scale="medium">
      <div class="shell" ?data-alone=${lonely || !!paused} ?data-cramped=${this.#cramped} style=${this.#visible ? `block-size: ${this.#visible.height}px; transform: translateY(${this.#visible.top}px)` : nothing}>
        <header ?data-slim=${this.slim}>
          <span class="brand">slicc</span>
          ${
            this.#offers('chat')
              ? html`${keyed(
                  cones.map((agent) => agent.id).join(' '),
                  html`<sp-picker size="s" label="Agent" value=${this.#cone()} @change=${this.#pick}>
            ${cones.map((agent) => html`<sp-menu-item value=${agent.id}>${agentLabel(agent.name)}<span slot="description">${agentTitle(this.model as SliccModel, agent) || untitled}</span></sp-menu-item>`)}
            ${
              this.#creatable()
                ? html`<sp-menu-divider></sp-menu-divider><sp-menu-item value=${newCone} data-action="new-cone"><swc-icon-add slot="icon"></swc-icon-add>New cone</sp-menu-item>`
                : nothing
            }
            ${
              this.#deletable()
                ? html`${this.#creatable() ? nothing : html`<sp-menu-divider></sp-menu-divider>`}<sp-menu-item value=${deleteActiveCone} data-action="delete-cone"><swc-icon-delete slot="icon"></swc-icon-delete>Delete cone</sp-menu-item>`
                : nothing
            }
            ${
              this.#offers('agents')
                ? html`<sp-menu-divider></sp-menu-divider><sp-menu-item value=${allAgents}>Show all agents</sp-menu-item>`
                : nothing
            }
          </sp-picker>`
                )}<slicc-dip-toolbar .model=${this.model} agent=${this.#cone()} ?compact=${this.screen !== 'desktop'}></slicc-dip-toolbar>`
              : nothing
          }
          <span class="spacer"></span>
          <div class="status" role="status"><slot name="status"></slot></div>
          ${this.model?.follow ? html`<slicc-follow .model=${this.model} ?compact=${this.screen === 'phone'}></slicc-follow>` : nothing}
          ${this.#tabsIndicator()}
          ${this.#updatesIndicator()}
          ${this.#remoteIndicator()}
          ${this.#networkIndicator()}
          ${this.#offers('chat') ? html`<slicc-tray .model=${this.model} .panels=${['network', 'monitor'].filter((id) => this.#offers(id) && (id !== 'network' || this.model?.network))} ?compact=${this.screen === 'phone'} ?narrow=${this.screen === 'tablet'} @show-surface=${this.#showSurface}></slicc-tray>` : nothing}
          <sp-action-menu size="s" quiet label="View" @change=${this.#view}>
            <swc-icon-view-grid slot="icon"></swc-icon-view-grid>
            <span slot="label" class="view-label">View</span>
            ${this.#available().map((surface, index) => this.#menuItem(surface, index))}
            ${this.#offers('terminal') ? html`<sp-menu-item value="new-terminal">New terminal</sp-menu-item>` : nothing}
            <sp-menu-divider></sp-menu-divider>
            <sp-menu-item value="reset">Reset layout</sp-menu-item>
            <sp-menu-divider></sp-menu-divider>
            <sp-menu-group size="s">
              <span slot="header">Keyboard shortcuts</span>
              <sp-menu-item value="next-group">Next panel group<kbd slot="value">F6</kbd></sp-menu-item>
              <sp-menu-item value="theme">${color === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}<kbd slot="value">Alt+Shift+T</kbd></sp-menu-item>
            </sp-menu-group>
          </sp-action-menu>
          ${this.#supportButton()}
          ${
            this.#offers('settings')
              ? this.#headerButton(
                  'settings',
                  'Settings',
                  html`<swc-icon-settings slot="icon"></swc-icon-settings>`,
                  () => this.show('settings')
                )
              : nothing
          }
          ${this.#headerButton('theme', color === 'dark' ? 'Switch to light theme' : 'Switch to dark theme', html`<swc-icon-contrast slot="icon"></swc-icon-contrast>`, () => this.toggleColor())}
        </header>
        ${this.model?.live ? html`<slicc-live .model=${this.model} ?compact=${this.screen === 'phone'}></slicc-live>` : nothing}
        ${lonely ? html`<div class="alone" role="status" data-tabs="alone"><p>${alone}</p></div>` : nothing}
        ${paused && !lonely ? html`<div class="alone" data-follow=${paused.kind}><slicc-follow page .model=${this.model}></slicc-follow></div>` : nothing}
        <main>
          ${rails.left}
          <slicc-dock empty-text="All panels are closed. Open one from a rail or View." @layout-change=${this.#save}
            @panel-close=${this.#panelClosed}
            @active-panel-change=${this.#activated}
            @external-drop=${this.#dropped}
            @detach-sprinkle=${(event: Event) => this.#detach((event as CustomEvent<{ id: string }>).detail.id, null, true)}
            @open-file=${(event: Event) => this.#request('file', event)}
            @open-diff=${(event: Event) => this.#request('diff', event)}
            @open-guest-file=${this.#openGuestFile}
            @new-terminal=${() => this.newTerminal()}
            @show-surface=${this.#showSurface}
            @offers-surface=${this.#offersSurface}
            @open-toolbar-dip=${this.#openTool}
          ></slicc-dock>
          ${rails.right}
        </main>
        ${rails.bottom}
      </div>
      <slicc-approvals .model=${this.model} ?panel=${this.#offers('approvals')} @show-surface=${this.#showSurface}></slicc-approvals>
      <slicc-value-request .model=${this.model}></slicc-value-request>
    </sp-theme></div>`;
  }
}
