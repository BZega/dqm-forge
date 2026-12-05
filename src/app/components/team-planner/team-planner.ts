import { BreedingPair, directUsedIn, Dwm2Monster, dwm2Monsters, getMonster, monsterTypes } from '../../dwm2';

export interface MissingSuggestion {
  monsterName: string;
  reason: string;
  suggestions: string[];
}

export interface ResourceSummary {
  monsterName: string;
  startingAvailable: number;
  produced: number;
  consumed: number;
  remaining: number;
  shortage: number;
}

export interface GuideTarget {
  targetMonster: string;
  canBreed: boolean;
  steps: BreedingPair[];
  stepRuns: number[];
  monstersUsed: string[];
  missing: MissingSuggestion[];
  resourceSummary: ResourceSummary[];
  hasResourceConflicts: boolean;
  recipeConflicts: string[];
}

export interface BreedingGuide {
  mode: 'Direct' | 'TypeAware';
  targets: GuideTarget[];
  warnings: string[];
}

const families = new Set(monsterTypes);
const allRecipes = dwm2Monsters.flatMap(monster => monster.breeds);
const key = (name: string): string => name.toLowerCase();
const equal = (a: string, b: string): boolean => key(a) === key(b);
const count = (pool: Map<string, number>, name: string): number => pool.get(key(name)) ?? 0;
const add = (pool: Map<string, number>, name: string, quantity = 1): void => {
  const k = key(name);
  pool.set(k, (pool.get(k) ?? 0) + quantity);
};
const consume = (pool: Map<string, number>, name: string): boolean => {
  if (count(pool, name) === 0) return false;
  add(pool, name, -1);
  return true;
};

interface Validation {
  summary: ResourceSummary[];
  runs: number[];
  conflicts: boolean;
  remaining: Map<string, number>;
}

function validate(steps: BreedingPair[], starting: Map<string, number>): Validation {
  const demand = new Map<string, number>();
  const runs = steps.map(() => 0);
  if (steps.length) add(demand, steps[steps.length - 1].offspringMonster);
  for (let i = steps.length - 1; i >= 0; i--) {
    const step = steps[i];
    const needed = count(demand, step.offspringMonster);
    runs[i] = Math.max(0, needed - Math.min(needed, count(starting, step.offspringMonster)));
    if (runs[i]) {
      add(demand, step.baseMonster, runs[i]);
      add(demand, step.mateMonster, runs[i]);
    }
  }

  const remaining = new Map(starting);
  const consumed = new Map<string, number>();
  const produced = new Map<string, number>();
  const names = new Map<string, string>();
  let conflicts = false;
  for (let i = 0; i < steps.length; i++) {
    const step = steps[i];
    for (let r = 0; r < runs[i]; r++) {
      for (const ingredient of [step.baseMonster, step.mateMonster]) {
        names.set(key(ingredient), ingredient);
        if (!consume(remaining, ingredient)) conflicts = true;
        add(consumed, ingredient);
      }
      names.set(key(step.offspringMonster), step.offspringMonster);
      add(remaining, step.offspringMonster);
      add(produced, step.offspringMonster);
    }
  }
  const summary = [...names.values()].sort((a, b) => a.localeCompare(b)).map(monsterName => {
    const startingAvailable = count(starting, monsterName);
    const made = count(produced, monsterName);
    const used = count(consumed, monsterName);
    return {
      monsterName, startingAvailable, produced: made, consumed: used,
      remaining: Math.max(0, startingAvailable + made - used),
      shortage: Math.max(0, used - startingAvailable - made),
    };
  });
  return { summary, runs, conflicts, remaining };
}

class GuideBuilder {
  private readonly complexityCache = new Map<string, number>();
  private readonly inventory = new Map<string, number>();
  private recipeConflicts: string[] = [];

  constructor(available: string[], private readonly direct: boolean) {
    for (const name of available) add(this.inventory, name);
  }

  build(target: string): GuideTarget {
    this.recipeConflicts = [];
    const result: GuideTarget = {
      targetMonster: target, canBreed: false, steps: [], stepRuns: [], monstersUsed: [],
      missing: [], resourceSummary: [], hasResourceConflicts: false, recipeConflicts: [],
    };
    if (consume(this.inventory, target)) {
      result.canBreed = true;
      result.monstersUsed = [target];
      return result;
    }

    const starting = new Map(this.inventory);
    const working = new Map(starting);
    const used = new Map<string, string>();
    const missing = new Map<string, MissingSuggestion>();
    const decomposed = this.decompose(target, working, new Set(), result.steps, used, missing, new Set());
    const validation = validate(result.steps, starting);
    result.monstersUsed = [...used.values()].filter(name => count(starting, name) > 0)
      .sort((a, b) => a.localeCompare(b));
    result.missing = [...missing.values()];
    result.resourceSummary = validation.summary;
    result.stepRuns = validation.runs;
    result.hasResourceConflicts = validation.conflicts;
    result.recipeConflicts = this.recipeConflicts;
    result.canBreed = decomposed && missing.size === 0 && !validation.conflicts && !result.recipeConflicts.length;

    // Only successful plans may consume resources, and each completed target is reserved.
    if (result.canBreed) {
      consume(validation.remaining, target);
      this.inventory.clear();
      for (const [name, quantity] of validation.remaining) this.inventory.set(name, quantity);
    }
    return result;
  }

