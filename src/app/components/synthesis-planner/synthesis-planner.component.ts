import { DOCUMENT, NgTemplateOutlet } from '@angular/common';
import { Component, OnInit, computed, inject, input, output, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ModernMonster } from '../../data/dark-prince';
import { MonsterPickerComponent } from '../monster-picker/monster-picker.component';
import { PlanIngredient, PlanStep, planSynthesis, TargetPlan } from './synthesis-planner';
import { loadPaddock, savePaddock } from '../../shared/paddock-storage';

interface PlanSection {
  result: PlanIngredient;
  scouts: PlanStep[];
  synthesis?: PlanStep;
}

export function groupPlanSteps(plan: TargetPlan): { sections: PlanSection[]; remainingScouts: PlanStep[] } {
  const sections: PlanSection[] = [];
  const pending: { step: PlanStep; index: number }[] = [];
  plan.steps.forEach((step, index) => {
    if (step.kind === 'scout') {
      pending.push({ step, index });
      return;
    }
    const scouts: typeof pending = [];
    for (const parent of step.parents) {
      if (parent.monsterId === null) continue;
      const match = pending.findIndex(item => item.step.result.monsterId === parent.monsterId);
      if (match !== -1) scouts.push(...pending.splice(match, 1));
    }
    scouts.sort((a, b) => a.index - b.index);
    sections.push({ result: step.result, scouts: scouts.map(item => item.step), synthesis: step });
  });
  if (plan.steps.length === 1 && pending[0]?.step.result.monsterId === plan.target.id) {
    sections.push({ result: pending[0].step.result, scouts: [pending[0].step] });
    pending.length = 0;
  }
  return { sections, remainingScouts: pending.map(item => item.step) };
}

@Component({
  selector: 'app-synthesis-planner',
  imports: [FormsModule, NgTemplateOutlet, MonsterPickerComponent],
  templateUrl: './synthesis-planner.component.html',
  styleUrls: ['../team-planner/team-planner.component.scss', './synthesis-planner.component.scss'],
})
export class SynthesisPlannerComponent implements OnInit {
  private readonly document = inject(DOCUMENT);
  readonly monsters = input.required<ModernMonster[]>();
  readonly game = input<'dqm3' | 'dqm4'>('dqm4');
  readonly lookup = output<number>();

  readonly pendingAvailable = signal<number | null>(null);
  readonly pendingTarget = signal<number | null>(null);
  readonly available = signal<number[]>([]);
  readonly targets = signal<number[]>([]);
  readonly allowScouting = signal(true);
  readonly result = signal<TargetPlan[] | undefined>(undefined);
  readonly groupedPlans = computed(() => this.result()?.map(groupPlanSteps));
  readonly error = signal('');
  readonly paddockError = signal('');
  readonly monstersById = computed(() => new Map(this.monsters().map(monster => [monster.id, monster])));
  readonly expanded = signal<ReadonlySet<number>>(new Set());
  readonly stepPreview = 30;

  ngOnInit(): void {
    const saved = loadPaddock(this.document, this.paddockKey(),
      (value): value is number => typeof value === 'number' && this.monstersById().has(value));
    this.available.set(saved.monsters);
    this.paddockError.set(saved.error);
  }

  scoutList(plan: TargetPlan): string[] {
    return plan.resources.filter(row => row.scouted).map(row => row.scouted > 1 ? `${row.name} ×${row.scouted}` : row.name);
  }

  synthesisCount(plan: TargetPlan): number {
    return plan.steps.filter(step => step.kind === 'synthesize').length;
  }

  visibleSections(sections: PlanSection[], index: number): PlanSection[] {
    return this.expanded().has(index) ? sections : sections.slice(0, this.stepPreview);
  }

  toggleSteps(index: number): void {
    this.expanded.update(values => {
      const next = new Set(values);
      if (!next.delete(index)) next.add(index);
      return next;
    });
  }

  name(id: number): string {
    return this.monstersById().get(id)?.name ?? `Monster #${id}`;
  }

  addAvailable(): void {
    const id = this.pendingAvailable();
    if (id === null) return;
    this.available.update(values => [...values, id]);
    this.pendingAvailable.set(null);
    this.result.set(undefined);
    this.saveAvailable();
  }

  addTarget(): void {
    const id = this.pendingTarget();
    if (id === null || this.targets().length >= 3 || this.targets().includes(id)) return;
    this.targets.update(values => [...values, id]);
    this.pendingTarget.set(null);
    this.result.set(undefined);
  }

  removeAvailable(index: number): void {
    this.available.update(values => values.filter((_, i) => i !== index));
    this.result.set(undefined);
    this.saveAvailable();
  }

  removeTarget(index: number): void {
    this.targets.update(values => values.filter((_, i) => i !== index));
    this.result.set(undefined);
  }

  setScouting(value: boolean): void {
    this.allowScouting.set(value);
    this.result.set(undefined);
  }

  calculate(): void {
    if (!this.targets().length) {
      this.error.set('Add at least one target monster.');
      this.result.set(undefined);
      return;
    }
    this.error.set('');
    this.expanded.set(new Set());
    this.result.set(planSynthesis(this.monsters(), this.available(), this.targets(), { allowScouting: this.allowScouting() }));
  }

  private paddockKey(): string {
    return `dqm-forge:${this.game()}:paddock`;
  }

  private saveAvailable(): void {
    this.paddockError.set(savePaddock(this.document, this.paddockKey(), this.available()));
  }
}
