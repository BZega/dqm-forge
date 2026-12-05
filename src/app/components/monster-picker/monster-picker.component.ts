import { Component, computed, effect, input, model, signal, untracked } from '@angular/core';

export interface PickableMonster {
  id: number;
  name: string;
}

/** Text input with suggestions that resolves an exact (case-insensitive) monster name to its id. */
@Component({
  selector: 'app-monster-picker',
  templateUrl: './monster-picker.component.html',
  host: { class: 'field' },
})
export class MonsterPickerComponent {
  readonly monsters = input.required<readonly PickableMonster[]>();
  readonly inputId = input.required<string>();
  readonly label = input.required<string>();
  readonly placeholder = input('Type a monster name...');
  readonly disabled = input(false);
  readonly value = model<number | null>(null);

  readonly text = signal('');
  readonly listId = computed(() => `${this.inputId()}-options`);
  readonly sorted = computed(() => [...this.monsters()].sort((a, b) => a.name.localeCompare(b.name)));
  private readonly byName = computed(() => new Map(this.monsters().map(monster => [monster.name.toLowerCase(), monster])));

  constructor() {
    effect(() => {
      const id = this.value();
      const current = untracked(this.text);
      if (id === null) {
        if (this.byName().has(current.trim().toLowerCase())) this.text.set('');
        return;
      }
      const name = this.monsters().find(monster => monster.id === id)?.name;
      if (name !== undefined && name !== current) this.text.set(name);
    });
  }

  onInput(text: string): void {
    this.text.set(text);
    this.value.set(this.byName().get(text.trim().toLowerCase())?.id ?? null);
  }
}
