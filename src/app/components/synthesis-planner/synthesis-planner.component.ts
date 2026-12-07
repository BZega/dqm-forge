import { DOCUMENT, NgTemplateOutlet } from '@angular/common';
import { ChangeDetectorRef, Component, ElementRef, HostListener, OnInit, computed, inject, input, output, signal, viewChild } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ModernMonster } from '../../data/dark-prince';
import { MonsterPickerComponent } from '../monster-picker/monster-picker.component';
import { availableScoutSynthesis, availableSynthesisPairs, canUseSynthesisSelection, isSynthesisIngredient, maxSynthesisTargets, PlanIngredient, PlanStep, planSynthesis, SynthesisPreference, TargetPlan, validateSynthesisCompletion } from './synthesis-planner';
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
  step: PlanStep;
}

interface SummaryCopy {
  plan: TargetPlan;
  monsterId: number;
  label: string;
  sectionIndex: number;
  parentIndex: number;
}

interface PaddockSuggestions {
  alternatives: Map<PlanStep, PlanStep>;
  allocated: Map<PlanStep, number[]>;
  free: number[];
  choices: Map<PlanStep, SynthesisPreference>;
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
  private obtainedStorageLoaded = false;
  readonly monsters = input.required<ModernMonster[]>();
  readonly game = input<'dqm3' | 'dqm4'>('dqm4');
  readonly lookup = output<number>();

