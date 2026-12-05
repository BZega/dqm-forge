import { describe, expect, it } from 'vitest';
import dwmMonsters from './dwm-monsters.json';
import unresolved from './dwm-unresolved-recipes.json';
import dqm4Monsters from './dqm4-monsters.json';
import dqm4Talents from './dqm4-talents.json';
import dqm4Traits from './dqm4-traits.json';
import talentProgressions from './dqm4-talent-stat-bonuses.json';
import dqm4Skills from './dqm4-skills.json';
import dqm3Talents from './talents.json';
import dqm3Traits from './traits.json';
import dqm3Skills from './skills.json';
import dqm3Monsters from './monsters.json';
import { ModernMonster, Skill, Talent, Trait } from './dark-prince';

const dqm4 = dqm4Monsters as ModernMonster[];

describe('Additional game data', () => {
  it.each([
    ['DQM3', dqm3Monsters as ModernMonster[], 213, 140],
    ['DQM4', dqm4, 203, 0],
  ])('records %s acquisition types consistently with synthesis recipes', (_game, monsters, scouts, eggs) => {
    for (const monster of monsters) {
      expect(new Set(monster.acquisition).size).toBe(monster.acquisition.length);
      for (const type of monster.acquisition) expect(['scout', 'synthesis', 'egg']).toContain(type);
      expect(monster.acquisition.includes('synthesis')).toBe(monster.breedingPairs.length > 0);
    }
    expect(monsters.filter(monster => monster.acquisition.includes('scout'))).toHaveLength(scouts);
    if (eggs) expect(monsters.filter(monster => monster.acquisition.includes('egg'))).toHaveLength(eggs);
  });
  it.each([
    ['DQM3', dqm3Talents, dqm3Traits, dqm3Skills],
    ['DQM4', dqm4Talents, dqm4Traits, dqm4Skills],
  ])('links ordered %s talent unlocks to described skills and traits', (_game, talents: Talent[], traits: Trait[], skills: Skill[]) => {
    const skillIds = new Set(skills.map(skill => skill.id));
    const traitIds = new Set(traits.map(trait => trait.id));
    expect(skillIds.size).toBe(skills.length);
    expect(traits.every(trait => !!trait.description)).toBe(true);
    for (const talent of talents) {
      for (const [index, unlock] of talent.unlocks.entries()) {
        expect((unlock.isTrait ? traitIds : skillIds).has(unlock.id)).toBe(true);
        expect(unlock.tpCost).toBeGreaterThan(0);
        if (index) expect(unlock.tpCost).toBeGreaterThanOrEqual(talent.unlocks[index - 1].tpCost);
      }
    }
    expect(talents.find(talent => talent.name === 'Slimer')?.unlocks)
      .toContainEqual({ id: 1, tpCost: 3, isTrait: false });
    expect(talents.find(talent => talent.name === 'Slimer')?.unlocks)
      .toContainEqual({ id: 49, tpCost: 100, isTrait: true });
    expect(talents.find(talent => talent.name === 'HP Booster I')?.unlocks.slice(0, 4))
      .toEqual([5, 10, 20, 30].map(tpCost => ({ id: 122, tpCost, isTrait: true })));
    expect(skills.find(skill => skill.name === 'Frizz')).toMatchObject({
      attributes: ['Fire'], type: 'Attacking', attackType: 'Spell', damageMin: 15, damageMax: 115,
    });
    expect(skills.find(skill => skill.name === 'Heal')).toMatchObject({ type: 'Healing', attributes: [] });
    expect(skills.find(skill => skill.name === 'Giga Drain Magic')).toMatchObject({ mpCost: 50, mpCostType: 'Percentage' });
    expect(skills.find(skill => skill.attackType === 'Slash')).toMatchObject({ damageMin: null, damageMax: null });
  });

  it('keeps DWM recipes with their resolved results and preserves unresolved results separately', () => {
    expect(dwmMonsters).toHaveLength(215);
    expect(unresolved).toHaveLength(30);
    expect(dwmMonsters.flatMap(monster => monster.breeds)).toHaveLength(965);
    for (const monster of dwmMonsters) {
      for (const pair of monster.breeds) expect(pair.offspringMonster).toBe(monster.name);
    }
  });

  it('resolves DQM4 recipe, talent, and trait references', () => {
    const monsterIds = new Set(dqm4.map(monster => monster.id));
    const talentIds = new Set(dqm4Talents.map(talent => talent.id));
    const traitIds = new Set(dqm4Traits.map(trait => trait.id));
    expect(monsterIds.size).toBe(dqm4.length);
    expect(talentIds.size).toBe(dqm4Talents.length);
    expect(traitIds.size).toBe(dqm4Traits.length);
    expect(dqm4.flatMap(monster => monster.breedingPairs)).toHaveLength(850);
    for (const monster of dqm4) {
      for (const talent of monster.talents) expect(talentIds.has(talent.id)).toBe(true);
      for (const trait of [...monster.traits.small, ...monster.traits.large]) expect(traitIds.has(trait.id)).toBe(true);
      for (const pair of monster.breedingPairs) {
        expect(pair.areBothRankSpecific).toBeNull();
        for (const parent of [pair.parent1, pair.parent2]) {
          for (const item of [parent, ...parent.grandparents]) {
            if (item.monsterId !== null) expect(monsterIds.has(item.monsterId)).toBe(true);
          }
        }
      }
    }
    expect(dqm4.flatMap(monster => monster.breedingPairs).filter(pair => (pair.minPlusTotal ?? 0) > 0)).toHaveLength(5);
  });

  it('has a point limit and resolvable stat unlocks for every DQM4 talent', () => {
    const talents = new Set(dqm4Talents.map(talent => talent.id));
    const traits = new Map(dqm4Traits.map(trait => [trait.id, trait]));
    expect(talentProgressions).toHaveLength(talents.size);
    expect(new Set(talentProgressions.map(item => item.talentId)).size).toBe(talents.size);
    for (const progression of talentProgressions) {
      expect(talents.has(progression.talentId)).toBe(true);
      expect(progression.maxPoints).toBeGreaterThan(0);
      for (const unlock of progression.bonuses) {
        expect(unlock.points).toBeGreaterThan(0);
        expect(unlock.points).toBeLessThanOrEqual(progression.maxPoints);
        const trait = traits.get(unlock.traitId);
        expect(trait).toBeDefined();
        expect([trait?.hpBonus, trait?.mpBonus, trait?.attackBonus, trait?.defenseBonus, trait?.agilityBonus, trait?.wisdomBonus]
          .some(value => value !== null && value !== undefined)).toBe(true);
      }
      const talent = dqm4Talents.find(item => item.id === progression.talentId)!;
      const statUnlocks = talent.unlocks.filter(unlock => unlock.isTrait && (() => {
        const trait = traits.get(unlock.id)!;
        return [trait.hpBonus, trait.mpBonus, trait.attackBonus, trait.defenseBonus, trait.agilityBonus, trait.wisdomBonus]
          .some(value => value !== null);
      })()).map(unlock => `${unlock.tpCost}:${unlock.id}`).sort();
      expect(statUnlocks).toEqual(progression.bonuses.map(unlock => `${unlock.points}:${unlock.traitId}`).sort());
      expect(Math.max(...talent.unlocks.map(unlock => unlock.tpCost))).toBe(progression.maxPoints);
    }
  });
});
