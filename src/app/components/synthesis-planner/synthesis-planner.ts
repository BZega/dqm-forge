import { BreedingIngredient, BreedingPair, BreedingParent, ModernMonster } from '../../data/dark-prince';
import { modernFamilies, ranks } from '../../shared/resource';

export interface PlanIngredient {
  /** Null for an intermediate offspring whose species does not matter. */
  monsterId: number | null;
  label: string;
}

export interface PlanStep {
  kind: 'scout' | 'synthesize';
  scoutSource?: 'mole-hole';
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
  moleHole?: boolean;
  obtained?: readonly number[];
  game?: 'dqm3' | 'dqm4';
  preferredSynthesis?: readonly SynthesisPreference[];
}

export interface SynthesisPreference {
  targetId: number;
  resultId: number;
  occurrence: number;
  recipeId: number;
  monsterIds: readonly number[];
}

export const maxSynthesisTargets = 8;

type Counts = Map<number, number>;
type RecipeParents = readonly [BreedingParent, BreedingParent];

interface Context {
  couldObtain: Set<number>;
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

function newContext(pool: Counts, couldObtain: ReadonlySet<number>): Context {
  return { couldObtain: new Set(couldObtain), pool: new Map(pool), scouted: new Map(), produced: new Map(), consumed: new Map(), steps: [],
    missing: new Map(), conflicts: [], active: new Set() };
}

function cloneContext(context: Context): Context {
  return { couldObtain: new Set(context.couldObtain), pool: new Map(context.pool), scouted: new Map(context.scouted), produced: new Map(context.produced),
    consumed: new Map(context.consumed), steps: [...context.steps], missing: new Map(context.missing),
    conflicts: [...context.conflicts], active: new Set(context.active) };
}

function commit(target: Context, source: Context): void {
  Object.assign(target, source);
}

const specificity = (ingredient: BreedingIngredient): number => ingredient.monsterId !== null ? 2 : ingredient.rank !== null ? 1 : 0;
const isGrandparentRecipe = (recipe: BreedingPair): boolean => !!recipe.parent1.grandparents.length || !!recipe.parent2.grandparents.length;

function parentPairs(recipe: BreedingPair, game: PlannerOptions['game']): RecipeParents[] {
  const { parent1, parent2 } = recipe;
  if ((game === 'dqm4' || (game === 'dqm3' && recipe.areBothRankSpecific === false)) &&
    !recipe.areBothRankSpecific && !isGrandparentRecipe(recipe) &&
    parent1.monsterId === null && parent2.monsterId === null &&
    parent1.familyId !== null && parent2.familyId !== null &&
    parent1.rank !== null && parent1.rank === parent2.rank) {
    return [[parent1, { ...parent2, rank: null }], [{ ...parent1, rank: null }, parent2]];
  }
  return [[parent1, parent2]];
}

function matchesIngredient(ingredient: BreedingIngredient, monster: ModernMonster, game: PlannerOptions['game']): boolean {
  if (ingredient.monsterId !== null) return ingredient.monsterId === monster.id;
  if (ingredient.familyId !== monster.type) return false;
  if (ingredient.rank === null) return true;
  return game === 'dqm4' && ingredient.rank === 'B'
    ? ranks.indexOf(monster.rank) >= ranks.indexOf('B')
    : ingredient.rank === monster.rank;
}

function assignIngredients(
  ingredients: readonly BreedingIngredient[], chosen: readonly ModernMonster[], game: PlannerOptions['game'],
): boolean {
  const assign = (index: number, remaining: readonly BreedingIngredient[]): boolean => index === chosen.length ||
    remaining.some((ingredient, i) => matchesIngredient(ingredient, chosen[index], game) &&
      assign(index + 1, remaining.filter((_, j) => i !== j)));
  return assign(0, ingredients);
}

function matchesRecipe(recipe: BreedingPair, chosen: readonly ModernMonster[], game: PlannerOptions['game']): boolean {
  if (isGrandparentRecipe(recipe)) {
    const grandparents = [...recipe.parent1.grandparents, ...recipe.parent2.grandparents];
    if (grandparents.length !== 4 || chosen.length !== 4) return false;
    return assignIngredients(grandparents, chosen, game);
  }
  return chosen.length === 2 && parentPairs(recipe, game).some(([first, second]) =>
    (matchesIngredient(first, chosen[0], game) && matchesIngredient(second, chosen[1], game)) ||
    (matchesIngredient(first, chosen[1], game) && matchesIngredient(second, chosen[0], game)));
}

function recipeConflict(
  recipes: readonly { result: ModernMonster; recipe: BreedingPair }[], result: ModernMonster,
  recipe: BreedingPair, chosen: readonly ModernMonster[], game: PlannerOptions['game'],
): string | null {
  if (isGrandparentRecipe(recipe) || chosen.length !== 2) return null;
  const spec = (candidate: BreedingPair): number => specificity(candidate.parent1) + specificity(candidate.parent2);
  const matching = recipes.filter(entry => !isGrandparentRecipe(entry.recipe) && matchesRecipe(entry.recipe, chosen, game));
  const best = Math.max(spec(recipe), ...matching.filter(entry => entry.result.id === result.id).map(entry => spec(entry.recipe)));
  const rival = matching.filter(entry => entry.result.id !== result.id && spec(entry.recipe) > best)
    .sort((x, y) => spec(y.recipe) - spec(x.recipe))[0];
  return rival ? `${chosen[0].name} + ${chosen[1].name} matches a more specific recipe for ${rival.result.name}, so it may not produce ${result.name}.` : null;
}

export function validateSynthesisCompletion(
  monsters: readonly ModernMonster[], step: PlanStep, selected: readonly number[], game: 'dqm3' | 'dqm4',
): string {
  const byId = new Map(monsters.map(monster => [monster.id, monster]));
  const result = step.result.monsterId === null ? undefined : byId.get(step.result.monsterId);
  if (step.kind !== 'synthesize' || !step.recipe || !result) return 'This step does not have a recorded synthesis result.';
  const required = isGrandparentRecipe(step.recipe) ? 4 : 2;
  if (selected.length !== required) return `Select exactly ${required} paddock monsters used for this synthesis.`;
  const chosen = selected.map(id => byId.get(id));
  if (!chosen.every((monster): monster is ModernMonster => monster !== undefined)) return 'The selection contains an unknown monster.';
  if (!matchesRecipe(step.recipe, chosen, game)) return 'The selected monsters do not satisfy this synthesis recipe.';
  return recipeConflict(monsters.flatMap(result => result.breedingPairs.map(recipe => ({ result, recipe }))),
    result, step.recipe, chosen, game) ?? '';
}

export function isSynthesisIngredient(step: PlanStep, monster: ModernMonster, game: 'dqm3' | 'dqm4'): boolean {
  if (step.kind !== 'synthesize' || !step.recipe) return false;
  const grandparents = [...step.recipe.parent1.grandparents, ...step.recipe.parent2.grandparents];
  const ingredients = grandparents.length === 4 ? grandparents : parentPairs(step.recipe, game).flat();
  return ingredients.some(ingredient => matchesIngredient(ingredient, monster, game));
}

export function canUseSynthesisSelection(
  monsters: readonly ModernMonster[], step: PlanStep, selected: readonly number[], game: 'dqm3' | 'dqm4',
): boolean {
  if (!step.recipe) return false;
  const required = isGrandparentRecipe(step.recipe) ? 4 : 2;
  if (selected.length >= required) return validateSynthesisCompletion(monsters, step, selected, game) === '';
  const byId = new Map(monsters.map(monster => [monster.id, monster]));
  const chosen = selected.map(id => byId.get(id));
  if (!chosen.every((monster): monster is ModernMonster => monster !== undefined)) return false;
  if (!isGrandparentRecipe(step.recipe)) return chosen.every(monster => isSynthesisIngredient(step, monster, game));
  const grandparents = [...step.recipe.parent1.grandparents, ...step.recipe.parent2.grandparents];
  return assignIngredients(grandparents, chosen, game);
}

export function availableSynthesisPairs(
  monsters: readonly ModernMonster[], step: PlanStep, inventory: readonly number[], game: 'dqm3' | 'dqm4',
): number[][] {
  if (step.kind !== 'synthesize' || !step.recipe || step.result.monsterId === null || inventory.length < step.parents.length) return [];
  const byId = new Map(monsters.map(monster => [monster.id, monster]));
  const result = byId.get(step.result.monsterId);
  if (!result) return [];
  const recipe = step.recipe;
  const copies = new Map<number, number[]>();
  inventory.forEach((id, index) => {
    const monster = byId.get(id);
    if (monster && isSynthesisIngredient(step, monster, game)) {
      const indices = copies.get(id) ?? [];
      indices.push(index);
      copies.set(id, indices);
    }
  });
  if ([...copies.values()].reduce((total, indices) => total + indices.length, 0) < step.parents.length) return [];
  const recipes = monsters.flatMap(result => result.breedingPairs.map(recipe => ({ result, recipe })));
  const pairs: number[][] = [];
  const seen = new Set<string>();
  const include = (ids: readonly number[]): void => {
    const chosen = ids.map(id => byId.get(id));
    if (!chosen.every((monster): monster is ModernMonster => monster !== undefined) ||
      !matchesRecipe(recipe, chosen, game) || recipeConflict(recipes, result, recipe, chosen, game)) return;
    const used = new Map<number, number>();
    const indices: number[] = [];
    for (const id of ids) {
      const quantity = used.get(id) ?? 0;
      const index = copies.get(id)?.[quantity];
      if (index === undefined) return;
      indices.push(index);
      used.set(id, quantity + 1);
    }
    const key = [...ids].sort((a, b) => a - b).join(',');
    if (!seen.has(key)) {
      seen.add(key);
      pairs.push(indices);
    }
  };
  const suggested = step.parents.map(parent => parent.monsterId);
  if (suggested.every((id): id is number => id !== null)) include(suggested);
  const grandparents = [...recipe.parent1.grandparents, ...recipe.parent2.grandparents];
  const variants = grandparents.length === 4 ? [grandparents] : parentPairs(recipe, game);
  for (const ingredients of variants) {
    const slots = ingredients.map(ingredient => [...copies.keys()].filter(id =>
      matchesIngredient(ingredient, byId.get(id)!, game))).sort((a, b) => a.length - b.length);
    if (slots.some(slot => !slot.length)) continue;
    const used = new Map<number, number>();
    const chosen: number[] = [];
    const visit = (slot: number): void => {
      if (pairs.length >= 2) return;
      if (slot === slots.length) {
        include(chosen);
        return;
      }
      for (const id of slots[slot]) {
        const quantity = used.get(id) ?? 0;
        if (quantity >= copies.get(id)!.length) continue;
        used.set(id, quantity + 1);
        chosen.push(id);
        visit(slot + 1);
        chosen.pop();
        used.set(id, quantity);
        if (pairs.length >= 2) return;
      }
    };
    visit(0);
    if (pairs.length >= 2) break;
  }
  return pairs;
}

export function availableScoutSynthesis(
  monsters: readonly ModernMonster[], monsterId: number, inventory: readonly number[], game: 'dqm3' | 'dqm4',
  preferred?: Pick<SynthesisPreference, 'recipeId' | 'monsterIds'>,
): PlanStep | null {
  if (inventory.length < 2) return null;
  const byId = new Map(monsters.map(monster => [monster.id, monster]));
  const result = byId.get(monsterId);
  if (!result) return null;
  const ingredients = inventory.filter(id => id !== monsterId && byId.has(id)).sort((a, b) =>
    ranks.indexOf(byId.get(a)!.rank) - ranks.indexOf(byId.get(b)!.rank) || a - b);
  const recipes = preferred ? [...result.breedingPairs].sort((a, b) =>
    Number(b.id === preferred.recipeId) - Number(a.id === preferred.recipeId)) : result.breedingPairs;
  for (const recipe of recipes) {
    const grandparents = [...recipe.parent1.grandparents, ...recipe.parent2.grandparents];
    if (grandparents.length !== 0 && grandparents.length !== 4) continue;
    const requirements = grandparents.length === 4 ? grandparents : [recipe.parent1, recipe.parent2];
    if (requirements.some(parent => parent.monsterId === monsterId)) continue;
    const step: PlanStep = {
      kind: 'synthesize', result: { monsterId, label: result.name }, recipe,
      parents: requirements.map(parent => ({ monsterId: parent.monsterId, label: '' })), notes: [],
    };
    if (preferred?.recipeId === recipe.id) {
      step.parents = preferred.monsterIds.map(id => ({ monsterId: id, label: byId.get(id)?.name ?? `Monster #${id}` }));
    }
    const pair = availableSynthesisPairs(monsters, step, ingredients, game)[0];
    if (!pair) continue;
    step.parents = pair.map(index => {
      const monster = byId.get(ingredients[index])!;
      return { monsterId: monster.id, label: monster.name };
    });
    step.notes = [
      ...synthesisRecipeNotes(recipe, byId, game),
      ...higherRankSynthesisNotes(recipe, step.parents, byId, game, new Set([monsterId])),
    ];
    return step;
  }
  return null;
}

function synthesisFamilyLabel(ingredient: BreedingIngredient, game?: 'dqm3' | 'dqm4'): string {
  const family = modernFamilies[ingredient.familyId ?? 0] || `Unknown #${ingredient.familyId}`;
  const rank = game === 'dqm4' && ingredient.rank === 'B' ? 'B or higher' : ingredient.rank;
  return `${family} family monster${rank ? ` (rank ${rank})` : ''}`;
}

function synthesisIngredientLabel(parent: BreedingParent, byId: ReadonlyMap<number, ModernMonster>, game?: 'dqm3' | 'dqm4'): string {
  if (parent.grandparents.length) return `offspring of ${parent.grandparents.map(item =>
    synthesisIngredientLabel({ ...item, grandparents: [] }, byId, game)).join(' + ')}`;
  if (parent.monsterId !== null) return byId.get(parent.monsterId)?.name ?? `Monster #${parent.monsterId}`;
  return synthesisFamilyLabel(parent, game);
}

function synthesisRecipeNotes(recipe: BreedingPair, byId: ReadonlyMap<number, ModernMonster>, game?: 'dqm3' | 'dqm4'): string[] {
  if (recipe.parent1.grandparents.length + recipe.parent2.grandparents.length === 4) {
    return ['All four monsters must be grandparents. Pair them in any order, then synthesize their offspring; the intermediate species do not matter.',
      ...recipe.minPlusTotal ? [`Final parents need a combined plus value of at least ${recipe.minPlusTotal}.`] : []];
  }
  const notes: string[] = [];
  const parents = [recipe.parent1, recipe.parent2];
  const eitherRanked = parentPairs(recipe, game).length > 1;
  if (parents.some(parent => parent.monsterId === null)) {
    notes.push(`Recipe: ${parents.map(parent =>
      synthesisIngredientLabel(eitherRanked ? { ...parent, rank: null } : parent, byId, game)).join(' + ')}`);
  }
  if (eitherRanked) {
    const rank = recipe.parent1.rank;
    notes.push(`At least one parent must be rank ${rank === 'B' ? 'B or higher' : rank}; the other can be any rank in its required family.`);
  }
  if (recipe.minPlusTotal) notes.push(`Parents need a combined plus value of at least ${recipe.minPlusTotal}.`);
  return notes;
}

function higherRankSynthesisNotes(
  recipe: BreedingPair, resolved: PlanIngredient[], byId: ReadonlyMap<number, ModernMonster>,
  game: 'dqm3' | 'dqm4' | undefined, active: ReadonlySet<number>,
): string[] {
  if (game !== 'dqm4') return [];
  const eitherRanked = parentPairs(recipe, game).length > 1;
  if (eitherRanked && resolved.some(parent => parent.monsterId !== null && byId.get(parent.monsterId)?.rank === 'B')) return [];
  const notes: string[] = [];
  for (const [index, parent] of [recipe.parent1, recipe.parent2].entries()) {
    if (parent.monsterId !== null || parent.rank !== 'B' || parent.grandparents.length) continue;
    const id = resolved[index].monsterId;
    const chosen = id === null ? undefined : byId.get(id);
    if (!chosen || ranks.indexOf(chosen.rank) <= ranks.indexOf('B')) continue;
    const alternatives = [...byId.values()].filter(monster =>
      matchesIngredient(parent, monster, game) && monster.rank === 'B' && !active.has(monster.id)).sort((a, b) => a.id - b.id);
    const replacement = alternatives.find(monster => monster.acquisition.includes('scout')) ??
      alternatives.find(monster => monster.breedingPairs.length);
    const suggestion = replacement
      ? `${replacement.acquisition.includes('scout') ? 'scout' : 'synthesize'} ${replacement.name} (rank B)`
      : `synthesize or scout a rank B ${synthesisFamilyLabel({ ...parent, rank: null }, game)}`;
    notes.push(`Can use ${chosen.name} (rank ${chosen.rank}), but you should try to ${suggestion} instead to preserve your higher-rank monster.`);
    if (eitherRanked) break;
  }
  return notes;
}

class Planner {
  private readonly byId: Map<number, ModernMonster>;
  private readonly allRecipes: { result: ModernMonster; recipe: BreedingPair }[];
  private readonly membersByKey = new Map<string, ModernMonster[]>();
  /** Estimated steps (scouts plus syntheses) to obtain each monster from nothing. */
  private readonly cost = new Map<number, number>();
  private inventory: Counts = new Map();
  private couldObtain: Set<number>;
  private attempts = 0;
  private targetId = 0;

