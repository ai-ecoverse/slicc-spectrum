const refusals = new Set(['QuotaExceededError', 'SecurityError']);

export function keep(storage: Storage | null, key: string, value: string): void {
  try {
    storage?.setItem(key, value);
  } catch (error) {
    if (!(error instanceof DOMException && refusals.has(error.name))) throw error;
  }
}