  private decompose(
    name: string, pool: Map<string, number>, active: Set<string>, steps: BreedingPair[],
    used: Map<string, string>, missing: Map<string, MissingSuggestion>, decomposed: Set<string>,
  ): boolean {
    const nameKey = key(name);
    if (consume(pool, name)) {
      used.set(nameKey, name);
      return true;
    }
    if (decomposed.has(nameKey)) return true;
    if (active.has(nameKey)) return false;
    active.add(nameKey);
    const monster = getMonster(name);
    if (!monster) {
      this.addMissing(missing, name, 'Monster not found in database.');
      active.delete(nameKey);
      return false;
    }
    const recipes = monster.breeds.filter(pair =>
      !equal(pair.baseMonster, monster.name) && !equal(pair.mateMonster, monster.name) &&
      (!this.direct || (!families.has(pair.baseMonster) && !families.has(pair.mateMonster))));
    if (!recipes.length) {
      this.addMissing(missing, name, 'Required as a breeding ingredient.', this.obtainSuggestions(name));
      active.delete(nameKey);
      return false;
    }

    const recipe = recipes.map(pair => ({ pair, score: this.score(pair, pool) }))
      .sort((a, b) => b.score - a.score)[0].pair;
    const base = this.resolve(recipe.baseMonster, name, recipe, pool, active, steps, used, missing, decomposed);
    const mate = this.resolve(recipe.mateMonster, name, recipe, pool, active, steps, used, missing, decomposed);
    this.checkRecipeOverride(recipe, base, mate, name);
    steps.push({ baseMonster: base, mateMonster: mate, offspringMonster: name });
    add(pool, name);
    decomposed.add(nameKey);
    active.delete(nameKey);
    return true;
  }

  private resolve(
    ingredient: string, target: string, recipe: BreedingPair, pool: Map<string, number>,
    active: Set<string>, steps: BreedingPair[], used: Map<string, string>,
    missing: Map<string, MissingSuggestion>, decomposed: Set<string>,
  ): string {
    if (families.has(ingredient)) {
      const other = equal(ingredient, recipe.baseMonster) ? recipe.mateMonster : recipe.baseMonster;
      const found = dwm2Monsters
        .filter(m => monsterTypes[m.type] === ingredient && count(pool, m.name) > 0 &&
          !this.wouldOverride(m.name, other, target))
        .map(monster => ({ monster, complexity: this.complexity(monster.name) }))
        .sort((a, b) => a.complexity - b.complexity)[0]?.monster;
      if (found) {
        consume(pool, found.name);
        used.set(key(found.name), found.name);
        return found.name;
      }
      this.addMissing(missing, `Any ${ingredient} family monster`,
        `Required as ingredient for ${recipe.baseMonster} + ${recipe.mateMonster} = ${target}.`,
        this.familySuggestions(ingredient));
      return ingredient;
    }
    const wasAvailable = count(pool, ingredient) > 0;
    const resolved = this.decompose(ingredient, pool, active, steps, used, missing, decomposed);
    if (resolved && !wasAvailable) consume(pool, ingredient);
    return ingredient;
  }

  private score(pair: BreedingPair, pool: Map<string, number>): number {
    const ingredientScore = (ingredient: string): number => families.has(ingredient)
      ? (dwm2Monsters.some(monster => monsterTypes[monster.type] === ingredient && count(pool, monster.name) > 0) ? 5 : 0)
      : (count(pool, ingredient) > 0 ? 10 : 0);
    return ingredientScore(pair.baseMonster) + ingredientScore(pair.mateMonster) +
      [6, 3, 0][this.recipeComplexity(pair)];
  }

  private recipeComplexity(pair: BreedingPair): number {
    return Number(!families.has(pair.baseMonster)) + Number(!families.has(pair.mateMonster));
  }

