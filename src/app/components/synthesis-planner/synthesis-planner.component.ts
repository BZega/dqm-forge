import { DOCUMENT, NgTemplateOutlet } from '@angular/common';
import { ChangeDetectorRef, Component, ElementRef, HostListener, OnInit, computed, inject, input, output, signal, viewChild } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ModernMonster } from '../../data/dark-prince';
import { MonsterPickerComponent } from '../monster-picker/monster-picker.component';
import { availableSynthesisPairs, canUseSynthesisSelection, isSynthesisIngredient, maxSynthesisTargets, PlanIngredient, PlanStep, planSynthesis, SynthesisPreference, TargetPlan, validateSynthesisCompletion } from './synthesis-planner';
import { loadPaddock, savePaddock } from '../../shared/paddock-storage';
import { PlannerCurtainsDirective } from '../team-planner/planner-curtains.directive';

interface PlanSection {
  result: PlanIngredient;
  scouts: PlanStep[];
  synthesis?: PlanStep;
}

interface ScoutEntry {
  monsterId: number;
  target: string;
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
  imports: [FormsModule, NgTemplateOutlet, MonsterPickerComponent, PlannerCurtainsDirective],
  templateUrl: './synthesis-planner.component.html',
  styleUrls: ['../team-planner/team-planner.component.scss', '../team-planner/planner-curtains.scss', './synthesis-planner.component.scss'],
})
export class SynthesisPlannerComponent implements OnInit {
  private readonly document = inject(DOCUMENT);
  private readonly changeDetector = inject(ChangeDetectorRef);
  private readonly completionDialog = viewChild<ElementRef<HTMLDialogElement>>('completionDialog');
  private completionOpener: HTMLElement | undefined;
  private readonly scoutingDialog = viewChild<ElementRef<HTMLDialogElement>>('scoutingDialog');
  private scoutingOpener: HTMLElement | undefined;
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
  readonly maxTargets = maxSynthesisTargets;
  readonly pairPreferences = signal<readonly SynthesisPreference[]>([]);
  readonly scoutEntries = computed(() => {
    const entries: ScoutEntry[] = [];
    for (const plan of this.result() ?? []) {
      for (const step of plan.steps) {
        if (step.kind === 'scout' && step.result.monsterId !== null) {
          entries.push({ monsterId: step.result.monsterId, target: plan.target.name });
        }
      }
    }
    return entries.sort((a, b) => this.name(a.monsterId).localeCompare(this.name(b.monsterId)));
  });
  readonly scouting = signal<{
    plans: readonly TargetPlan[];
    inventory: readonly number[];
    entries: readonly ScoutEntry[];
  } | null>(null);
  readonly selectedScouts = signal<ReadonlySet<number>>(new Set());
  readonly scoutingError = signal('');
  readonly scoutingValidation = computed(() => {
    const pending = this.scouting();
    if (!pending) return '';
    if (pending.plans !== this.result() || pending.inventory.length !== this.available().length ||
      pending.inventory.some((id, index) => id !== this.available()[index])) {
      return 'The paddock or plan changed. Cancel and reopen the scout list before submitting.';
    }
    const selected = [...this.selectedScouts()];
    if (!selected.length) return 'Select at least one scouted monster.';
    if (selected.some(index => !Number.isInteger(index) || index < 0 || index >= pending.entries.length ||
      !this.monstersById().get(pending.entries[index].monsterId)?.acquisition.includes('scout'))) {
      return 'Select valid monsters from the scout list.';
    }
    return '';
  });
  readonly stepPairs = computed(() => {
    const pairs = new Map<PlanStep, number[][]>();
    this.groupedPlans()?.forEach((plan, index) => {
      for (const section of this.visibleSections(plan.sections, index)) {
        if (section.synthesis) pairs.set(section.synthesis,
          availableSynthesisPairs(this.monsters(), section.synthesis, this.available(), this.game()));
      }
    });
    return pairs;
  });
  readonly completion = signal<{ step: PlanStep; inventory: readonly number[]; mode: 'complete' | 'suggest' } | null>(null);
  readonly selectedCopies = signal<ReadonlySet<number>>(new Set());
  readonly suggestedCopies = signal<ReadonlySet<number>>(new Set());
  readonly completionError = signal('');
  readonly completionCopies = computed(() => {
    const pending = this.completion();
    if (!pending) return [];
    const selected = this.selectedCopies();
    const ids = [...selected].map(index => pending.inventory[index]);
    return pending.inventory.map((id, index) => ({ id, index })).filter(copy => {
      const monster = this.monstersById().get(copy.id);
      if (!monster || !isSynthesisIngredient(pending.step, monster, this.game())) return false;
      return selected.has(copy.index) || (selected.size < pending.step.parents.length &&
        canUseSynthesisSelection(this.monsters(), pending.step, [...ids, copy.id], this.game()));
    });
  });
  readonly suggestedCompletionCopies = computed(() =>
    this.completionCopies().filter(copy => this.suggestedCopies().has(copy.index)));
  readonly alternativeCompletionCopies = computed(() =>
    this.completionCopies().filter(copy => !this.suggestedCopies().has(copy.index)));
  readonly completionValidation = computed(() => {
    const pending = this.completion();
    if (!pending) return '';
    if (pending.inventory.length !== this.available().length ||
      pending.inventory.some((id, index) => id !== this.available()[index]) ||
      !this.result()?.some(plan => plan.steps.includes(pending.step))) {
      return 'The paddock or plan changed. Cancel and reopen this step before confirming.';
    }
    const selected = [...this.selectedCopies()];
    if (selected.some(index => !Number.isInteger(index) || index < 0 || index >= pending.inventory.length)) {
      return 'Select monsters from the current paddock.';
    }
    return validateSynthesisCompletion(this.monsters(), pending.step, selected.map(index => pending.inventory[index]), this.game());
  });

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