  readonly pendingAvailable = signal<number | null>(null);
  readonly pendingTarget = signal<number | null>(null);
  readonly available = signal<number[]>([]);
  readonly targets = signal<number[]>([]);
  readonly allowScouting = signal(true);
  readonly moleHole = signal(false);
  readonly obtained = signal<string[]>([]);
  readonly obtainedError = signal('');
  readonly obtainedIds = computed(() => {
    const names = new Set(this.obtained());
    return new Set(this.monsters().filter(monster => names.has(monster.name)).map(monster => monster.id));
  });
  readonly result = signal<TargetPlan[] | undefined>(undefined);
  readonly groupedPlans = computed(() => this.result()?.map(groupPlanSteps));
  readonly error = signal('');
  readonly paddockError = signal('');
  readonly monstersById = computed(() => new Map(this.monsters().map(monster => [monster.id, monster])));
  readonly expanded = signal<ReadonlySet<number>>(new Set());
  readonly stepPreview = 30;
  readonly maxTargets = maxSynthesisTargets;
  readonly pairPreferences = signal<readonly SynthesisPreference[]>([]);
  readonly scoutPairPreferences = signal<readonly SynthesisPreference[]>([]);
  readonly ingredientHighlight = signal<{
    plans: readonly TargetPlan[];
    targetIndex: number;
    sectionIndex: number;
    parentIndex: number;
    monsterId: number;
  } | null>(null);
  readonly activeIngredientHighlight = computed(() => {
    const highlight = this.ingredientHighlight();
    return highlight?.plans === this.result() ? highlight : null;
  });
  readonly summaryCopies = computed(() => {
    const summaries = new Map<TargetPlan, { inventory: SummaryCopy[]; scout: SummaryCopy[] }>();
    this.result()?.forEach((plan, index) => {
      const grouped = this.groupedPlans()?.[index];
      if (grouped) summaries.set(plan, this.buildSummaryCopies(plan, grouped));
    });
    return summaries;
  });
  readonly scoutEntries = computed(() => {
    const entries: ScoutEntry[] = [];
    for (const plan of this.result() ?? []) {
      for (const step of plan.steps) {
        if (step.kind === 'scout' && step.result.monsterId !== null) {
          entries.push({ monsterId: step.result.monsterId, target: plan.target.name, step });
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
  readonly scoutableScoutIndices = computed(() =>
    this.scouting()?.entries.flatMap((entry, index) => this.canScoutStep(entry.step) ? [index] : []) ?? []);
  readonly allScoutsSelected = computed(() => this.scoutableScoutIndices().length > 0 &&
    this.scoutableScoutIndices().every(index => this.selectedScouts().has(index)));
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
      !this.canScoutStep(pending.entries[index].step))) {
      return 'Select valid monsters from the scout list.';
    }
    return '';
  });
  readonly paddockSuggestions = computed(() => this.buildPaddockSuggestions(this.scoutPairPreferences()));
  readonly scoutAlternatives = computed(() => this.paddockSuggestions().alternatives);
  readonly stepInventories = computed(() => {
    const suggestions = this.paddockSuggestions();
    const inventories = new Map<PlanStep, ReadonlySet<number>>();
    for (const plan of this.result() ?? []) {
      for (const step of plan.steps) {
        inventories.set(step, new Set([...(suggestions.allocated.get(step) ?? []), ...suggestions.free]));
      }
    }
    return inventories;
  });
  readonly stepPairs = computed(() => {
    const pairs = new Map<PlanStep, number[][]>();
    this.groupedPlans()?.forEach((plan, index) => {
      const sections = this.visibleSections(plan.sections, index);
      const steps = [...sections.flatMap(section => [
        ...section.scouts, ...(section.synthesis ? [section.synthesis] : []),
      ]), ...plan.remainingScouts];
      for (const step of steps) {
        const synthesis = step.kind === 'scout' ? this.scoutAlternatives().get(step) : step;
        if (!synthesis) continue;
        const indices = [...(this.stepInventories().get(step) ?? [])];
        pairs.set(step, availableSynthesisPairs(this.monsters(), synthesis, indices.map(index => this.available()[index]), this.game())
          .map(pair => pair.map(index => indices[index])));
      }
    });
    return pairs;
  });
  readonly completion = signal<{
    step: PlanStep; origin: PlanStep; inventory: readonly number[]; allowed: ReadonlySet<number>; mode: 'complete' | 'suggest';
  } | null>(null);
  readonly selectedCopies = signal<ReadonlySet<number>>(new Set());
  readonly suggestedCopies = signal<ReadonlySet<number>>(new Set());
  readonly completionError = signal('');
  readonly completionCopies = computed(() => {
    const pending = this.completion();
    if (!pending) return [];
    const selected = this.selectedCopies();
    const ids = [...selected].map(index => pending.inventory[index]);
    return pending.inventory.map((id, index) => ({ id, index })).filter(copy => {
      if (!pending.allowed.has(copy.index)) return false;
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
      !this.result()?.some(plan => plan.steps.includes(pending.origin))) {
      return 'The paddock or plan changed. Cancel and reopen this step before confirming.';
    }
    const selected = [...this.selectedCopies()];
    if (selected.some(index => !Number.isInteger(index) || index < 0 || index >= pending.inventory.length)) {
      return 'Select monsters from the current paddock.';
    }
    if (selected.some(index => !pending.allowed.has(index) || !this.stepInventories().get(pending.origin)?.has(index))) {
      return 'Those monsters are needed by an earlier step or target, or another suggested synthesis. Choose another pair.';
    }
    return validateSynthesisCompletion(this.monsters(), pending.step, selected.map(index => pending.inventory[index]), this.game());
  });

  ngOnInit(): void {
    const saved = loadPaddock(this.document, this.paddockKey(),
      (value): value is number => typeof value === 'number' && this.monstersById().has(value));
    this.available.set(saved.monsters);
    this.paddockError.set(saved.error);
    const names = new Set(this.monsters().map(monster => monster.name));
    const obtained = loadPaddock(this.document, this.obtainedKey(),
      (value): value is string => typeof value === 'string' && names.has(value), 'Obtained list');
    this.obtained.set([...new Set(obtained.monsters)]);
    this.obtainedError.set(obtained.error);
    this.obtainedStorageLoaded = !obtained.error;
    this.rememberAvailable();
  }

  summaryMonsters(plan: TargetPlan, source: 'inventory' | 'scout'): SummaryCopy[] {
    return this.summaryCopies().get(plan)?.[source] ?? [];
  }

  scrollToTop(): void {
    this.document.defaultView?.scrollTo({ top: 0, left: 0, behavior: 'instant' });
  }

  private buildPaddockSuggestions(preferences: readonly SynthesisPreference[]): PaddockSuggestions {
    const inventory = this.available();
    const free = new Set(inventory.map((_, index) => index));
    const allocated = new Map<PlanStep, number[]>();
    const alternatives = new Map<PlanStep, PlanStep>();
    const choices = new Map<PlanStep, SynthesisPreference>();
    const claim = (id: number, step?: PlanStep): void => {
      const index = [...free].find(index => inventory[index] === id);
      if (index === undefined) return;
      free.delete(index);
      if (step) allocated.set(step, [...(allocated.get(step) ?? []), index]);
    };
    // Reserve planned ingredients before assigning optional scout syntheses.
    this.result()?.forEach((plan, targetIndex) => {
      if (plan.status === 'owned') {
        claim(plan.target.id);
        return;
      }
      for (const copy of this.summaryCopies().get(plan)?.inventory ?? []) {
        const step = this.groupedPlans()?.[targetIndex].sections[copy.sectionIndex]?.synthesis;
        if (step) claim(copy.monsterId, step);
      }
    });
    for (const plan of this.result() ?? []) {
      const occurrences = new Map<number, number>();
      for (const step of plan.steps) {
        const id = step.result.monsterId;
        if (step.kind !== 'scout' || id === null) continue;
        const occurrence = occurrences.get(id) ?? 0;
        occurrences.set(id, occurrence + 1);
        const preference = preferences.find(preference =>
          preference.targetId === plan.target.id && preference.resultId === id && preference.occurrence === occurrence);
        const indices = [...free];
        const candidates = indices.map(index => inventory[index]);
        const alternative = availableScoutSynthesis(this.monsters(), id, candidates, this.game(), preference);
        if (!alternative?.recipe) continue;
        const pair = availableSynthesisPairs(this.monsters(), alternative, candidates, this.game())[0];
        if (!pair) continue;
        const used = pair.map(index => indices[index]);
        used.forEach(index => free.delete(index));
        allocated.set(step, used);
        alternatives.set(step, alternative);
        choices.set(step, {
          targetId: plan.target.id, resultId: id, occurrence, recipeId: alternative.recipe.id,
          monsterIds: used.map(index => inventory[index]),
        });
      }
    }
    return { alternatives, allocated, choices, free: [...free] };
  }

  private buildSummaryCopies(plan: TargetPlan, grouped: { sections: PlanSection[]; remainingScouts: PlanStep[] }): {
    inventory: SummaryCopy[]; scout: SummaryCopy[];
  } {
    type Copy = 'inventory' | 'scout' | 'produced';
    const queues = new Map<number, Copy[]>();
    for (const row of plan.resources) {
      queues.set(row.monsterId, Array.from({ length: row.available }, (): Copy => 'inventory'));
    }
    const enqueue = (id: number, copy: Copy): void => {
      const queue = queues.get(id);
      if (queue) queue.push(copy);
      else queues.set(id, [copy]);
    };
    const destinations = new Map<PlanStep, { sectionIndex: number; parentIndex: number }>();
    grouped.sections.forEach((section, sectionIndex) => {
      if (section.synthesis) destinations.set(section.synthesis, { sectionIndex, parentIndex: -1 });
      section.scouts.forEach((step, index) => destinations.set(step, { sectionIndex, parentIndex: -(index + 1) }));
    });
    grouped.remainingScouts.forEach((step, parentIndex) => destinations.set(step, { sectionIndex: -1, parentIndex }));
    const inventory: SummaryCopy[] = [];
    const scout: SummaryCopy[] = [];
    for (const step of plan.steps) {
      const destination = destinations.get(step);
      if (step.kind === 'scout' && step.result.monsterId !== null && destination) {
        const entry: SummaryCopy = {
          plan, monsterId: step.result.monsterId, label: step.result.label, ...destination,
        };
        scout.push(entry);
        enqueue(entry.monsterId, 'scout');
      } else if (step.kind === 'synthesize' && destination) {
        step.parents.forEach((parent, parentIndex) => {
          if (parent.monsterId === null) return;
          const copy = queues.get(parent.monsterId)?.shift();
          if (copy === 'inventory') {
            inventory.push({
              plan, monsterId: parent.monsterId, label: parent.label,
              sectionIndex: destination.sectionIndex, parentIndex,
            });
          }
        });
        if (step.result.monsterId !== null) enqueue(step.result.monsterId, 'produced');
      }
    }
    for (const entries of [inventory, scout]) {
      entries.sort((a, b) => this.name(a.monsterId).localeCompare(this.name(b.monsterId)));
      const counts = new Map<number, number>();
      const ordinals = new Map<number, number>();
      for (const entry of entries) counts.set(entry.monsterId, (counts.get(entry.monsterId) ?? 0) + 1);
      for (const entry of entries) {
        const ordinal = (ordinals.get(entry.monsterId) ?? 0) + 1;
        ordinals.set(entry.monsterId, ordinal);
        entry.label = counts.get(entry.monsterId)! > 1 ? `${this.name(entry.monsterId)} (copy ${ordinal})` : this.name(entry.monsterId);
      }
    }
    return { inventory, scout };
  }

  ingredientId(targetIndex: number, sectionIndex: number, parentIndex: number): string {
    return `${this.game()}-ingredient-${targetIndex}-${sectionIndex}-${parentIndex}`;
  }

  highlightsIngredient(targetIndex: number, sectionIndex: number, parentIndex: number): boolean {
    const highlight = this.activeIngredientHighlight();
    return !!highlight && highlight.targetIndex === targetIndex &&
      highlight.sectionIndex === sectionIndex && highlight.parentIndex === parentIndex;
  }

  jumpToIngredient(targetIndex: number, copy: SummaryCopy): void {
    const plans = this.result();
    const grouped = this.groupedPlans()?.[targetIndex];
    if (!plans || !grouped || plans[targetIndex] !== copy.plan) {
      this.error.set('This plan is no longer available.');
      return;
    }
    if (copy.sectionIndex >= this.stepPreview) this.expanded.update(values => new Set([...values, targetIndex]));
    this.ingredientHighlight.set({
      plans, targetIndex, sectionIndex: copy.sectionIndex, parentIndex: copy.parentIndex, monsterId: copy.monsterId,
    });
    this.changeDetector.detectChanges();
    const ingredient = this.document.getElementById(this.ingredientId(targetIndex, copy.sectionIndex, copy.parentIndex));
    if (!ingredient) {
      this.ingredientHighlight.set(null);
      this.error.set('This ingredient is no longer shown. Reopen the current plan and try again.');
      return;
    }
    this.error.set('');
    (ingredient.closest('.recipe-row') ?? ingredient).scrollIntoView({ block: 'center', behavior: 'instant' });
    ingredient.focus({ preventScroll: true });
  }

  @HostListener('document:click', ['$event'])
  clearIngredientHighlight(event: Event): void {
    if (event.target instanceof Element && event.target.closest('.ingredient-jump')) return;
    this.ingredientHighlight.set(null);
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
    if (!this.result()?.some(plan => plan.steps.includes(step)) || step.result.monsterId === null) {
      this.error.set('This synthesis step is no longer available.');
      return;
    }
    const inventory = [...this.available()];
    const synthesis = step.kind === 'scout' ? this.scoutAlternatives().get(step) : step;
    if (!synthesis) {
      this.error.set('There is no paddock-ready synthesis alternative for this scout.');
      return;
    }
    const pairs = this.stepPairs().get(step) ?? [];
    if (!pairs.length || (mode === 'suggest' && pairs.length < 2)) {
      this.error.set(mode === 'suggest' ? 'No alternative synthesis pair is available in the paddock.' :
        'Add recipe-valid ingredients to the paddock before synthesizing this monster.');
      return;
    }
    const selected = new Set(pairs[0]);
    this.completionOpener = opener;
    this.completion.set({ step: synthesis, origin: step, inventory, allowed: this.stepInventories().get(step) ?? new Set(), mode });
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
    if (pending.origin.kind === 'scout') {
      this.useScoutSuggestedPair();
      return;
    }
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

  private useScoutSuggestedPair(): void {
    const pending = this.completion();
    if (!pending || !pending.step.recipe) return;
    const choices = this.paddockSuggestions().choices;
    const current = choices.get(pending.origin);
    if (!current) {
      this.completionError.set('This scout synthesis suggestion is no longer available.');
      return;
    }
    const preference = {
      ...current, recipeId: pending.step.recipe.id,
      monsterIds: [...this.selectedCopies()].map(index => pending.inventory[index]),
    };
    const preferences = [...choices.entries()].map(([step, choice]) => step === pending.origin ? preference : choice);
    const applied = this.buildPaddockSuggestions(preferences).choices.get(pending.origin);
    const key = (ids: readonly number[]): string => [...ids].sort((a, b) => a - b).join(',');
    if (!applied || applied.recipeId !== preference.recipeId || key(applied.monsterIds) !== key(preference.monsterIds)) {
      this.completionError.set('Those monsters are needed by another suggested synthesis. Choose another pair.');
      return;
    }
    this.scoutPairPreferences.set(preferences);
    this.error.set('');
    this.changeDetector.detectChanges();
    this.cancelCompletion();
  }

  addScoutedMonster(step: PlanStep): void {
    const id = step.result.monsterId;
    if (step.kind !== 'scout' || id === null || !this.result()?.some(plan => plan.steps.includes(step)) ||
      !this.canScoutStep(step)) {
      this.error.set('This scouting step is no longer available.');
      return;
    }
    this.addAvailable(id);
  }

  canScoutStep(step: PlanStep): boolean {
    const id = step.result.monsterId;
    if (step.kind !== 'scout' || id === null) return false;
    return step.scoutSource === 'mole-hole'
      ? this.allowScouting() && this.moleHole() && this.obtainedIds().has(id)
      : !!this.monstersById().get(id)?.acquisition.includes('scout');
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
    this.selectedScouts.set(new Set(selected ? this.scoutableScoutIndices() : []));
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
    this.saveAvailable();
    if (this.result()) this.calculate();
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
    this.scoutPairPreferences.update(preferences => preferences.filter(preference => preference.targetId !== removed));
    this.result.set(undefined);
  }

  setScouting(value: boolean): void {
    this.allowScouting.set(value);
    this.result.set(undefined);
  }

  setMoleHole(value: boolean): void {
    this.moleHole.set(value);
    if (this.result()) this.calculate();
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
      allowScouting: this.allowScouting(), moleHole: this.allowScouting() && this.moleHole(),
      obtained: [...this.obtainedIds()], game: this.game(), preferredSynthesis,
    });
  }

  private paddockKey(): string {
    return `dqm-forge:${this.game()}:paddock`;
  }

  private saveAvailable(): void {
    this.rememberAvailable();
    this.paddockError.set(savePaddock(this.document, this.paddockKey(), this.available()));
  }

  private obtainedKey(): string {
    return `dqm-forge:${this.game()}:obtained`;
  }

  private rememberAvailable(): void {
    const names = [...new Set([...this.obtained(), ...this.available().map(id => this.name(id))])];
    if (names.length === this.obtained().length && !this.obtainedError()) return;
    this.obtained.set(names);
    if (this.obtainedStorageLoaded) {
      this.obtainedError.set(savePaddock(this.document, this.obtainedKey(), names, 'Obtained list'));
    }
  }
}
