import '@adobe/spectrum-wc/components/action-button/swc-action-button.js';
import '@adobe/spectrum-wc/components/badge/swc-badge.js';
import '@adobe/spectrum-wc/components/button/swc-button.js';
import '@adobe/spectrum-wc/components/close-button/swc-close-button.js';
import '@adobe/spectrum-wc/components/illustrated-message/swc-illustrated-message.js';
import '@adobe/spectrum-wc/components/progress-circle/swc-progress-circle.js';
import '@adobe/spectrum-wc/components/status-light/swc-status-light.js';
import '@adobe/spectrum-wc/components/text-field/swc-text-field.js';
import '@adobe/spectrum-wc-icons/swc-icon-alert-triangle.js';
import '@adobe/spectrum-wc-icons/swc-icon-camera.js';
import '@adobe/spectrum-wc-icons/swc-icon-chevron-down.js';
import '@adobe/spectrum-wc-icons/swc-icon-chevron-left.js';
import '@adobe/spectrum-wc-icons/swc-icon-close.js';
import '@adobe/spectrum-wc-icons/swc-icon-code.js';
import '@adobe/spectrum-wc-icons/swc-icon-copy.js';
import '@adobe/spectrum-wc-icons/swc-icon-cursor-click.js';
import '@adobe/spectrum-wc-icons/swc-icon-globe-grid.js';
import '@adobe/spectrum-wc-icons/swc-icon-hand.js';
import '@adobe/spectrum-wc-icons/swc-icon-keyboard.js';
import '@adobe/spectrum-wc-icons/swc-icon-link.js';
import '@adobe/spectrum-wc-icons/swc-icon-open-in.js';
import '@adobe/spectrum-wc-icons/swc-icon-refresh.js';
import '@adobe/spectrum-wc-icons/swc-icon-text.js';
import '@adobe/spectrum-wc-icons/swc-icon-undo.js';
import '@adobe/spectrum-wc-icons/swc-icon-visibility.js';
import '@adobe/spectrum-wc-icons/swc-icon-web-page.js';
import link from '@adobe/spectrum-wc/link.css';
import { css, html, nothing, type PropertyValues, type TemplateResult, unsafeCSS } from 'lit';
import { live } from 'lit/directives/live.js';
import type {
  BrowserAction,
  BrowserActionKind,
  BrowserFrame,
  BrowserTab,
  SliccModel,
} from '../model/types.ts';
import { ModelElement } from './base.ts';
import { controlStyles, displayLabel, labelText } from './command-display.ts';
import { agentName } from './files.ts';
import { onWatch, watchOnly } from './follow.ts';
import { IntentHold, intentText } from './intent.ts';
import { time } from './messages.ts';
import { copyText, reach, reachStyles } from './reach.ts';
import { ViewScroll, ViewSet, ViewState } from './view-state.ts';

export function normalize(input: string): string {
  const text = input.trim();
  if (/^[a-z][a-z0-9+.-]*:/i.test(text)) return text;
  return `https://${text}`;
}

export function host(url: string): string {
  try {
    return new URL(url).host || url;
  } catch {
    return url;
  }
}

export function place(url: string): string {
  try {
    const { host, pathname } = new URL(url);
    return host ? `${host}${pathname === '/' ? '' : pathname}` : url;
  } catch {
    return url;
  }
}

export function since(at: number, now = Date.now()): string {
  const seconds = Math.max(0, Math.round((now - at) / 1000));
  if (seconds < 60) return `Updated ${seconds} s ago`;
  if (seconds < 3600) return `Updated ${Math.floor(seconds / 60)} min ago`;
  return `Updated at ${time(at)}`;
}

function called(value = ''): string {
  const url = value.split(' ').at(-1) as string;
  try {
    const { origin, pathname } = new URL(url);
    return `Called ${origin}${pathname}`;
  } catch {
    return `Called ${url}`.trim();
  }
}

function typed(action: BrowserAction): string {
  const count =
    action.length === undefined
      ? ''
      : ` ${action.length} ${action.length === 1 ? 'character' : 'characters'}`;
  return `Typed${count}${action.target ? ` into ${action.target}` : ''}`;
}

const verbs: Record<BrowserActionKind, (action: BrowserAction) => string> = {
  open: (action) => `Opened ${place(action.value ?? '')}`.trim(),
  goto: (action) => `Went to ${place(action.value ?? '')}`.trim(),
  back: () => 'Went back',
  reload: () => 'Reloaded',
  close: () => 'Closed tab',
  select: () => 'Switched tab',
  snapshot: () => 'Read the page',
  screenshot: () => 'Took a screenshot',
  eval: () => 'Ran a script',
  click: (action) => `Clicked${action.target ? ` ${action.target}` : ''}`,
  fill: typed,
  type: typed,
  press: (action) => `Pressed${action.value ? ` ${action.value}` : ''}`,
  scroll: () => 'Scrolled',
  request: (action) => called(action.value),
};

export function describe(action: BrowserAction): string {
  return verbs[action.kind](action);
}

export function recentActions(all: readonly BrowserAction[], shown: number): BrowserAction[] {
  return all.slice(-shown).reverse();
}

export type FoldedAction = {
  action: BrowserAction;
  count: number;
  intent?: string;
  steps?: FoldedAction[];
};

export function sameAction(a: BrowserAction, b: BrowserAction): boolean {
  return (
    a.status === 'done' &&
    b.status === 'done' &&
    a.kind === b.kind &&
    a.agentId === b.agentId &&
    a.target === b.target &&
    a.value === b.value &&
    a.length === b.length
  );
}

function add(out: FoldedAction[], action: BrowserAction): void {
  const prev = out.at(-1);
  if (prev && sameAction(prev.action, action)) prev.count += 1;
  else out.push({ action, count: 1 });
}

export function foldActions(actions: readonly BrowserAction[]): FoldedAction[] {
  const out: FoldedAction[] = [];
  for (const action of actions) {
    const intent = intentText(action.intent);
    const prev = out.at(-1);
    if (!intent && !prev?.intent) {
      add(out, action);
      continue;
    }
    if (intent && prev?.intent === intent && prev.action.agentId === action.agentId) {
      prev.count += 1;
      add(prev.steps as FoldedAction[], action);
      continue;
    }
    out.push(
      intent ? { action, count: 1, intent, steps: [{ action, count: 1 }] } : { action, count: 1 }
    );
  }
  return out;
}

