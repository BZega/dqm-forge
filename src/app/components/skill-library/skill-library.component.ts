import { Component, computed, input, output, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Skill, Talent } from '../../data/dark-prince';
import { compareValues, includesText, ResourceLink, SortState, toggleValue } from '../../shared/resource';
import { DetailDrawerComponent } from '../detail-drawer/detail-drawer.component';
import { SearchableSelectComponent } from '../searchable-select/searchable-select.component';

type SortKey = 'name' | 'type' | 'mpCost' | 'damageMin' | 'damageMax' | 'talents';

const unique = (values: (string | null)[]): string[] =>
  [...new Set(values.filter((value): value is string => !!value))].sort((a, b) => a.localeCompare(b));

@Component({
  selector: 'app-skill-library',
  imports: [FormsModule, DetailDrawerComponent, SearchableSelectComponent],
  templateUrl: './skill-library.component.html',
})
export class SkillLibraryComponent {
  readonly skills = input.required<Skill[]>();
  readonly talents = input.required<Talent[]>();
  readonly game = input.required<string>();
  readonly navigate = output<ResourceLink>();

  readonly sortOptions: { key: SortKey; label: string }[] = [
    { key: 'name', label: 'Name' }, { key: 'type', label: 'Skill type' }, { key: 'mpCost', label: 'MP cost' },
    { key: 'damageMin', label: 'Minimum range' }, { key: 'damageMax', label: 'Maximum range' }, { key: 'talents', label: 'Talent count' },
  ];
  readonly search = signal('');
  readonly selectedTypes = signal<string[]>([]);
  readonly attribute = signal('');
  readonly attackType = signal('');
  readonly sort = new SortState<SortKey>('name', ['damageMin', 'damageMax', 'talents']);
  readonly selectedId = signal<number | undefined>(undefined);

  readonly types = computed(() => unique(this.skills().map(skill => skill.type)));
  readonly attributes = computed(() => unique(this.skills().flatMap(skill => skill.attributes)));
  readonly attributeOptions = computed(() => [
    { value: '', label: 'Any attribute' }, ...this.attributes().map(attribute => ({ value: attribute, label: attribute })),
  ]);
  readonly attackTypes = computed(() => unique(this.skills().map(skill => skill.attackType)));
  readonly learnedFrom = computed(() => {
    const result = new Map<number, { talent: Talent; tpCost: number }[]>();
    for (const talent of this.talents()) {
      for (const unlock of talent.unlocks) {
        if (unlock.isTrait) continue;
        result.set(unlock.id, [...result.get(unlock.id) ?? [], { talent, tpCost: unlock.tpCost }]);
      }
    }
    return result;
  });
  readonly hasFilters = computed(() => !!this.search().trim() || !!this.selectedTypes().length || !!this.attribute() || !!this.attackType());

  readonly rows = computed(() => {
    const types = this.selectedTypes();
    const attribute = this.attribute();
    const attackType = this.attackType();
    const key = this.sort.key();
    const direction = this.sort.direction();
    const value = (skill: Skill): string | number | null => {
      if (key === 'talents') return this.learnedFrom().get(skill.id)?.length ?? 0;
      if (key === 'mpCost') return skill.mpCostType === 'Fixed' ? skill.mpCost : null;
      return skill[key];
    };
    return this.skills()
      .filter(skill => includesText(this.search(), skill.name, skill.description) &&
        (!types.length || (skill.type !== null && types.includes(skill.type))) &&
        (!attribute || skill.attributes.includes(attribute)) &&
        (!attackType || skill.attackType === attackType))
      .sort((a, b) => compareValues(value(a), value(b), direction) || a.name.localeCompare(b.name));
  });

  readonly selected = computed(() => this.skills().find(skill => skill.id === this.selectedId()));

  open(id: number | string): boolean {
    if (!this.skills().some(skill => skill.id === Number(id))) return false;
    this.selectedId.set(Number(id));
    return true;
  }

  openedId(): number | undefined {
    return this.selectedId();
  }

  close(): void {
    this.selectedId.set(undefined);
  }

  toggleType(type: string): void { this.selectedTypes.update(values => toggleValue(values, type)); }

  clearFilters(): void {
    this.search.set('');
    this.selectedTypes.set([]);
    this.attribute.set('');
    this.attackType.set('');
  }

  mpCost(skill: Skill): string {
    if (skill.mpCost === null) return '—';
    if (skill.mpCostType === 'Percentage') return `${skill.mpCost}%`;
    if (skill.mpCostType === 'All With Min') return `All (min ${skill.mpCost})`;
    return String(skill.mpCost);
  }

  range(min: number | null, max: number | null): string {
    return min === null && max === null ? '—' : min === max ? String(min) : `${min ?? '?'}–${max ?? '?'}`;
  }
}
