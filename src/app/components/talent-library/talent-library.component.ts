import { Component, computed, input, output, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ModernMonster, Skill, Talent, TalentUnlock, Trait } from '../../data/dark-prince';
import { compareValues, includesText, ResourceLink, SortState, toggleValue } from '../../shared/resource';
import { DetailDrawerComponent } from '../detail-drawer/detail-drawer.component';
import { SearchableSelectComponent } from '../searchable-select/searchable-select.component';

type SortKey = 'name' | 'maxTp' | 'skills' | 'traits' | 'monsters';
type Availability = 'standard' | 'egg';
type UnlockKind = 'skill' | 'stat' | 'trait';

const statNames = ['hp', 'mp', 'attack', 'defense', 'agility', 'wisdom'] as const;
const statLabels = { hp: 'HP', mp: 'MP', attack: 'ATK', defense: 'DEF', agility: 'AGI', wisdom: 'WIS' } as const;

interface TalentEvolution {
  result: Talent;
  requirements: Talent[];
}

@Component({
  selector: 'app-talent-library',
  imports: [FormsModule, DetailDrawerComponent, SearchableSelectComponent],
  templateUrl: './talent-library.component.html',
})
export class TalentLibraryComponent {
  readonly talents = input.required<Talent[]>();
  readonly skills = input.required<Skill[]>();
  readonly traits = input.required<Trait[]>();
  readonly monsters = input.required<ModernMonster[]>();
  readonly game = input.required<string>();
  readonly navigate = output<ResourceLink>();

  readonly availabilityOptions: { key: Availability; label: string }[] = [{ key: 'standard', label: 'Standard' }, { key: 'egg', label: 'Egg only' }];
  readonly unlockKinds: { key: UnlockKind; label: string }[] = [
    { key: 'skill', label: 'Skills' }, { key: 'stat', label: 'Stat boosts' }, { key: 'trait', label: 'Other traits' },
  ];
  readonly sortOptions: { key: SortKey; label: string }[] = [
    { key: 'name', label: 'Name' }, { key: 'maxTp', label: 'Max TP' }, { key: 'skills', label: 'Skill count' },
    { key: 'traits', label: 'Trait count' }, { key: 'monsters', label: 'Monster count' },
  ];
  readonly search = signal('');
  readonly searchUnlocks = signal(true);
  readonly selectedAvailability = signal<Availability[]>([]);
  readonly selectedKinds = signal<UnlockKind[]>([]);
  readonly attribute = signal('');
  readonly sort = new SortState<SortKey>('name', ['maxTp', 'skills', 'traits', 'monsters']);
  readonly selectedId = signal<number | undefined>(undefined);

  readonly skillsById = computed(() => new Map(this.skills().map(skill => [skill.id, skill])));
  readonly traitsById = computed(() => new Map(this.traits().map(trait => [trait.id, trait])));
  readonly attributes = computed(() => [...new Set(this.skills().flatMap(skill => skill.attributes))].sort((a, b) => a.localeCompare(b)));
  readonly attributeOptions = computed(() => [
    { value: '', label: 'Any attribute' }, ...this.attributes().map(attribute => ({ value: attribute, label: attribute })),
  ]);
  readonly monstersByTalent = computed(() => {
    const result = new Map<number, { monster: ModernMonster; isPrimary: boolean }[]>();
    for (const monster of this.monsters()) {
      for (const talent of monster.talents) result.set(talent.id, [...result.get(talent.id) ?? [], { monster, isPrimary: talent.isPrimary }]);
    }
    return result;
  });
  readonly hasFilters = computed(() => !!this.search().trim() || !!this.selectedAvailability().length ||
    !!this.selectedKinds().length || !!this.attribute());

  readonly rows = computed(() => {
    const availability = this.selectedAvailability();
    const kinds = this.selectedKinds();
    const attribute = this.attribute();
    const key = this.sort.key();
    const direction = this.sort.direction();
    const value = (talent: Talent): string | number => {
      switch (key) {
        case 'name': return talent.name;
        case 'maxTp': return this.maxTp(talent);
        case 'skills': return this.count(talent, false);
        case 'traits': return this.count(talent, true);
        case 'monsters': return this.monstersByTalent().get(talent.id)?.length ?? 0;
      }
    };
    return this.talents()
      .filter(talent => (includesText(this.search(), talent.name) ||
          (this.searchUnlocks() && talent.unlocks.some(unlock => includesText(this.search(), this.unlockName(unlock))))) &&
        (!availability.length || availability.includes(talent.isEggOnly ? 'egg' : 'standard')) &&
        (!kinds.length || kinds.some(kind => talent.unlocks.some(unlock => this.unlockKind(unlock) === kind))) &&
        (!attribute || talent.unlocks.some(unlock => !unlock.isTrait && this.skillsById().get(unlock.id)?.attributes.includes(attribute))))
      .sort((a, b) => compareValues(value(a), value(b), direction) || a.name.localeCompare(b.name));
  });

