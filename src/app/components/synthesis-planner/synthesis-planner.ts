import { BreedingIngredient, BreedingPair, BreedingParent, ModernMonster } from '../../data/dark-prince';
import { modernFamilies, ranks } from '../../shared/resource';

export interface PlanIngredient {
  /** Null for an intermediate offspring whose species does not matter. */
  monsterId: number | null;
  label: string;
}

export interface PlanStep {
  kind: 'scout' | 'synthesize';
  result: PlanIngredient;
  parents: PlanIngredient[];
  recipe: BreedingPair | null;
  notes: string[];
}

export interface MissingIngredient {
  label: string;
  reason: string;
  suggestions: string[];
}

export interface ResourceRow {
  monsterId: number;
  name: string;
  available: number;
  scouted: number;
  produced: number;
  consumed: number;
  remaining: number;
}

export interface TargetPlan {
  target: ModernMonster;
  status: 'owned' | 'ready' | 'blocked';
  steps: PlanStep[];
  fromInventory: string[];
  missing: MissingIngredient[];
  conflicts: string[];
  resources: ResourceRow[];
}

export interface PlannerOptions {
  allowScouting: boolean;
}

type Counts = Map<number, number>;

interface Context {
  pool: Counts;
  scouted: Counts;
  produced: Counts;
  consumed: Counts;
  steps: PlanStep[];
  missing: Map<string, MissingIngredient>;
  conflicts: string[];
  active: Set<number>;
}

const maxAttempts = 4000;
const noPool: Counts = new Map();
const recipesToTry = 3;
const count = (counts: Counts, id: number): number => counts.get(id) ?? 0;
const add = (counts: Counts, id: number, quantity = 1): void => { counts.set(id, count(counts, id) + quantity); };
const take = (counts: Counts, id: number): boolean => {
  if (count(counts, id) <= 0) return false;
  add(counts, id, -1);
  return true;
};

function newContext(pool: Counts): Context {
  return { pool: new Map(pool), scouted: new Map(), produced: new Map(), consumed: new Map(), steps: [],
    missing: new Map(), conflicts: [], active: new Set() };
}

function cloneContext(context: Context): Context {
  return { pool: new Map(context.pool), scouted: new Map(context.scouted), produced: new Map(context.produced),
    consumed: new Map(context.consumed), steps: [...context.steps], missing: new Map(context.missing),
    conflicts: [...context.conflicts], active: new Set(context.active) };
}

function commit(target: Context, source: Context): void {
  Object.assign(target, source);
}

const specificity = (ingredient: BreedingIngredient): number => ingredient.monsterId !== null ? 2 : ingredient.rank !== null ? 1 : 0;
const isGrandparentRecipe = (recipe: BreedingPair): boolean => !!recipe.parent1.grandparents.length || !!recipe.parent2.grandparents.length;

class Planner {
  private readonly byId: Map<number, ModernMonster>;
  private readonly allRecipes: { result: ModernMonster; recipe: BreedingPair }[];
  private readonly membersByKey = new Map<string, ModernMonster[]>();
  /** Estimated steps (scouts plus syntheses) to obtain each monster from nothing. */
  private readonly cost = new Map<number, number>();
  private inventory: Counts = new Map();
  private attempts = 0;

  constructor(private readonly monsters: ModernMonster[], available: number[], private readonly options: PlannerOptions) {
    this.byId = new Map(monsters.map(monster => [monster.id, monster]));
    this.allRecipes = monsters.flatMap(result => result.breedingPairs.map(recipe => ({ result, recipe })));
    for (const id of available) add(this.inventory, id);
    this.estimateCosts();
  }

  /** Relaxes recipe costs until stable, like a shortest-path search over the recipe graph. */
  private estimateCosts(): void {
    for (const monster of this.monsters) {
      this.cost.set(monster.id, this.options.allowScouting && monster.acquisition.includes('scout') ? 1 : Infinity);
    }
    for (let changed = true, round = 0; changed && round < 100; round++) {
      changed = false;
      for (const monster of this.monsters) {
        for (const recipe of monster.breedingPairs) {
          if (this.usesMonster(recipe, monster.id)) continue;
          const total = 1 + this.parentCost(recipe.parent1, noPool) + this.parentCost(recipe.parent2, noPool);
          if (total < this.cost.get(monster.id)!) {
            this.cost.set(monster.id, total);
            changed = true;
          }
        }
      }
    }
  }

