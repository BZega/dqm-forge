import { NgTemplateOutlet } from '@angular/common';
import { Component, computed, input, output, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { BreedingPair, Dwm2Monster, dwm2Monsters, monsterTypes } from '../../dwm2';
import { compareValues, includesText, ResourceLink, SortState, toggleValue } from '../../shared/resource';
import { DetailDrawerComponent } from '../detail-drawer/detail-drawer.component';

type SortKey = 'default' | 'name' | 'skills' | 'recipes' | 'usedIn';
type RecipeFilter = 'has' | 'none';

export const familyLabel = (type: number): string => {
  const name = monsterTypes[type] ?? 'Unknown';
  return name.charAt(0) + name.slice(1).toLowerCase();
};

@Component({
  selector: 'app-monster-lookup',
  imports: [FormsModule, NgTemplateOutlet, DetailDrawerComponent],
  templateUrl: './monster-lookup.component.html',
  styleUrl: './monster-lookup.component.scss',
})
export class MonsterLookupComponent {
  readonly monsters = input<Dwm2Monster[]>(dwm2Monsters);
  readonly idPrefix = input('dwm2');
  readonly navigate = output<ResourceLink>();

  readonly familyLabel = familyLabel;
  readonly recipeOptions: { key: RecipeFilter; label: string }[] = [{ key: 'has', label: 'Has recipe' }, { key: 'none', label: 'No recipe' }];
  readonly sortOptions: { key: SortKey; label: string }[] = [
    { key: 'default', label: 'Family, then name' }, { key: 'name', label: 'Name' }, { key: 'skills', label: 'Skill count' },
    { key: 'recipes', label: 'Recipe count' }, { key: 'usedIn', label: 'Used in count' },
  ];
  readonly search = signal('');
  readonly searchSkills = signal(false);
  readonly selectedFamilies = signal<number[]>([]);
  readonly selectedRecipes = signal<RecipeFilter[]>([]);
  readonly sort = new SortState<SortKey>('default', ['skills', 'recipes', 'usedIn']);
  readonly selectedName = signal<string | undefined>(undefined);

  readonly families = computed(() => [...new Set(this.monsters().map(monster => monster.type))].sort((a, b) => a - b));
  readonly names = computed(() => new Set(this.monsters().map(monster => monster.name.toLowerCase())));
  readonly usedInCounts = computed(() => {
    const counts = new Map<string, number>();
    for (const pair of this.monsters().flatMap(monster => monster.breeds)) {
      for (const name of new Set([pair.baseMonster, pair.mateMonster])) counts.set(name, (counts.get(name) ?? 0) + 1);
    }
    return counts;
  });
  readonly hasFilters = computed(() => !!this.search().trim() || !!this.selectedFamilies().length || !!this.selectedRecipes().length);

  readonly rows = computed(() => {
    const families = this.selectedFamilies();
    const recipes = this.selectedRecipes();
    const key = this.sort.key();
    const direction = this.sort.direction();
    const value = (monster: Dwm2Monster): string | number => {
      switch (key) {
        case 'default': return monster.type;
        case 'name': return monster.name;
        case 'skills': return monster.skills.length;
        case 'recipes': return monster.breeds.length;
        case 'usedIn': return this.usedInCounts().get(monster.name) ?? 0;
      }
    };
    return this.monsters()
      .filter(monster => (includesText(this.search(), monster.name) ||
          (this.searchSkills() && monster.skills.some(skill => includesText(this.search(), skill)))) &&
        (!families.length || families.includes(monster.type)) &&
        (!recipes.length || recipes.includes(monster.breeds.length ? 'has' : 'none')))
      .sort((a, b) => compareValues(value(a), value(b), direction) || a.name.localeCompare(b.name));
  });

  readonly selected = computed(() => {
    const name = this.selectedName()?.toLowerCase();
    return name === undefined ? undefined : this.monsters().find(monster => monster.name.toLowerCase() === name);
  });

  readonly usedIn = computed((): BreedingPair[] => {
    const name = this.selected()?.name;
    return name ? this.monsters().flatMap(monster => monster.breeds)
      .filter(pair => pair.baseMonster === name || pair.mateMonster === name) : [];
  });

  open(name: number | string): boolean {
    if (!this.isMonster(String(name))) return false;
    this.selectedName.set(String(name));
    return true;
  }

  openedId(): string | undefined {
    return this.selected()?.name;
  }

  close(): void {
    this.selectedName.set(undefined);
  }

  toggleFamily(type: number): void { this.selectedFamilies.update(values => toggleValue(values, type)); }
  toggleRecipe(value: RecipeFilter): void { this.selectedRecipes.update(values => toggleValue(values, value)); }

  clearFilters(): void {
    this.search.set('');
    this.selectedFamilies.set([]);
    this.selectedRecipes.set([]);
  }

  isMonster(name: string): boolean {
    return !monsterTypes.includes(name) && this.names().has(name.toLowerCase());
  }

  familyName(name: string): string {
    const type = monsterTypes.indexOf(name);
    return type > 0 ? `${familyLabel(type)} family` : name;
  }
}