  private complexity(name: string): number {
    const nameKey = key(name);
    const cached = this.complexityCache.get(nameKey);
    if (cached !== undefined) return cached;
    this.complexityCache.set(nameKey, 99);
    const monster = getMonster(name);
    if (!monster || !monster.breeds.length) {
      this.complexityCache.set(nameKey, 0);
      return 0;
    }
    let best = Infinity;
    for (const pair of monster.breeds) {
      if (equal(pair.baseMonster, name) || equal(pair.mateMonster, name)) continue;
      const tier = this.recipeComplexity(pair);
      if (tier === 0) {
        best = 1;
        break;
      }
      if (tier === 1) {
        const named = families.has(pair.baseMonster) ? pair.mateMonster : pair.baseMonster;
        best = Math.min(best, 2 + this.complexity(named));
      } else {
        best = Math.min(best, 3 + this.complexity(pair.baseMonster) + this.complexity(pair.mateMonster));
      }
    }
    if (!Number.isFinite(best)) best = 0;
    this.complexityCache.set(nameKey, best);
    return best;
  }

  private wouldOverride(candidate: string, otherIngredient: string, target: string): boolean {
    return directUsedIn(candidate).some(pair => {
      const other = equal(pair.baseMonster, candidate) ? pair.mateMonster : pair.baseMonster;
      let matches = equal(other, otherIngredient);
      if (!matches && families.has(other)) {
        const otherMonster = getMonster(otherIngredient);
        matches = families.has(otherIngredient) ? equal(other, otherIngredient)
          : !!otherMonster && equal(monsterTypes[otherMonster.type], other);
      }

      return matches && !equal(pair.offspringMonster, target);
    });
  }

  private checkRecipeOverride(recipe: BreedingPair, base: string, mate: string, target: string): void {
    if (families.has(base) || families.has(mate)) return;
    const baseMonster = getMonster(base);
    const mateMonster = getMonster(mate);
    if (!baseMonster || !mateMonster) return;
    const matches = (ingredient: string, monster: Dwm2Monster): boolean => families.has(ingredient)
      ? monsterTypes[monster.type] === ingredient
      : equal(ingredient, monster.name);
    const moreSpecific = allRecipes.filter(other =>
      this.recipeComplexity(other) > this.recipeComplexity(recipe) &&
      matches(other.baseMonster, baseMonster) && matches(other.mateMonster, mateMonster));
    const bestRank = Math.max(...moreSpecific.map(pair => this.recipeComplexity(pair)));
    const best = moreSpecific.filter(pair => this.recipeComplexity(pair) === bestRank);
    const overriding = best.find(pair => !equal(pair.offspringMonster, target));
    if (overriding && !best.some(pair => equal(pair.offspringMonster, target))) {
      this.recipeConflicts.push(`${base} + ${mate} produces ${overriding.offspringMonster} instead of ${target}.`);
    }
  }

  private familySuggestions(family: string): string[] {
    const monsters = dwm2Monsters.filter(monster => monsterTypes[monster.type] === family);
    const breedable = monsters.filter(monster => monster.breeds.length)
      .map(monster => ({ monster, rank: Math.min(...monster.breeds.map(pair => this.recipeComplexity(pair))) }))
      .sort((a, b) => a.rank - b.rank).slice(0, 3)
      .map(({ monster }) => `Breed ${monster.name}: ${monster.breeds[0].baseMonster} + ${monster.breeds[0].mateMonster}`);
    const wild = monsters.filter(monster => !monster.breeds.length).slice(0, 2)
      .map(monster => `Catch ${monster.name} in the wild.`);
    const suggestions = [...breedable, ...wild];
    return suggestions.length ? suggestions : [`Catch or breed any monster of the ${family} family.`];
  }

  private obtainSuggestions(name: string): string[] {
    const monster = getMonster(name);
    if (!monster) return [`'${name}' is not in the database.`];
    if (!monster.breeds.length) return ['Must be found in the wild or obtained through story/events.'];
    const suggestions = monster.breeds.slice(0, 3)
      .map(pair => `Breed: ${pair.baseMonster} + ${pair.mateMonster} = ${name}`);
    if (monster.breeds.length > 3) suggestions.push(`...and ${monster.breeds.length - 3} more recipe(s).`);
    return suggestions;
  }

  private addMissing(missing: Map<string, MissingSuggestion>, monsterName: string, reason: string, suggestions: string[] = []): void {
    if (!missing.has(key(monsterName))) missing.set(key(monsterName), { monsterName, reason, suggestions });
  }
}

export function planBreedingGuide(available: string[], targets: string[], direct: boolean): BreedingGuide {
  if (!targets.length || targets.length > 3) throw new Error('Select between one and three target monsters.');
  const unknown = available.find(name => !getMonster(name));
  if (unknown) throw new Error(`Monster '${unknown}' not found.`);
  const builder = new GuideBuilder(available, direct);
  const response: BreedingGuide = { mode: direct ? 'Direct' : 'TypeAware', targets: [], warnings: [] };
  for (const target of targets) {
    const monster = getMonster(target);
    if (!monster) {
      response.warnings.push(`Target monster '${target}' not found, skipping.`);
    } else {
      response.targets.push(builder.build(monster.name));
    }
  }
  return response;
}
