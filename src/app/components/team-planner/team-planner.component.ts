import { Component, EventEmitter, Output } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { dwm2Monsters, getMonster, monsterTypes } from '../../dwm2';
import { BreedingGuide, planBreedingGuide } from './team-planner';
import { SearchableSelectComponent } from '../searchable-select/searchable-select.component';

@Component({
  selector: 'app-team-planner',
  imports: [FormsModule, SearchableSelectComponent],
  templateUrl: './team-planner.component.html',
  styleUrl: './team-planner.component.scss',
})
export class TeamPlannerComponent {
  @Output() readonly lookup = new EventEmitter<string>();
  readonly names = dwm2Monsters.map(monster => monster.name).sort((a, b) => a.localeCompare(b));
  readonly monsterOptions = [{ value: '', label: '' }, ...this.names.map(name => ({ value: name, label: name }))];
  available = '';
  target = '';
  availableMonsters: string[] = [];
  targetMonsters: string[] = [];
  direct = false;
  result: BreedingGuide | undefined;
  error = '';

  isMonster(name: string): boolean {
    return !monsterTypes.includes(name) && !!getMonster(name);
  }

  addAvailable(): void {
    if (!this.available) return;
    this.availableMonsters.push(this.available);
    this.available = '';
    this.result = undefined;
  }

  addTarget(): void {
    if (!this.target || this.targetMonsters.length >= 3 || this.targetMonsters.includes(this.target)) return;
    this.targetMonsters.push(this.target);
    this.target = '';
    this.result = undefined;
  }

  removeAvailable(index: number): void {
    this.availableMonsters.splice(index, 1);
    this.result = undefined;
  }

  removeTarget(index: number): void {
    this.targetMonsters.splice(index, 1);
    this.result = undefined;
  }

  calculate(): void {
    if (!this.targetMonsters.length) {
      this.error = 'Select at least one target monster.';
      this.result = undefined;
      return;
    }
    this.error = '';
    this.result = planBreedingGuide(this.availableMonsters, this.targetMonsters, this.direct);
  }
}
