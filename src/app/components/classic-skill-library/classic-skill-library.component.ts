import { Component, computed, input, output, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Dwm2Monster } from '../../dwm2';
import { compareValues, includesText, ResourceLink, SortState, toggleValue } from '../../shared/resource';
import { DetailDrawerComponent } from '../detail-drawer/detail-drawer.component';
import { familyLabel } from '../monster-lookup/monster-lookup.component';

type SortKey = 'name' | 'learners';

interface ClassicSkill { name: string; learners: Dwm2Monster[]; }

@Component({
  selector: 'app-classic-skill-library',
  imports: [FormsModule, DetailDrawerComponent],
  templateUrl: './classic-skill-library.component.html',
})
export class ClassicSkillLibraryComponent {
  readonly monsters = input.required<Dwm2Monster[]>();
  readonly idPrefix = input.required<string>();
  readonly navigate = output<ResourceLink>();

  readonly familyLabel = familyLabel;
  readonly sortOptions: { key: SortKey; label: string }[] = [{ key: 'name', label: 'Name' }, { key: 'learners', label: 'Monster count' }];
  readonly search = signal('');
  readonly selectedFamilies = signal<number[]>([]);
  readonly sort = new SortState<SortKey>('name', ['learners']);
  readonly selectedName = signal<string | undefined>(undefined);

  readonly skills = computed(() => {
    const result = new Map<string, ClassicSkill>();
    for (const monster of this.monsters()) {
      for (const name of new Set(monster.skills)) {
        const skill = result.get(name) ?? { name, learners: [] };
        skill.learners.push(monster);
        result.set(name, skill);
      }
    }
    return [...result.values()];
  });
  readonly families = computed(() => [...new Set(this.monsters().map(monster => monster.type))].sort((a, b) => a - b));
  readonly hasFilters = computed(() => !!this.search().trim() || !!this.selectedFamilies().length);

  readonly rows = computed(() => {
    const families = this.selectedFamilies();
    const key = this.sort.key();
    const direction = this.sort.direction();
    return this.skills()
      .filter(skill => includesText(this.search(), skill.name) &&
        (!families.length || skill.learners.some(monster => families.includes(monster.type))))
      .sort((a, b) => compareValues(key === 'name' ? a.name : a.learners.length, key === 'name' ? b.name : b.learners.length, direction) ||
        a.name.localeCompare(b.name));
  });

  readonly selected = computed(() => this.skills().find(skill => skill.name === this.selectedName()));

  open(name: number | string): boolean {
    if (!this.skills().some(skill => skill.name === String(name))) return false;
    this.selectedName.set(String(name));
    return true;
  }

  openedId(): string | undefined {
    return this.selectedName();
  }

  close(): void {
    this.selectedName.set(undefined);
  }

  toggleFamily(type: number): void { this.selectedFamilies.update(values => toggleValue(values, type)); }

  clearFilters(): void {
    this.search.set('');
    this.selectedFamilies.set([]);
  }

  learnerPreview(skill: ClassicSkill): string {
    const names = skill.learners.slice(0, 5).map(monster => monster.name);
    return names.join(', ') + (skill.learners.length > names.length ? ', …' : '');
  }
}
