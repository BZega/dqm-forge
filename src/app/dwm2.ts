import records from './data/dwm2-monsters.json';

export interface BreedingPair {
  baseMonster: string;
  mateMonster: string;
  offspringMonster: string;
}

export interface Dwm2Monster {
  name: string;
  type: number;
  breeds: BreedingPair[];
  skills: string[];
}

export const monsterTypes = [
  'None', 'SLIME', 'DRAGON', 'NATURE', 'BEAST', 'MATERIAL', 'DEMON',
  'UNDEAD', 'BOSS', 'BIRD', 'PLANT', 'BUG', 'DEVIL', 'ZOMBIE', 'WATER',
];

export const dwm2Monsters: Dwm2Monster[] = records;
const allBreeds = dwm2Monsters.flatMap(monster => monster.breeds);
const typeNames = new Set(monsterTypes);
const same = (left: string, right: string): boolean => left.toLowerCase() === right.toLowerCase();

export function getMonster(name: string): Dwm2Monster | undefined {
  return dwm2Monsters.find(monster => same(monster.name, name));
}

export function directUsedIn(name: string): BreedingPair[] {
  return allBreeds.filter(pair => pair.baseMonster === name || pair.mateMonster === name);
}

export function breedingSources(name: string): BreedingPair[] {
  const monster = getMonster(name);
  if (!monster) throw new Error(`Monster '${name}' not found.`);
  const specific = monster.breeds.filter(pair => !typeNames.has(pair.baseMonster) && !typeNames.has(pair.mateMonster));
  if (specific.length) return specific;

  const expand = (value: string): string[] => typeNames.has(value)
    ? dwm2Monsters.filter(candidate => monsterTypes[candidate.type] === value).map(candidate => candidate.name)
    : [value];
  return monster.breeds.flatMap(pair => expand(pair.baseMonster).flatMap(baseMonster =>
    expand(pair.mateMonster)
      .filter(mateMonster => !(same(baseMonster, monster.name) && same(mateMonster, monster.name)))
      .map(mateMonster => ({ baseMonster, mateMonster, offspringMonster: pair.offspringMonster }))));
}

export function breedingPath(start: string, target: string, direct: boolean): BreedingPair[] | null {
  const startMonster = getMonster(start);
  const targetMonster = getMonster(target);
  if (!startMonster || !targetMonster) throw new Error('Monster not found.');
  if (same(startMonster.name, targetMonster.name)) return [];

  const queue: { name: string; path: BreedingPair[] }[] = [{ name: startMonster.name, path: [] }];
  const visited = new Set([startMonster.name.toLowerCase()]);
  for (let index = 0; index < queue.length; index++) {
    const { name, path } = queue[index];
    const monster = getMonster(name);
    if (!monster) continue;
    const type = monsterTypes[monster.type];
    const reachable = direct ? directUsedIn(monster.name) : allBreeds.filter(pair =>
      same(pair.baseMonster, name) || same(pair.mateMonster, name) ||
      pair.baseMonster === type || pair.mateMonster === type);
    for (const pair of reachable) {
      const key = pair.offspringMonster.toLowerCase();
      if (visited.has(key)) continue;
      visited.add(key);
      const resolved = {
        ...pair,
        baseMonster: !direct && pair.baseMonster === type ? name : pair.baseMonster,
        mateMonster: !direct && pair.mateMonster === type ? name : pair.mateMonster,
      };
      const nextPath = [...path, resolved];
      if (same(pair.offspringMonster, targetMonster.name)) return nextPath;
      queue.push({ name: pair.offspringMonster, path: nextPath });
    }
  }
  return null;
}

export function finalBreeding(name: string, direct: boolean): string[] {
  const start = getMonster(name);
  if (!start) throw new Error(`Monster '${name}' not found.`);
  const results = new Set<string>();
  const visited = new Set<string>();
  const visit = (current: string): void => {
    if (visited.has(current)) return;
    visited.add(current);
    const usedIn = (direct ? directUsedIn(current) : allBreeds.filter(pair =>
      same(pair.baseMonster, current) || same(pair.mateMonster, current)))
      .filter(pair => !same(pair.offspringMonster, current));
    if (!usedIn.length) {
      results.add(current);
      return;
    }
    usedIn.forEach(pair => visit(pair.offspringMonster));
  };
  visit(start.name);
  return [...results];
}
