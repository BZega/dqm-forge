import { computed, Injectable, signal } from '@angular/core';

/** Tracks details panels replaced by in-panel links so the newest one can offer "Back". */
@Injectable({ providedIn: 'root' })
export class DrawerHistory {
  private readonly entries = signal<(() => void)[]>([]);
  readonly canGoBack = computed(() => this.entries().length > 0);

  push(restore: () => void): void {
    this.entries.update(entries => [...entries, restore]);
  }

  back(): void {
    const restore = this.entries().at(-1);
    if (!restore) return;
    this.entries.update(entries => entries.slice(0, -1));
    restore();
  }

  clear(): void {
    this.entries.set([]);
  }
}