  readonly selected = computed(() => this.talents().find(talent => talent.id === this.selectedId()));
  readonly evolutionRecipes = computed<TalentEvolution[]>(() => {
    const byId = new Map(this.talents().map(talent => [talent.id, talent]));
    return this.talents().flatMap(result => (result.evolvesFrom ?? []).map(ids => ({
      result, requirements: ids.map(id => byId.get(id)!),
    })));
  });
  readonly evolvesFrom = computed(() => this.evolutionRecipes().filter(recipe => recipe.result.id === this.selectedId()));
  readonly evolvesInto = computed(() => this.evolutionRecipes().filter(recipe =>
    recipe.requirements.some(talent => talent.id === this.selectedId())));
  readonly evolutionSections = computed(() => [
    { heading: 'Evolves from', recipes: this.evolvesFrom() },
    { heading: 'Evolves into', recipes: this.evolvesInto() },
  ]);
  readonly evolutionResults = computed(() => {
    const results = new Map<number, Talent[]>();
    for (const recipe of this.evolutionRecipes()) {
      for (const requirement of recipe.requirements) {
        const entries = results.get(requirement.id) ?? [];
        if (!entries.some(talent => talent.id === recipe.result.id)) entries.push(recipe.result);
        results.set(requirement.id, entries);
      }
    }
    return results;
  });

  open(id: number | string): boolean {
    if (!this.talents().some(talent => talent.id === Number(id))) return false;
    this.selectedId.set(Number(id));
    return true;
  }

  openedId(): number | undefined {
    return this.selectedId();
  }

  close(): void {
    this.selectedId.set(undefined);
  }

  toggleAvailability(value: Availability): void { this.selectedAvailability.update(values => toggleValue(values, value)); }
  toggleKind(value: UnlockKind): void { this.selectedKinds.update(values => toggleValue(values, value)); }

  clearFilters(): void {
    this.search.set('');
    this.selectedAvailability.set([]);
    this.selectedKinds.set([]);
    this.attribute.set('');
  }

  maxTp(talent: Talent): number {
    return talent.unlocks.reduce((max, unlock) => Math.max(max, unlock.tpCost), 0);
  }

  count(talent: Talent, isTrait: boolean): number {
    return talent.unlocks.filter(unlock => unlock.isTrait === isTrait).length;
  }

  unlockName(unlock: TalentUnlock): string {
    const record = unlock.isTrait ? this.traitsById().get(unlock.id) : this.skillsById().get(unlock.id);
    return record?.name ?? `Unknown ${unlock.isTrait ? 'trait' : 'skill'} #${unlock.id}`;
  }

  unlockKind(unlock: TalentUnlock): UnlockKind {
    if (!unlock.isTrait) return 'skill';
    const trait = this.traitsById().get(unlock.id);
    return trait && statNames.some(stat => trait[`${stat}Bonus`] !== null) ? 'stat' : 'trait';
  }

  unlockDetail(unlock: TalentUnlock): string {
    if (unlock.isTrait) {
      const trait = this.traitsById().get(unlock.id);
      return trait?.description ?? 'Description unavailable.';
    }
    const skill = this.skillsById().get(unlock.id);
    if (!skill) return 'Details unavailable.';
    return [skill.type, skill.attributes.join(', '), skill.description].filter(Boolean).join(' · ');
  }

  preview(talent: Talent): string {
    const names = talent.unlocks.filter(unlock => !unlock.isTrait).slice(0, 4).map(unlock => this.unlockName(unlock));
    const statTotals = new Map<string, number>();
    for (const unlock of talent.unlocks) {
      const trait = unlock.isTrait ? this.traitsById().get(unlock.id) : undefined;
      for (const stat of statNames) {
        const bonus = trait?.[`${stat}Bonus`];
        if (bonus) statTotals.set(statLabels[stat], (statTotals.get(statLabels[stat]) ?? 0) + bonus);
      }
    }
    const totals = [...statTotals].map(([stat, total]) => `${stat} ${total > 0 ? '+' : ''}${total}`);
    const more = this.count(talent, false) > names.length ? ['…'] : [];
    return [...names, ...more, ...totals].join(', ');
  }
}
