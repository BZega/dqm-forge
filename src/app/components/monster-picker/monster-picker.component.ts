import { Component, computed, input, model, output } from '@angular/core';
import { SearchableSelectComponent, SearchOption } from '../searchable-select/searchable-select.component';

export interface PickableMonster {
  id: number;
  name: string;
}

@Component({
  selector: 'app-monster-picker',
  imports: [SearchableSelectComponent],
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
  readonly clearOnSelect = input(false);
  readonly selected = output<number | null>();

  readonly options = computed<SearchOption<number | null>[]>(() => [
    { value: null, label: '' },
    ...[...this.monsters()].sort((a, b) => a.name.localeCompare(b.name)).map(monster => ({ value: monster.id, label: monster.name })),
  ]);
}
