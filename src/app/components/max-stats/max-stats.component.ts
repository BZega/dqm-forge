import { Component } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { SearchableSelectComponent } from '../searchable-select/searchable-select.component';
import { calculateMaxStats, familyStatLabels, Monster, monsters, statNames } from './max-stats';

@Component({
  selector: 'app-max-stats',
  imports: [FormsModule, SearchableSelectComponent],
  templateUrl: './max-stats.component.html',
  styleUrl: './max-stats.component.scss',
})
export class MaxStatsComponent {
  readonly monsters = monsters;
  readonly monsterOptions = [
    { value: '', label: '' },
    ...[...monsters].sort((a, b) => a.name.localeCompare(b.name)).map(monster => ({ value: monster.name, label: monster.name })),
  ];
  readonly families = ['None', 'Slime', 'Dragon', 'Nature', 'Beast', 'Material', 'Demon', 'Undead', 'Boss'];
  readonly familyOptions = this.families.map((name, value) => ({
    value, label: familyStatLabels[value] ? `${name} (${familyStatLabels[value]})` : name,
  }));
  readonly statNames = statNames;
  name = monsters[0].name;
  parents: [number, number] = [0, 0];
  levels: [number, number] = [10, 10];
  grandparents: [number, number, number, number] = [0, 0, 0, 0];
  size = 50;
  result: Monster | undefined;
  error = '';
  readonly imageNames = new Set(['Slime', 'Goonache Goodie', 'Shell Slime', 'Buddy Slime', 'Scallop Slime', 'Wing Slime', 'Bubble Slime']);

  get displayedMonster(): Monster | undefined {
    return this.result ?? monsters.find(item => item.name === this.name);
  }

  calculate(): void {
    const monster = monsters.find(item => item.name === this.name);
    if (!monster) {
      this.error = 'Select a monster.';
      this.result = undefined;
      return;
    }
    try {
      this.result = calculateMaxStats(monster, this.parents, this.levels, this.grandparents, this.size);
      this.error = '';
    } catch (error) {
      this.result = undefined;
      this.error = error instanceof Error ? error.message : 'Unable to calculate stats.';
    }
  }
}
