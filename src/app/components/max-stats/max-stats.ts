import records from '../../data/monsters.json';
import type { ModernMonster } from '../../data/dark-prince';

export type StatName = 'hp' | 'mp' | 'attack' | 'defense' | 'agility' | 'wisdom';
export interface Stats extends Record<StatName, string> {
  size: number;
}
export interface Monster extends ModernMonster {
  tacticalType: number;
  isSmallTacticalTrooper: boolean;
  maxStat: Stats;
}

export const monsters: Monster[] = records as Monster[];
export const statNames: StatName[] = ['hp', 'mp', 'attack', 'defense', 'agility', 'wisdom'];
export const familyStatBonuses: StatName[][] = [
  [], ['hp', 'agility', 'wisdom'], ['hp', 'mp', 'attack'], ['defense', 'agility', 'wisdom'],
  ['mp', 'defense', 'agility'], ['attack', 'defense', 'wisdom'], ['mp', 'attack', 'defense'],
  ['hp', 'mp', 'agility'], ['hp', 'attack', 'wisdom'],
];
export const statLabels: Record<StatName, string> = { hp: 'HP', mp: 'MP', attack: 'ATK', defense: 'DEF', agility: 'AGI', wisdom: 'WIS' };
export const familyStatLabels = familyStatBonuses.map(stats => stats.map(stat => statLabels[stat]).join(', '));

export function calculateMaxStats(
  monster: Monster,
  parents: [number, number],
  levels: [number, number],
  grandparents: [number, number, number, number],
  size: number,
): Monster {
  if (!Number.isInteger(size) || size < 1 || size > 100 ||
      levels.some(level => !Number.isInteger(level) || level < 10 || level > 100) ||
      [...parents, ...grandparents].some(type => !Number.isInteger(type) || type < 0 || type >= familyStatBonuses.length)) {
    throw new Error('Size must be 1–100, parent levels 10–100, and family types valid.');
  }
  const grandparentTypes = grandparents.filter(type => type !== 0);
  const parentLevel = levels[0] + levels[1];
  const result = { ...monster.maxStat, size };

  for (const stat of statNames) {
    const base = Number(monster.maxStat[stat]);
    let adjustment = 0;
    if (size > 50) {
      const increase = stat === 'hp' || stat === 'mp' ? 0.5 : 0.1;
      if (monster.tacticalType === 0) {
        adjustment = Math.trunc(base * increase);
      } else {
        const penalty = [0, 0.1, 0.2, 0.2, 0.3][monster.tacticalType];
        adjustment = base * increase + (-base * (1 + increase) * penalty);
      }
    } else if (monster.isSmallTacticalTrooper) {
      adjustment = -base * 0.1;
    }

    const adjusted = base + adjustment;
    let bonus = 0;
    if (grandparentTypes.length === 2 || grandparentTypes.length === 4) {
      for (const type of grandparentTypes) {
        if (familyStatBonuses[type].includes(stat)) bonus += adjusted * parentLevel * 0.0001;
      }
      if (grandparentTypes.length === 4 && new Set(grandparentTypes).size === 4) {
        bonus += adjusted * parentLevel * 0.0002;
      }
    }
    if (parents.every(type => type !== 0)) {
      for (const type of parents) {
        if (familyStatBonuses[type].includes(stat)) bonus += adjusted * parentLevel * 0.0002;
      }
    }
    if (stat === 'defense') bonus += size - 50;
    if (stat === 'agility') bonus -= size - 50;
    result[stat] = Math.trunc(adjusted + bonus).toString();
  }
  return { ...monster, maxStat: result };
}
