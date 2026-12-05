import { Component, EventEmitter, Input, Output } from '@angular/core';
import { BreedingIngredient, BreedingPair, ModernMonster } from '../../data/dark-prince';

@Component({
  selector: 'app-synthesis-recipe',
  templateUrl: './synthesis-recipe.component.html',
  styleUrl: './synthesis-recipe.component.scss',
})
export class SynthesisRecipeComponent {
  @Input({ required: true }) recipe!: BreedingPair;
  @Input({ required: true }) monsters!: ReadonlyMap<number, ModernMonster>;
  @Input() game: 'dqm3' | 'dqm4' = 'dqm3';
  @Output() readonly lookup = new EventEmitter<number>();

  private readonly families = ['', 'Slime', 'Dragon', 'Nature', 'Beast', 'Material', 'Demon', 'Undead', '???'];

  ingredientName(ingredient: BreedingIngredient): string {
    if (ingredient.monsterId !== null) {
      return this.monsters.get(ingredient.monsterId)?.name ?? `Unknown monster #${ingredient.monsterId}`;
    }
    return `${this.families[ingredient.familyId ?? 0] || `Unknown #${ingredient.familyId}`} family`;
  }

  get rankNote(): string {
    const parents = [this.recipe.parent1, this.recipe.parent2];
    const ranked = parents.filter(parent => parent.familyId !== null && parent.rank !== null);
    if (!ranked.length) return '';
    if (this.game === 'dqm4') {
      return `Recorded family ranks: ${ranked.map(parent => `${this.ingredientName(parent)} ${parent.rank}`).join(', ')}. Check the in-game requirements.`;
    }
    if (this.recipe.areBothRankSpecific) {
      return `Both parents must match their recorded family ranks: ${ranked.map(parent => `${this.ingredientName(parent)} ${parent.rank}`).join(', ')}.`;
    }
    const ranks = [...new Set(ranked.map(parent => parent.rank))];
    return `At least one parent must have the recorded rank ${ranks.join(' or ')}.`;
  }
}
