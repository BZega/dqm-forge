import { ModernMonster, Trait } from '../../data/dark-prince';
import { familyStatBonuses, StatName, statNames } from '../max-stats/max-stats';

export type StatValues = Record<StatName, number>;
type PersonalityValues = readonly [number, number, number, number, number, number];

export const personalities = {
  Professional: [0, 0, 0, 0, 0, 0],
  Drudge: [2, -1, 0, 0, -1, 0],
  Visionary: [0, 2, -1, -1, 0, 0],
  Trailblazer: [-1, 0, 2, 0, 0, -1],
  'Sore Loser': [0, 0, -1, 2, 0, -1],
  'Go-Getter': [-1, 1, -1, 0, 1, 0],
  'Cool Dude': [-1, 0, 0, 0, -1, 2],
  Daredevil: [0, 0, 1, -1, 1, -1],
  Hotspur: [0, -1, 0, -1, 2, 0],
  Optimist: [1, -1, 1, 0, -1, 0],
  'Do-Gooder': [0, -1, -1, 1, 0, 1],
  Nonconformist: [1, 0, 0, 1, -1, -1],
  Bossyboots: [-1, 1, 0, -1, 0, 1],
} satisfies Record<string, PersonalityValues>;
export type Personality = keyof typeof personalities;
export const rankPlusCaps: Readonly<Record<string, number>> = {
  G: 3, F: 5, E: 10, D: 20, C: 35, B: 50, A: 70, S: 85, X: 100,
};
const actionTraits: Readonly<Record<number, { name: string; multiplier: number }>> = {
  1: { name: 'Tactical Trooper', multiplier: 9 },
  2: { name: 'Tactical Commander', multiplier: 8 },
  3: { name: 'Tactical Genius', multiplier: 8 },
  4: { name: 'Tactical Titan', multiplier: 7 },
};

export interface Dqm4StatOptions {
  size: 'small' | 'large';
  plus: number;
  parents: [number, number];
  grandparents: [number, number, number, number];
  personality: Personality;
  extraBonuses: StatValues;
}

export interface TalentStatProgression {
  talentId: number;
  maxPoints: number;
  bonuses: { points: number; traitId: number }[];
}

export interface TalentSelection {
  talentId: number | null;
  points: number;
}

export function calculateTalentBonuses(
  selections: TalentSelection[], progressions: TalentStatProgression[], traits: Trait[],
): StatValues {
  const progressById = new Map(progressions.map(item => [item.talentId, item]));
  const traitsById = new Map(traits.map(trait => [trait.id, trait]));
  const bonuses: StatValues = { hp: 0, mp: 0, attack: 0, defense: 0, agility: 0, wisdom: 0 };
  for (const selection of selections) {
    if (selection.talentId === null) continue;
    const progression = progressById.get(selection.talentId);
    if (!progression) throw new Error(`No point data for talent #${selection.talentId}.`);
    if (!Number.isInteger(selection.points) || selection.points < 0 || selection.points > progression.maxPoints) {
      throw new Error(`Talent points must be a whole number from 0 to ${progression.maxPoints}.`);
    }
    for (const unlock of progression.bonuses) {
      if (unlock.points > selection.points) continue;
      const trait = traitsById.get(unlock.traitId);
      if (!trait) throw new Error(`Missing trait #${unlock.traitId} for talent #${selection.talentId}.`);
      for (const stat of statNames) {
        const value = trait[`${stat}Bonus`];
        if (value !== null) {
          if (!Number.isSafeInteger(value)) throw new Error(`Invalid bonus on trait #${trait.id}.`);
          bonuses[stat] += value;
        }
      }
    }
  }
  return bonuses;
}

export function getActionTrait(monster: ModernMonster, size: Dqm4StatOptions['size']): { name: string; multiplier: number } {
  const active = size === 'large' ? [...monster.traits.small, ...monster.traits.large] : monster.traits.small;
  const actions = active.filter(trait => actionTraits[trait.id] !== undefined);
  if (actions.length > 1) throw new Error('Multiple action traits are recorded; their combined penalty is not verified.');
  return actions.length ? actionTraits[actions[0].id] : { name: 'None', multiplier: 10 };
}

export function calculateDqm4MaxStats(monster: ModernMonster, options: Dqm4StatOptions): Record<StatName, number | null> {
  const cap = rankPlusCaps[monster.rank];
  if (cap === undefined) throw new Error(`Unknown monster rank: ${monster.rank}.`);
  if (!Number.isInteger(options.plus) || options.plus < 0 || options.plus > cap) {
    throw new Error(`Plus value must be an integer from 0 to ${cap} for rank ${monster.rank}.`);
  }
  if (options.size !== 'small' && options.size !== 'large') throw new Error('Select a valid size.');
  if ([...options.parents, ...options.grandparents].some(type => !Number.isInteger(type) || type < 0 || type >= familyStatBonuses.length)) {
    throw new Error('Select valid family types.');
  }
  if (!Object.hasOwn(personalities, options.personality)) throw new Error('Select a valid personality.');
  if (statNames.some(stat => !Number.isSafeInteger(options.extraBonuses[stat]))) {
    throw new Error('Additional stat bonuses must be whole numbers.');
  }
  const action = getActionTrait(monster, options.size);
  const differentFamilies = options.grandparents.every(type => type !== 0) && new Set(options.grandparents).size === 4;
  const result = {} as Record<StatName, number | null>;

  for (const [index, stat] of statNames.entries()) {
    const raw = monster.maxStat[stat];
    if (raw === null) {
      result[stat] = null;
      continue;
    }
    const base = Number(raw);
    if (!Number.isSafeInteger(base) || base <= 0) throw new Error(`Invalid base ${stat} stat for ${monster.name}.`);
    const familyUnits = options.grandparents.reduce((total, type) => total + (familyStatBonuses[type].includes(stat) ? 1 : 0), 0) +
      options.parents.reduce((total, type) => total + (familyStatBonuses[type].includes(stat) ? 2 : 0), 0) +
      (differentFamilies ? 2 : 0);
    const sizeMultiplier = options.size === 'large' ? (stat === 'hp' || stat === 'mp' ? 15 : 11) : 10;
    const scaled = Math.floor(base * (5000 + familyUnits * options.plus) * sizeMultiplier * action.multiplier / 500000);
    const value = scaled + personalities[options.personality][index] * 100 + options.extraBonuses[stat];
    if (!Number.isSafeInteger(value)) throw new Error(`Calculated ${stat} exceeds the supported number range.`);
    result[stat] = value;
  }
  return result;
}
