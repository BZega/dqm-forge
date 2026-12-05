import { Component, Input, OnChanges } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ModernMonster, Talent, Trait } from '../../data/dark-prince';
import { StatName, statNames } from '../max-stats/max-stats';
import { SearchableSelectComponent, SearchOption } from '../searchable-select/searchable-select.component';
import { calculateDqm4MaxStats, calculateTalentBonuses, Dqm4StatOptions, getActionTrait, personalities,
  Personality, rankPlusCaps, StatValues, TalentSelection, TalentStatProgression } from './dqm4-max-stats';

@Component({
  selector: 'app-dqm4-max-stats',
  imports: [FormsModule, SearchableSelectComponent],
  templateUrl: './dqm4-max-stats.component.html',
  styleUrls: ['../max-stats/max-stats.component.scss', './dqm4-max-stats.component.scss'],
})
export class Dqm4MaxStatsComponent implements OnChanges {
  @Input({ required: true }) monsters: ModernMonster[] = [];
  @Input({ required: true }) talents: Talent[] = [];
  @Input({ required: true }) traits: Trait[] = [];
  @Input({ required: true }) talentProgressions: TalentStatProgression[] = [];
  readonly statNames = statNames;
  readonly families = ['Unknown / none', 'Slime', 'Dragon', 'Nature', 'Beast', 'Material', 'Demon', 'Undead', '???'];
  readonly personalities = Object.keys(personalities) as Personality[];
  readonly personalityOptions = this.personalities.map(personality => ({ value: personality, label: personality }));
  readonly statLabels: Record<StatName, string> = { hp: 'HP', mp: 'MP', attack: 'ATK', defense: 'DEF', agility: 'AGI', wisdom: 'WIS' };
  monsterOptions: SearchOption<number | null>[] = [];
  talentOptions: SearchOption<number | null>[] = [];
  talentSlots: [TalentSelection, TalentSelection, TalentSelection] = [
    { talentId: null, points: 0 }, { talentId: null, points: 0 }, { talentId: null, points: 0 },
  ];
  monsterId: number | null = null;
  options: Dqm4StatOptions = {
    size: 'small',
    plus: 0,
    parents: [0, 0],
    grandparents: [0, 0, 0, 0],
    personality: 'Professional',
    extraBonuses: { hp: 0, mp: 0, attack: 0, defense: 0, agility: 0, wisdom: 0 },
  };
  result: Record<StatName, number | null> | undefined;
  talentBonuses: StatValues | undefined;
  error = '';

  ngOnChanges(): void {
    if (!this.monsters.some(monster => monster.id === this.monsterId)) this.selectMonster(this.monsters[0]?.id ?? null);
    this.monsterOptions = [
      { value: null, label: '' },
      ...[...this.monsters].sort((a, b) => a.name.localeCompare(b.name)).map(monster => ({ value: monster.id, label: monster.name })),
    ];
    this.talentOptions = [
      { value: null, label: 'None' },
      ...[...this.talents].sort((a, b) => a.name.localeCompare(b.name)).map(talent => ({ value: talent.id, label: talent.name })),
    ];
    this.clearResult();
  }

  get monster(): ModernMonster | undefined {
    return this.monsters.find(item => item.id === this.monsterId);
  }

  get plusCap(): number | undefined {
    return this.monster ? rankPlusCaps[this.monster.rank] : undefined;
  }

  get personalityChanges(): { stat: StatName; value: number }[] {
    return statNames.map((stat, index) => ({ stat, value: personalities[this.options.personality][index] * 100 }));
  }

  selectMonster(id: number | null): void {
    this.monsterId = id;
    const cap = this.plusCap;
    if (cap !== undefined) this.options.plus = cap;
    else if (id === null) this.options.plus = 0;
    this.clearResult();
  }

  setPlus(input: HTMLInputElement): void {
    const cap = this.plusCap;
    const value = input.valueAsNumber;
    if (cap !== undefined && value > cap) {
      this.options.plus = cap;
      input.value = String(cap);
    } else {
      this.options.plus = value;
    }
    this.clearResult();
  }

  clearResult(): void {
    this.result = undefined;
    this.talentBonuses = undefined;
    this.error = '';
  }

  talentMaxPoints(id: number | null): number | undefined {
    return this.talentProgressions.find(item => item.talentId === id)?.maxPoints;
  }

  selectTalent(index: number, id: number | null): void {
    this.clearResult();
    const slot = this.talentSlots[index];
    slot.talentId = id;
    if (id === null) {
      slot.points = 0;
      return;
    }
    const max = this.talentMaxPoints(id);
    if (max === undefined) {
      slot.points = 0;
      this.error = `No point data for talent #${id}.`;
      return;
    }
    slot.points = max;
  }

  calculate(): void {
    const monster = this.monster;
    if (!monster) {
      this.result = undefined;
      this.talentBonuses = undefined;
      this.error = 'Select a monster.';
      return;
    }
    try {
      const talentBonuses = calculateTalentBonuses(this.talentSlots, this.talentProgressions, this.traits);
      const extraBonuses = { ...this.options.extraBonuses };
      for (const stat of statNames) extraBonuses[stat] += talentBonuses[stat];
      this.result = calculateDqm4MaxStats(monster, { ...this.options, extraBonuses });
      this.talentBonuses = talentBonuses;
      this.error = '';
    } catch (error) {
      this.result = undefined;
      this.talentBonuses = undefined;
      this.error = error instanceof Error ? error.message : 'Unable to calculate stats.';
    }
  }

  get actionTrait(): string {
    return this.monster ? getActionTrait(this.monster, this.options.size).name : 'None';
  }
}