export function currentIntent(actions: readonly BrowserAction[], agentId: string): string {
  const own = actions.filter((item) => item.agentId === agentId);
  const action = own.findLast((item) => item.status === 'running') ?? own.at(-1);
  return intentText(action?.intent);
}

export function pickImage(
  frame: { src: string; at: number } | null | undefined,
  shot: { src: string; at: number } | null | undefined,
  watching: boolean
): { src: string; at: number } | null {
  if (watching && frame) return frame;
  if (frame && (!shot || frame.at >= shot.at)) return frame;
  return shot ?? null;
}

export function frameSize(
  box: { width: number; height: number } | null | undefined,
  dpr = 1,
  prior?: { width: number; height: number } | null
): { width: number; height: number; key: string } | null {
  if (!box?.width || !box.height) return null;
  const width = Math.max(1, Math.round(box.width * dpr));
  const height = Math.max(1, Math.round(box.height * dpr));
  const slack = Math.max(2, Math.round(2 * dpr));
  if (prior && Math.abs(prior.width - width) <= slack && Math.abs(prior.height - height) <= slack)
    return { width: prior.width, height: prior.height, key: `${prior.width}x${prior.height}` };
  return { width, height, key: `${width}x${height}` };
}

const icons: Record<BrowserActionKind, TemplateResult> = {
  open: html`<swc-icon-open-in size="s"></swc-icon-open-in>`,
  goto: html`<swc-icon-link size="s"></swc-icon-link>`,
  back: html`<swc-icon-undo size="s"></swc-icon-undo>`,
  reload: html`<swc-icon-refresh size="s"></swc-icon-refresh>`,
  close: html`<swc-icon-close size="s"></swc-icon-close>`,
  select: html`<swc-icon-web-page size="s"></swc-icon-web-page>`,
  snapshot: html`<swc-icon-visibility size="s"></swc-icon-visibility>`,
  screenshot: html`<swc-icon-camera size="s"></swc-icon-camera>`,
  eval: html`<swc-icon-code size="s"></swc-icon-code>`,
  click: html`<swc-icon-cursor-click size="s"></swc-icon-cursor-click>`,
  fill: html`<swc-icon-text size="s"></swc-icon-text>`,
  type: html`<swc-icon-text size="s"></swc-icon-text>`,
  press: html`<swc-icon-keyboard size="s"></swc-icon-keyboard>`,
  scroll: html`<swc-icon-hand size="s"></swc-icon-hand>`,
  request: html`<swc-icon-globe-grid size="s"></swc-icon-globe-grid>`,
};

export const refresh = 10_000;
export const fresh = 3_000;
export const actionPage = 50;
const narrowWidth = 480;
const linked = new Set<BrowserActionKind>(['open', 'goto', 'request']);
const wideWidth = 720;

const offline = html`<svg viewBox="0 0 96 72" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="6" y="8" width="84" height="56" rx="6"/><path d="M6 22h84"/><circle cx="16" cy="15" r="1.5"/><circle cx="24" cy="15" r="1.5"/><path d="M38 34l20 20M58 34L38 54"/></svg>`;

interface Preview {
  src: string;
  at: number;
}