  openCompletion(step: PlanStep, opener: HTMLButtonElement, mode: 'complete' | 'suggest' = 'complete'): void {
    if (!this.result()?.some(plan => plan.steps.includes(step)) || step.kind !== 'synthesize' || step.result.monsterId === null) {
      this.error.set('This synthesis step is no longer available.');
      return;
    }
    const inventory = [...this.available()];
    const pairs = this.stepPairs().get(step) ?? [];
    if (!pairs.length || (mode === 'suggest' && pairs.length < 2)) {
      this.error.set(mode === 'suggest' ? 'No alternative synthesis pair is available in the paddock.' :
        'Add recipe-valid ingredients to the paddock before synthesizing this monster.');
      return;
    }
    const selected = new Set(pairs[0]);
    this.completionOpener = opener;
    this.completion.set({ step, inventory, mode });
    this.selectedCopies.set(selected);
    this.suggestedCopies.set(new Set(selected));
    this.completionError.set('');
    this.changeDetector.detectChanges();
    this.completionDialog()!.nativeElement.showModal();
  }

  toggleCompletionMonster(index: number): void {
    this.selectedCopies.update(values => {
      const next = new Set(values);
      if (!next.delete(index)) next.add(index);
      return next;
    });
    this.completionError.set('');
  }

  confirmCompletion(): void {
    const pending = this.completion();
    if (!pending) return;
    const error = this.completionValidation();
    if (error) {
      this.completionError.set(error);
      return;
    }
    if (pending.mode === 'suggest') {
      this.useSuggestedPair();
      return;
    }
    const id = pending.step.result.monsterId;
    if (id === null) {
      this.completionError.set('This step does not have a recorded synthesis result.');
      return;
    }
    this.available.set([...pending.inventory.filter((_, index) => !this.selectedCopies().has(index)), id]);
    this.saveAvailable();
    this.calculate();
    this.changeDetector.detectChanges();
    this.cancelCompletion();
  }

  private useSuggestedPair(): void {
    const pending = this.completion();
    if (!pending || !pending.step.recipe || pending.step.result.monsterId === null) return;
    const plan = this.result()?.find(plan => plan.steps.includes(pending.step));
    if (!plan) {
      this.completionError.set('This synthesis step is no longer available.');
      return;
    }
    const occurrence = plan.steps.slice(0, plan.steps.indexOf(pending.step)).filter(step =>
      step.kind === 'synthesize' && step.result.monsterId === pending.step.result.monsterId).length;
    const preference: SynthesisPreference = {
      targetId: plan.target.id, resultId: pending.step.result.monsterId, occurrence,
      recipeId: pending.step.recipe.id, monsterIds: [...this.selectedCopies()].map(index => pending.inventory[index]),
    };
    const preferences = [...this.pairPreferences().filter(existing =>
      existing.targetId !== preference.targetId || existing.resultId !== preference.resultId || existing.occurrence !== occurrence), preference];
    const updated = this.buildPlan(preferences);
    const applied = updated.find(plan => plan.target.id === preference.targetId)?.steps.filter(step =>
      step.kind === 'synthesize' && step.result.monsterId === preference.resultId)[occurrence];
    const key = (ids: readonly (number | null)[]): string => [...ids].sort((a, b) => (a ?? -1) - (b ?? -1)).join(',');
    if (!applied || applied.recipe?.id !== preference.recipeId || key(applied.parents.map(parent => parent.monsterId)) !== key(preference.monsterIds)) {
      this.completionError.set('Those monsters are needed by an earlier step or target. Choose another pair.');
      return;
    }
    this.pairPreferences.set(preferences);
    this.result.set(updated);
    this.error.set('');
    this.changeDetector.detectChanges();
    this.cancelCompletion();
  }