  constructor(private readonly monsters: ModernMonster[], available: number[], private readonly options: PlannerOptions) {
    this.byId = new Map(monsters.map(monster => [monster.id, monster]));
    this.allRecipes = monsters.flatMap(result => result.breedingPairs.map(recipe => ({ result, recipe })));
    this.couldObtain = new Set([...available, ...(options.obtained ?? [])]);
    for (const id of available) add(this.inventory, id);
    this.estimateCosts();
  }

  /** Relaxes recipe costs until stable, like a shortest-path search over the recipe graph. */
  private estimateCosts(): void {
    for (const monster of this.monsters) {
      this.cost.set(monster.id, this.canScout(monster, this.couldObtain) ? 1 : Infinity);
    }
    for (let changed = true, round = 0; changed && round < 100; round++) {
      changed = false;
      for (const monster of this.monsters) {
        for (const recipe of monster.breedingPairs) {
          if (this.usesMonster(recipe, monster.id)) continue;
          const total = 1 + this.recipeCost(recipe, noPool);
          if (total < this.cost.get(monster.id)!) {
            this.cost.set(monster.id, total);
            changed = true;
          }
        }
      }
    }
  }

  private ingredientCost(ingredient: BreedingIngredient, pool: Counts, couldObtain = this.couldObtain): number {
    const cost = (id: number): number => count(pool, id) > 0 ? 0 :
      this.canMoleScout(id, couldObtain) ? 1 : this.cost.get(id) ?? Infinity;
    if (ingredient.monsterId !== null) return cost(ingredient.monsterId);
    return Math.min(...this.familyMembers(ingredient).map(monster => cost(monster.id)));
  }