export class SliccBrowser extends ModelElement {
  static properties = {
    ...ModelElement.properties,
    address: { state: true },
  };
  declare address: string;
  #shots = new Map<string, Preview & { key: string }>();
  #frames = new Map<string, BrowserFrame>();
  #queue = new Set<string>();
  #running = false;
  #focus: string | null = null;
  #driven = new Set<string>();
  #pulse = new Set<string>();
  #watching: {
    tabId: string;
    size: string;
    pixels: { width: number; height: number };
    stop: () => void;
  } | null = null;
  #ticker: ReturnType<typeof setInterval> | null = null;
  #width = 0;
  #copied: 'url' | 'failed' | null = null;
  #command: string | false | null = null;
  #last: string | null = null;
  #shown = actionPage;
  #anchor: number | null = null;
  #display = new Map<string, string>();
  #loading = new Map<string, string>();
  #intents = new IntentHold(() => this.requestUpdate());
  #said = '';
  #expanded = new ViewSet(this, 'browser');
  #chosen = new ViewState<string | null | undefined>(this, 'browser:tab', () => undefined);
  #scroll = new ViewScroll(this, 'browser:scroll', {
    scroller: () => this.renderRoot.querySelector<HTMLElement>('.cards')?.parentElement ?? null,
    rows: '.cards > li[data-id]',
    current: ".cards .window[aria-current='true']",
  });

  constructor() {
    super();
    this.address = '';
  }

  static styles = [
    unsafeCSS(link),
    reachStyles,
    controlStyles,
    css`
      :host {
        display: flex;
        flex-direction: column;
        height: 100%;
        min-height: 0;
        background: var(--swc-background-layer-2-color);
        color: var(--swc-neutral-content-color-default);
        font-family: var(--swc-sans-font-family-stack);
        font-size: var(--swc-font-size-75);
      }
      form {
        display: flex;
        align-items: center;
        gap: var(--swc-spacing-200);
        flex: none;
        padding: var(--swc-spacing-100) var(--swc-spacing-200) var(--swc-spacing-100) var(--swc-spacing-300);
        border-bottom: var(--swc-border-width-100) solid var(--swc-gray-200);
        background: var(--swc-background-layer-1-color);
      }
      swc-text-field {
        --swc-field-input-max-inline-size: 100%;
        flex: 1;
        width: auto;
        min-width: 0;
      }
      .scroll {
        flex: 1;
        min-height: 0;
        overflow: auto;
        container-type: inline-size;
      }
      ul,
      ol {
        margin: 0;
        padding: 0;
        list-style: none;
      }
      .cards {
        display: grid;
        grid-template-columns: minmax(0, 1fr);
        gap: var(--swc-spacing-200);
        padding: var(--swc-spacing-300);
      }
      .cards > li {
        position: relative;
        display: flex;
        flex-direction: column;
        border: var(--swc-border-width-100) solid var(--swc-gray-200);
        border-radius: var(--swc-corner-radius-medium-default);
        background: var(--swc-background-layer-1-color);
      }
      .cards > li:has(.window[aria-current='true']) {
        border-color: var(--swc-accent-visual-color);
        box-shadow: inset 0 0 0 var(--swc-border-width-100) var(--swc-accent-visual-color);
      }
      [data-pulse] {
        animation: pulse 1.2s ease-in-out 3;
      }
      @keyframes pulse {
        50% {
          box-shadow: 0 0 0 var(--swc-spacing-75) var(--swc-informative-subtle-background-color-default);
          border-color: var(--swc-informative-visual-color);
        }
      }
      @media (prefers-reduced-motion: reduce) {
        [data-pulse] {
          animation: none;
          border-color: var(--swc-informative-visual-color);
        }
      }
      .window {
        display: grid;
        grid-template-columns: var(--slicc-browser-thumb, 96px) minmax(0, 1fr);
        align-items: center;
        gap: var(--swc-spacing-300);
        width: 100%;
        padding: var(--swc-spacing-200);
        padding-inline-end: calc(var(--swc-component-height-100) + var(--swc-spacing-200));
        box-sizing: border-box;
        border: 0;
        border-radius: var(--swc-corner-radius-medium-default);
        background: none;
        color: inherit;
        font: inherit;
        text-align: start;
        cursor: pointer;
      }
      .window:hover {
        background: var(--swc-gray-100);
      }
      .window:focus-visible,
      .tabs button:focus-visible {
        outline: var(--swc-focus-indicator-thickness) solid var(--swc-focus-indicator-color);
        outline-offset: var(--swc-focus-ring-gap);
      }
      .thumb {
        display: grid;
        place-items: center;
        aspect-ratio: 16 / 10;
        overflow: hidden;
        border-radius: var(--swc-corner-radius-75);
        background: var(--swc-card-background-well-color);
      }
      .thumb img {
        width: 100%;
        height: 100%;
        object-fit: cover;
        object-position: left top;
      }
      .meta {
        display: flex;
        flex-direction: column;
        gap: var(--swc-spacing-75);
        min-width: 0;
      }
      .title {
        font-size: var(--swc-font-size-100);
        font-weight: var(--swc-bold-font-weight);
      }
      .title,
      .host,
      .driver,
      .url {
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
      }
      .host,
      .driver,
      .muted,
      figcaption,
      .who {
        color: var(--swc-neutral-subdued-content-color-default);
      }
      .state {
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        gap: var(--swc-spacing-100) var(--swc-spacing-200);
      }
      .cards .driving,
      .cards .driver {
        min-block-size: var(--swc-component-height-75);
        padding: 0 var(--swc-spacing-200) var(--swc-spacing-200);
      }
      .cards .driver {
        line-height: var(--swc-component-height-75);
      }
      .cards .driving {
        flex-wrap: nowrap;
      }
      .cards .driving swc-status-light {
        align-self: center;
        min-width: 0;
      }
      .cards .driving:has(+ .intent) {
        padding-block-end: var(--swc-spacing-50);
      }
      .cards .intent {
        padding: 0 var(--swc-spacing-200) var(--swc-spacing-200);
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
      }
      .cards .driving swc-status-light > span,
      .detail .driving swc-status-light > span {
        min-width: 0;
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
      }
      .cards .driving swc-button {
        flex: none;
      }
      .driving {
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        justify-content: space-between;
        gap: var(--swc-spacing-100) var(--swc-spacing-200);
        min-width: 0;
      }
      swc-close-button {
        position: absolute;
        inset-block-start: var(--swc-spacing-100);
        inset-inline-end: var(--swc-spacing-100);
        border-radius: var(--swc-corner-radius-medium-default);
        background: var(--swc-background-layer-1-color);
      }
      .note {
        padding: var(--swc-spacing-400);
        color: var(--swc-neutral-subdued-content-color-default);
      }
      .focused {
        display: grid;
        grid-template-columns: minmax(0, 1fr);
        gap: var(--swc-spacing-200);
        height: 100%;
        min-height: 0;
        padding: var(--swc-spacing-200);
        box-sizing: border-box;
      }
      .focused.wide {
        grid-template-columns: minmax(180px, 240px) minmax(0, 1fr);
        grid-template-rows: minmax(0, 1fr);
        align-items: stretch;
      }
      .detail {
        display: flex;
        flex-direction: column;
        gap: var(--swc-spacing-100);
        min-width: 0;
        min-height: 0;
        height: 100%;
      }
      .bar,
      .address {
        display: flex;
        align-items: center;
        gap: var(--swc-spacing-100);
        flex: none;
        min-width: 0;
      }
      .bar sp-picker {
        flex: 1;
        min-width: 0;
        max-width: 100%;
      }
      .address .url {
        flex: 1;
        min-width: 0;
        font-family: var(--swc-code-font-family-stack);
        color: var(--swc-neutral-subdued-content-color-default);
      }
      .detail .driving {
        flex: none;
        flex-wrap: nowrap;
        min-block-size: var(--swc-component-height-75);
      }
      .detail .driving swc-status-light {
        min-width: 0;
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
      .detail .driving swc-button {
        flex: none;
      }
      .detail figure {
        flex: 0 1 auto;
        width: 100%;
        max-height: min(50vh, 100%);
      }
      .detail .feed {
        display: flex;
        flex-direction: column;
        flex: 1 1 10rem;
        min-height: 8rem;
        min-width: 0;
      }
      .swc-Link {
        font-size: inherit;
      }
      .tabs {
        display: flex;
        flex-direction: column;
        gap: var(--swc-spacing-50);
        min-height: 0;
        overflow: auto;
        overscroll-behavior: contain;
      }
      .tabs button {
        display: grid;
        grid-template-columns: minmax(0, 1fr) auto;
        align-items: center;
        gap: 0 var(--swc-spacing-100);
        width: 100%;
        padding: var(--swc-spacing-100) var(--swc-spacing-200);
        border: var(--swc-border-width-100) solid transparent;
        border-radius: var(--swc-corner-radius-medium-default);
        background: none;
        color: inherit;
        font: inherit;
        text-align: start;
        cursor: pointer;
      }
      .tabs button:hover {
        background: var(--swc-gray-100);
      }
      .tabs button[aria-current='true'] {
        background: var(--swc-gray-200);
        font-weight: var(--swc-bold-font-weight);
      }
      .tabs .title {
        font-size: var(--swc-font-size-75);
      }
      .tabs .host {
        grid-column: 1;
        font-weight: normal;
      }
      .dot {
        display: inline-block;
        width: var(--swc-spacing-100);
        height: var(--swc-spacing-100);
        border-radius: 50%;
        background: var(--swc-informative-visual-color);
        font-size: 0;
      }
      figure {
        display: flex;
        flex-direction: column;
        gap: var(--swc-spacing-75);
        margin: 0;
        min-height: 0;
      }
      .frame {
        display: grid;
        place-items: center;
        box-sizing: border-box;
        aspect-ratio: 16 / 10;
        width: 100%;
        max-height: inherit;
        overflow: hidden;
        border: var(--swc-border-width-100) solid var(--swc-gray-200);
        border-radius: var(--swc-corner-radius-medium-default);
        background: var(--swc-card-background-well-color);
      }
      .frame img {
        width: 100%;
        height: 100%;
        object-fit: contain;
        pointer-events: none;
        user-select: none;
      }
      figcaption {
        flex: none;
        min-block-size: var(--swc-component-height-50);
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: var(--swc-spacing-200);
      }
      h3,
      summary {
        margin: var(--swc-spacing-200) 0 var(--swc-spacing-75);
        font-size: var(--swc-font-size-75);
        font-weight: var(--swc-bold-font-weight);
        color: var(--swc-heading-color);
      }
      summary {
        display: flex;
        align-items: center;
        gap: var(--swc-spacing-100);
        min-block-size: var(--swc-component-height-75);
        padding-inline: var(--swc-spacing-75);
        margin-inline: calc(-1 * var(--swc-spacing-75));
        border-radius: var(--swc-corner-radius-medium-default);
        list-style: none;
        cursor: pointer;
      }
      summary::-webkit-details-marker {
        display: none;
      }
      summary:hover {
        background: var(--swc-gray-100);
      }
      summary:focus-visible,
      .url-toggle:focus-visible,
      .actions:focus-visible {
        outline: var(--swc-focus-indicator-thickness) solid var(--swc-focus-indicator-color);
        outline-offset: var(--swc-focus-ring-gap);
      }
      .chevron {
        flex: none;
        color: var(--swc-neutral-subdued-content-color-default);
        transition: transform var(--swc-animation-duration-100);
      }
      details[open] > summary .chevron {
        transform: rotate(90deg);
      }
      .url-toggle[aria-expanded='true'] .chevron {
        transform: rotate(180deg);
      }
      :host(:dir(rtl)) details:not([open]) > summary .chevron {
        transform: scaleX(-1);
      }
      @media (prefers-reduced-motion: reduce) {
        .chevron {
          transition: none;
        }
      }
      .more {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: var(--swc-spacing-200);
        padding-block-end: var(--swc-spacing-75);
        color: var(--swc-neutral-subdued-content-color-default);
      }
      .url-toggle {
        display: inline-flex;
        align-self: flex-start;
        align-items: center;
        gap: var(--swc-spacing-50);
        max-width: 100%;
        margin: 0;
        padding: 0;
        border: 0;
        border-radius: var(--swc-corner-radius-small-default);
        background: none;
        color: inherit;
        font: inherit;
        text-align: start;
        cursor: pointer;
      }
      .url-toggle > span {
        min-width: 0;
      }
      .url-toggle:hover > span {
        text-decoration: underline;
      }
      .full {
        font-family: var(--swc-code-font-family-stack);
        color: var(--swc-neutral-subdued-content-color-default);
        overflow-wrap: anywhere;
        white-space: normal;
        user-select: text;
      }
      .feed h3,
      .feed .more {
        flex: none;
      }
      .actions {
        display: flex;
        flex-direction: column;
        flex: 1;
        min-height: 0;
        overflow: auto;
      }
      .actions li {
        display: grid;
        grid-template-columns: var(--swc-spacing-400) minmax(0, 1fr) auto;
        align-items: start;
        gap: var(--swc-spacing-200);
        padding: var(--swc-spacing-75) 0;
        border-bottom: var(--swc-border-width-100) solid var(--swc-gray-200);
        --swc-icon-color: var(--swc-neutral-subdued-content-color-default);
      }
      .actions li > :first-child {
        display: grid;
        place-items: center;
        min-height: var(--swc-line-height-200);
      }
      .what {
        display: flex;
        flex-direction: column;
        gap: var(--swc-spacing-50);
        min-width: 0;
        overflow-wrap: anywhere;
      }
      .steps {
        display: flex;
        flex-direction: column;
        gap: var(--swc-spacing-50);
        color: var(--swc-neutral-subdued-content-color-default);
      }
      .step {
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        gap: 0 var(--swc-spacing-75);
        min-width: 0;
      }
      .step .full,
      .step .failure {
        flex-basis: 100%;
      }
      .step .failure {
        display: flex;
        align-items: center;
        gap: var(--swc-spacing-75);
      }
      .step .count {
        margin-inline-start: 0;
      }
      .count {
        margin-inline-start: var(--swc-spacing-100);
        color: var(--swc-neutral-subdued-content-color-default);
        font-weight: var(--swc-bold-font-weight);
      }
      .actions .failure {
        color: var(--swc-negative-content-color-default);
      }
      [data-status='failed'] {
        --swc-icon-color: var(--swc-negative-content-color-default);
      }
      .who {
        white-space: nowrap;
      }
      .offline {
        display: flex;
        flex-direction: column;
        align-items: center;
        gap: var(--swc-spacing-300);
        padding: var(--swc-spacing-500) var(--swc-spacing-400);
      }
      .offline svg {
        width: 96px;
        fill: none;
        color: var(--swc-neutral-subdued-content-color-default);
      }
      .reach {
        display: flex;
        flex-direction: column;
        gap: var(--swc-spacing-200);
        max-width: 28rem;
      }
      .reach p {
        margin: 0;
      }
      .error {
        display: flex;
        align-items: flex-start;
        gap: var(--swc-spacing-100);
        padding: var(--swc-spacing-200);
        border-radius: var(--swc-corner-radius-medium-default);
        background: var(--swc-negative-subtle-background-color-default);
        --swc-icon-color: var(--swc-negative-content-color-default);
      }
      @container (min-width: 480px) {
        .cards {
          grid-template-columns: repeat(auto-fill, minmax(var(--swc-card-default-width-small), 1fr));
          gap: var(--swc-spacing-300);
        }
        .cards .window {
          grid-template-columns: minmax(0, 1fr);
          align-items: start;
          align-content: start;
          height: 100%;
          padding: var(--swc-spacing-200);
        }
        .cards > li {
          justify-content: space-between;
        }
      }
    `,
  ];

  protected subscribe(model: SliccModel): Array<() => void> {
    this.#shots.clear();
    this.#frames.clear();
    this.#display.clear();
    this.#loading.clear();
    this.#pulse.clear();
    this.#intents.clear();
    this.#shown = actionPage;
    const tabs = model.browser.list();
    this.#driven = new Set(tabs.filter((tab) => tab.controlled).map((tab) => tab.id));
    this.#focus = this.#latest(model, tabs);
    this.#intend();
    this.#said = '';
    this.#stale();
    const timer = setInterval(() => this.#tick(), refresh);
    const resize = new ResizeObserver(([entry]) => {
      this.#width = entry?.contentRect.width ?? 0;
      this.requestUpdate();
    });
    resize.observe(this);
    const visibility = () => this.requestUpdate();
    document.addEventListener('visibilitychange', visibility);
    return [
      model.browser.on('tabs', () => this.#tabs()),
      model.browser.on('active', (id) => {
        if (id) this.#request(id);
        this.requestUpdate();
      }),
      model.browser.on('action', (event) => {
        const action = event as BrowserAction;
        if (action.tabId && action.status !== 'running') this.#request(action.tabId);
        this.requestUpdate();
      }),
      model.browser.on('frame', (event) => {
        const frame = event as BrowserFrame;
        this.#frames.set(frame.tabId, frame);
        this.requestUpdate();
      }),
      ...(model.network ? [model.network.on('network', () => this.requestUpdate())] : []),
      ...onWatch(model, () => this.requestUpdate()),
      () => clearInterval(timer),
      () => resize.disconnect(),
      () => document.removeEventListener('visibilitychange', visibility),
      () => this.#settle(null),
      () => this.#still(),
      () => this.#intents.clear(),
    ];
  }

  focus(): void {
    void this.updateComplete.then(() =>
      this.focusOn(
        '[data-action="all-tabs"]',
        '.window[aria-current="true"]',
        '.window',
        'form swc-button',
        '[data-action="copy-command"]'
      )
    );
  }

  #latest(model: SliccModel, tabs: readonly BrowserTab[]): string | null {
    const driven = tabs.filter((tab) => tab.controlled);
    const at = (tab: BrowserTab) =>
      Math.max(-1, ...(model.browser.actions?.(tab.id) ?? []).map((action) => action.at));
    return driven.sort((a, b) => at(b) - at(a))[0]?.id ?? null;
  }

  #tabs(): void {
    const tabs = this.model?.browser.list() ?? [];
    const driven = new Set(tabs.filter((tab) => tab.controlled).map((tab) => tab.id));
    for (const id of driven) if (!this.#driven.has(id) && id !== this.#focus) this.#pulse.add(id);
    for (const id of this.#pulse) if (!driven.has(id)) this.#pulse.delete(id);
    this.#driven = driven;
    const ids = new Set(tabs.map((tab) => tab.id));
    for (const id of this.#frames.keys()) if (!ids.has(id)) this.#frames.delete(id);
    if (this.#focus && !ids.has(this.#focus)) {
      this.#show(null);
      this.#chosen.value = undefined;
    }
    this.#stale();
    this.requestUpdate();
  }

  #key(tab: BrowserTab): string {
    return `${tab.url} ${tab.status}`;
  }

  #stale(): void {
    const tabs = this.model?.browser.list() ?? [];
    const live = new Set(tabs.map((tab) => tab.id));
    for (const id of this.#shots.keys()) if (!live.has(id)) this.#shots.delete(id);
    for (const tab of tabs)
      if (this.#shots.get(tab.id)?.key !== this.#key(tab)) this.#request(tab.id);
  }

  #visible(): boolean {
    return !document.hidden && this.isConnected && this.#width > 0;
  }

  #tick(): void {
    if (this.#running || !this.#visible()) return;
    for (const tab of this.model?.browser.list() ?? []) this.#request(tab.id);
  }

  #request(id: string): void {
    if (this.#watching?.tabId === id) return;
    this.#queue.add(id);
    if (!this.#running) void this.#drain();
  }

  async #drain(): Promise<void> {
    this.#running = true;
    while (this.#queue.size > 0) {
      const id = this.#queue.values().next().value as string;
      this.#queue.delete(id);
      const model = this.model;
      const tab = model?.browser.list().find((candidate) => candidate.id === id);
      if (!model || !tab) continue;
      const key = this.#key(tab);
      try {
        const src = await model.browser.screenshot(id);
        const now = model.browser.list().find((candidate) => candidate.id === id);
        if (this.model === model && now && this.#key(now) === key && this.#watching?.tabId !== id) {
          this.#shots.set(id, { key, src, at: Date.now() });
          this.requestUpdate();
        }
      } catch {}
    }
    this.#running = false;
  }

  #image(id: string): Preview | null {
    return pickImage(this.#frames.get(id), this.#shots.get(id), this.#watching?.tabId === id);
  }

  #hold(id: string, src: string): string {
    const shown = this.#display.get(id);
    if (shown === src) return src;
    if (!shown) {
      this.#display.set(id, src);
      return src;
    }
    if (this.#loading.get(id) === src) return shown;
    this.#loading.set(id, src);
    const probe = document.createElement('img');
    probe.onload = () => {
      if (this.#loading.get(id) !== src) return;
      this.#loading.delete(id);
      this.#display.set(id, src);
      this.requestUpdate();
    };
    probe.src = src;
    return shown;
  }

  #show(id: string | null): void {
    this.#chosen.value = id;
    this.#visit(id);
    this.requestUpdate();
  }

  #visit(id: string | null): void {
    this.#focus = id;
    this.#copied = null;
    this.#shown = actionPage;
    this.#said = '';
    if (id) this.#pulse.delete(id);
  }

  protected willUpdate(changed: PropertyValues): void {
    super.willUpdate(changed);
    const chosen = this.#chosen.value;
    if (
      chosen !== undefined &&
      chosen !== this.#focus &&
      (chosen === null || this.model?.browser.list().some((tab) => tab.id === chosen))
    )
      this.#visit(chosen);
    this.#intend();
  }

  #intend(): void {
    const port = this.model?.browser;
    const tabs = (port?.list() ?? []).filter((tab) => tab.controlled && tab.agentId);
    this.#intents.keep(new Set(tabs.map((tab) => this.#driver(tab))));
    for (const tab of tabs)
      if (
        this.#intents.set(
          this.#driver(tab),
          currentIntent(port?.actions?.(tab.id) ?? [], tab.agentId as string)
        ) &&
        tab.id === this.#focus
      )
        this.#said = this.#intents.shown(this.#driver(tab));
    const focused = tabs.find((tab) => tab.id === this.#focus);
    if (!focused || !this.#intents.shown(this.#driver(focused))) this.#said = '';
  }

  #driver(tab: BrowserTab): string {
    return `${tab.id} ${tab.agentId}`;
  }

  #focused(): BrowserTab | undefined {
    return this.model?.browser.list().find((tab) => tab.id === this.#focus);
  }

  protected updated(): void {
    const tab = this.#focused();
    const visible = this.#visible();
    this.#settle(visible && tab?.controlled && this.model?.browser.watch ? tab.id : null);
    if (visible && tab && !this.#ticker)
      this.#ticker = setInterval(() => this.requestUpdate(), 1000);
    if (!(visible && tab)) this.#still();
    const list = this.renderRoot.querySelector('.actions') as HTMLElement | null;
    const head = list?.firstElementChild?.getAttribute('data-action-id') ?? null;
    if (list && this.#anchor !== null) list.scrollTop = this.#anchor;
    else if (list && head !== this.#last) list.scrollTop = 0;
    this.#anchor = null;
    this.#last = head;
  }

  #still(): void {
    if (this.#ticker) clearInterval(this.#ticker);
    this.#ticker = null;
  }

  #settle(id: string | null): void {
    if (!id) {
      this.#watching?.stop();
      this.#watching = null;
      return;
    }
    const box = this.renderRoot.querySelector('.frame')?.getBoundingClientRect();
    const area = box ? { width: box.width, height: box.height } : null;
    const prior = this.#watching?.tabId === id ? this.#watching.pixels : null;
    const sized = frameSize(area, globalThis.devicePixelRatio || 1, prior);
    const key = sized?.key ?? (this.#watching?.tabId === id ? this.#watching.size : '');
    const pixels = sized
      ? { width: sized.width, height: sized.height }
      : this.#watching?.tabId === id
        ? this.#watching.pixels
        : { width: 0, height: 0 };
    if (this.#watching?.tabId === id && this.#watching.size === key) return;
    this.#watching?.stop();
    this.#watching = {
      tabId: id,
      size: key,
      pixels,
      stop: (this.model as SliccModel).browser.watch?.(
        id,
        sized ? { width: sized.width, height: sized.height } : undefined
      ) as () => void,
    };
  }

  #open(): void {
    const url = normalize(this.address);
    if (!this.model || url === 'https://') return;
    this.model.browser.open(url);
    this.address = '';
  }

  #submit(event: Event): void {
    event.preventDefault();
    this.#open();
  }

  #keydown(event: KeyboardEvent): void {
    if (event.key === 'Enter') this.#submit(event);
  }

  #stop(agentId: string, refocus: string): void {
    this.model?.agent.stop(agentId);
    void this.updateComplete.then(() => this.focusOn(refocus, '[data-action="all-tabs"]'));
  }

  async #copy(url: string): Promise<void> {
    this.#copied = (await copyText(url)) ? 'url' : 'failed';
    this.requestUpdate();
  }

  async #copyCommand(text: string): Promise<void> {
    this.#command = (await copyText(text)) && text;
    this.requestUpdate();
  }

  #who(tab: BrowserTab): string {
    return tab.agentId
      ? `${agentName(this.model as SliccModel, tab.agentId)} is using this tab`
      : 'In use';
  }

  #intent(text: string): TemplateResult {
    return html`<span class="intent" title=${displayLabel(text)}>${labelText(text)}</span>`;
  }

  #stopButton(tab: BrowserTab, refocus: string): TemplateResult | typeof nothing {
    if (!tab.agentId || watchOnly(this.model)) return nothing;
    const agentId = tab.agentId;
    return html`<swc-button size="s" variant="secondary" data-action="stop-agent" @click=${() => this.#stop(agentId, refocus)}>Stop ${agentName(this.model as SliccModel, agentId)}</swc-button>`;
  }

  #card(tab: BrowserTab, active: string | null): TemplateResult {
    const model = this.model as SliccModel;
    const shot = this.#image(tab.id)?.src;
    const current = tab.id === active;
    const loading = tab.status === 'loading';
    const intent = this.#intents.shown(this.#driver(tab));
    const label = intent ? this.#intent(intent) : nothing;
    const driving = html`<div class="driving"><swc-status-light size="s" variant="info" title=${this.#who(tab)}><span>${this.#who(tab)}</span></swc-status-light>${this.#stopButton(tab, `li[data-id="${tab.id}"] .window`)}</div>${label}`;
    return html`<li data-id=${tab.id} ?data-controlled=${tab.controlled} ?data-pulse=${this.#pulse.has(tab.id)}>
      <button class="window" aria-current=${current ? 'true' : 'false'} title=${tab.url} @click=${() => this.#show(tab.id)}>
        <span class="thumb">
          ${
            shot
              ? html`<img src=${shot} alt="" />`
              : html`<swc-progress-circle size="s" label="Loading preview"></swc-progress-circle>`
          }
        </span>
        <span class="meta">
          <span class="title">${tab.title}</span>
          <span class="host">${host(tab.url)}</span>
          <span class="state">
            ${loading ? html`<swc-status-light size="s" variant="notice">Loading</swc-status-light>` : nothing}
            ${current ? html`<swc-badge size="s" variant="accent" subtle>Active</swc-badge>` : nothing}
          </span>
        </span>
      </button>
      ${
        tab.controlled
          ? driving
          : tab.agentId
            ? html`<span class="driver">Last used by ${agentName(model, tab.agentId)}</span>`
            : nothing
      }
      <swc-close-button size="m" accessible-label=${`Close ${tab.title}`} @click=${() => model.browser.close(tab.id)}></swc-close-button>
    </li>`;
  }

  #overview(tabs: readonly BrowserTab[]): TemplateResult {
    const active = this.model?.browser.active() ?? null;
    return html`<form @submit=${this.#submit}>
        <swc-text-field
          size="s"
          accessible-label="Open URL"
          placeholder="Open a URL"
          .value=${this.address}
          @input=${(event: Event) => {
            this.address = (event.target as HTMLInputElement).value;
          }}
          @keydown=${this.#keydown}
        ></swc-text-field>
        <swc-button size="s" variant="secondary" @click=${() => this.#open()}>Open</swc-button>
      </form>
      <div class="scroll">
        ${
          tabs.length
            ? html`<ul class="cards" aria-label="Browser tabs">${tabs.map((tab) => this.#card(tab, active))}</ul>`
            : html`<div class="note">No browser tabs open.</div>`
        }
      </div>`;
  }

  #picker(tabs: readonly BrowserTab[], tab: BrowserTab): TemplateResult {
    return html`<sp-picker size="s" label="Tab" .value=${live(tab.id)} @change=${(event: Event) => this.#show((event.target as HTMLElement & { value: string }).value)}>
      ${tabs.map(
        (item) => html`<sp-menu-item value=${item.id}>
          <swc-icon-globe-grid slot="icon"></swc-icon-globe-grid>${item.title}<span slot="description">${host(item.url)}</span>${
            item.controlled
              ? html`<span slot="value" class="dot" data-driven>In use</span>`
              : nothing
          }
        </sp-menu-item>`
      )}
    </sp-picker>`;
  }

  #list(tabs: readonly BrowserTab[], tab: BrowserTab): TemplateResult {
    return html`<ul class="tabs" aria-label="Browser tabs">
      ${tabs.map(
        (
          item
        ) => html`<li data-id=${item.id} ?data-controlled=${item.controlled} ?data-pulse=${this.#pulse.has(item.id)}>
          <button aria-current=${item.id === tab.id ? 'true' : 'false'} title=${item.url} @click=${() => this.#show(item.id)}>
            <span class="title">${item.title}</span>${item.controlled ? html`<span class="dot" data-driven>In use</span>` : nothing}
            <span class="host">${host(item.url)}</span>
          </button>
        </li>`
      )}
    </ul>`;
  }

  #view(tab: BrowserTab): TemplateResult {
    const image = this.#image(tab.id);
    const now = Date.now();
    const liveFrame =
      !!image &&
      this.#watching?.tabId === tab.id &&
      this.#frames.get(tab.id) === image &&
      now - image.at < fresh;
    const view = !image ? 'none' : liveFrame ? 'live' : 'shot';
    const src = image ? this.#hold(tab.id, image.src) : null;
    return html`<figure data-view=${view}>
      <div class="frame">
        ${
          src
            ? html`<img src=${src} alt=${`${tab.title}, as the agent sees it`} draggable="false" />`
            : html`<swc-progress-circle size="m" label="Loading preview"></swc-progress-circle>`
        }
      </div>
      <figcaption>
        ${
          view === 'live'
            ? html`<swc-status-light size="s" variant="positive">Live</swc-status-light>`
            : html`<span>${image ? since(image.at, now) : 'No preview yet'}</span>`
        }
        <span>Watching only</span>
      </figcaption>
    </figure>`;
  }

  #more(total: number): void {
    const list = this.renderRoot.querySelector('.actions') as HTMLElement;
    this.#anchor = list.scrollTop;
    this.#shown += actionPage;
    const done = this.#shown >= total;
    void this.updateComplete.then(() => {
      if (done) this.focusOn('.actions');
    });
    this.requestUpdate();
  }

  #toggle(id: string): void {
    this.#expanded.toggle(id);
  }

  #what(action: BrowserAction): TemplateResult {
    const url = linked.has(action.kind) ? action.value : undefined;
    if (!url) return html`<span>${describe(action)}</span>`;
    const open = this.#expanded.has(action.id);
    return html`<button class="url-toggle" data-action="action-url" aria-expanded=${open ? 'true' : 'false'} aria-controls=${`url-${action.id}`} @click=${() => this.#toggle(action.id)}><span>${describe(action)}</span><swc-icon-chevron-down class="chevron" size="s" aria-hidden="true"></swc-icon-chevron-down></button>${open ? html`<span class="full" id=${`url-${action.id}`}>${url}</span>` : nothing}`;
  }

  #step({ action, count }: FoldedAction): TemplateResult {
    const failed = action.status === 'failed';
    const url = linked.has(action.kind) ? action.value : undefined;
    return html`<span class="step" data-step-id=${action.id} data-kind=${action.kind} data-status=${action.status} title=${url ?? nothing}>${this.#what(action)}${
      count > 1 ? html`<span class="count">×${count}</span>` : nothing
    }${
      failed
        ? html`<span class="failure"><swc-icon-alert-triangle size="s" accessible-label=${action.error ? 'Failed' : nothing}></swc-icon-alert-triangle>${action.error || 'Failed'}</span>`
        : nothing
    }</span>`;
  }

  #row({ action, count, intent, steps }: FoldedAction): TemplateResult {
    const failed = action.status === 'failed';
    const url = linked.has(action.kind) && !intent ? action.value : undefined;
    return html`<li data-action-id=${action.id} data-kind=${action.kind} data-status=${action.status} ?data-group=${count > 1 && !intent} ?data-intent=${!!intent} title=${url ?? nothing}>
      <span>${
        action.status === 'running'
          ? html`<swc-progress-circle size="s" indeterminate label="Running"></swc-progress-circle>`
          : failed && !intent
            ? html`<swc-icon-alert-triangle size="s" accessible-label="Failed"></swc-icon-alert-triangle>`
            : icons[action.kind]
      }</span>
      ${
        intent
          ? html`<span class="what">${this.#intent(intent)}<span class="steps">${(steps as FoldedAction[]).map((step) => this.#step(step))}</span></span>`
          : html`<span class="what">${this.#what(action)}${
              count > 1 ? html`<span class="count">×${count}</span>` : nothing
            }${failed && action.error ? html`<span class="failure">${action.error}</span>` : nothing}</span>`
      }
      <span class="who">${agentName(this.model as SliccModel, action.agentId)} ${time(action.at)}</span>
    </li>`;
  }

  #actions(tab: BrowserTab): TemplateResult | typeof nothing {
    const port = (this.model as SliccModel).browser;
    if (!port.actions) return nothing;
    const all = port
      .actions()
      .filter(
        (action) =>
          action.tabId === tab.id ||
          (action.tabId === null && action.agentId !== null && action.agentId === tab.agentId)
      );
    if (!all.length)
      return html`<div class="feed"><h3>Recent actions</h3><p class="muted" data-actions="none">No actions yet.</p></div>`;
    const actions = recentActions(all, this.#shown);
    const folded = foldActions(actions);
    const more =
      all.length > actions.length
        ? html`<div class="more"><span>Showing the latest ${actions.length} of ${all.length}</span><swc-button size="s" variant="secondary" fill-style="outline" data-action="more-actions" @click=${() => this.#more(all.length)}>Show more</swc-button></div>`
        : nothing;
    return html`<div class="feed">
      <h3>Recent actions</h3>
      ${more}
      <ol class="actions" aria-label="Recent actions" tabindex="0">${folded.map((item) => this.#row(item))}</ol>
    </div>`;
  }

  #detail(tabs: readonly BrowserTab[], tab: BrowserTab): TemplateResult {
    const narrow = this.#width < narrowWidth;
    const wide = this.#width >= wideWidth;
    const copy =
      this.#copied === 'url' ? 'Copied' : this.#copied === 'failed' ? 'Couldn’t copy' : 'Copy';
    const watching = tab.controlled
      ? tab.agentId
        ? `Watching ${agentName(this.model as SliccModel, tab.agentId)}`
        : 'In use'
      : 'No agent is using this tab';
    const intent = this.#intents.shown(this.#driver(tab));
    return html`<div class=${`focused${wide ? ' wide' : ''}${narrow ? ' narrow' : ''}`}>
      ${wide ? this.#list(tabs, tab) : nothing}
      <section class="detail" aria-label=${tab.title}>
        <div class="bar">
          <swc-action-button size="s" quiet data-action="all-tabs" @click=${(event: MouseEvent) => {
            this.#show(null);
            void this.updateComplete.then(() =>
              this.focusWith({ focusVisible: event.detail === 0 }, '.window')
            );
          }}><swc-icon-chevron-left slot="icon"></swc-icon-chevron-left>All tabs (${tabs.length})</swc-action-button>
          ${wide ? nothing : this.#picker(tabs, tab)}
        </div>
        <div class="address">
          <span class="url" title=${tab.url}>${narrow ? place(tab.url) : tab.url}</span>
          <swc-action-button size="s" quiet data-action="copy-url" accessible-label=${copy === 'Copy' ? 'Copy URL' : copy} @click=${() => this.#copy(tab.url)}><swc-icon-copy slot="icon"></swc-icon-copy>${narrow ? nothing : copy}</swc-action-button>
          <swc-action-button size="s" quiet data-action="open-tab" accessible-label="Show in the browser" @click=${() => this.model?.browser.activate(tab.id)}><swc-icon-open-in slot="icon"></swc-icon-open-in>${narrow ? nothing : 'Open'}</swc-action-button>
        </div>
        <div class="driving" data-driving=${tab.controlled ? (tab.agentId ? 'agent' : 'user') : 'none'}>
          ${
            intent
              ? html`<swc-status-light size="m" variant="info" title=${`${watching} · ${displayLabel(intent)}`}><span>${watching} <span aria-hidden="true">·</span> ${this.#intent(intent)}</span></swc-status-light>`
              : html`<swc-status-light size="m" variant=${tab.controlled ? 'info' : 'neutral'}>${watching}</swc-status-light>`
          }
          ${tab.controlled ? this.#stopButton(tab, '[data-action="all-tabs"]') : nothing}
        </div>
        <span class="sr" role="status" aria-live="polite" data-intent-announce>${labelText(this.#said)}</span>
        ${this.#view(tab)}
        ${this.#actions(tab)}
      </section>
    </div>`;
  }

  #offline(): TemplateResult {
    const status = this.model?.network?.status();
    return html`<div class="scroll"><div class="offline" data-browser="none">
      <swc-illustrated-message>
        ${offline}
        <h2 slot="heading">Browser control isn’t connected</h2>
        <span slot="description">Agents can’t open or use browser tabs yet.</span>
      </swc-illustrated-message>
      <div class="reach">${reach({
        intro: 'Install the SLICC extension, or run slicc on this computer.',
        extensionUrl: status?.extensionUrl,
        copied: this.#command || null,
        uncopied: this.#command === false,
        copy: (text) => this.#copyCommand(text),
      })}</div>
    </div></div>`;
  }

  render(): TemplateResult {
    const tabs = this.model?.browser.list() ?? [];
    if (!tabs.length && this.model?.network?.status().browser?.via === null) return this.#offline();
    const tab = tabs.find((candidate) => candidate.id === this.#focus);
    return tab ? this.#detail(tabs, tab) : this.#overview(tabs);
  }
}
