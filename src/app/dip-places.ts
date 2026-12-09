import '@adobe/spectrum-wc/components/action-button/swc-action-button.js';
import { css, html, nothing, type TemplateResult } from 'lit';
import { Emitter } from '../model/emitter.ts';
import type { DipRef, Message } from '../model/types.ts';
import { dipTitle } from './dip.ts';
import { keep } from './keep.ts';
import { type DipSurface, dipBlocks } from './markdown.ts';

export const dipAwayKey = 'slicc-ui.dips-away';
export const dipAwayLimit = 256;
export const dipTools = 4;
export const dipToolIcon = 'sparkles';
export const toolTitle = 'Tools';
export const askTitle = 'Question';

export interface PlacedDip extends DipRef {
  source: string;
  surface: DipSurface;
}

export type PlaceState = 'preview' | 'live' | 'away' | 'sent' | 'past';

export interface DipPlaces {
  composer: string | null;
  toolbar: boolean;
  tools: ReadonlySet<string>;
  away: DipAway;
  open(key: string): void;
}

export function placeKey(ref: DipRef): string {
  return `${ref.agentId}/${ref.messageId}/${ref.index}`;
}

export function dipIcon(source: string): string {
  const href =
    /<link\b[^>]*\brel=["']icon["'][^>]*\bhref=["']([^"']+)["']/i.exec(source)?.[1] ??
    /<link\b[^>]*\bhref=["']([^"']+)["'][^>]*\brel=["']icon["']/i.exec(source)?.[1];
  return href && /^[a-z0-9-]{1,64}$/.test(href) ? href : dipToolIcon;
}

export function replyDips(message: Message, agentId: string): PlacedDip[] {
  if (message.role !== 'assistant' || message.status !== 'done') return [];
  const found: PlacedDip[] = [];
  let index = 0;
  for (const part of message.parts) {
    if (part.type !== 'text') continue;
    for (const block of dipBlocks(part.text)) {
      if (block.closed)
        found.push({
          agentId,
          messageId: message.id,
          index,
          source: block.source,
          surface: block.surface,
        });
      index++;
    }
  }
  return found;
}

export function askingDip(messages: readonly Message[], agentId: string): PlacedDip | null {
  const last = messages.findLast((message) => message.role !== 'system');
  const dips = last ? replyDips(last, agentId) : [];
  return dips.findLast((dip) => dip.surface === 'composer') ?? null;
}

export function toolDips(
  messages: readonly Message[],
  agentId: string,
  away: DipAway
): PlacedDip[] {
  const latest = new Map<string, PlacedDip>();
  const first = new Map<string, number>();
  for (const message of messages)
    for (const dip of replyDips(message, agentId)) {
      if (dip.surface !== 'toolbar') continue;
      const title = dipTitle(dip.source, toolTitle);
      if (!first.has(title)) first.set(title, first.size);
      latest.delete(title);
      latest.set(title, dip);
    }
  return [...latest]
    .filter(([, dip]) => !away.has(placeKey(dip)))
    .slice(-dipTools)
    .sort(([a], [b]) => first.get(a)! - first.get(b)!)
    .map(([, dip]) => dip);
}

export class DipAway extends Emitter<{ change: null }> {
  key = dipAwayKey;
  #away = new Set<string>();
  #sent = new Set<string>();
  #storage: Storage | null = null;

  load(storage: Storage | null): void {
    this.#storage = storage;
    try {
      const saved = JSON.parse(storage?.getItem(this.key) ?? '[]');
      const keys = Array.isArray(saved) ? saved.filter((key) => typeof key === 'string') : [];
      this.#away = new Set(keys.slice(-dipAwayLimit));
    } catch {
      this.#away = new Set();
    }
    this.emit('change', null);
  }

  has(key: string): boolean {
    return this.#away.has(key);
  }

  sent(key: string): boolean {
    return this.#sent.has(key);
  }

  put(key: string): void {
    if (this.#away.has(key)) return;
    this.#away.add(key);
    if (this.#away.size > dipAwayLimit) this.#away.delete(this.#away.values().next().value!);
    this.#save();
  }

  back(key: string): void {
    if (!this.#away.delete(key)) return;
    this.#save();
  }

  send(key: string): void {
    this.#sent.add(key);
    this.emit('change', null);
  }

  #save(): void {
    keep(this.#storage, this.key, JSON.stringify([...this.#away]));
    this.emit('change', null);
  }
}

export function awayOf(node: Node): DipAway | null {
  let current: Node | null = node;
  while (current) {
    const found = (current as Node & { dipAway?: unknown }).dipAway;
    if (found instanceof DipAway) return found;
    current = current.parentNode ?? (current as ShadowRoot).host ?? null;
  }
  return null;
}

export function placeState(dip: PlacedDip, places: DipPlaces, preview: boolean): PlaceState {
  const key = placeKey(dip);
  if (preview) return 'preview';
  if (dip.surface === 'toolbar')
    return places.tools.has(key) ? 'live' : places.away.has(key) ? 'away' : 'past';
  if (places.away.sent(key)) return 'sent';
  if (places.composer !== key) return 'past';
  return places.away.has(key) ? 'away' : 'live';
}

const words: Record<'composer' | 'toolbar', Partial<Record<PlaceState, string>>> = {
  composer: {
    preview: 'Opens in the composer when the reply is done',
    live: 'In the composer',
    away: 'Dismissed',
    sent: 'Sent',
    past: 'Asked in the composer',
  },
  toolbar: {
    preview: 'Goes in the toolbar when the reply is done',
    live: 'In the toolbar',
    away: 'Removed from the toolbar',
    past: 'No longer in the toolbar',
  },
};

export function dipPlace(dip: PlacedDip, places: DipPlaces, preview: boolean): TemplateResult {
  const surface = dip.surface as 'composer' | 'toolbar';
  const state = placeState(dip, places, preview);
  const key = placeKey(dip);
  const title = dipTitle(dip.source, surface === 'composer' ? askTitle : toolTitle);
  const action =
    state === 'away'
      ? html`<swc-action-button size="s" quiet data-action="restore-dip" @click=${() => places.away.back(key)}>${surface === 'composer' ? 'Show again' : 'Add back'}</swc-action-button>`
      : surface === 'toolbar' && state === 'live'
        ? html`<swc-action-button size="s" quiet data-action="open-toolbar-dip" @click=${() => places.open(key)}>Open</swc-action-button>`
        : nothing;
  return html`<div class="dip-place" data-dip=${dip.index} data-dip-surface=${surface} data-state=${state} .source=${dip.source}>
    <slicc-lucide name=${surface === 'composer' ? 'message-square-text' : dipIcon(dip.source)} aria-hidden="true"></slicc-lucide>
    <span class="dip-place-text"><strong>${title}</strong> · ${words[surface][state]}</span>
    ${action}
  </div>`;
}

export const dipPlaceCss = css`
  .dip-place {
    display: flex;
    align-items: center;
    gap: var(--swc-spacing-100);
    margin: var(--swc-spacing-200) 0;
    padding: var(--swc-spacing-75) var(--swc-spacing-100) var(--swc-spacing-75) var(--swc-spacing-200);
    min-block-size: var(--swc-component-height-100);
    border: var(--swc-border-width-100) dashed var(--swc-gray-300);
    border-radius: var(--swc-corner-radius-medium-default);
    color: var(--swc-neutral-subdued-content-color-default);
    font-size: var(--swc-font-size-75);
  }
  .dip-place slicc-lucide {
    flex: none;
    width: 16px;
    height: 16px;
  }
  .dip-place-text {
    flex: 1;
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .dip-place strong {
    color: var(--swc-neutral-content-color-default);
  }
  .dip-place swc-action-button {
    flex: none;
  }
`;
