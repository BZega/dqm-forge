import { describe, expect, it } from 'vitest';
import { BreedingIngredient, BreedingPair, BreedingParent, ModernMonster } from '../../data/dark-prince';
import { findSynthesisPath, reachableFrom } from './synthesis-path';

const ingredient = (monsterId: number | null, familyId: number | null = null, rank: string | null = null): BreedingIngredient =>
  ({ monsterId, familyId, rank });
const parent = (item: BreedingIngredient, grandparents: BreedingIngredient[] = []): BreedingParent =>
  ({ ...item, grandparents });
const recipe = (parent1: BreedingParent, parent2: BreedingParent, areBothRankSpecific = false): BreedingPair =>
  ({ id: 1, parent1, parent2, areBothRankSpecific });
const monster = (id: number, type: number, rank: string, breedingPairs: BreedingPair[] = []): ModernMonster => ({
  id, name: `Monster ${id}`, type, rank, acquisition: [], breedingPairs, talents: [], traits: { small: [], large: [] },
  maxStat: { hp: null, mp: null, attack: null, defense: null, agility: null, wisdom: null, size: 0 },
});
const named = (id: number) => parent(ingredient(id));
const family = (id: number, rank: string) => parent(ingredient(null, id, rank));

describe('Synthesis paths', () => {
  it('finds the shortest chain, terminates on cycles, and handles missing and identical targets', () => {
    const records = [
      monster(1, 1, 'G', [recipe(named(2), named(3))]),
      monster(2, 1, 'G', [recipe(named(1), named(3))]),
      monster(3, 2, 'G'),
      monster(4, 2, 'G', [recipe(named(2), named(3)), recipe(named(1), named(3))]),
      monster(5, 3, 'G'),
    ];
    expect(findSynthesisPath(records, 1, 4)?.map(step => step.result.id)).toEqual([4]);
    expect(findSynthesisPath(records, 1, 2)?.map(step => step.result.id)).toEqual([2]);
    expect(findSynthesisPath(records, 1, 5)).toBeNull();
    expect(findSynthesisPath(records, 1, 1)).toEqual([]);
    expect(() => findSynthesisPath(records, 1, 999)).toThrow('Select valid monsters.');
  });

  it('applies one-parent versus both-parent family rank requirements', () => {
    const start = monster(1, 1, 'F');
    const rankedOther = monster(2, 2, 'G');
    const either = monster(3, 3, 'G', [recipe(family(1, 'G'), family(2, 'G'))]);
    const both = monster(4, 3, 'G', [recipe(family(1, 'G'), family(2, 'G'), true)]);
    expect(findSynthesisPath([start, rankedOther, either], 1, 3)).toHaveLength(1);
    expect(findSynthesisPath([start, either], 1, 3)).toBeNull();
    expect(findSynthesisPath([start, rankedOther, both], 1, 4)).toBeNull();
    expect(findSynthesisPath([{ ...start, rank: 'G' }, rankedOther, both], 1, 4)).toHaveLength(1);
    expect(findSynthesisPath([{ ...start, rank: 'G' }, both], 1, 4)).toBeNull();
  });

  it('identifies named grandparents without treating them as parents', () => {
    const group = parent(ingredient(null), [ingredient(1), ingredient(2)]);
    const otherGroup = parent(ingredient(null), [ingredient(3), ingredient(4)]);
    const records = [monster(1, 1, 'G'), monster(5, 2, 'G', [recipe(group, otherGroup)])];
    expect(findSynthesisPath(records, 1, 5)?.[0].role).toBe('grandparent');
    expect(findSynthesisPath(records, 1, 5)?.[0].recipe.parent2.grandparents).toHaveLength(2);
  });

  it('lists every monster a start can lead to with its shortest depth', () => {
    const records = [
      monster(1, 1, 'G'),
      monster(2, 1, 'G', [recipe(named(1), named(3))]),
      monster(3, 2, 'G'),
      monster(4, 2, 'F', [recipe(named(2), named(3))]),
      monster(5, 3, 'F', [recipe(named(4), named(1)), recipe(named(2), named(3))]),
    ];
    expect(reachableFrom(records, 1).map(entry => [entry.monster.id, entry.path.length])).toEqual([[2, 1], [5, 1], [4, 2]]);
    expect(reachableFrom(records, 5)).toEqual([]);
  });
});
