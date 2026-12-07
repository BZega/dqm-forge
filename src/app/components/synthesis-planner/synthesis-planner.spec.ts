import { TestBed } from '@angular/core/testing';
import { describe, expect, it } from 'vitest';
import { AcquisitionType, BreedingIngredient, BreedingPair, BreedingParent, ModernMonster } from '../../data/dark-prince';
import { availableScoutSynthesis, availableSynthesisPairs, canUseSynthesisSelection, planSynthesis, validateSynthesisCompletion } from './synthesis-planner';
import { groupPlanSteps, SynthesisPlannerComponent } from './synthesis-planner.component';

let recipeId = 1;
const ingredient = (monsterId: number | null, familyId: number | null = null, rank: string | null = null): BreedingIngredient =>
  ({ monsterId, familyId, rank });
const parent = (item: BreedingIngredient, grandparents: BreedingIngredient[] = []): BreedingParent => ({ ...item, grandparents });
const named = (id: number) => parent(ingredient(id));
const family = (id: number, rank: string | null = null) => parent(ingredient(null, id, rank));
const recipe = (parent1: BreedingParent, parent2: BreedingParent): BreedingPair =>
  ({ id: recipeId++, parent1, parent2, areBothRankSpecific: null });
const monster = (id: number, type: number, rank: string, breedingPairs: BreedingPair[] = [], acquisition: AcquisitionType[] = []): ModernMonster => ({
  id, name: `M${id}`, type, rank, acquisition: breedingPairs.length ? [...acquisition, 'synthesis'] : acquisition, breedingPairs,
  talents: [], traits: { small: [], large: [] }, maxStat: { hp: null, mp: null, attack: null, defense: null, agility: null, wisdom: null, size: 0 },
});
const off = { allowScouting: false };
const on = { allowScouting: true };
const dqm4Off = { allowScouting: false, game: 'dqm4' } as const;
const dqm4On = { allowScouting: true, game: 'dqm4' } as const;
const describeSteps = (plan: ReturnType<typeof planSynthesis>[number]) => plan.steps.map(step => step.kind === 'scout'
  ? `scout ${step.result.label}` : `${step.parents.map(item => item.label).join(' + ')} -> ${step.result.label}`);