  private parentCost(parent: BreedingParent, pool: Counts, couldObtain = this.couldObtain): number {
    return parent.grandparents.length
      ? 1 + parent.grandparents.reduce((total, grandparent) => total + this.ingredientCost(grandparent, pool, couldObtain), 0)
      : this.ingredientCost(parent, pool, couldObtain);
  }

  private recipeCost(recipe: BreedingPair, pool: Counts, couldObtain = this.couldObtain): number {
    return Math.min(...parentPairs(recipe, this.options.game).map(parents =>
      this.parentCost(parents[0], pool, couldObtain) + this.parentCost(parents[1], pool, couldObtain)));
  }

  plan(target: ModernMonster): TargetPlan {
    this.targetId = target.id;
    const starting = new Map(this.inventory);
    if (take(this.inventory, target.id)) {
      return { target, status: 'owned', steps: [], fromInventory: [target.name], missing: [], conflicts: [], resources: [] };
    }
    this.attempts = 0;
    const context = newContext(this.inventory, this.couldObtain);
    const obtained = this.obtain(target.id, context, true);
    if (obtained) add(context.consumed, target.id, -1);
    if (!obtained && !context.missing.size) {
      this.addMissing(context, target.name, 'No complete route was found with the recorded recipes.', this.suggestions(target));
    }
    const status = obtained && !context.missing.size && !context.conflicts.length ? 'ready' : 'blocked';
    // Only completed plans use up monsters; each completed target is reserved for the team.
    if (status === 'ready') {
      this.inventory = context.pool;
      this.couldObtain = context.couldObtain;
    }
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
    if (this.canMoleScout(id, context.couldObtain)) {
      this.scout(monster, context, 'mole-hole');
      return true;
    }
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
    const preferred = this.tryPreferredSynthesis(monster, context);
    if (preferred) return { ok: true, context: preferred };
    const recipes = monster.breedingPairs.filter(recipe => !this.usesMonster(recipe, monster.id));
    if (!recipes.length) return null;
    const ranked = recipes.map(recipe => ({ recipe, cost: this.recipeCost(recipe, context.pool, context.couldObtain) }))
      .sort((a, b) => a.cost - b.cost).map(item => item.recipe);
    let conflicted: Context | undefined;
    let fallback: Context | undefined;
    for (const recipe of ranked.slice(0, this.attempts > maxAttempts ? 1 : recipesToTry)) {
      const pairs = parentPairs(recipe, this.options.game).sort((a, b) =>
        this.parentCost(a[0], context.pool, context.couldObtain) + this.parentCost(a[1], context.pool, context.couldObtain) -
        this.parentCost(b[0], context.pool, context.couldObtain) - this.parentCost(b[1], context.pool, context.couldObtain));
      for (const parents of pairs) {
        let attempt = this.attemptRecipe(monster, recipe, parents, context);
        // A family pick can pair into a more specific recipe; retry once without the first pick.
        if (attempt.ok && attempt.conflicted && attempt.familyPicks.length) {
          const retry = this.attemptRecipe(monster, recipe, parents, context, new Set(attempt.familyPicks.slice(0, 1)));
          if (retry.ok && !retry.conflicted) attempt = retry;
        }
        if (attempt.ok) {
          add(attempt.context.produced, monster.id);
          add(attempt.context.consumed, monster.id);
          if (!attempt.conflicted) {
            attempt.context.couldObtain.add(monster.id);
            return { ok: true, context: attempt.context };
          }
          conflicted ??= attempt.context;
        }
        fallback ??= attempt.context;
      }
    }
    return conflicted ? { ok: true, context: conflicted } : { ok: false, context: fallback! };
  }

