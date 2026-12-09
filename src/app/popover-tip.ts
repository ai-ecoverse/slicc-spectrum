export type Tip = HTMLElement & { open: boolean; disabled: boolean };

export function tipOf(popover: HTMLElement): Tip | null {
  const id = popover.getAttribute('for');
  const root = popover.getRootNode() as ParentNode;
  const tips = [...root.querySelectorAll<Tip>('swc-tooltip')];
  return tips.find((tip) => tip.getAttribute('for') === id) ?? null;
}

export function own(event: Event): boolean {
  return event.target === event.currentTarget;
}

export function quietTip(event: Event): void {
  if (!own(event)) return;
  const tip = tipOf(event.currentTarget as HTMLElement);
  if (!tip) return;
  tip.open = false;
  tip.disabled = true;
}

export function wakeTip(event: Event): void {
  if (!own(event)) return;
  const tip = tipOf(event.currentTarget as HTMLElement);
  if (tip) tip.disabled = false;
}