  private ingredientCost(ingredient: BreedingIngredient, pool: Counts): number {
    if (ingredient.monsterId !== null) return count(pool, ingredient.monsterId) > 0 ? 0 : this.cost.get(ingredient.monsterId) ?? Infinity;
    return Math.min(...this.familyMembers(ingredient).map(monster => count(pool, monster.id) > 0 ? 0 : this.cost.get(monster.id)!));
  }

  private parentCost(parent: BreedingParent, pool: Counts): number {
    return parent.grandparents.length
      ? 1 + parent.grandparents.reduce((total, grandparent) => total + this.ingredientCost(grandparent, pool), 0)
      : this.ingredientCost(parent, pool);
  }

  plan(target: ModernMonster): TargetPlan {
    const starting = new Map(this.inventory);
    if (take(this.inventory, target.id)) {
      return { target, status: 'owned', steps: [], fromInventory: [target.name], missing: [], conflicts: [], resources: [] };
    }
    this.attempts = 0;
    const context = newContext(this.inventory);
    const obtained = this.obtain(target.id, context, true);
    if (obtained) add(context.consumed, target.id, -1);
    if (!obtained && !context.missing.size) {
      this.addMissing(context, target.name, 'No complete route was found with the recorded recipes.', this.suggestions(target));
    }
    const status = obtained && !context.missing.size && !context.conflicts.length ? 'ready' : 'blocked';
    // Only completed plans use up monsters; each completed target is reserved for the team.
    if (status === 'ready') this.inventory = context.pool;
    return {
      target, status, steps: context.steps, missing: [...context.missing.values()], conflicts: context.conflicts,
      fromInventory: this.used(starting, context.pool), resources: this.resources(starting, context),
    };
  }

  private obtain(id: number, context: Context, isTarget = false): boolean {
    this.attempts++;
    if (take(context.pool, id)) {
      add(context.consumed, id);
      return true;
    }
    const monster = this.byId.get(id);
    if (!monster) {
      this.addMissing(context, `Monster #${id}`, 'Not found in the monster data.', []);
      return false;
    }
    if (context.active.has(id)) return false;
    const canScout = this.options.allowScouting && monster.acquisition.includes('scout');
    // Ingredients are scouted when possible; the target itself prefers a synthesis route.
    if (canScout && !isTarget) {
      this.scout(monster, context);
      return true;
    }
    const attempt = this.trySynthesis(monster, context);
    if (attempt?.ok) {
      commit(context, attempt.context);
      return true;
    }
    if (canScout) {
      this.scout(monster, context);
      return true;
    }
    if (attempt) commit(context, attempt.context);
    else this.addMissing(context, monster.name, 'Not in your monsters and has no recorded synthesis recipe.', this.suggestions(monster));
    return false;
  }

  private trySynthesis(monster: ModernMonster, context: Context): { ok: boolean; context: Context } | null {
    const recipes = monster.breedingPairs.filter(recipe => !this.usesMonster(recipe, monster.id));
    if (!recipes.length) return null;
    const ranked = recipes.map(recipe => ({ recipe, cost: this.parentCost(recipe.parent1, context.pool) + this.parentCost(recipe.parent2, context.pool) }))
      .sort((a, b) => a.cost - b.cost).map(item => item.recipe);
    let conflicted: Context | undefined;
    let fallback: Context | undefined;
    for (const recipe of ranked.slice(0, this.attempts > maxAttempts ? 1 : recipesToTry)) {
      let attempt = this.attemptRecipe(monster, recipe, context);
      // A family pick can pair into a more specific recipe; retry once without the first pick.
      if (attempt.ok && attempt.conflicted && attempt.familyPicks.length) {
        const retry = this.attemptRecipe(monster, recipe, context, new Set(attempt.familyPicks.slice(0, 1)));
        if (retry.ok && !retry.conflicted) attempt = retry;
      }
      if (attempt.ok) {
        add(attempt.context.produced, monster.id);
        add(attempt.context.consumed, monster.id);
        if (!attempt.conflicted) return { ok: true, context: attempt.context };
        conflicted ??= attempt.context;
      }
      fallback ??= attempt.context;
    }
    return conflicted ? { ok: true, context: conflicted } : { ok: false, context: fallback! };
  }

