import { describe, expect, it } from 'vitest';
import { AcquisitionType, BreedingIngredient, BreedingPair, BreedingParent, ModernMonster } from '../../data/dark-prince';
import { planSynthesis } from './synthesis-planner';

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
const describeSteps = (plan: ReturnType<typeof planSynthesis>[number]) => plan.steps.map(step => step.kind === 'scout'
  ? `scout ${step.result.label}` : `${step.parents.map(item => item.label).join(' + ')} -> ${step.result.label}`);

describe('planSynthesis', () => {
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

  it('fills family slots with a monster of the recorded rank', () => {
    const records = [monster(1, 2, 'G'), monster(2, 2, 'F'), monster(3, 1, 'G'), monster(4, 3, 'E', [recipe(family(2, 'F'), named(3))])];
    const [plan] = planSynthesis(records, [1, 2, 3], [4], off);
    expect(plan.status).toBe('ready');
    expect(describeSteps(plan)).toEqual(['M2 + M3 -> M4']);
    expect(plan.steps[0].notes[0]).toBe('Recipe: Dragon family monster (rank F) + M3');
  });

  it('plans grandparent recipes through intermediate offspring', () => {
    const records = [
      monster(1, 1, 'G'), monster(2, 2, 'G'), monster(3, 3, 'G'), monster(4, 4, 'G'),
      monster(5, 5, 'A', [recipe(parent(ingredient(null), [ingredient(1), ingredient(2)]), parent(ingredient(null), [ingredient(3), ingredient(4)]))]),
    ];
    const [plan] = planSynthesis(records, [1, 2, 3, 4], [5], off);
    expect(plan.status).toBe('ready');
    expect(describeSteps(plan)).toEqual([
      'M1 + M2 -> Offspring of M1 + M2', 'M3 + M4 -> Offspring of M3 + M4',
      'Offspring of M1 + M2 + Offspring of M3 + M4 -> M5',
    ]);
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
    expect(() => planSynthesis(records, [], [], off)).toThrow('between one and three');
    expect(() => planSynthesis(records, [9], [1], off)).toThrow('Monster #9 was not found.');
  });
});