  addScoutedMonster(step: PlanStep): void {
    const id = step.result.monsterId;
    if (step.kind !== 'scout' || id === null || !this.result()?.some(plan => plan.steps.includes(step)) ||
      !this.monstersById().get(id)?.acquisition.includes('scout')) {
      this.error.set('This scouting step is no longer available.');
      return;
    }
    this.addAvailable(id);
  }

  openScoutList(opener: HTMLButtonElement): void {
    const plans = this.result();
    const entries = this.scoutEntries();
    if (!plans || !entries.length) {
      this.error.set('There are no remaining scouts in this plan.');
      return;
    }
    this.scoutingOpener = opener;
    this.scouting.set({ plans, inventory: [...this.available()], entries });
    this.selectedScouts.set(new Set());
    this.scoutingError.set('');
    this.changeDetector.detectChanges();
    this.scoutingDialog()!.nativeElement.showModal();
  }

  toggleScout(index: number): void {
    this.selectedScouts.update(values => {
      const next = new Set(values);
      if (!next.delete(index)) next.add(index);
      return next;
    });
    this.scoutingError.set('');
  }

  selectAllScouts(selected: boolean): void {
    this.selectedScouts.set(new Set(selected ? this.scouting()?.entries.map((_, index) => index) : []));
    this.scoutingError.set('');
  }

  submitScouts(): void {
    const pending = this.scouting();
    if (!pending) return;
    const error = this.scoutingValidation();
    if (error) {
      this.scoutingError.set(error);
      return;
    }
    const ids = [...this.selectedScouts()].map(index => pending.entries[index].monsterId);
    this.available.set([...pending.inventory, ...ids]);
    this.saveAvailable();
    this.calculate();
    this.changeDetector.detectChanges();
    this.cancelScouting();
  }

  @HostListener('window:hashchange')
  cancelScouting(): void {
    const dialog = this.scoutingDialog()?.nativeElement;
    if (dialog?.open) dialog.close();
    this.resetScouting();
  }

  resetScouting(): void {
    if (this.scoutingDialog()?.nativeElement.open) return;
    this.scouting.set(null);
    this.selectedScouts.set(new Set());
    this.scoutingError.set('');
    const opener = this.scoutingOpener;
    this.scoutingOpener = undefined;
    if (opener?.isConnected) opener.focus();
    else if (opener) this.document.getElementById(`${this.game()}-plan-results-heading`)?.focus();
  }

  @HostListener('window:hashchange')
  cancelCompletion(): void {
    const dialog = this.completionDialog()?.nativeElement;
    if (dialog?.open) dialog.close();
    this.resetCompletion();
  }

  resetCompletion(): void {
    if (this.completionDialog()?.nativeElement.open) return;
    this.completion.set(null);
    this.selectedCopies.set(new Set());
    this.suggestedCopies.set(new Set());
    this.completionError.set('');
    const opener = this.completionOpener;
    this.completionOpener = undefined;
    if (opener?.isConnected) opener.focus();
    else if (opener) this.document.getElementById(`${this.game()}-plan-results-heading`)?.focus();
  }

  addAvailable(id = this.pendingAvailable()): void {
    if (id === null) return;
    if (!this.monstersById().has(id)) {
      this.error.set('Select a valid monster from the list.');
      return;
    }
    this.error.set('');
    this.available.update(values => [...values, id]);
    this.pendingAvailable.set(null);
    if (this.result()) this.calculate();
    this.saveAvailable();
  }

  addTarget(id = this.pendingTarget()): void {
    if (id === null) return;
    if (!this.monstersById().has(id)) {
      this.error.set('Select a valid monster from the list.');
      return;
    }
    this.error.set('');
    this.pendingTarget.set(null);
    if (this.targets().length >= this.maxTargets || this.targets().includes(id)) return;
    this.targets.update(values => [...values, id]);
    this.result.set(undefined);
  }

  removeAvailable(index: number): void {
    this.available.update(values => values.filter((_, i) => i !== index));
    if (this.result()) this.calculate();
    this.saveAvailable();
  }

  removeTarget(index: number): void {
    const removed = this.targets()[index];
    this.targets.update(values => values.filter((_, i) => i !== index));
    this.pairPreferences.update(preferences => preferences.filter(preference => preference.targetId !== removed));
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
    this.result.set(this.buildPlan());
  }

  private buildPlan(preferredSynthesis = this.pairPreferences()): TargetPlan[] {
    return planSynthesis(this.monsters(), this.available(), this.targets(), {
      allowScouting: this.allowScouting(), game: this.game(), preferredSynthesis,
    });
  }

  private paddockKey(): string {
    return `dqm-forge:${this.game()}:paddock`;
  }

  private saveAvailable(): void {
    this.paddockError.set(savePaddock(this.document, this.paddockKey(), this.available()));
  }
}
