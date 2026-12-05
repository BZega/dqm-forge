import { signal } from '@angular/core';

export type SortDirection = 'asc' | 'desc';
export type ResourceKind = 'monster' | 'skill' | 'trait' | 'talent';

export interface ResourceLink {
  kind: ResourceKind;
  id: number | string;
}

export const modernFamilies = ['', 'Slime', 'Dragon', 'Nature', 'Beast', 'Material', 'Demon', 'Undead', '???'];
export const ranks = ['G', 'F', 'E', 'D', 'C', 'B', 'A', 'S', 'X'];

export function toggleValue<T>(values: readonly T[], value: T): T[] {
  return values.includes(value) ? values.filter(item => item !== value) : [...values, value];
}

export function includesText(search: string, ...values: (string | null | undefined)[]): boolean {
  const term = search.trim().toLowerCase();
  return !term || values.some(value => value?.toLowerCase().includes(term));
}

/** Compares values in the requested direction, always placing missing values last. */
export function compareValues(a: string | number | null | undefined, b: string | number | null | undefined,
  direction: SortDirection): number {
  const aMissing = a === null || a === undefined || (typeof a === 'number' && Number.isNaN(a));
  const bMissing = b === null || b === undefined || (typeof b === 'number' && Number.isNaN(b));
  if (aMissing || bMissing) return aMissing === bMissing ? 0 : aMissing ? 1 : -1;
  const result = typeof a === 'number' && typeof b === 'number' ? a - b : String(a).localeCompare(String(b));
  return direction === 'asc' ? result : -result;
}

export class SortState<K extends string> {
  readonly key;
  readonly direction;

  constructor(private readonly defaultKey: K, private readonly descendingKeys: readonly K[] = []) {
    this.key = signal<K>(defaultKey);
    this.direction = signal<SortDirection>(this.defaultDirection(defaultKey));
  }

  /** Header click: toggles direction for the active column, otherwise selects it. */
  toggle(key: K): void {
    if (this.key() === key) this.flip();
    else this.select(key);
  }

  select(key: K): void {
    this.key.set(key);
    this.direction.set(this.defaultDirection(key));
  }

  flip(): void {
    this.direction.update(direction => direction === 'asc' ? 'desc' : 'asc');
  }

  reset(): void {
    this.select(this.defaultKey);
  }

  ariaSort(key: K): 'ascending' | 'descending' | null {
    return this.key() === key ? this.direction() === 'asc' ? 'ascending' : 'descending' : null;
  }

  indicator(key: K): string {
    return this.key() === key ? this.direction() === 'asc' ? '▲' : '▼' : '';
  }

  private defaultDirection(key: K): SortDirection {
    return this.descendingKeys.includes(key) ? 'desc' : 'asc';
  }
}
