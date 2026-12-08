export interface BreedingIngredient {
  monsterId: number | null;
  familyId: number | null;
  rank: string | null;
}

export interface BreedingParent extends BreedingIngredient {
  grandparents: BreedingIngredient[];
}

export interface BreedingPair {
  id: number;
  parent1: BreedingParent;
  parent2: BreedingParent;
  areBothRankSpecific: boolean | null;
  minPlusTotal?: number;
}

export interface MonsterTalent {
  id: number;
  isPrimary: boolean;
}

export interface MonsterTrait {
  id: number;
  level: number;
}

export interface Talent {
  id: number;
  name: string;
  isEggOnly: boolean;
  unlocks: TalentUnlock[];
  evolvesFrom?: number[][];
}

export interface TalentUnlock {
  id: number;
  tpCost: number;
  isTrait: boolean;
}

export interface Trait {
  id: number;
  name: string;
  description: string | null;
  hpBonus: number | null;
  mpBonus: number | null;
  attackBonus: number | null;
  defenseBonus: number | null;
  agilityBonus: number | null;
  wisdomBonus: number | null;
}

export interface Skill {
  id: number;
  name: string;
  description: string | null;
  type: string | null;
  target: string | null;
  mpCost: number | null;
  mpCostType: string | null;
  attributes: string[];
  attackType: string | null;
  calculationType: string | null;
  damageMin: number | null;
  damageMax: number | null;
  hitsMin: number | null;
  hitsMax: number | null;
  notes: string | null;
}

export type AcquisitionType = 'scout' | 'synthesis' | 'egg';
export const acquisitionTypes: readonly AcquisitionType[] = ['scout', 'synthesis', 'egg'];

export interface ModernMonster {
  id: number;
  name: string;
  type: number;
  rank: string;
  acquisition: AcquisitionType[];
  maxStat: {
    hp: string | null;
    mp: string | null;
    attack: string | null;
    defense: string | null;
    agility: string | null;
    wisdom: string | null;
    size: number;
  };
  breedingPairs: BreedingPair[];
  talents: MonsterTalent[];
  traits: { small: MonsterTrait[]; large: MonsterTrait[] };
}

