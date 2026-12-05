import { Component, computed, input, output, signal } from '@angular/core';
import { ModernMonster } from '../../data/dark-prince';
import { MonsterPickerComponent } from '../monster-picker/monster-picker.component';
import { SynthesisRecipeComponent } from '../synthesis-recipe/synthesis-recipe.component';
import { findSynthesisPath, ReachableMonster, reachableFrom, SynthesisStep } from './synthesis-path';

type PathResult =
  | { mode: 'path'; steps: SynthesisStep[] | null }
  | { mode: 'recipes'; target: ModernMonster }
  | { mode: 'reachable'; start: ModernMonster; total: number; groups: { depth: number; entries: ReachableMonster[] }[] };

@Component({
  selector: 'app-synthesis-path',
  imports: [MonsterPickerComponent, SynthesisRecipeComponent],
  templateUrl: './synthesis-path.component.html',
  styleUrl: './synthesis-path.component.scss',
})
export class SynthesisPathComponent {
  readonly monsters = input.required<ModernMonster[]>();
  readonly game = input<'dqm3' | 'dqm4'>('dqm3');
  readonly lookup = output<number>();

  readonly start = signal<number | null>(null);
  readonly target = signal<number | null>(null);
  readonly result = signal<PathResult | undefined>(undefined);
  readonly error = signal('');
  readonly monstersById = computed(() => new Map(this.monsters().map(monster => [monster.id, monster])));

  setStart(id: number | null): void {
    this.start.set(id);
    this.reset();
  }

  setTarget(id: number | null): void {
    this.target.set(id);
    this.reset();
  }

  calculate(): void {
    this.reset();
    const start = this.start();
    const target = this.target();
    if (start === null && target === null) {
      this.error.set('Choose a starting monster, a target, or both.');
      return;
    }
    if (start !== null && target !== null) {
      this.result.set({ mode: 'path', steps: findSynthesisPath(this.monsters(), start, target) });
    } else if (target !== null) {
      this.result.set({ mode: 'recipes', target: this.monstersById().get(target)! });
    } else {
      const reachable = reachableFrom(this.monsters(), start!);
      const depths = [...new Set(reachable.map(entry => entry.path.length))].sort((a, b) => a - b);
      this.result.set({
        mode: 'reachable', start: this.monstersById().get(start!)!, total: reachable.length,
        groups: depths.map(depth => ({
          depth,
          entries: reachable.filter(entry => entry.path.length === depth).sort((a, b) => a.monster.name.localeCompare(b.monster.name)),
        })),
      });
    }
  }

  private reset(): void {
    this.result.set(undefined);
    this.error.set('');
  }
}
