import { describe, expect, it } from 'vitest';
import { monsters } from '../components/max-stats/max-stats';
import { BreedingIngredient, Talent } from './dark-prince';
import dqm4Talents from './dqm4-talents.json';
import talents from './talents.json';
import traits from './traits.json';

describe('Dark Prince data', () => {
  it.each([
    ['DQM3', talents, 68], ['DQM4', dqm4Talents, 76],
  ] as const)('resolves %s evolution recipes with valid per-game TP thresholds', (_game, data, expectedRecipes) => {
    const records: readonly Talent[] = data;
    const byId = new Map(records.map(talent => [talent.id, talent]));
    let recipeCount = 0;
    for (const result of records) {
      const seen = new Set<string>();
      for (const ids of result.evolvesFrom ?? []) {
        recipeCount++;
        expect(ids.length).toBeGreaterThan(0);
        const key = [...ids].sort((a, b) => a - b).join(',');
        expect(seen.has(key)).toBe(false);
        seen.add(key);
        for (const id of ids) {
          expect(id).not.toBe(result.id);
          const requirement = byId.get(id);
          expect(requirement).toBeDefined();
          expect(Math.max(...requirement!.unlocks.map(unlock => unlock.tpCost))).toBeGreaterThan(0);
        }
      }
    }
    expect(recipeCount).toBe(expectedRecipes);
    const sizz = records.find(talent => talent.name === 'Sizz Afficionado')!;
    expect(records.find(talent => talent.name === 'Sizz Virtuoso')!.evolvesFrom).toEqual([[sizz.id]]);
    expect(Math.max(...sizz.unlocks.map(unlock => unlock.tpCost))).toBe(100);
    const minorMage = records.find(talent => talent.name === 'Muddlemage');
    expect(!!minorMage?.evolvesFrom?.length).toBe(_game === 'DQM4');
  });

  it('resolves all imported monster, talent and trait references', () => {
    const monsterIds = new Set(monsters.map(monster => monster.id));
    const talentIds = new Set(talents.map(talent => talent.id));
    const traitIds = new Set(traits.map(trait => trait.id));
    const recipeIds = new Set<number>();
    let talentAssignmentCount = 0;
    let traitAssignmentCount = 0;
    expect(talents).toHaveLength(241);
    expect(traits).toHaveLength(257);
    expect(talentIds.size).toBe(talents.length);
    expect(traitIds.size).toBe(traits.length);

    const checkIngredient = (ingredient: BreedingIngredient) => {
      if (ingredient.monsterId !== null) {
        expect(monsterIds.has(ingredient.monsterId)).toBe(true);
        expect(ingredient.familyId).toBeNull();
        expect(ingredient.rank).toBeNull();
      } else {
        expect(ingredient.familyId).toBeGreaterThanOrEqual(1);
        expect(ingredient.familyId).toBeLessThanOrEqual(8);
        expect([null, 'G', 'F', 'E', 'D', 'C', 'B', 'A', 'S', 'X']).toContain(ingredient.rank);
      }
    };

    for (const monster of monsters) {
      expect(['G', 'F', 'E', 'D', 'C', 'B', 'A', 'S', 'X']).toContain(monster.rank);
      expect(monster.talents.length).toBeGreaterThan(0);
      expect(monster.traits.small).toHaveLength(3);
      expect(monster.traits.large).toHaveLength(3);
      talentAssignmentCount += monster.talents.length;
      traitAssignmentCount += monster.traits.small.length + monster.traits.large.length;
      for (const talent of monster.talents) expect(talentIds.has(talent.id)).toBe(true);
      for (const trait of [...monster.traits.small, ...monster.traits.large]) {
        expect(traitIds.has(trait.id)).toBe(true);
        expect(trait.level).toBeGreaterThan(0);
      }
      for (const recipe of monster.breedingPairs) {
        expect(recipeIds.has(recipe.id)).toBe(false);
        recipeIds.add(recipe.id);
        for (const parent of [recipe.parent1, recipe.parent2]) {
          if (parent.grandparents.length) {
            expect(parent.grandparents).toHaveLength(2);
            expect(parent.monsterId).toBeNull();
            expect(parent.familyId).toBeNull();
            expect(parent.rank).toBeNull();
            parent.grandparents.forEach(checkIngredient);
          } else {
            checkIngredient(parent);
          }
        }
      }
    }
    expect(recipeIds.size).toBe(714);
    expect(talentAssignmentCount).toBe(736);
    expect(traitAssignmentCount).toBe(3156);
  });

  it('preserves direct, family-rank and four-grandparent recipes', () => {
    const abyss = monsters.find(monster => monster.name === 'Abyss Diver')!;
    const direct = abyss.breedingPairs.find(recipe => recipe.id === 1143)!;
    expect([direct.parent1.monsterId, direct.parent2.monsterId]).toEqual([82, 450]);
    const family = abyss.breedingPairs.find(recipe => recipe.id === 1144)!;
    expect([family.parent1.familyId, family.parent1.rank, family.parent2.familyId, family.parent2.rank])
      .toEqual([2, 'D', 7, 'D']);
    expect(family.areBothRankSpecific).toBe(false);
    const feralball = monsters.find(monster => monster.name === 'Feralball')!;
    expect(feralball.breedingPairs[0].areBothRankSpecific).toBe(true);
    const jester = monsters.find(monster => monster.name === 'Jester Slime')!;
    const grandparents = jester.breedingPairs.find(recipe => recipe.id === 1107)!;
    expect(grandparents.parent1.grandparents.map(item => item.monsterId)).toEqual([27, 381]);
    expect(grandparents.parent2.grandparents.map(item => item.monsterId)).toEqual([22, 375]);
  });

  it('retains talent primary flags and trait size and unlock levels', () => {
    const slime = monsters.find(monster => monster.name === 'Slime')!;
    expect(slime.talents).toContainEqual({ id: 23, isPrimary: true });
    expect(talents.find(talent => talent.id === 23)?.name).toBe('Slimer');
    expect(slime.traits.small).toContainEqual({ id: 43, level: 20 });
    expect(slime.traits.large).toContainEqual({ id: 3, level: 1 });
    expect(traits.find(trait => trait.id === 3)?.name).toBe('Tactical Genius');
  });
});
