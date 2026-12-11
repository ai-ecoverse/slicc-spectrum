export const frameBridge = `(() => {
  const tag = Math.random().toString(36).slice(2);
  const pending = new Map();
  const listeners = { annotations: new Set(), closed: new Set() };
  let next = 0;
  const ask = (op, args) => new Promise((resolve, reject) => {
    const id = tag + ':' + ++next;
    pending.set(id, { resolve, reject });
    try {
      parent.postMessage({ type: 'slicc-frame', id, op, args }, '*');
    } catch (error) {
      pending.delete(id);
      reject(error);
    }
  });
  const emit = (type, detail) => {
    for (const listener of [...listeners[type]]) {
      try {
        listener(detail);
      } catch (error) {
        setTimeout(() => {
          throw error;
        });
      }
    }
  };
  addEventListener('message', (event) => {
    if (event.source !== parent) return;
    const message = event.data || {};
    if (message.type === 'slicc-frame-annotations') return emit('annotations', { frame: message.frame, annotations: message.annotations });
    if (message.type === 'slicc-frame-closed') return emit('closed', { frame: message.frame });
    const waiting = message.type === 'slicc-frame-result' && pending.get(message.id);
    if (!waiting) return;
    pending.delete(message.id);
    if (typeof message.error === 'string') waiting.reject(new Error(message.error));
    else waiting.resolve(message.value);
  });
  const done = () => undefined;
  window.slicc.frame = {
    open: (options) => ask('open', [options]),
    move: (frame, rect) => ask('move', [frame, rect]).then(done),
    close: (frame) => ask('close', [frame]).then(done),
    show: (frame, annotations) => ask('show', [frame, annotations]).then(done),
    on(type, listener) {
      const set = Object.hasOwn(listeners, type) ? listeners[type] : null;
      if (!set || typeof listener !== 'function') throw new TypeError('slicc.frame.on takes annotations or closed, and a function');
      set.add(listener);
      return () => {
        set.delete(listener);
      };
    },
  };
})();`;

export const frameTag = 'slicc-framebuster';

export const frameLimit = 4;

export const frameMinimum = { width: 120, height: 80 };

export const annotationLimit = 200;

export const annotationBytes = 65536;

export const annotationKinds: ReadonlySet<string> = new Set(['element', 'page', 'text', 'virtual']);

export interface FrameRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export type Annotation = Record<string, unknown> & { id: string; kind: string };

export const frameUrlError = 'slicc.frame.open needs an absolute http or https URL.';
export const frameSelfError = "A page frame can't show SLICC itself.";
export const frameRectError =
  'slicc.frame needs a rect of finite numbers: { x, y, width, height }.';

function parsedUrl(value: unknown): URL | null {
  if (typeof value !== 'string') return null;
  try {
    return new URL(value);
  } catch {
    return null;
  }
}

export function frameUrl(value: unknown, own: string): string {
  const url = parsedUrl(value);
  if (!url || !['http:', 'https:'].includes(url.protocol) || url.username || url.password)
    throw new Error(frameUrlError);
  if (url.origin === own) throw new Error(frameSelfError);
  return url.href;
}

const edge = 16384;

export function frameRect(value: unknown): FrameRect {
  const given = (value && typeof value === 'object' ? value : {}) as Record<string, unknown>;
  const sides = ['x', 'y', 'width', 'height'].map((key) => given[key]);
  if (!sides.every((side) => typeof side === 'number' && Number.isFinite(side)))
    throw new Error(frameRectError);
  const [x, y, width, height] = (sides as number[]).map((side) =>
    Math.min(edge, Math.max(0, side))
  );
  return { x, y, width, height };
}

export function rectStyle(rect: FrameRect): string {
  return `left:${rect.x}px;top:${rect.y}px;width:${rect.width}px;height:${rect.height}px;`;
}

export function acceptAnnotation(value: unknown): Annotation | undefined {
  let text: string | undefined;
  try {
    text = JSON.stringify(value);
  } catch {
    return undefined;
  }
  if (text === undefined || new TextEncoder().encode(text).length > annotationBytes)
    return undefined;
  const record = JSON.parse(text) as unknown;
  if (!record || typeof record !== 'object' || Array.isArray(record)) return undefined;
  const { id, kind } = record as Record<string, unknown>;
  if (typeof id !== 'string' || id.length === 0 || id.length > 64) return undefined;
  if (typeof kind !== 'string' || !annotationKinds.has(kind)) return undefined;
  return record as Annotation;
}

export function annotationBatch(value: unknown): Annotation[] {
  if (!Array.isArray(value)) return [];
  return value
    .slice(0, annotationLimit)
    .map(acceptAnnotation)
    .filter((annotation): annotation is Annotation => !!annotation);
}
