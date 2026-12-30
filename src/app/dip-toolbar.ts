import '@adobe/spectrum-wc/components/action-button/swc-action-button.js';
import '@adobe/spectrum-wc/components/popover/swc-popover.js';
import '@adobe/spectrum-wc/components/tooltip/swc-tooltip.js';
import { css, html, nothing, type PropertyValues, type TemplateResult } from 'lit';
import { keyed } from 'lit/directives/keyed.js';
import { repeat } from 'lit/directives/repeat.js';
import type { Message, SliccModel } from '../model/types.ts';
import { ModelElement, shared } from './base.ts';
import { dipTitle } from './dip.ts';
import {
  awayOf,
  DipAway,
  dipIcon,
  dipToolIcon,
  type PlacedDip,
  placeKey,
  toolDips,
  toolTitle,
} from './dip-places.ts';
import { onWatch, watchOnly } from './follow.ts';
import { agentLabel } from './hidden-text.ts';
import { own, quietTip, wakeTip } from './popover-tip.ts';

type Toggle = HTMLElement & { open: boolean; updateComplete: Promise<boolean> };

export const stacked = 'all';

export function toolbarAgent(model: SliccModel | null, agentId: string): boolean {
  const agent = model?.agent.list().find((candidate) => candidate.id === agentId);
  return (
    agent?.kind === 'cone' &&
    !agent.frozen &&
    !!model?.sprinkles.dip &&
    !model.seat &&
    !watchOnly(model)
  );
}

export function placedTools(model: SliccModel | null, agentId: string, away: DipAway): PlacedDip[] {
  if (!toolbarAgent(model, agentId)) return [];
  return toolDips((model as SliccModel).agent.messages(agentId), agentId, away);
}

export class SliccDipToolbar extends ModelElement {
  static properties = {
    ...ModelElement.properties,
    agent: {},
    compact: { type: Boolean, reflect: true },
  };
  declare agent: string;
  declare compact: boolean;

  constructor() {
    super();
    this.agent = '';
    this.compact = false;
  }

  static styles = [
    shared,
    css`
      :host {
        display: contents;
      }
      .tools {
        display: flex;
        flex: none;
        align-items: center;
        gap: var(--swc-spacing-50);
        padding-inline: var(--swc-spacing-100);
        border-inline-start: var(--swc-border-width-100) solid var(--swc-gray-200);
      }
      :host([compact]) .tools {
        gap: 0;
        padding-inline: var(--swc-spacing-50) 0;
      }
      .tool-menu {
        display: flex;
        flex-direction: column;
        inline-size: min(300px, calc(100vw - 32px));
      }
      .tool-menu slicc-dip::part(frame) {
        border: 0;
        border-radius: 0;
        background: transparent;
      }
      .tool-stack {
        display: flex;
        flex-direction: column;
        inline-size: min(320px, calc(100vw - 32px));
        max-block-size: min(70vh, 600px);
        overflow-y: auto;
      }
      .tool-section + .tool-section {
        border-block-start: var(--swc-border-width-100) solid var(--swc-gray-200);
      }
      .tool-title {
        display: flex;
        align-items: center;
        gap: var(--swc-spacing-100);
        padding: var(--swc-spacing-100) var(--swc-spacing-100) 0 var(--swc-spacing-200);
        font-size: var(--swc-font-size-75);
        font-weight: var(--swc-bold-font-weight);
        color: var(--swc-neutral-subdued-content-color-default);
      }
      .tool-title slicc-lucide {
        width: 14px;
        height: 14px;
      }
      .tool-title span {
        flex: 1;
        min-width: 0;
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
      }
      .tool-section slicc-dip::part(frame) {
        border: 0;
        border-radius: 0;
        background: transparent;
      }
      .tool-foot {
        display: flex;
        justify-content: flex-end;
        padding: var(--swc-spacing-50);
        border-block-start: var(--swc-border-width-100) solid var(--swc-gray-200);
      }
    `,
  ];

  #away = new DipAway();
  #tool: string | null = null;
  #shown = '';
  #ids = new Map<string, string>();

  protected willUpdate(changed: PropertyValues): void {
    super.willUpdate(changed);
    if (changed.has('agent')) this.#tool = null;
  }

