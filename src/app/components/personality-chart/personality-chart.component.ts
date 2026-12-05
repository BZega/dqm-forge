import { Component, computed, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { compareValues, includesText, SortState, toggleValue } from '../../shared/resource';
import { personalities, Personality } from '../dqm4-max-stats/dqm4-max-stats';

const statNames = ['hp', 'mp', 'attack', 'defense', 'agility', 'wisdom'] as const;
type StatName = typeof statNames[number];
type SortKey = 'name' | StatName;

@Component({
  selector: 'app-personality-chart',
  imports: [FormsModule],
  templateUrl: './personality-chart.component.html',
  styleUrl: './personality-chart.component.scss',
})
export class PersonalityChartComponent {
  readonly statNames = statNames;
  readonly statLabels: Record<StatName, string> = { hp: 'HP', mp: 'MP', attack: 'ATK', defense: 'DEF', agility: 'AGI', wisdom: 'WIS' };
  readonly sortOptions: { key: SortKey; label: string }[] = [
    { key: 'name', label: 'Name' }, ...statNames.map(stat => ({ key: stat, label: this.statLabels[stat] })),
  ];
  readonly personalities = (Object.entries(personalities) as [Personality, readonly number[]][])
    .map(([name, values]) => ({
      name,
      values: Object.fromEntries(statNames.map((stat, index) => [stat, values[index] * 100])) as Record<StatName, number>,
    }));
  readonly search = signal('');
  readonly raises = signal<StatName[]>([]);
  readonly keeps = signal<StatName[]>([]);
  readonly sort = new SortState<SortKey>('name', statNames);
  readonly hasFilters = computed(() => !!this.search().trim() || !!this.raises().length || !!this.keeps().length);

  readonly rows = computed(() => {
    const raises = this.raises();
    const keeps = this.keeps();
    const key = this.sort.key();
    const direction = this.sort.direction();
    return this.personalities
      .filter(personality => includesText(this.search(), personality.name) &&
        raises.every(stat => personality.values[stat] > 0) &&
        keeps.every(stat => personality.values[stat] >= 0))
      .sort((a, b) => compareValues(key === 'name' ? a.name : a.values[key], key === 'name' ? b.name : b.values[key], direction) ||
        a.name.localeCompare(b.name));
  });

  toggleRaise(stat: StatName): void { this.raises.update(values => toggleValue(values, stat)); }
  toggleKeep(stat: StatName): void { this.keeps.update(values => toggleValue(values, stat)); }

  clearFilters(): void {
    this.search.set('');
    this.raises.set([]);
    this.keeps.set([]);
  }

  symbol(value: number): string {
    return value === 0 ? '' : value > 0 ? '+'.repeat(value / 100) : '−'.repeat(-value / 100);
  }
}