  private attemptRecipe(monster: ModernMonster, recipe: BreedingPair, context: Context, exclude?: ReadonlySet<number>) {
    const trial = cloneContext(context);
    const conflictsBefore = trial.conflicts.length;
    trial.active.add(monster.id);
    const { ok, familyPicks } = this.useRecipe(monster, recipe, trial, exclude);
    trial.active.delete(monster.id);
    return { ok, familyPicks, conflicted: trial.conflicts.length > conflictsBefore, context: trial };
  }

  private useRecipe(
    monster: ModernMonster, recipe: BreedingPair, context: Context, exclude?: ReadonlySet<number>,
  ): { ok: boolean; familyPicks: number[] } {
    const parents = [recipe.parent1, recipe.parent2];
    const resolved: (PlanIngredient | null)[] = [null, null];
    const familyPicks: number[] = [];
    const slotOrder = (parent: BreedingParent): number => parent.grandparents.length ? 1 : parent.monsterId !== null ? 0 : 2;
    let ok = true;
    for (const index of [0, 1].sort((a, b) => slotOrder(parents[a]) - slotOrder(parents[b]))) {
      const parent = parents[index];
      resolved[index] = parent.grandparents.length
        ? this.resolveGrandparents(parent, context)
        : this.resolveSlot(parent, context, { result: monster, recipe, other: resolved[1 - index], exclude });
      ok &&= resolved[index] !== null;
      if (parent.monsterId === null && !parent.grandparents.length && resolved[index]?.monsterId != null) {
        familyPicks.push(resolved[index]!.monsterId!);
      }
    }
    if (!ok) return { ok, familyPicks };
    const [first, second] = resolved as PlanIngredient[];
    const conflict = this.conflict(monster, recipe, first, second);
    if (conflict) context.conflicts.push(conflict);
    context.steps.push({ kind: 'synthesize', result: { monsterId: monster.id, label: monster.name }, parents: [first, second],
      recipe, notes: this.notes(recipe) });
    return { ok, familyPicks };
  }

  private resolveGrandparents(parent: BreedingParent, context: Context): PlanIngredient | null {
    const grandparents = parent.grandparents.map(grandparent => this.resolveSlot(grandparent, context));
    if (grandparents.some(item => item === null)) return null;
    const [first, second] = grandparents as PlanIngredient[];
    const label = `Offspring of ${first.label} + ${second.label}`;
    context.steps.push({ kind: 'synthesize', result: { monsterId: null, label }, parents: [first, second], recipe: null,
      notes: ['Any resulting monster works; it is used as a parent in a later step.'] });
    return { monsterId: null, label };
  }

