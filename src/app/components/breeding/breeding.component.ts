import { Component, EventEmitter, Output } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { BreedingPair, breedingPath, breedingSources, dwm2Monsters, finalBreeding } from '../../dwm2';
import { SearchableSelectComponent } from '../searchable-select/searchable-select.component';

@Component({
  selector: 'app-breeding',
  imports: [FormsModule, SearchableSelectComponent],
  templateUrl: './breeding.component.html',
  styleUrl: './breeding.component.scss',
})
export class BreedingComponent {
  @Output() readonly lookup = new EventEmitter<string>();
  readonly names = dwm2Monsters.map(monster => monster.name).sort((a, b) => a.localeCompare(b));
  readonly monsterOptions = [{ value: '', label: '' }, ...this.names.map(name => ({ value: name, label: name }))];
  available = '';
  target = '';
  direct = false;
  results: string[] | BreedingPair[] | undefined;
  error = '';

  calculate(): void {
    this.error = '';
    this.results = undefined;
    if (!this.available && !this.target) {
      this.error = 'Select an available monster or a target.';
      return;
    }
    if (this.available && !this.target) {
      this.results = finalBreeding(this.available, this.direct);
    } else if (!this.available) {
      this.results = breedingSources(this.target);
    } else {
      const path = breedingPath(this.available, this.target, this.direct);
      if (path === null) {
        this.error = 'No breeding path found.';
      } else {
        this.results = path;
      }
    }
  }

  isMonster(name: string): boolean {
    return this.names.includes(name);
  }
}
