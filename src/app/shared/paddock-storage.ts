export function loadPaddock<T>(
  document: Document, key: string, isMonster: (value: unknown) => value is T, label = 'paddock',
): { monsters: T[]; error: string } {
  try {
    const storage = document.defaultView?.localStorage;
    if (!storage) throw new Error('Local storage is unavailable.');
    const saved = storage.getItem(key);
    if (saved === null) return { monsters: [], error: '' };
    const value: unknown = JSON.parse(saved);
    if (!Array.isArray(value) || !value.every(isMonster)) {
      throw new Error(`The saved ${label} contains invalid monsters.`);
    }
    return { monsters: value, error: '' };
  } catch (error: unknown) {
    return { monsters: [], error: `Unable to load your saved ${label}: ${error instanceof Error ? error.message : String(error)}` };
  }
}

export function savePaddock<T>(document: Document, key: string, monsters: T[], label = 'paddock'): string {
  try {
    const storage = document.defaultView?.localStorage;
    if (!storage) throw new Error('Local storage is unavailable.');
    storage.setItem(key, JSON.stringify(monsters));
    return '';
  } catch (error: unknown) {
    return `Unable to save your ${label}; changes will not persist: ${error instanceof Error ? error.message : String(error)}`;
  }
}