describe('planSynthesis', () => {
  it.each(['dqm3', 'dqm4'] as const)('scouts obtained species through Mole Hole only when both options are enabled for %s', game => {
    const records = [monster(1, 1, 'G')];
    const options = { allowScouting: true, moleHole: true, obtained: [1], game };
    const [plan] = planSynthesis(records, [], [1], options);
    expect(plan.status).toBe('ready');
    expect(plan.steps).toHaveLength(1);
    expect(plan.steps[0]).toMatchObject({ kind: 'scout', scoutSource: 'mole-hole' });
    expect(planSynthesis(records, [], [1], { ...options, moleHole: false })[0].status).toBe('blocked');
    expect(planSynthesis(records, [], [1], { ...options, allowScouting: false })[0].status).toBe('blocked');
    expect(planSynthesis(records, [], [1], { ...options, obtained: [] })[0].status).toBe('blocked');
  });

  it('synthesizes a new species once, then scouts repeated copies and reuses it across targets', () => {
    const records = [
      monster(1, 1, 'G'), monster(2, 2, 'G'),
      monster(3, 3, 'F', [recipe(named(1), named(2))]),
      monster(4, 4, 'E', [recipe(named(3), named(3))]),
      monster(5, 5, 'D', [recipe(named(3), named(2))]),
    ];
    const plans = planSynthesis(records, [1, 2], [4, 5], { ...on, moleHole: true });
    expect(plans.map(plan => plan.status)).toEqual(['ready', 'ready']);
    expect(describeSteps(plans[0])).toEqual(['M1 + M2 -> M3', 'scout M3', 'M3 + M3 -> M4']);
    expect(describeSteps(plans[1])).toEqual(['scout M3', 'scout M2', 'M3 + M2 -> M5']);
    expect(plans[0].resources.find(row => row.monsterId === 3)).toMatchObject({ produced: 1, scouted: 1, consumed: 2 });
    const normal = planSynthesis(records, [1, 2, 1, 2], [4], on)[0];
    expect(normal.steps.filter(step => step.kind === 'synthesize' && step.result.monsterId === 3)).toHaveLength(2);
  });

  it('uses newly synthesized Mole Hole candidates in family slots', () => {
    const records = [
      monster(1, 1, 'G'), monster(2, 2, 'G'),
      monster(3, 3, 'F', [recipe(named(1), named(2))]),
      monster(4, 4, 'E', [recipe(named(3), family(3, 'F'))]),
    ];
    const [plan] = planSynthesis(records, [1, 2], [4], { ...on, moleHole: true });
    expect(plan.status).toBe('ready');
    expect(describeSteps(plan)).toEqual(['M1 + M2 -> M3', 'scout M3', 'M3 + M3 -> M4']);
  });

  it('does not unlock species from a blocked target for later targets', () => {
    const records = [
      monster(1, 1, 'G'), monster(2, 2, 'G'),
      monster(3, 3, 'F', [recipe(named(1), named(2))]), monster(4, 4, 'G'),
      monster(5, 5, 'E', [recipe(named(3), named(4))]),
    ];
    const plans = planSynthesis(records, [1, 2], [5, 3], { ...on, moleHole: true });
    expect(plans[0].status).toBe('blocked');
    expect(plans[1].status).toBe('ready');
    expect(describeSteps(plans[1])).toEqual(['M1 + M2 -> M3']);
  });

  it('keeps ordinary field scouts available even when they also qualify as future Mole Hole candidates', () => {
    const records = [
      monster(1, 1, 'G', [], ['scout']), monster(2, 2, 'G', [], ['scout']),
      monster(3, 3, 'F', [recipe(named(1), named(2))], ['scout']),
      monster(4, 4, 'E', [recipe(named(3), named(2))]),
    ];
    const plans = planSynthesis(records, [], [3, 4], { ...on, moleHole: true });
    const scout = plans[1].steps.find(step => step.kind === 'scout' && step.result.monsterId === 3)!;
    expect(scout).toBeDefined();
    expect(scout.scoutSource).toBeUndefined();
  });

  it('offers a scout synthesis only when all physical duplicate ingredients are owned and retains plus requirements', () => {
    const pair = { ...recipe(named(1), named(1)), minPlusTotal: 3 };
    const records = [monster(1, 1, 'G'), monster(2, 1, 'F', [pair], ['scout'])];
    expect(availableScoutSynthesis(records, 2, [1], 'dqm4')).toBeNull();
    const alternative = availableScoutSynthesis(records, 2, [1, 1], 'dqm4')!;
    expect(alternative.parents.map(parent => parent.monsterId)).toEqual([1, 1]);
    expect(alternative.notes).toContain('Parents need a combined plus value of at least 3.');
    expect(validateSynthesisCompletion(records, alternative, [1, 1], 'dqm4')).toBe('');
  });

  it('uses DQM4 B-or-higher family rules for scout alternatives and conserves higher-rank parents when possible', () => {
    const pair = recipe(family(1, 'B'), family(2, 'B'));
    const records = [
      monster(1, 1, 'A'), monster(2, 2, 'F'), monster(3, 3, 'S', [pair], ['scout']),
      monster(4, 1, 'B', [], ['scout']),
    ];
    const higher = availableScoutSynthesis(records, 3, [1, 2], 'dqm4')!;
    expect(higher.notes.some(note => note.includes('scout M4 (rank B)'))).toBe(true);
    expect(availableScoutSynthesis(records, 3, [1, 2], 'dqm3')).toBeNull();
    const lower = availableScoutSynthesis(records, 3, [1, 2, 4], 'dqm4')!;
    expect(new Set(lower.parents.map(parent => parent.monsterId))).toEqual(new Set([2, 4]));
  });

  it('avoids scout alternatives whose paddock pair produces a different monster through a specific recipe', () => {
    const records = [
      monster(1, 1, 'G'), monster(2, 2, 'G'),
      monster(3, 3, 'F', [recipe(family(1, 'G'), family(2, 'G'))], ['scout']),
      monster(4, 4, 'F', [recipe(named(1), named(2))]), monster(5, 2, 'F'),
    ];
    expect(availableScoutSynthesis(records, 3, [1, 2], 'dqm4')).toBeNull();
    const alternative = availableScoutSynthesis(records, 3, [1, 2, 5], 'dqm4')!;
    expect(new Set(alternative.parents.map(parent => parent.monsterId))).toEqual(new Set([1, 5]));
  });

  it('offers four-grandparent scout alternatives only when all four copies are in the paddock', () => {
    const pair = recipe(parent(ingredient(null), [ingredient(1), ingredient(1)]),
      parent(ingredient(null), [ingredient(2), ingredient(3)]));
    const records = [
      monster(1, 1, 'G'), monster(2, 2, 'G'), monster(3, 3, 'G'),
      monster(4, 4, 'S', [pair], ['scout']),
    ];
    expect(availableScoutSynthesis(records, 4, [1, 2, 3], 'dqm4')).toBeNull();
    const alternative = availableScoutSynthesis(records, 4, [1, 1, 2, 3], 'dqm4')!;
    expect(alternative.parents).toHaveLength(4);
    expect(validateSynthesisCompletion(records, alternative, [3, 1, 2, 1], 'dqm4')).toBe('');
    expect(alternative.notes[0]).toContain('All four monsters must be grandparents');
  });

  it('chains synthesis steps from owned monsters and reports usage', () => {
    const records = [
      monster(1, 1, 'G'), monster(2, 2, 'G'), monster(3, 3, 'G'),
      monster(4, 1, 'F', [recipe(named(1), named(2))]),
      monster(5, 2, 'E', [recipe(named(4), named(3))]),
    ];
    const [plan] = planSynthesis(records, [1, 2, 3], [5], off);
    expect(plan.status).toBe('ready');
    expect(describeSteps(plan)).toEqual(['M1 + M2 -> M4', 'M4 + M3 -> M5']);
    expect(plan.fromInventory).toEqual(['M1', 'M2', 'M3']);
    expect(plan.resources.find(row => row.monsterId === 4)).toMatchObject({ produced: 1, consumed: 1, remaining: 0 });
    expect(plan.resources.find(row => row.monsterId === 5)).toMatchObject({ produced: 1, consumed: 0, remaining: 1 });
  });

  describe('synthesis plan sections', () => {
    it('groups scouts with the synthesis that consumes them, including repeated monsters', () => {
      const records = [
        monster(1, 1, 'G', [], ['scout']), monster(2, 2, 'G', [], ['scout']),
        monster(3, 3, 'F', [recipe(named(2), named(2))]),
        monster(4, 4, 'E', [recipe(named(1), named(3))]),
      ];
      const plan = planSynthesis(records, [], [4], on)[0];
      expect(describeSteps(plan)).toEqual(['scout M1', 'scout M2', 'scout M2', 'M2 + M2 -> M3', 'M1 + M3 -> M4']);
      const grouped = groupPlanSteps(plan);
      expect(grouped.sections.map(section => [section.result.label, section.scouts.map(scout => scout.result.label)]))
        .toEqual([['M3', ['M2', 'M2']], ['M4', ['M1']]]);
      expect(grouped.remainingScouts).toEqual([]);

      const fixture = TestBed.createComponent(SynthesisPlannerComponent);
      fixture.componentRef.setInput('monsters', records);
      fixture.componentInstance.result.set([plan]);
      fixture.detectChanges();
      const sections = Array.from(fixture.nativeElement.querySelectorAll('.plan-step')) as HTMLElement[];
      expect(sections.map(section => section.querySelector('h5 button')!.textContent!.trim())).toEqual(['M3', 'M4']);
      expect(sections.map(section => section.querySelector('.recipe-number')!.textContent!.trim())).toEqual(['1', '2']);
      expect(sections[0].querySelectorAll('.step-kind--scout').length).toBe(2);
      expect(sections[1].querySelectorAll('.step-kind--scout').length).toBe(1);
      expect(sections[1].textContent).toContain('M1');
      expect(sections[1].textContent).toContain('M3');
      expect(sections[1].textContent).toContain('=');
      const clicked: number[] = [];
      fixture.componentInstance.lookup.subscribe(id => clicked.push(id));
      sections[0].querySelector<HTMLButtonElement>('h5 button')!.click();
      expect(clicked).toEqual([3]);
    });

    it('retains scout-only targets and scouts left by an incomplete plan', () => {
      const records = [
        monster(1, 1, 'G', [], ['scout']), monster(2, 2, 'G'),
        monster(3, 3, 'F', [recipe(named(1), named(2))]),
      ];
      const scoutOnly = groupPlanSteps(planSynthesis(records, [], [1], on)[0]);
      expect(scoutOnly.sections.map(section => section.result.label)).toEqual(['M1']);
      expect(scoutOnly.sections[0].scouts.map(scout => scout.result.label)).toEqual(['M1']);
      const blocked = planSynthesis(records, [], [3], on)[0];
      const grouped = groupPlanSteps(blocked);
      expect(grouped.sections).toEqual([]);
      expect(grouped.remainingScouts.map(scout => scout.result.label)).toEqual(['M1']);

      const fixture = TestBed.createComponent(SynthesisPlannerComponent);
      fixture.componentRef.setInput('monsters', records);
      fixture.componentInstance.result.set([blocked]);
      fixture.detectChanges();
      expect(fixture.nativeElement.textContent).toContain('Scouting for the incomplete plan');
      expect(fixture.nativeElement.querySelector('.plan-step .step-kind--scout').parentElement.textContent).toContain('M1');
    });

    it('previews complete grouped sections and expands the rest', () => {
      const records = [monster(1, 1, 'G', [], ['scout']), monster(2, 2, 'G'), monster(3, 3, 'F', [recipe(named(1), named(2))])];
      const original = planSynthesis(records, [2], [3], on)[0];
      const plan = { ...original, steps: Array.from({ length: 31 }, () => original.steps).flat() };
      const fixture = TestBed.createComponent(SynthesisPlannerComponent);
      fixture.componentRef.setInput('monsters', records);
      fixture.componentInstance.result.set([plan]);
      fixture.detectChanges();
      expect(fixture.nativeElement.querySelectorAll('ol.plan-steps > li').length).toBe(30);
      expect(fixture.nativeElement.querySelector('.show-steps').textContent).toContain('Show all 31 steps');
      (fixture.nativeElement.querySelector('.show-steps') as HTMLButtonElement).click();
      fixture.detectChanges();
      expect(fixture.nativeElement.querySelectorAll('ol.plan-steps > li').length).toBe(31);
      expect(fixture.nativeElement.querySelector('.show-steps').getAttribute('aria-expanded')).toBe('true');
    });
  });

  it('scouts missing ingredients only when scouting is allowed', () => {
    const records = [monster(1, 1, 'G', [], ['scout']), monster(2, 2, 'G'), monster(3, 3, 'F', [recipe(named(1), named(2))])];
    const [scouted] = planSynthesis(records, [2], [3], on);
    expect(scouted.status).toBe('ready');
    expect(describeSteps(scouted)).toEqual(['scout M1', 'M1 + M2 -> M3']);
    const [blocked] = planSynthesis(records, [2], [3], off);
    expect(blocked.status).toBe('blocked');
    expect(blocked.missing.map(item => item.label)).toEqual(['M1']);
    expect(blocked.missing[0].suggestions[0]).toContain('Scout it');
  });

  it('refreshes scouts, duplicate requirements, and synthesis sections as the paddock changes', () => {
    const records = [
      monster(1, 1, 'G', [], ['scout']), monster(2, 2, 'G', [], ['scout']),
      monster(3, 3, 'F', [recipe(named(1), named(1))]),
      monster(4, 4, 'E', [recipe(named(3), named(2))]),
    ];
    const fixture = TestBed.createComponent(SynthesisPlannerComponent);
    fixture.componentRef.setInput('monsters', records);
    fixture.detectChanges();
    const planner = fixture.componentInstance;
    planner.available.set([]);
    planner.addTarget(4);
    planner.calculate();
    const plan = () => planner.result()![0];
    expect(describeSteps(plan())).toEqual(['scout M1', 'scout M1', 'M1 + M1 -> M3', 'scout M2', 'M3 + M2 -> M4']);
    planner.addAvailable(1);
    expect(describeSteps(plan()).filter(step => step === 'scout M1')).toHaveLength(1);
    planner.addAvailable(1);
    expect(describeSteps(plan()).filter(step => step === 'scout M1')).toHaveLength(0);
    planner.addAvailable(3);
    expect(describeSteps(plan())).toEqual(['scout M2', 'M3 + M2 -> M4']);
    expect(plan().fromInventory).toEqual(['M3']);
    planner.addAvailable(2);
    fixture.detectChanges();
    expect(describeSteps(plan())).toEqual(['M3 + M2 -> M4']);
    expect(fixture.nativeElement.querySelectorAll('.step-kind--scout')).toHaveLength(0);
    expect(fixture.nativeElement.querySelectorAll('.plan-step')).toHaveLength(1);
    planner.addAvailable(4);
    fixture.detectChanges();
    expect(plan().status).toBe('owned');
    expect(fixture.nativeElement.querySelectorAll('.plan-step')).toHaveLength(0);
    planner.removeAvailable(planner.available().length - 1);
    expect(describeSteps(plan())).toEqual(['M3 + M2 -> M4']);
    planner.addAvailable(999);
    expect(planner.available()).not.toContain(999);
    expect(planner.error()).toContain('valid monster');
  });

  it.each(['dqm3', 'dqm4'] as const)('adds confirmed dropdown and Enter choices automatically for %s', game => {
    const records = [monster(1, 1, 'G'), monster(2, 2, 'G')];
    const fixture = TestBed.createComponent(SynthesisPlannerComponent);
    fixture.componentRef.setInput('monsters', records);
    fixture.componentRef.setInput('game', game);
    fixture.detectChanges();
    const planner = fixture.componentInstance;
    planner.available.set([]);
    fixture.detectChanges();
    const input = fixture.nativeElement.querySelector(`#${game}-planner-available`) as HTMLInputElement;
    const type = (text: string) => {
      input.value = text;
      input.dispatchEvent(new Event('input'));
      fixture.detectChanges();
    };
    const enter = () => {
      input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }));
      fixture.detectChanges();
    };
    type('M');
    enter();
    expect(planner.available()).toEqual([1]);
    expect(input.value).toBe('');
    type('M1 typo');
    enter();
    expect(planner.available()).toEqual([1]);
    expect((fixture.nativeElement.querySelector('[aria-label="Add monster you have"]') as HTMLButtonElement).disabled).toBe(true);
    type('m1');
    expect(planner.available()).toEqual([1]);
    enter();
    expect(planner.available()).toEqual([1, 1]);
    expect(input.value).toBe('');
    enter();
    expect(planner.available()).toEqual([1, 1]);
    type('M');
    fixture.nativeElement.querySelector('[role="option"]').click();
    fixture.detectChanges();
    expect(planner.available()).toEqual([1, 1, 1]);
    expect(input.value).toBe('');
    const target = fixture.nativeElement.querySelector(`#${game}-planner-target`) as HTMLInputElement;
    target.value = '2';
    target.dispatchEvent(new Event('input'));
    fixture.detectChanges();
    target.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }));
    fixture.detectChanges();
    expect(planner.targets()).toEqual([2]);
    expect(target.value).toBe('');
    target.value = '2';
    target.dispatchEvent(new Event('input'));
    fixture.detectChanges();
    fixture.nativeElement.querySelector('[role="option"]').click();
    fixture.detectChanges();
    expect(planner.targets()).toEqual([2]);
    expect(target.value).toBe('');
  });

  it.each(['dqm3', 'dqm4'] as const)('allows eight targets but blocks a ninth and duplicate targets for %s', game => {
    const records = Array.from({ length: 9 }, (_, index) => monster(index + 1, 1, 'G'));
    const fixture = TestBed.createComponent(SynthesisPlannerComponent);
    fixture.componentRef.setInput('monsters', records);
    fixture.componentRef.setInput('game', game);
    fixture.detectChanges();
    const planner = fixture.componentInstance;
    planner.addTarget(1);
    planner.addTarget(1);
    planner.addTarget(999);
    expect(planner.targets()).toEqual([1]);
    for (let id = 2; id <= 9; id++) planner.addTarget(id);
    expect(planner.targets()).toEqual([1, 2, 3, 4, 5, 6, 7, 8]);
    planner.available.set([1, 2, 3, 4, 5, 6, 7, 8]);
    planner.calculate();
    fixture.detectChanges();
    expect(planner.result()!.map(plan => [plan.target.id, plan.status])).toEqual(
      Array.from({ length: 8 }, (_, index) => [index + 1, 'owned']));
    expect(fixture.nativeElement.querySelectorAll('.plan-card')).toHaveLength(8);
    expect(fixture.nativeElement.textContent).toContain('8/8');
    expect((fixture.nativeElement.querySelector(`#${game}-planner-target`) as HTMLInputElement).disabled).toBe(true);
    planner.removeTarget(7);
    fixture.detectChanges();
    expect((fixture.nativeElement.querySelector(`#${game}-planner-target`) as HTMLInputElement).disabled).toBe(false);
    planner.addTarget(9);
    expect(planner.targets()).toEqual([1, 2, 3, 4, 5, 6, 7, 9]);
    expect(() => planSynthesis(records, [], records.map(item => item.id), on)).toThrow('between one and eight');
  });

  it('fills family slots with a monster of the recorded rank', () => {
    const records = [monster(1, 2, 'G'), monster(2, 2, 'F'), monster(3, 1, 'G'), monster(4, 3, 'E', [recipe(family(2, 'F'), named(3))])];
    const [plan] = planSynthesis(records, [1, 2, 3], [4], off);
    expect(plan.status).toBe('ready');
    expect(describeSteps(plan)).toEqual(['M2 + M3 -> M4']);
    expect(plan.steps[0].notes[0]).toBe('Recipe: Dragon family monster (rank F) + M3');
  });

  describe('DQM4 family-rank requirements', () => {
    it.each(['B', 'A', 'S', 'X'])('accepts one %s-rank parent with a low-rank partner in either family', rank => {
      for (const reversed of [false, true]) {
        const records = [
          monster(1, 1, reversed ? 'F' : rank), monster(2, 2, reversed ? rank : 'F'),
          monster(3, 3, 'A', [recipe(family(1, 'B'), family(2, 'B'))]),
        ];
        const [plan] = planSynthesis(records, [1, 2], [3], dqm4Off);
        expect(plan.status).toBe('ready');
        expect(describeSteps(plan)).toEqual(['M1 + M2 -> M3']);
        expect(plan.fromInventory).toEqual(['M1', 'M2']);
        expect(plan.steps[0].notes).toContain(
          'At least one parent must be rank B or higher; the other can be any rank in its required family.');
        expect(plan.steps[0].recipe).toBe(records[2].breedingPairs[0]);
      }
    });

    it.each(['G', 'F', 'E', 'D', 'C', 'B', 'A', 'S', 'X'])('accepts an exact C parent with a %s partner', rank => {
      const records = [
        monster(1, 1, 'C'), monster(2, 2, rank),
        monster(3, 3, 'B', [recipe(family(1, 'C'), family(2, 'C'))]),
      ];
      const [plan] = planSynthesis(records, [1, 2], [3], dqm4Off);
      expect(plan.status).toBe('ready');
      expect(describeSteps(plan)).toEqual(['M1 + M2 -> M3']);
      expect(plan.steps[0].notes).toContain(
        'At least one parent must be rank C; the other can be any rank in its required family.');
    });

    it('does not replace an exact C requirement with a higher rank or lose family restrictions', () => {
      const target = monster(3, 3, 'B', [recipe(family(1, 'C'), family(2, 'C'))]);
      for (const rank of ['G', 'F', 'E', 'D', 'B', 'A', 'S', 'X']) {
        const records = [monster(1, 1, rank), monster(2, 2, 'F'), target];
        expect(planSynthesis(records, [1, 2], [3], dqm4Off)[0].status).toBe('blocked');
      }
      const wrongFamily = [monster(1, 1, 'C'), monster(2, 4, 'F'), target];
      expect(planSynthesis(wrongFamily, [1, 2], [3], dqm4Off)[0].status).toBe('blocked');
    });

    it('requires at least one B-or-higher parent and still consumes two copies for same-family recipes', () => {
      const target = monster(3, 3, 'A', [recipe(family(1, 'B'), family(1, 'B'))]);
      const records = [monster(1, 1, 'B'), monster(2, 1, 'F'), target];
      const [plan] = planSynthesis(records, [1, 2], [3], dqm4Off);
      expect(plan.status).toBe('ready');
      expect(describeSteps(plan)).toEqual(['M1 + M2 -> M3']);
      expect(planSynthesis(records, [1], [3], dqm4Off)[0].status).toBe('blocked');
      for (const rank of ['G', 'F', 'E', 'D', 'C']) {
        const lower = [monster(1, 1, rank), monster(2, 1, 'F'), target];
        expect(planSynthesis(lower, [1, 2], [3], dqm4Off)[0].status).toBe('blocked');
      }
    });

    it('uses relaxed rank costs when obtaining an intermediate family member', () => {
      const records = [
        monster(1, 1, 'B', [], ['scout']), monster(2, 2, 'F', [], ['scout']),
        monster(3, 3, 'A', [recipe(family(1, 'B'), family(2, 'B'))]),
        monster(4, 4, 'G', [], ['scout']),
        monster(5, 5, 'S', [recipe(family(3, 'A'), named(4))]),
      ];
      const [plan] = planSynthesis(records, [], [5], dqm4On);
      expect(plan.status).toBe('ready');
      expect(plan.steps.filter(step => step.kind === 'scout').map(step => step.result.monsterId).sort()).toEqual([1, 2, 4]);
      expect(plan.steps.filter(step => step.kind === 'synthesize').map(step => step.result.monsterId)).toEqual([3, 5]);
    });

    it('recognizes rank-based overriding recipes using the same relaxed matching rules', () => {
      const records = [
        monster(1, 1, 'A'), monster(2, 2, 'F'),
        monster(3, 3, 'G', [recipe(family(1), family(2))]),
        monster(4, 4, 'S', [recipe(family(1, 'B'), family(2, 'B'))]),
      ];
      const [plan] = planSynthesis(records, [1, 2], [3], dqm4Off);
      expect(plan.status).toBe('blocked');
      expect(plan.conflicts).toEqual([
        'M1 + M2 matches a more specific recipe for M4, so it may not produce M3.',
      ]);
    });

    it('retains DQM3 matching and explicit both-rank constraints', () => {
      const pair = recipe(family(1, 'C'), family(2, 'C'));
      const records = [monster(1, 1, 'C'), monster(2, 2, 'F'), monster(3, 3, 'B', [pair])];
      expect(planSynthesis(records, [1, 2], [3], { ...off, game: 'dqm3' })[0].status).toBe('blocked');
      expect(planSynthesis(records, [1, 2], [3], off)[0].status).toBe('blocked');
      pair.areBothRankSpecific = true;
      expect(planSynthesis(records, [1, 2], [3], dqm4Off)[0].status).toBe('blocked');
    });

    it.each(['scout', 'synthesize'] as const)('suggests a rank-B monster to %s instead of spending a higher-rank parent', method => {
      const records = [
        monster(1, 1, 'A'), monster(2, 2, 'F'),
        monster(3, 1, 'B', method === 'synthesize' ? [recipe(named(5), named(6))] : [],
          method === 'scout' ? ['scout'] : []),
        monster(4, 3, 'S', [recipe(family(1, 'B'), family(2, 'B'))]),
        monster(5, 4, 'G'), monster(6, 5, 'G'),
      ];
      const [plan] = planSynthesis(records, [1, 2], [4], dqm4Off);
      expect(plan.status).toBe('ready');
      expect(describeSteps(plan)).toEqual(['M1 + M2 -> M4']);
      expect(plan.steps[0].notes).toContain(
        `Can use M1 (rank A), but you should try to ${method} M3 (rank B) instead to preserve your higher-rank monster.`);
      const [lowerRank] = planSynthesis(records, [3, 2], [4], dqm4Off);
      expect(lowerRank.steps[0].notes.some(note => note.startsWith('Can use'))).toBe(false);
    });

    it('does not suggest a rank-B replacement for an unrestricted higher-rank partner', () => {
      const records = [
        monster(1, 1, 'A'), monster(2, 2, 'B'),
        monster(3, 3, 'S', [recipe(family(1, 'B'), family(2, 'B'))]),
      ];
      const [plan] = planSynthesis(records, [1, 2], [3], dqm4Off);
      expect(plan.status).toBe('ready');
      expect(plan.steps[0].notes.some(note => note.startsWith('Can use'))).toBe(false);
    });

    it('passes the selected game through the UI and stops scouting a second B parent', () => {
      const records = [
        monster(1, 1, 'B', [], ['scout']), monster(2, 2, 'F'), monster(3, 2, 'B', [], ['scout']),
        monster(4, 3, 'A', [recipe(family(1, 'B'), family(2, 'B'))]),
      ];
      const fixture = TestBed.createComponent(SynthesisPlannerComponent);
      fixture.componentRef.setInput('monsters', records);
      fixture.componentRef.setInput('game', 'dqm4');
      fixture.detectChanges();
      const planner = fixture.componentInstance;
      planner.available.set([1, 2]);
      planner.addTarget(4);
      planner.calculate();
      fixture.detectChanges();
      expect(describeSteps(planner.result()![0])).toEqual(['M1 + M2 -> M4']);
      expect(fixture.nativeElement.querySelectorAll('.step-kind--scout')).toHaveLength(0);
      expect(fixture.nativeElement.textContent).toContain('At least one parent must be rank B or higher');
    });
  });

  it('groups all four grandparents in their final synthesis step without prescribing pairings', () => {
    const records = [
      monster(1, 1, 'G'), monster(2, 2, 'G'), monster(3, 3, 'G'), monster(4, 4, 'G'),
      monster(5, 5, 'A', [recipe(parent(ingredient(null), [ingredient(1), ingredient(2)]), parent(ingredient(null), [ingredient(3), ingredient(4)]))]),
    ];
    const [plan] = planSynthesis(records, [1, 2, 3, 4], [5], off);
    expect(plan.status).toBe('ready');
    expect(describeSteps(plan)).toEqual(['M1 + M2 + M3 + M4 -> M5']);
    expect(plan.steps[0].notes[0]).toContain('Pair them in any order');
    expect(validateSynthesisCompletion(records, plan.steps[0], [4, 1, 3, 2], 'dqm4')).toBe('');
    expect(validateSynthesisCompletion(records, plan.steps[0], [1, 1, 3, 4], 'dqm4')).toContain('do not satisfy');
    const fixture = TestBed.createComponent(SynthesisPlannerComponent);
    fixture.componentRef.setInput('monsters', records);
    fixture.componentInstance.result.set([plan]);
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelectorAll('.plan-step')).toHaveLength(1);
    expect(fixture.nativeElement.textContent).toContain('Four grandparents');
    expect(fixture.nativeElement.textContent).not.toContain('Offspring of');
    expect(fixture.nativeElement.querySelectorAll('[aria-label="Synthesize M5"]')).toHaveLength(1);
    expect(availableSynthesisPairs(records, plan.steps[0], [1, 2, 3], 'dqm4')).toEqual([]);
    expect(availableSynthesisPairs(records, plan.steps[0], [1, 2, 3, 1], 'dqm4')).toEqual([]);
    expect(availableSynthesisPairs(records, plan.steps[0], [1, 2, 3, 4], 'dqm4')).toHaveLength(1);
  });

  it('groups repeated grandparents and their scouts without sharing one copy twice', () => {
    const records = [
      monster(1, 1, 'G', [], ['scout']), monster(2, 2, 'G', [], ['scout']), monster(3, 3, 'G', [], ['scout']),
      monster(4, 4, 'A', [recipe(parent(ingredient(null), [ingredient(1), ingredient(1)]),
        parent(ingredient(null), [ingredient(2), ingredient(3)]))]),
    ];
    const [plan] = planSynthesis(records, [], [4], dqm4On);
    const grouped = groupPlanSteps(plan);
    expect(grouped.sections).toHaveLength(1);
    expect(grouped.sections[0].scouts.map(step => step.result.monsterId)).toEqual([1, 1, 2, 3]);
    expect(plan.steps.at(-1)!.parents.map(parent => parent.monsterId)).toEqual([1, 1, 2, 3]);
    expect(planSynthesis(records, [1, 2, 3], [4], dqm4Off)[0].status).toBe('blocked');
    expect(validateSynthesisCompletion(records, plan.steps.at(-1)!, [3, 1, 2, 1], 'dqm4')).toBe('');
    expect(canUseSynthesisSelection(records, plan.steps.at(-1)!, [1, 1], 'dqm4')).toBe(true);
    expect(canUseSynthesisSelection(records, plan.steps.at(-1)!, [1, 1, 1], 'dqm4')).toBe(false);
  });

  it('validates alternative family/rank ingredients and rejects overriding recipes on completion', () => {
    const pair = recipe(family(1, 'B'), family(2, 'B'));
    const records = [
      monster(1, 1, 'B'), monster(2, 2, 'F'), monster(3, 1, 'X'), monster(4, 2, 'G'),
      monster(5, 3, 'A', [pair]), monster(6, 4, 'S', [recipe(named(3), named(2))]),
    ];
    const [plan] = planSynthesis(records, [1, 2], [5], dqm4Off);
    const step = plan.steps[0];
    expect(validateSynthesisCompletion(records, step, [3, 4], 'dqm4')).toBe('');
    expect(validateSynthesisCompletion(records, step, [3, 2], 'dqm4')).toContain('more specific recipe for M6');
    expect(validateSynthesisCompletion(records, step, [1], 'dqm4')).toContain('exactly 2');
    expect(validateSynthesisCompletion(records, step, [1, 999], 'dqm4')).toContain('unknown monster');
    expect(validateSynthesisCompletion(records, step, [2, 4], 'dqm4')).toContain('do not satisfy');
    pair.areBothRankSpecific = false;
    expect(validateSynthesisCompletion(records, step, [1, 2], 'dqm3')).toBe('');
    expect(validateSynthesisCompletion(records, step, [3, 4], 'dqm3')).toContain('do not satisfy');
  });

  it('uses preferred ingredients in the guide and preserves resources for later targets', () => {
    const pair = recipe(family(1, 'B'), family(2, 'B'));
    const records = [
      monster(1, 1, 'B'), monster(2, 2, 'F'), monster(3, 1, 'A'), monster(4, 2, 'G'),
      monster(5, 3, 'A', [pair]), monster(6, 4, 'S', [recipe(named(1), named(4))]),
    ];
    const defaultPlans = planSynthesis(records, [1, 2, 3, 4], [5, 6], dqm4Off);
    expect(defaultPlans[1].status).toBe('blocked');
    const plans = planSynthesis(records, [1, 2, 3, 4], [5, 6], {
      ...dqm4Off, preferredSynthesis: [{ targetId: 5, resultId: 5, occurrence: 0, recipeId: pair.id, monsterIds: [3, 2] }],
    });
    expect(plans.map(plan => plan.status)).toEqual(['ready', 'ready']);
    expect(plans[0].steps[0].parents.map(parent => parent.monsterId)).toEqual([3, 2]);
    expect(plans[0].fromInventory).toEqual(['M2', 'M3']);
    expect(plans[0].resources.find(row => row.monsterId === 3)).toMatchObject({ available: 1, consumed: 1, remaining: 0 });
    expect(plans[1].fromInventory).toEqual(['M1', 'M4']);
  });

  it('applies different preferences to repeated synthesis steps without sharing inventory copies', () => {
    const pair = recipe(family(1, 'B'), family(2, 'G'));
    const records = [
      monster(1, 1, 'B'), monster(2, 2, 'G'), monster(4, 1, 'A'), monster(5, 2, 'G'),
      monster(3, 3, 'A', [pair]), monster(6, 4, 'S', [recipe(named(3), named(3))]),
    ];
    const [plan] = planSynthesis(records, [1, 2, 4, 5], [6], {
      ...dqm4Off, preferredSynthesis: [
        { targetId: 6, resultId: 3, occurrence: 0, recipeId: pair.id, monsterIds: [1, 5] },
        { targetId: 6, resultId: 3, occurrence: 1, recipeId: pair.id, monsterIds: [4, 2] },
      ],
    });
    expect(plan.status).toBe('ready');
    expect(plan.steps.filter(step => step.result.monsterId === 3).map(step => step.parents.map(parent => parent.monsterId)))
      .toEqual([[1, 5], [4, 2]]);
    expect(plan.resources.find(row => row.monsterId === 3)).toMatchObject({ produced: 2, consumed: 2, remaining: 0 });
  });

  it('reserves owned and completed targets so later targets cannot reuse them', () => {
    const records = [monster(1, 1, 'G'), monster(2, 2, 'G'), monster(3, 3, 'F', [recipe(named(1), named(2))]),
      monster(4, 4, 'F', [recipe(named(1), named(2))])];
    const plans = planSynthesis(records, [1, 2, 3], [3, 4], off);
    expect(plans.map(plan => plan.status)).toEqual(['owned', 'ready']);
    const [first, second] = planSynthesis(records, [1, 2], [4, 3], off);
    expect([first.status, second.status]).toEqual(['ready', 'blocked']);
    expect(second.fromInventory).toEqual([]);
  });

  it('avoids, then reports, pairs that a more specific recipe would override', () => {
    const records = [
      monster(1, 1, 'G'), monster(2, 2, 'G'), monster(3, 1, 'G'),
      monster(4, 3, 'F', [recipe(family(1), family(2))]),
      monster(5, 4, 'F', [recipe(named(1), named(2))]),
    ];
    const [safe] = planSynthesis(records, [1, 2, 3], [4], off);
    expect(safe.status).toBe('ready');
    expect(describeSteps(safe)).toEqual(['M3 + M2 -> M4']);
    const [conflicted] = planSynthesis(records, [1, 2], [4], off);
    expect(conflicted.status).toBe('blocked');
    expect(conflicted.conflicts[0]).toContain('more specific recipe for M5');
  });

  it('validates the number of targets and monster ids', () => {
    const records = [monster(1, 1, 'G')];
    expect(() => planSynthesis(records, [], [], off)).toThrow('between one and eight');
    expect(() => planSynthesis(records, [9], [1], off)).toThrow('Monster #9 was not found.');
  });
});