  private tryPreferredSynthesis(monster: ModernMonster, context: Context): Context | null {
    const occurrence = context.steps.filter(step => step.kind === 'synthesize' && step.result.monsterId === monster.id).length;
    const preference = this.options.preferredSynthesis?.find(preference =>
      preference.targetId === this.targetId && preference.resultId === monster.id && preference.occurrence === occurrence);
    if (!preference) return null;
    const recipe = monster.breedingPairs.find(recipe => recipe.id === preference.recipeId);
    const chosen = preference.monsterIds.map(id => this.byId.get(id));
    if (!recipe || !chosen.every((item): item is ModernMonster => item !== undefined) ||
      !matchesRecipe(recipe, chosen, this.options.game) || recipeConflict(this.allRecipes, monster, recipe, chosen, this.options.game)) return null;
    const trial = cloneContext(context);
    if (!preference.monsterIds.every(id => take(trial.pool, id))) return null;
    for (const id of preference.monsterIds) add(trial.consumed, id);
    trial.active.add(monster.id);
    this.appendSynthesis(monster, recipe, chosen.map(parent => ({ monsterId: parent.id, label: parent.name })), trial);
    trial.active.delete(monster.id);
    add(trial.produced, monster.id);
    add(trial.consumed, monster.id);
    trial.couldObtain.add(monster.id);
    return trial;
  }

