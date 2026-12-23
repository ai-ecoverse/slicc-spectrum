import {
  File,
  type FileContents,
  FileDiff,
  type FileDiffMetadata,
  parseDiffFromFile,
  processFile,
} from '@pierre/diffs';
import css from './code.css';
import { codeThemes } from './code-theme.ts';
import { adoptStyles } from './sheets.ts';

export type CodeColor = 'light' | 'dark';

interface Viewer {
  cleanUp(): void;
}

abstract class PierreView extends HTMLElement {
  static observedAttributes = ['path', 'color'];
  #viewer: Viewer | null = null;
  #container: HTMLElement | null = null;
  #scheduled = false;

  get path(): string {
    return this.getAttribute('path') ?? '';
  }

  set path(value: string) {
    this.setAttribute('path', value);
  }

  get color(): CodeColor {
    return this.getAttribute('color') === 'dark' ? 'dark' : 'light';
  }

  set color(value: CodeColor) {
    this.setAttribute('color', value);
  }

  protected options() {
    return {
      theme: codeThemes,
      themeType: this.color,
      overflow: 'scroll' as const,
      disableFileHeader: true,
      preferredHighlighter: 'highlights' as const,
    };
  }

  protected abstract draw(container: HTMLElement): Viewer | null;

  connectedCallback(): void {
    const root = this.shadowRoot ?? this.attachShadow({ mode: 'open' });
    if (!this.#container) {
      adoptStyles(root, css);
      this.#container = document.createElement('div');
      root.append(this.#container);
    }
    this.refresh();
  }

  disconnectedCallback(): void {
    this.#viewer?.cleanUp();
    this.#viewer = null;
  }

  attributeChangedCallback(): void {
    this.refresh();
  }

  refresh(): void {
    if (this.#scheduled) return;
    this.#scheduled = true;
    queueMicrotask(() => {
      this.#scheduled = false;
      this.#draw();
    });
  }

  #draw(): void {
    const container = this.#container;
    if (!container || !this.isConnected) return;
    this.#viewer?.cleanUp();
    container.replaceChildren();
    this.#viewer = this.draw(container);
  }

  protected empty(container: HTMLElement, text: string): null {
    const note = document.createElement('div');
    note.className = 'empty';
    note.textContent = text;
    container.append(note);
    return null;
  }
}

export class SliccCodeView extends PierreView {
  #contents: string | null = null;

  get contents(): string | null {
    return this.#contents;
  }

