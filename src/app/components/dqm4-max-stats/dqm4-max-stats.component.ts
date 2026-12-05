import { Component, Input, OnChanges } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ModernMonster, Talent, Trait } from '../../data/dark-prince';
import { StatName, statNames } from '../max-stats/max-stats';
import { calculateDqm4MaxStats, calculateTalentBonuses, Dqm4StatOptions, getActionTrait, personalities,
  Personality, rankPlusCaps, StatValues, TalentSelection, TalentStatProgression } from './dqm4-max-stats';

@Component({
  selector: 'app-dqm4-max-stats',
  imports: [FormsModule],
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
  sortedTalents: Talent[] = [];
  talentSlots: [TalentSelection, TalentSelection, TalentSelection] = [
    { talentId: null, points: 0 }, { talentId: null, points: 0 }, { talentId: null, points: 0 },
  ];
  monsterId: number | undefined;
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
    if (!this.monsters.some(monster => monster.id === this.monsterId)) this.monsterId = this.monsters[0]?.id;
    this.sortedTalents = [...this.talents].sort((a, b) => a.name.localeCompare(b.name));
    this.clearResult();
  }

  get monster(): ModernMonster | undefined {
    return this.monsters.find(item => item.id === this.monsterId);
  }

  get plusCap(): number | undefined {
    return this.monster ? rankPlusCaps[this.monster.rank] : undefined;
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
