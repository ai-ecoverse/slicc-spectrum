import { css, html, nothing, type TemplateResult } from 'lit';
import type { AssistantMessage, PreviewPort } from '../model/types.ts';
import type { CardVariant, PrSend } from './link-card.ts';
import { type LinkCard, markdownLinks } from './markdown.ts';
import { type Unfurlable, unfurlable } from './unfurl.ts';

export interface Unfurl {
  port: PreviewPort;
  origin?: string;
  touch: boolean;
  send?: PrSend;
}

export interface LinkPlan {
  card: LinkCard;
  tail: TemplateResult | typeof nothing;
}

export const maxInline = 3;
export const maxCompact = 4;

function element(url: string, variant: CardVariant, unfurl: Unfurl): TemplateResult {
  return html`<slicc-link-card url=${url} variant=${variant} .port=${unfurl.port} .send=${unfurl.send ?? null}></slicc-link-card>`;
}

type Found = Unfurlable & { standalone: boolean };

const scanned = new WeakMap<AssistantMessage['parts'], { origin?: string; links: Found[] }>();

function linksOf(parts: AssistantMessage['parts'], origin?: string): Found[] {
  const known = scanned.get(parts);
  if (known && known.origin === origin) return known.links;
  const links = parts.flatMap((part) => {
    if (part.type !== 'text') return [];
    return markdownLinks(part.text).flatMap((link) => {
      const found = unfurlable(link.url, origin);
      return found ? [{ ...found, standalone: link.standalone }] : [];
    });
  });
  scanned.set(parts, { origin, links });
  return links;
}

export function linkPlan(message: AssistantMessage, unfurl: Unfurl | undefined): LinkPlan | null {
  if (!unfurl || message.status === 'streaming') return null;
  const links = linksOf(message.parts, unfurl.origin);
  if (!links.length) return null;
  const first = new Map<string, string>();
  for (const link of links) if (!first.has(link.key)) first.set(link.key, link.url);
  const inline = new Set<string>();
  for (const link of links) if (link.standalone && inline.size < maxInline) inline.add(link.key);
  const rest = [...first.keys()].filter((key) => !inline.has(key));
  const single = !unfurl.touch && first.size === 1;
  const below = single ? rest : unfurl.touch ? rest.slice(0, maxCompact) : [];
  const shown = new Set<string>();
  const card: LinkCard = (url) => {
    const found = unfurlable(url, unfurl.origin);
    if (!found || !inline.has(found.key) || shown.has(found.key)) return nothing;
    shown.add(found.key);
    return element(found.url, 'card', unfurl);
  };
  const variant = single ? 'card' : 'compact';
  const tail = below.length
    ? html`<div class="unfurls" data-unfurls=${single ? 'single' : 'compact'}>${below.map((key) => element(first.get(key)!, variant, unfurl))}</div>`
    : nothing;
  return { card, tail };
}

export const linkPlanCss = css`
  .unfurls {
    display: grid;
    gap: var(--swc-spacing-100);
    margin-block-start: var(--swc-spacing-200);
  }
  .unfurls slicc-link-card {
    margin: 0;
  }
  .unfurls:not(:has(slicc-link-card:not([data-state='none']))) {
    display: none;
  }
  .link-hover {
    --swc-popover-content-padding: 0;
  }
`;
