import { BreedingIngredient, BreedingPair, BreedingParent, ModernMonster } from '../../data/dark-prince';

export interface SynthesisStep {
  from: ModernMonster;
  result: ModernMonster;
  recipe: BreedingPair;
  role: 'parent' | 'grandparent';
}

export interface ReachableMonster {
  monster: ModernMonster;
  path: SynthesisStep[];
}

type FamilyRanks = ReadonlySet<string>;

const familyRank = (familyId: number | null, rank: string | null): string => `${familyId}:${rank}`;

function matches(ingredient: BreedingIngredient, monster: ModernMonster): boolean {
  return ingredient.monsterId === monster.id ||
    (ingredient.monsterId === null && ingredient.familyId !== null && ingredient.familyId === monster.type);
}

/** How `monster` can take part in `recipe` through `parent`, honoring recorded family-rank rules. */
function matchesParent(
  parent: BreedingParent, other: BreedingParent, monster: ModernMonster, recipe: BreedingPair, familyRanks: FamilyRanks,
): SynthesisStep['role'] | undefined {
  if (parent.grandparents.length) {
    return parent.grandparents.some(grandparent => matches(grandparent, monster)) ? 'grandparent' : undefined;
  }
  if (!matches(parent, monster)) return undefined;
  if (parent.familyId === null || parent.rank === null) return 'parent';
  const otherExists = other.familyId !== null && other.rank !== null && familyRanks.has(familyRank(other.familyId, other.rank));
  if (recipe.areBothRankSpecific) {
    if (monster.rank !== parent.rank) return undefined;
    if (other.familyId !== null && other.rank !== null && !otherExists) return undefined;
    return 'parent';
  }
  if (monster.rank === parent.rank) return 'parent';
  return otherExists && other.rank === parent.rank ? 'parent' : undefined;
}

function roleIn(recipe: BreedingPair, monster: ModernMonster, familyRanks: FamilyRanks): SynthesisStep['role'] | undefined {
  return matchesParent(recipe.parent1, recipe.parent2, monster, recipe, familyRanks) ??
    matchesParent(recipe.parent2, recipe.parent1, monster, recipe, familyRanks);
}

/** Breadth-first search over recorded recipes; returns the shortest recorded path to every reachable monster. */
export function reachableFrom(monsters: ModernMonster[], startId: number): ReachableMonster[] {
  const start = monsters.find(monster => monster.id === startId);
  if (!start) throw new Error('Select a valid monster.');
  const familyRanks = new Set(monsters.map(monster => familyRank(monster.type, monster.rank)));
  const queue: ReachableMonster[] = [{ monster: start, path: [] }];
  const visited = new Set([startId]);
  for (let i = 0; i < queue.length; i++) {
    const current = queue[i];
    for (const result of monsters) {
      if (visited.has(result.id)) continue;
      for (const recipe of result.breedingPairs) {
        const role = roleIn(recipe, current.monster, familyRanks);
        if (!role) continue;
        visited.add(result.id);
        queue.push({ monster: result, path: [...current.path, { from: current.monster, result, recipe, role }] });
        break;
      }
    }
  }
  return queue.slice(1);
}

export function findSynthesisPath(monsters: ModernMonster[], startId: number, targetId: number): SynthesisStep[] | null {
  if (!monsters.some(monster => monster.id === startId) || !monsters.some(monster => monster.id === targetId)) {
    throw new Error('Select valid monsters.');
  }
  if (startId === targetId) return [];
  return reachableFrom(monsters, startId).find(entry => entry.monster.id === targetId)?.path ?? null;
}
