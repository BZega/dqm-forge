export function loadPaddock<T>(
  document: Document, key: string, isMonster: (value: unknown) => value is T,
): { monsters: T[]; error: string } {
  try {
    const storage = document.defaultView?.localStorage;
    if (!storage) throw new Error('Local storage is unavailable.');
    const saved = storage.getItem(key);
    if (saved === null) return { monsters: [], error: '' };
    const value: unknown = JSON.parse(saved);
    if (!Array.isArray(value) || !value.every(isMonster)) {
      throw new Error('The saved paddock contains invalid monsters.');
    }
    return { monsters: value, error: '' };
  } catch (error: unknown) {
    return { monsters: [], error: `Unable to load your saved paddock: ${error instanceof Error ? error.message : String(error)}` };
  }
}

export function savePaddock<T>(document: Document, key: string, monsters: T[]): string {
  try {
    const storage = document.defaultView?.localStorage;
    if (!storage) throw new Error('Local storage is unavailable.');
    storage.setItem(key, JSON.stringify(monsters));
    return '';
  } catch (error: unknown) {
    return `Unable to save your paddock; changes will not persist: ${error instanceof Error ? error.message : String(error)}`;
  }
}
