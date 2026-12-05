import { ModernMonster, Trait } from '../../data/dark-prince';
import { familyStatBonuses, StatName, statNames } from '../max-stats/max-stats';

export type StatValues = Record<StatName, number>;
export type StatCaps = Record<StatName, number | null>;
type PersonalityValues = readonly [number, number, number, number, number, number];

const zeroStats = (): StatValues => ({ hp: 0, mp: 0, attack: 0, defense: 0, agility: 0, wisdom: 0 });

export interface FamilyContribution {
  family: number;
  coefficientPercent: number;
  units: StatValues;
  bonusPercent: StatValues;
  gains: StatCaps;
}

export interface Dqm4StatBreakdown {
  base: StatCaps;
  parents: FamilyContribution[];
  grandparents: FamilyContribution[];
  diversity: {
    active: boolean;
    distinctFamilies: number;
    coefficientPercent: number;
    bonusPercent: number;
    gains: StatCaps;
  };
  ancestryPercent: StatValues;
  ancestryGains: StatCaps;
  sizeMultipliers: StatValues;
  sizeAdjustment: StatCaps;
  action: { name: string; multiplier: number };
  actionAdjustment: StatCaps;
  roundingAdjustment: StatCaps;
  personality: StatValues;
  rounded: StatCaps;
  values: StatCaps;
}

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
  const bonuses = zeroStats();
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

export function calculateDqm4MaxStats(monster: ModernMonster, options: Dqm4StatOptions): StatCaps {
  return calculateDqm4StatBreakdown(monster, options).values;
}

export function calculateDqm4StatBreakdown(monster: ModernMonster, options: Dqm4StatOptions): Dqm4StatBreakdown {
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
  const base: StatCaps = zeroStats();
  for (const stat of statNames) {
    const raw = monster.maxStat[stat];
    if (raw === null) {
      base[stat] = null;
    } else {
      const value = Number(raw);
      if (!Number.isSafeInteger(value) || value <= 0) throw new Error(`Invalid base ${stat} stat for ${monster.name}.`);
      base[stat] = value;
    }
  }

  const contribution = (family: number, coefficientUnits: number): FamilyContribution => {
    const units = zeroStats();
    const bonusPercent = zeroStats();
    const gains: StatCaps = zeroStats();
    for (const stat of statNames) {
      units[stat] = familyStatBonuses[family].includes(stat) ? coefficientUnits : 0;
      bonusPercent[stat] = units[stat] * options.plus / 50;
      const cap = base[stat];
      gains[stat] = cap === null ? null : cap * units[stat] * options.plus / 5000;
    }
    return { family, coefficientPercent: coefficientUnits / 50, units, bonusPercent, gains };
  };
  const parents = options.parents.map(family => contribution(family, 2));
  const grandparents = options.grandparents.map(family => contribution(family, 1));
  const diversityGains: StatCaps = zeroStats();
  const ancestryPercent = zeroStats();
  const ancestryGains: StatCaps = zeroStats();
  const sizeMultipliers = zeroStats();
  const sizeAdjustment: StatCaps = zeroStats();
  const actionAdjustment: StatCaps = zeroStats();
  const roundingAdjustment: StatCaps = zeroStats();
  const personality = zeroStats();
  const rounded: StatCaps = zeroStats();
  const values: StatCaps = zeroStats();

  for (const [index, stat] of statNames.entries()) {
    const familyUnits = [...parents, ...grandparents].reduce((total, row) => total + row.units[stat], 0) +
      (differentFamilies ? 2 : 0);
    const sizeMultiplier = options.size === 'large' ? (stat === 'hp' || stat === 'mp' ? 15 : 11) : 10;
    ancestryPercent[stat] = familyUnits * options.plus / 50;
    sizeMultipliers[stat] = sizeMultiplier / 10;
    personality[stat] = personalities[options.personality][index] * 100;
    const cap = base[stat];
    if (cap === null) {
      diversityGains[stat] = ancestryGains[stat] = sizeAdjustment[stat] = actionAdjustment[stat] =
        roundingAdjustment[stat] = rounded[stat] = values[stat] = null;
      continue;
    }
    diversityGains[stat] = cap * (differentFamilies ? 2 : 0) * options.plus / 5000;
    ancestryGains[stat] = cap * familyUnits * options.plus / 5000;
    const ancestryNumerator = cap * (5000 + familyUnits * options.plus);
    const afterAncestry = ancestryNumerator / 5000;
    const afterSize = ancestryNumerator * sizeMultiplier / 50000;
    // Keep the original integer-scaled expression so the explanation cannot change rounding.
    const beforeRounding = ancestryNumerator * sizeMultiplier * action.multiplier / 500000;
    const scaled = Math.floor(beforeRounding);
    sizeAdjustment[stat] = afterSize - afterAncestry;
    actionAdjustment[stat] = beforeRounding - afterSize;
    roundingAdjustment[stat] = scaled - beforeRounding;
    rounded[stat] = scaled;
    const value = scaled + personality[stat] + options.extraBonuses[stat];
    if (!Number.isSafeInteger(value)) throw new Error(`Calculated ${stat} exceeds the supported number range.`);
    values[stat] = value;
  }
  return {
    base, parents, grandparents,
    diversity: {
      active: differentFamilies,
      distinctFamilies: new Set(options.grandparents.filter(family => family !== 0)).size,
      coefficientPercent: 2 / 50,
      bonusPercent: differentFamilies ? 2 * options.plus / 50 : 0,
      gains: diversityGains,
    },
    ancestryPercent, ancestryGains, sizeMultipliers, sizeAdjustment,
    action: { name: action.name, multiplier: action.multiplier / 10 },
    actionAdjustment, roundingAdjustment, personality, rounded, values,
  };
}