  set contents(value: string | null) {
    if (value === this.#contents) return;
    this.#contents = value;
    this.refresh();
  }

  protected draw(container: HTMLElement): Viewer | null {
    if (this.#contents === null) return this.empty(container, 'Nothing to show');
    const viewer = new File(this.options());
    viewer.render({
      file: { name: this.path, contents: this.#contents },
      containerWrapper: container,
    });
    return viewer;
  }
}

export type DiffStyle = 'unified' | 'split';

export interface DiffMark {
  text: string;
  label: string;
}

export type DiffDrawn = 'pending' | 'drawn' | 'too-long' | 'failed';

export const diffLineLimit = 20_000;

const searchLimits = { preferredDiffLib: 'jsdiff' as const, maxEditLength: 4000, timeout: 1000 };

const markCss = `
  .mark {
    unicode-bidi: isolate;
    padding-inline: var(--swc-spacing-50);
    border-radius: var(--swc-corner-radius-75);
    background: var(--swc-gray-300);
    color: var(--swc-gray-900);
    font-weight: var(--swc-bold-font-weight);
  }
`;

function signed(text: string, sign: '-' | '+'): { lines: string; count: number } {
  if (!text) return { lines: '', count: 0 };
  const open = !text.endsWith('\n');
  const lines = (open ? text : text.slice(0, -1)).split('\n');
  const end = open ? '\\ No newline at end of file\n' : '';
  return { lines: `${sign}${lines.join(`\n${sign}`)}\n${end}`, count: lines.length };
}

function replaced(oldFile: FileContents, newFile: FileContents): FileDiffMetadata {
  const old = signed(oldFile.contents, '-');
  const next = signed(newFile.contents, '+');
  const head = `--- ${oldFile.name}\n+++ ${newFile.name}\n@@ -1,${old.count} +1,${next.count} @@\n`;
  return processFile(`${head}${old.lines}${next.lines}`, {
    oldFile,
    newFile,
    disableLineMatching: true,
    throwOnError: true,
  }) as FileDiffMetadata;
}

function wholeDiff(
  oldFile: FileContents | null,
  newFile: FileContents | null
): FileDiffMetadata | null {
  if (!oldFile || !newFile) {
    const { contents } = (oldFile ?? newFile) as FileContents;
    return contents.split('\n', diffLineLimit + 2).length > diffLineLimit + 1
      ? null
      : parseDiffFromFile(oldFile as null, newFile as FileContents);
  }
  let diff: FileDiffMetadata;
  try {
    diff = parseDiffFromFile(oldFile, newFile, searchLimits, true);
  } catch {
    diff = replaced(oldFile, newFile);
  }
  const shown = diff.hunks.reduce((sum, hunk) => sum + hunk.unifiedLineCount, 0);
  return shown > diffLineLimit ? null : diff;
}

export class SliccDiffView extends PierreView {
  static observedAttributes = [...PierreView.observedAttributes, 'diff-style', 'whole'];
  #before: string | null = null;
  #after: string | null = null;
  #marks: ReadonlyMap<string, DiffMark> = new Map();

  get oldText(): string | null {
    return this.#before;
  }

  set oldText(value: string | null) {
    if (value === this.#before) return;
    this.#before = value;
    this.refresh();
  }

  get newText(): string | null {
    return this.#after;
  }

  set newText(value: string | null) {
    if (value === this.#after) return;
    this.#after = value;
    this.refresh();
  }

  get marks(): ReadonlyMap<string, DiffMark> {
    return this.#marks;
  }

  set marks(value: ReadonlyMap<string, DiffMark>) {
    if (value === this.#marks) return;
    this.#marks = value;
    this.refresh();
  }

  get whole(): boolean {
    return this.hasAttribute('whole');
  }

  set whole(value: boolean) {
    this.toggleAttribute('whole', value);
  }

  get diffStyle(): DiffStyle {
    return this.getAttribute('diff-style') === 'split' ? 'split' : 'unified';
  }

  set diffStyle(value: DiffStyle) {
    this.setAttribute('diff-style', value);
  }

  #tell(state: DiffDrawn): void {
    this.dispatchEvent(new CustomEvent<DiffDrawn>('diff-drawn', { detail: state }));
  }

  #mark(root: ShadowRoot): void {
    if (!this.#marks.size) return;
    const pattern = new RegExp(`([${[...this.#marks.keys()].join('')}])`, 'u');
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    const found: Text[] = [];
    while (walker.nextNode())
      if (pattern.test((walker.currentNode as Text).data)) found.push(walker.currentNode as Text);
    for (const node of found)
      node.replaceWith(
        ...node.data.split(pattern).map((part) => {
          const mark = this.#marks.get(part);
          if (!mark) return part;
          const chip = document.createElement('span');
          chip.className = 'mark';
          chip.setAttribute('role', 'img');
          chip.setAttribute('aria-label', mark.label);
          chip.title = mark.label;
          chip.textContent = mark.text;
          return chip;
        })
      );
  }

  #whole(container: HTMLElement): Viewer | null {
    const file = (contents: string | null) =>
      contents === null ? null : { name: this.path, contents };
    this.#tell('pending');
    const viewer = new FileDiff({
      ...this.options(),
      diffStyle: this.diffStyle,
      hunkSeparators: 'line-info',
      overflow: 'wrap',
      tokenizeMaxLineLength: 0,
      disableErrorHandling: true,
      unsafeCSS: markCss,
      onPostRender: (node, _instance, phase) => {
        if (phase === 'unmount') return;
        this.#mark(node.shadowRoot as ShadowRoot);
        this.#tell('drawn');
      },
    });
    try {
      const fileDiff = wholeDiff(file(this.#before), file(this.#after));
      if (fileDiff) viewer.render({ fileDiff, containerWrapper: container });
      else this.#tell('too-long');
    } catch (error) {
      console.error(error);
      this.#tell('failed');
    }
    return viewer;
  }

  protected draw(container: HTMLElement): Viewer | null {
    if (this.#before === null && this.#after === null) return this.empty(container, 'No changes');
    if (this.whole) return this.#whole(container);
    const viewer = new FileDiff({
      ...this.options(),
      diffStyle: this.diffStyle,
      hunkSeparators: 'line-info',
    });
    const side = (contents: string | null) =>
      contents === null ? null : { name: this.path, contents };
    viewer.render({
      oldFile: side(this.#before),
      newFile: side(this.#after),
      containerWrapper: container,
    } as Parameters<typeof viewer.render>[0]);
    return viewer;
  }
}

export function defineCodeViews(): void {
  if (!customElements.get('slicc-code-view'))
    customElements.define('slicc-code-view', SliccCodeView);
  if (!customElements.get('slicc-diff-view'))
    customElements.define('slicc-diff-view', SliccDiffView);
}