  #id(key: string): string {
    const found = this.#ids.get(key) ?? `tool-${this.#ids.size}`;
    this.#ids.set(key, found);
    return found;
  }

  protected subscribe(model: SliccModel): Array<() => void> {
    this.#away = awayOf(this) ?? this.#away;
    const changed = (agentId: string, message?: Message) => {
      if (agentId !== this.agent) return;
      if (message?.role === 'assistant' && message.status === 'streaming') return;
      if (this.#keys() !== this.#shown) this.requestUpdate();
    };
    return [
      ...super.subscribe(model),
      model.agent.on('messages', (agentId) => changed(agentId)),
      model.agent.on('message', ({ agentId, message }) => changed(agentId, message)),
      model.agent.on('agents', () => this.requestUpdate()),
      this.#away.on('change', () => this.requestUpdate()),
      ...onWatch(model, () => this.requestUpdate()),
    ];
  }

  #keys(): string {
    return placedTools(this.model, this.agent, this.#away).map(placeKey).join(' ');
  }

  async open(key: string): Promise<void> {
    await this.updateComplete;
    const popovers = [...this.renderRoot.querySelectorAll<Toggle>('swc-popover[data-tool]')];
    const popover = popovers.find(
      (candidate) => candidate.dataset.tool === key || candidate.dataset.tool === stacked
    );
    if (!popover) return;
    this.#focus = key;
    popover.open = true;
  }

  #focus = '';

  #opened = (event: Event): void => {
    if (!own(event)) return;
    const popover = event.currentTarget as HTMLElement;
    const section = [...popover.querySelectorAll<HTMLElement>('[data-tool-menu]')].find(
      (candidate) => candidate.dataset.toolMenu === this.#focus
    );
    section?.scrollIntoView({ block: 'nearest' });
    (section ?? popover).querySelector<HTMLElement>('slicc-dip')?.focus();
    this.#focus = '';
  };

  #close = (event: Event): void => {
    ((event.currentTarget as HTMLElement).closest('swc-popover') as Toggle).open = false;
  };

  #remove(event: Event, key: string): void {
    const popover = (event.currentTarget as HTMLElement).closest('swc-popover') as Toggle;
    const tooltip = popover.previousElementSibling as Toggle;
    const closed = (done: Event) => {
      if (!own(done)) return;
      popover.removeEventListener('swc-after-close', closed);
      tooltip.open = false;
      void tooltip.updateComplete.then(() => this.#away.put(key));
    };
    popover.addEventListener('swc-after-close', closed);
    popover.open = false;
  }

  #show(event: Event, key: string): void {
    if (!own(event)) return;
    quietTip(event);
    this.#tool = key;
    this.requestUpdate();
  }

  #hide(event: Event, key: string): void {
    if (!own(event) || this.#tool !== key) return;
    this.#tool = null;
    this.requestUpdate();
  }

  #button(dip: PlacedDip): TemplateResult {
    const key = placeKey(dip);
    const title = dipTitle(dip.source, toolTitle);
    const id = this.#id(key);
    return html`<swc-action-button id=${id} size="s" quiet data-action="toolbar-dip" data-toolbar-dip=${key} accessible-label=${title}><slicc-lucide slot="icon" name=${dipIcon(dip.source)}></slicc-lucide></swc-action-button>
      <swc-tooltip for=${id} placement="bottom">${title}</swc-tooltip>
      <swc-popover for=${id} placement="bottom-start" accessible-label=${title} data-tool=${key} @swc-open=${(event: Event) => this.#show(event, key)} @swc-after-open=${this.#opened} @swc-close=${(event: Event) => this.#hide(event, key)} @swc-after-close=${wakeTip}>
        ${
          this.#tool === key
            ? html`<div class="tool-menu" data-tool-menu=${key}>
                <slicc-dip surface="toolbar" .model=${this.model} agent=${dip.agentId} message=${dip.messageId} index=${dip.index} .source=${dip.source} @dip-lick=${this.#close} @dip-escape=${this.#close}></slicc-dip>
                <div class="tool-foot"><swc-action-button size="s" quiet data-action="remove-toolbar-dip" @click=${(event: Event) => this.#remove(event, key)}>Remove from toolbar</swc-action-button></div>
              </div>`
            : nothing
        }
      </swc-popover>`;
  }

  protected updated(): void {
    const count = this.#shown ? this.#shown.split(' ').length : 0;
    if (count) this.dataset.tools = String(count);
    else delete this.dataset.tools;
  }

  #section(dip: PlacedDip): TemplateResult {
    const key = placeKey(dip);
    const title = dipTitle(dip.source, toolTitle);
    return html`<section class="tool-section" data-tool-menu=${key} aria-label=${title}>
      <div class="tool-title"><slicc-lucide name=${dipIcon(dip.source)} aria-hidden="true"></slicc-lucide><span>${title}</span><swc-action-button size="s" quiet data-action="remove-toolbar-dip" accessible-label=${`Remove ${title} from the toolbar`} @click=${(event: Event) => this.#remove(event, key)}>Remove</swc-action-button></div>
      <slicc-dip surface="toolbar" .model=${this.model} agent=${dip.agentId} message=${dip.messageId} index=${dip.index} .source=${dip.source} @dip-lick=${this.#close} @dip-escape=${this.#close}></slicc-dip>
    </section>`;
  }

  #stack(tools: PlacedDip[], name: string): TemplateResult {
    const label = `Tools from ${name}, ${tools.length}`;
    return html`<swc-action-button id="tools" size="s" quiet data-action="toolbar-dips" accessible-label=${label}><slicc-lucide slot="icon" name=${dipToolIcon}></slicc-lucide></swc-action-button>
      <swc-tooltip for="tools" placement="bottom">${label}</swc-tooltip>
      <swc-popover for="tools" placement="bottom-start" accessible-label=${`Tools from ${name}`} data-tool=${stacked} @swc-open=${(event: Event) => this.#show(event, stacked)} @swc-after-open=${this.#opened} @swc-close=${(event: Event) => this.#hide(event, stacked)} @swc-after-close=${wakeTip}>
        ${this.#tool === stacked ? html`<div class="tool-stack">${tools.map((dip) => this.#section(dip))}</div>` : nothing}
      </swc-popover>`;
  }

  render(): TemplateResult | typeof nothing {
    const tools = placedTools(this.model, this.agent, this.#away);
    const keys = tools.map(placeKey);
    this.#shown = keys.join(' ');
    const stack = this.compact && tools.length > 1;
    if (this.#tool && !(stack ? [stacked] : keys).includes(this.#tool)) this.#tool = null;
    if (!tools.length) return nothing;
    const name = agentLabel(
      this.model?.agent.list().find((agent) => agent.id === this.agent)?.name ?? ''
    );
    const buttons = stack
      ? keyed(this.agent, this.#stack(tools, name))
      : repeat(tools, placeKey, (dip) => this.#button(dip));
    return html`<div class="tools" role="group" aria-label=${`Tools from ${name}`}>${buttons}</div>`;
  }
}