  private resolveSlot(
    ingredient: BreedingIngredient, context: Context,
    use?: { result: ModernMonster; recipe: BreedingPair; other: PlanIngredient | null; exclude?: ReadonlySet<number> },
  ): PlanIngredient | null {
    if (ingredient.monsterId !== null) {
      const name = this.byId.get(ingredient.monsterId)?.name ?? `Monster #${ingredient.monsterId}`;
      return this.obtain(ingredient.monsterId, context) ? { monsterId: ingredient.monsterId, label: name } : null;
    }
    const candidates = this.familyMembers(ingredient).filter(monster => !context.active.has(monster.id) && !use?.exclude?.has(monster.id));
    const safe = use?.other ? candidates.filter(candidate =>
      !this.conflict(use.result, use.recipe, use.other!, { monsterId: candidate.id, label: candidate.name })) : candidates;
    const preferred = safe.length ? safe : candidates;
    const owned = preferred.find(monster => count(context.pool, monster.id) > 0);
    if (owned) {
      take(context.pool, owned.id);
      add(context.consumed, owned.id);
      return { monsterId: owned.id, label: owned.name };
    }
    const cheapest = [...preferred].filter(monster => Number.isFinite(this.cost.get(monster.id)))
      .sort((a, b) => this.cost.get(a.id)! - this.cost.get(b.id)!);
    const scoutable = this.options.allowScouting ? cheapest.find(monster => monster.acquisition.includes('scout')) : undefined;
    if (scoutable) {
      this.scout(scoutable, context);
      return { monsterId: scoutable.id, label: scoutable.name };
    }
    for (const candidate of cheapest.filter(monster => monster.breedingPairs.length).slice(0, 2)) {
      if (this.attempts > maxAttempts) break;
      const trial = cloneContext(context);
      if (this.obtain(candidate.id, trial)) {
        commit(context, trial);
        return { monsterId: candidate.id, label: candidate.name };
      }
    }
    this.addMissing(context, `Any ${this.familyLabel(ingredient)}`, 'Needed as a synthesis ingredient.', this.familySuggestions(ingredient));
    return null;
  }

  private scout(monster: ModernMonster, context: Context): void {
    add(context.scouted, monster.id);
    add(context.consumed, monster.id);
    context.steps.push({ kind: 'scout', result: { monsterId: monster.id, label: monster.name }, parents: [], recipe: null, notes: [] });
  }

  private familyMembers(ingredient: BreedingIngredient): ModernMonster[] {
    const key = `${ingredient.familyId}:${ingredient.rank}`;
    let members = this.membersByKey.get(key);
    if (!members) {
      members = this.monsters
        .filter(monster => monster.type === ingredient.familyId && (ingredient.rank === null || monster.rank === ingredient.rank))
        .sort((a, b) => ranks.indexOf(a.rank) - ranks.indexOf(b.rank) || a.id - b.id);
      this.membersByKey.set(key, members);
    }
    return members;
  }

  private usesMonster(recipe: BreedingPair, id: number): boolean {
    return [recipe.parent1, recipe.parent2].some(parent =>
      parent.monsterId === id || parent.grandparents.some(grandparent => grandparent.monsterId === id));
  }

  /** Warns when the chosen pair also matches a more specific recipe for a different monster. */
  private conflict(result: ModernMonster, recipe: BreedingPair, first: PlanIngredient, second: PlanIngredient): string | null {
    if (first.monsterId === null || second.monsterId === null || isGrandparentRecipe(recipe)) return null;
    const a = this.byId.get(first.monsterId);
    const b = this.byId.get(second.monsterId);
    if (!a || !b) return null;
    const fitsIngredient = (ingredient: BreedingIngredient, monster: ModernMonster): boolean => ingredient.monsterId !== null
      ? ingredient.monsterId === monster.id
      : ingredient.familyId === monster.type && (ingredient.rank === null || ingredient.rank === monster.rank);
    const fits = (candidate: BreedingPair): boolean => !isGrandparentRecipe(candidate) &&
      ((fitsIngredient(candidate.parent1, a) && fitsIngredient(candidate.parent2, b)) ||
        (fitsIngredient(candidate.parent1, b) && fitsIngredient(candidate.parent2, a)));
    const spec = (candidate: BreedingPair): number => specificity(candidate.parent1) + specificity(candidate.parent2);
    const matching = this.allRecipes.filter(entry => fits(entry.recipe));
    const best = Math.max(spec(recipe), ...matching.filter(entry => entry.result.id === result.id).map(entry => spec(entry.recipe)));
    const rival = matching.filter(entry => entry.result.id !== result.id && spec(entry.recipe) > best)
      .sort((x, y) => spec(y.recipe) - spec(x.recipe))[0];
    return rival ? `${a.name} + ${b.name} matches a more specific recipe for ${rival.result.name}, so it may not produce ${result.name}.` : null;
  }

