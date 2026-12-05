import { Emitter } from '../model/emitter.ts';
import type { Memory, MemoryDraft, MemoryEvents, MemoryPort, MemoryScope } from '../model/types.ts';

export type MemoryStyle = 'legacy' | 'agent';

const handle = (n: number) => `${(0x5e1f3a00 + n).toString(16)}-6d2e-4f71-a8c3-0e5b9d7f2a14`;

export class DummyMemory extends Emitter<MemoryEvents> implements MemoryPort {
  #memories: Memory[];
  #scopes: () => readonly MemoryScope[];
  #style: MemoryStyle;
  #handles = new Map<string, string>();
  #next = 1;

  constructor(
    memories: readonly Memory[],
    scopes: () => readonly MemoryScope[] = () => [{ id: 'global', label: 'Everyone' }],
    style: MemoryStyle = 'legacy'
  ) {
    super();
    this.#style = style;
    this.#memories = memories.map((memory) => ({ ...memory, scope: this.#id(memory.scope) }));
    this.#scopes = scopes;
  }

  #id(scope: string): string {
    if (this.#style === 'legacy') return scope;
    const known = this.#handles.get(scope) ?? handle(this.#handles.size);
    this.#handles.set(scope, known);
    return known;
  }

  scopes(): readonly MemoryScope[] {
    const scopes = this.#scopes();
    if (this.#style === 'legacy') return scopes;
    return scopes.map((scope) => ({
      ...scope,
      id: this.#id(scope.id),
      name: scope.id,
      ...(scope.id === 'global' ? { label: 'Shared' } : {}),
    }));
  }

  list(): readonly Memory[] {
    return this.#memories.map((memory) => ({ ...memory }));
  }

  save(draft: MemoryDraft): Memory {
    const shared =
      draft.scope === 'global'
        ? this.scopes().find((scope) => scope.name === 'global' && !scope.group)
        : undefined;
    const memory: Memory = {
      ...draft,
      scope: shared?.id ?? draft.scope,
      id: draft.id ?? `mem-new-${this.#next++}`,
      updatedAt: Date.now(),
    };
    const index = this.#memories.findIndex((candidate) => candidate.id === memory.id);
    if (index < 0) this.#memories.push(memory);
    else this.#memories[index] = memory;
    this.emit('memories', this.list());
    return { ...memory };
  }

  remove(id: string): void {
    this.#memories = this.#memories.filter((memory) => memory.id !== id);
    this.emit('memories', this.list());
  }
}
