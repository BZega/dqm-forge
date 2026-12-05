import { Component, computed, input, output, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ModernMonster, Talent, Trait } from '../../data/dark-prince';
import { compareValues, includesText, ResourceLink, SortState, toggleValue } from '../../shared/resource';
import { DetailDrawerComponent } from '../detail-drawer/detail-drawer.component';

const statNames = ['hp', 'mp', 'attack', 'defense', 'agility', 'wisdom'] as const;
type StatName = typeof statNames[number];
type Source = 'monster' | 'talent';
type SortKey = 'name' | 'monsters' | 'talents';

interface MonsterUse { monster: ModernMonster; level: number; size: 'Small' | 'Large'; }
interface TalentUse { talent: Talent; tpCosts: number[]; }

@Component({
  selector: 'app-trait-library',
  imports: [FormsModule, DetailDrawerComponent],
  templateUrl: './trait-library.component.html',
})
export class TraitLibraryComponent {
  readonly traits = input.required<Trait[]>();
  readonly talents = input.required<Talent[]>();
  readonly monsters = input.required<ModernMonster[]>();
  readonly game = input.required<string>();
  readonly navigate = output<ResourceLink>();

  readonly statNames = statNames;
  readonly statLabels: Record<StatName, string> = { hp: 'HP', mp: 'MP', attack: 'ATK', defense: 'DEF', agility: 'AGI', wisdom: 'WIS' };
  readonly sources: { key: Source; label: string }[] = [{ key: 'monster', label: 'Monster trait' }, { key: 'talent', label: 'Talent unlock' }];
  readonly sortOptions: { key: SortKey; label: string }[] = [
    { key: 'name', label: 'Name' }, { key: 'monsters', label: 'Monster count' }, { key: 'talents', label: 'Talent count' },
  ];
  readonly search = signal('');
  readonly selectedStats = signal<StatName[]>([]);
  readonly selectedSources = signal<Source[]>([]);
  readonly sort = new SortState<SortKey>('name', ['monsters', 'talents']);
  readonly selectedId = signal<number | undefined>(undefined);

  readonly monsterUses = computed(() => {
    const result = new Map<number, MonsterUse[]>();
    for (const monster of this.monsters()) {
      for (const [size, entries] of [['Small', monster.traits.small], ['Large', monster.traits.large]] as const) {
        for (const entry of entries) result.set(entry.id, [...result.get(entry.id) ?? [], { monster, level: entry.level, size }]);
      }
    }
    return result;
  });
  readonly talentUses = computed(() => {
    const result = new Map<number, TalentUse[]>();
    for (const talent of this.talents()) {
      for (const unlock of talent.unlocks) {
        if (!unlock.isTrait) continue;
        const uses = result.get(unlock.id) ?? [];
        const existing = uses.find(use => use.talent === talent);
        if (existing) existing.tpCosts.push(unlock.tpCost);
        else uses.push({ talent, tpCosts: [unlock.tpCost] });
        result.set(unlock.id, uses);
      }
    }
    return result;
  });
  readonly hasFilters = computed(() => !!this.search().trim() || !!this.selectedStats().length || !!this.selectedSources().length);

  readonly rows = computed(() => {
    const stats = this.selectedStats();
    const sources = this.selectedSources();
    const key = this.sort.key();
    const direction = this.sort.direction();
    const value = (trait: Trait): string | number => key === 'name' ? trait.name
      : key === 'monsters' ? this.monsterCount(trait.id) : this.talentUses().get(trait.id)?.length ?? 0;
    return this.traits()
      .filter(trait => includesText(this.search(), trait.name, trait.description) &&
        (!stats.length || stats.some(stat => trait[`${stat}Bonus`] !== null)) &&
        (!sources.length || sources.some(source => source === 'monster'
          ? this.monsterUses().has(trait.id) : this.talentUses().has(trait.id))))
      .sort((a, b) => compareValues(value(a), value(b), direction) || a.name.localeCompare(b.name));
  });

  readonly selected = computed(() => this.traits().find(trait => trait.id === this.selectedId()));

  open(id: number | string): boolean {
    if (!this.traits().some(trait => trait.id === Number(id))) return false;
    this.selectedId.set(Number(id));
    return true;
  }

  openedId(): number | undefined {
    return this.selectedId();
  }

  close(): void {
    this.selectedId.set(undefined);
  }

  toggleStat(stat: StatName): void { this.selectedStats.update(values => toggleValue(values, stat)); }
  toggleSource(source: Source): void { this.selectedSources.update(values => toggleValue(values, source)); }

  clearFilters(): void {
    this.search.set('');
    this.selectedStats.set([]);
    this.selectedSources.set([]);
  }

  monsterCount(traitId: number): number {
    return new Set(this.monsterUses().get(traitId)?.map(use => use.monster.id)).size;
  }

  bonuses(trait: Trait): string {
    return statNames.flatMap(stat => {
      const bonus = trait[`${stat}Bonus`];
      return bonus === null ? [] : [`${this.statLabels[stat]} ${bonus > 0 ? '+' : ''}${bonus}`];
    }).join(', ');
  }
}