  private notes(recipe: BreedingPair): string[] {
    const notes: string[] = [];
    const parents = [recipe.parent1, recipe.parent2];
    if (parents.some(parent => parent.monsterId === null)) {
      notes.push(`Recipe: ${parents.map(parent => this.ingredientLabel(parent)).join(' + ')}`);
    }
    if (recipe.minPlusTotal) notes.push(`Parents need a combined plus value of at least ${recipe.minPlusTotal}.`);
    return notes;
  }

  private ingredientLabel(parent: BreedingParent): string {
    if (parent.grandparents.length) return `offspring of ${parent.grandparents.map(item => this.ingredientLabel({ ...item, grandparents: [] })).join(' + ')}`;
    if (parent.monsterId !== null) return this.byId.get(parent.monsterId)?.name ?? `Monster #${parent.monsterId}`;
    return this.familyLabel(parent);
  }

  private familyLabel(ingredient: BreedingIngredient): string {
    const family = modernFamilies[ingredient.familyId ?? 0] || `Unknown #${ingredient.familyId}`;
    return `${family} family monster${ingredient.rank ? ` (rank ${ingredient.rank})` : ''}`;
  }

  private suggestions(monster: ModernMonster): string[] {
    const suggestions: string[] = [];
    if (monster.acquisition.includes('scout')) suggestions.push('Scout it in the field (turn on scouting to plan with it).');
    if (monster.acquisition.includes('egg')) suggestions.push('Hatch it from an egg.');
    for (const recipe of monster.breedingPairs.slice(0, 2)) {
      suggestions.push(`Synthesize: ${this.ingredientLabel(recipe.parent1)} + ${this.ingredientLabel(recipe.parent2)}`);
    }
    return suggestions.length ? suggestions : ['No recorded way to obtain it; it may come from events or special encounters.'];
  }

  private familySuggestions(ingredient: BreedingIngredient): string[] {
    const members = this.familyMembers(ingredient);
    const scoutable = members.filter(monster => monster.acquisition.includes('scout')).slice(0, 3).map(monster => monster.name);
    return [
      `Add any ${this.familyLabel(ingredient)} you own to your monsters.`,
      ...scoutable.length ? [`Scoutable options: ${scoutable.join(', ')}.`] : [],
    ];
  }

  private addMissing(context: Context, label: string, reason: string, suggestions: string[]): void {
    if (!context.missing.has(label)) context.missing.set(label, { label, reason, suggestions });
  }

  private used(starting: Counts, remaining: Counts): string[] {
    return [...starting].flatMap(([id, quantity]) => {
      const usedCount = quantity - count(remaining, id);
      const name = this.byId.get(id)?.name ?? `Monster #${id}`;
      return usedCount > 0 ? [usedCount > 1 ? `${name} ×${usedCount}` : name] : [];
    }).sort((a, b) => a.localeCompare(b));
  }

  private resources(starting: Counts, context: Context): ResourceRow[] {
    const ids = new Set([...context.scouted.keys(), ...context.produced.keys(), ...context.consumed.keys()]);
    return [...ids].map(monsterId => {
      const row = {
        monsterId, name: this.byId.get(monsterId)?.name ?? `Monster #${monsterId}`, available: count(starting, monsterId),
        scouted: count(context.scouted, monsterId), produced: count(context.produced, monsterId), consumed: count(context.consumed, monsterId),
      };
      return { ...row, remaining: row.available + row.scouted + row.produced - row.consumed };
    }).filter(row => row.scouted || row.produced || row.consumed).sort((a, b) => a.name.localeCompare(b.name));
  }
}

export function planSynthesis(monsters: ModernMonster[], available: number[], targets: number[], options: PlannerOptions): TargetPlan[] {
  if (!targets.length || targets.length > 3) throw new Error('Select between one and three target monsters.');
  const byId = new Map(monsters.map(monster => [monster.id, monster]));
  const unknown = [...available, ...targets].find(id => !byId.has(id));
  if (unknown !== undefined) throw new Error(`Monster #${unknown} was not found.`);
  const planner = new Planner(monsters, available, options);
  return targets.map(id => planner.plan(byId.get(id)!));
}
