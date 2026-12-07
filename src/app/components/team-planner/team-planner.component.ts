import { DOCUMENT } from '@angular/common';
import { Component, EventEmitter, OnInit, Output, inject } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { dwm2Monsters, getMonster, monsterTypes } from '../../dwm2';
import { BreedingGuide, planBreedingGuide } from './team-planner';
import { SearchableSelectComponent } from '../searchable-select/searchable-select.component';
import { loadPaddock, savePaddock } from '../../shared/paddock-storage';
import { PlannerCurtainsDirective } from './planner-curtains.directive';

@Component({
  selector: 'app-team-planner',
  imports: [FormsModule, SearchableSelectComponent, PlannerCurtainsDirective],
  templateUrl: './team-planner.component.html',
  styleUrls: ['./team-planner.component.scss', './planner-curtains.scss'],
})
export class TeamPlannerComponent implements OnInit {
  private readonly document = inject(DOCUMENT);
  private readonly paddockKey = 'dqm-forge:dwm2:paddock';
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
  paddockError = '';

  ngOnInit(): void {
    const saved = loadPaddock(this.document, this.paddockKey,
      (value): value is string => typeof value === 'string' && this.isMonster(value));
    this.availableMonsters = saved.monsters;
    this.paddockError = saved.error;
  }

  isMonster(name: string): boolean {
    return !monsterTypes.includes(name) && !!getMonster(name);
  }

  addAvailable(name = this.available): void {
    if (!name) return;
    if (!this.isMonster(name)) {
      this.error = 'Select a valid monster from the list.';
      return;
    }
    this.error = '';
    this.availableMonsters.push(name);
    this.available = '';
    if (this.result) this.calculate();
    this.saveAvailable();
  }

  addTarget(name = this.target): void {
    if (!name) return;
    if (!this.isMonster(name)) {
      this.error = 'Select a valid monster from the list.';
      return;
    }
    this.error = '';
    this.target = '';
    if (this.targetMonsters.length >= 3 || this.targetMonsters.includes(name)) return;
    this.targetMonsters.push(name);
    this.result = undefined;
  }

  removeAvailable(index: number): void {
    this.availableMonsters.splice(index, 1);
    if (this.result) this.calculate();
    this.saveAvailable();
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

  private saveAvailable(): void {
    this.paddockError = savePaddock(this.document, this.paddockKey, this.availableMonsters);
  }
}