  private appendSynthesis(monster: ModernMonster, recipe: BreedingPair, parents: PlanIngredient[], context: Context): void {
    context.steps.push({ kind: 'synthesize', result: { monsterId: monster.id, label: monster.name }, parents,
      recipe, notes: [...this.notes(recipe), ...this.higherRankNotes(recipe, parents, context)] });
  }

  private attemptRecipe(monster: ModernMonster, recipe: BreedingPair, parents: RecipeParents, context: Context, exclude?: ReadonlySet<number>) {
    const trial = cloneContext(context);
    const conflictsBefore = trial.conflicts.length;
    trial.active.add(monster.id);
    const { ok, familyPicks } = this.useRecipe(monster, recipe, parents, trial, exclude);
    trial.active.delete(monster.id);
    return { ok, familyPicks, conflicted: trial.conflicts.length > conflictsBefore, context: trial };
  }

  private useRecipe(
    monster: ModernMonster, recipe: BreedingPair, parents: RecipeParents, context: Context, exclude?: ReadonlySet<number>,
  ): { ok: boolean; familyPicks: number[] } {
    const grandparents = [...recipe.parent1.grandparents, ...recipe.parent2.grandparents];
    if (grandparents.length === 4) {
      const resolved = grandparents.map(ingredient => this.resolveSlot(ingredient, context));
      if (!resolved.every((ingredient): ingredient is PlanIngredient => ingredient !== null)) return { ok: false, familyPicks: [] };
      this.appendSynthesis(monster, recipe, resolved, context);
      return { ok: true, familyPicks: [] };
    }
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
    this.appendSynthesis(monster, recipe, [first, second], context);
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
    const scoutable = preferred.find(monster => this.canScout(monster, context.couldObtain));
    if (scoutable) {
      this.scout(scoutable, context, this.canMoleScout(scoutable.id, context.couldObtain) ? 'mole-hole' : undefined);
      return { monsterId: scoutable.id, label: scoutable.name };
    }
    const cheapest = [...preferred].filter(monster => Number.isFinite(this.cost.get(monster.id)))
      .sort((a, b) => this.cost.get(a.id)! - this.cost.get(b.id)!);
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

  private canMoleScout(id: number, couldObtain: ReadonlySet<number>): boolean {
    return !!this.options.allowScouting && !!this.options.moleHole && couldObtain.has(id);
  }

  private canScout(monster: ModernMonster, couldObtain: ReadonlySet<number>): boolean {
    return this.canMoleScout(monster.id, couldObtain) || this.options.allowScouting && monster.acquisition.includes('scout');
  }

  private scout(monster: ModernMonster, context: Context, source?: PlanStep['scoutSource']): void {
    add(context.scouted, monster.id);
    add(context.consumed, monster.id);
    const step: PlanStep = { kind: 'scout', result: { monsterId: monster.id, label: monster.name }, parents: [], recipe: null, notes: [] };
    if (source && !monster.acquisition.includes('scout')) step.scoutSource = source;
    context.steps.push(step);
  }

  private familyMembers(ingredient: BreedingIngredient): ModernMonster[] {
    const key = `${ingredient.familyId}:${ingredient.rank}`;
    let members = this.membersByKey.get(key);
    if (!members) {
      members = this.monsters
        .filter(monster => matchesIngredient(ingredient, monster, this.options.game))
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
    return recipeConflict(this.allRecipes, result, recipe, [a, b], this.options.game);
  }

  private notes(recipe: BreedingPair): string[] {
    return synthesisRecipeNotes(recipe, this.byId, this.options.game);
  }

  private higherRankNotes(recipe: BreedingPair, resolved: PlanIngredient[], context: Context): string[] {
    return higherRankSynthesisNotes(recipe, resolved, this.byId, this.options.game, context.active);
  }

  private ingredientLabel(parent: BreedingParent): string {
    return synthesisIngredientLabel(parent, this.byId, this.options.game);
  }

  private familyLabel(ingredient: BreedingIngredient): string {
    return synthesisFamilyLabel(ingredient, this.options.game);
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
  if (!targets.length || targets.length > maxSynthesisTargets) throw new Error('Select between one and eight target monsters.');
  const byId = new Map(monsters.map(monster => [monster.id, monster]));
  const unknown = [...available, ...targets, ...(options.obtained ?? [])].find(id => !byId.has(id));
  if (unknown !== undefined) throw new Error(`Monster #${unknown} was not found.`);
  const planner = new Planner(monsters, available, options);
  return targets.map(id => planner.plan(byId.get(id)!));
}
