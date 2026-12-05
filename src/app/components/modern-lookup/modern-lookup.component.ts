import { Component, computed, input, output, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { AcquisitionType, acquisitionTypes, ModernMonster, Talent, Trait } from '../../data/dark-prince';
import { compareValues, includesText, modernFamilies, ranks, ResourceLink, SortState, toggleValue } from '../../shared/resource';
import { DetailDrawerComponent } from '../detail-drawer/detail-drawer.component';
import { SynthesisRecipeComponent } from '../synthesis-recipe/synthesis-recipe.component';

const statNames = ['hp', 'mp', 'attack', 'defense', 'agility', 'wisdom'] as const;
type StatName = typeof statNames[number];
type SortKey = 'default' | 'rank' | 'id' | 'name' | StatName;

@Component({
  selector: 'app-modern-lookup',
  imports: [FormsModule, DetailDrawerComponent, SynthesisRecipeComponent],
  templateUrl: './modern-lookup.component.html',
  styleUrl: './modern-lookup.component.scss',
})
export class ModernLookupComponent {
  readonly monsters = input.required<ModernMonster[]>();
  readonly talents = input.required<Talent[]>();
  readonly traits = input.required<Trait[]>();
  readonly game = input<'dqm3' | 'dqm4'>('dqm3');
  readonly navigate = output<ResourceLink>();

  readonly families = modernFamilies;
  readonly familyIds = [1, 2, 3, 4, 5, 6, 7, 8];
  readonly ranks = ranks;
  readonly acquisitionTypes = acquisitionTypes;
  readonly acquisitionLabels: Record<AcquisitionType, string> = { scout: 'Scout', synthesis: 'Synthesis', egg: 'Egg' };
  readonly statNames = statNames;
  readonly statLabels: Record<StatName, string> = { hp: 'HP', mp: 'MP', attack: 'ATK', defense: 'DEF', agility: 'AGI', wisdom: 'WIS' };
  readonly sortOptions: { key: SortKey; label: string }[] = [
    { key: 'default', label: 'Family, then rank' }, { key: 'rank', label: 'Rank, then family' },
    { key: 'id', label: 'Monster number' }, { key: 'name', label: 'Name' },
    ...statNames.map(stat => ({ key: stat, label: this.statLabels[stat] })),
  ];

  readonly search = signal('');
  readonly selectedFamilies = signal<number[]>([]);
  readonly selectedRanks = signal<string[]>([]);
  readonly selectedAcquisition = signal<AcquisitionType[]>([]);
  readonly sort = new SortState<SortKey>('default', statNames);
  readonly selectedId = signal<number | undefined>(undefined);

  readonly monstersById = computed(() => new Map(this.monsters().map(monster => [monster.id, monster])));
  readonly talentsById = computed(() => new Map(this.talents().map(talent => [talent.id, talent])));
  readonly traitsById = computed(() => new Map(this.traits().map(trait => [trait.id, trait])));
  readonly hasFilters = computed(() => !!this.search().trim() || !!this.selectedFamilies().length ||
    !!this.selectedRanks().length || !!this.selectedAcquisition().length);

  readonly rows = computed(() => {
    const families = this.selectedFamilies();
    const selectedRanks = this.selectedRanks();
    const acquisition = this.selectedAcquisition();
    const key = this.sort.key();
    const direction = this.sort.direction();
    return this.monsters()
      .filter(monster => includesText(this.search(), monster.name, String(monster.id)) &&
        (!families.length || families.includes(monster.type)) &&
        (!selectedRanks.length || selectedRanks.includes(monster.rank)) &&
        (!acquisition.length || acquisition.some(type => monster.acquisition.includes(type))))
      .sort((a, b) => {
        if (key === 'default') {
          return compareValues(a.type, b.type, direction) ||
            compareValues(ranks.indexOf(a.rank), ranks.indexOf(b.rank), direction) || compareValues(a.id, b.id, direction);
        }
        if (key === 'rank') {
          return compareValues(ranks.indexOf(a.rank), ranks.indexOf(b.rank), direction) ||
            compareValues(a.type, b.type, direction) || compareValues(a.id, b.id, direction);
        }
        if (key === 'id' || key === 'name') return compareValues(a[key], b[key], direction) || a.id - b.id;
        return compareValues(this.statValue(a, key), this.statValue(b, key), direction) || a.id - b.id;
      });
  });

  readonly selected = computed(() => {
    const id = this.selectedId();
    return id === undefined ? undefined : this.monstersById().get(id);
  });

  readonly usedIn = computed(() => {
    const id = this.selectedId();
    if (id === undefined) return [];
    return this.monsters().flatMap(monster => monster.breedingPairs
      .filter(recipe => [recipe.parent1, recipe.parent2].some(parent =>
        parent.monsterId === id || parent.grandparents.some(grandparent => grandparent.monsterId === id)))
      .map(recipe => ({ monster, recipe })));
  });

  open(id: number | string): boolean {
    const monsterId = Number(id);
    if (!this.monstersById().has(monsterId)) return false;
    this.selectedId.set(monsterId);
    return true;
  }

  openedId(): number | undefined {
    return this.selectedId();
  }

  close(): void {
    this.selectedId.set(undefined);
  }

  toggleFamily(id: number): void { this.selectedFamilies.update(values => toggleValue(values, id)); }
  toggleRank(rank: string): void { this.selectedRanks.update(values => toggleValue(values, rank)); }
  toggleAcquisition(type: AcquisitionType): void { this.selectedAcquisition.update(values => toggleValue(values, type)); }

  clearFilters(): void {
    this.search.set('');
    this.selectedFamilies.set([]);
    this.selectedRanks.set([]);
    this.selectedAcquisition.set([]);
  }

  statValue(monster: ModernMonster, stat: StatName): number | null {
    const value = monster.maxStat[stat];
    return value === null ? null : Number(value);
  }

  traitBonuses(trait: Trait): string {
    return statNames.flatMap(stat => {
      const bonus = trait[`${stat}Bonus`];
      return bonus === null ? [] : [`${this.statLabels[stat]} ${bonus > 0 ? '+' : ''}${bonus}`];
    }).join(', ');
  }
}
