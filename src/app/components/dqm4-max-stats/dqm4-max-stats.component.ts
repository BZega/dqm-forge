import { Component, ElementRef, HostListener, Input, OnChanges, viewChild } from '@angular/core';
import { DecimalPipe, PercentPipe } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ModernMonster, Talent, Trait } from '../../data/dark-prince';
import { familyStatBonuses, familyStatLabels, StatName, statLabels, statNames } from '../max-stats/max-stats';
import { SearchableSelectComponent, SearchOption } from '../searchable-select/searchable-select.component';
import { calculateDqm4StatBreakdown, calculateTalentBonuses, Dqm4StatBreakdown, Dqm4StatOptions, personalities,
  Personality, rankPlusCaps, StatCaps, StatValues, TalentSelection, TalentStatProgression } from './dqm4-max-stats';

interface ContributionRow {
  label: string;
  description: string;
  gains: StatCaps;
  bonusPercent: StatValues;
}

interface CalculationRow {
  label: string;
  description: string;
  values: StatCaps;
  delta: boolean;
}

interface CalculatorPreview {
  breakdown: Dqm4StatBreakdown;
  ancestors: ContributionRow[];
  talents: { name: string; bonuses: StatValues; hasBonuses: boolean }[];
  talentBonuses: StatValues;
  rows: CalculationRow[];
}

@Component({
  selector: 'app-dqm4-max-stats',
  imports: [DecimalPipe, PercentPipe, FormsModule, SearchableSelectComponent],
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
  readonly familyOptions = this.families.map((name, value) => ({
    value, label: familyStatLabels[value] ? `${name} (${familyStatLabels[value]})` : name,
  }));
  readonly personalities = Object.keys(personalities) as Personality[];
  readonly statLabels = statLabels;
  readonly personalityOptions = this.personalities.map(personality => {
    const changes = statNames.flatMap((stat, index) => {
      const value = personalities[personality][index];
      return value === 0 ? [] : [`${(value > 0 ? '+' : '-').repeat(Math.abs(value))}${statLabels[stat]}`];
    });
    return { value: personality, label: `${personality} (${changes.join(', ') || 'No change'})` };
  });
  readonly familyBoostMap = familyStatBonuses.map((stats, family) => ({
    family, name: this.families[family], stats: stats.map(stat => this.statLabels[stat]),
  }));
  monsterOptions: SearchOption<number | null>[] = [];
  talentOptions: SearchOption<number | null>[] = [];
  talentOptionsError = '';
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
  preview: CalculatorPreview | undefined;
  previewError = '';
  error = '';
  private readonly breakdownDialog = viewChild<ElementRef<HTMLDialogElement>>('breakdownDialog');

  @HostListener('window:hashchange')
  closeBreakdown(): void {
    const dialog = this.breakdownDialog()?.nativeElement;
    if (dialog?.open) dialog.close();
  }

  ngOnChanges(): void {
    if (!this.monsters.some(monster => monster.id === this.monsterId)) this.selectMonster(this.monsters[0]?.id ?? null);
    this.monsterOptions = [
      { value: null, label: '' },
      ...[...this.monsters].sort((a, b) => a.name.localeCompare(b.name)).map(monster => ({ value: monster.id, label: monster.name })),
    ];
    this.talentOptions = [{ value: null, label: 'None' }];
    this.talentOptionsError = '';
    try {
      const options = [...this.talents].sort((a, b) => a.name.localeCompare(b.name)).map(talent => {
        const points = this.talentMaxPoints(talent.id);
        if (points === undefined) throw new Error(`No point data for talent #${talent.id}.`);
        const bonuses = calculateTalentBonuses([{ talentId: talent.id, points }], this.talentProgressions, this.traits);
        const changes = statNames.filter(stat => bonuses[stat] !== 0)
          .map(stat => `${bonuses[stat] > 0 ? '+' : ''}${bonuses[stat]} ${statLabels[stat]}`);
        return { value: talent.id, label: `${talent.name} (${changes.join(', ') || 'No stat boosts'})` };
      });
      this.talentOptions.push(...options);
    } catch (error) {
      this.talentOptionsError = error instanceof Error ? error.message : 'Unable to load talent stat bonuses.';
    }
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
    this.updatePreview();
  }

  talentMaxPoints(id: number | null): number | undefined {
    return this.talentProgressions.find(item => item.talentId === id)?.maxPoints;
  }

  selectTalent(index: number, id: number | null): void {
    const slot = this.talentSlots[index];
    slot.talentId = id;
    if (id === null) {
      slot.points = 0;
      this.clearResult();
      return;
    }
    const max = this.talentMaxPoints(id);
    if (max === undefined) {
      slot.points = 0;
      this.clearResult();
      this.error = `No point data for talent #${id}.`;
      return;
    }
    slot.points = max;
    this.clearResult();
  }

  calculate(): void {
    this.result = undefined;
    this.talentBonuses = undefined;
    this.updatePreview();
    if (this.preview) {
      this.result = this.preview.breakdown.values;
      this.talentBonuses = this.preview.talentBonuses;
      this.error = '';
    } else {
      this.error = this.previewError || 'Select a monster.';
    }
  }

  private updatePreview(): void {
    this.preview = undefined;
    this.previewError = '';
    const monster = this.monster;
    if (!monster) return;
    try {
      const talents = this.talentSlots.map(slot => {
        const bonuses = calculateTalentBonuses([slot], this.talentProgressions, this.traits);
        const talent = this.talents.find(item => item.id === slot.talentId);
        if (slot.talentId !== null && !talent) throw new Error(`Missing talent #${slot.talentId}.`);
        return { name: talent?.name ?? 'None', bonuses, hasBonuses: statNames.some(stat => bonuses[stat] !== 0) };
      });
      const talentBonuses: StatValues = { hp: 0, mp: 0, attack: 0, defense: 0, agility: 0, wisdom: 0 };
      for (const talent of talents) for (const stat of statNames) talentBonuses[stat] += talent.bonuses[stat];
      const extraBonuses = { ...this.options.extraBonuses };
      for (const stat of statNames) extraBonuses[stat] += talentBonuses[stat];
      const breakdown = calculateDqm4StatBreakdown(monster, { ...this.options, extraBonuses });
      const ancestors: ContributionRow[] = [
        ...breakdown.parents.map((row, index) => ({
          label: `Parent ${index + 1}: ${this.families[row.family]}`,
          description: row.family === 0 ? 'No family bonus' : `${row.coefficientPercent}% coefficient per matching stat`,
          gains: row.gains, bonusPercent: row.bonusPercent,
        })),
        ...breakdown.grandparents.map((row, index) => ({
          label: `Grandparent ${index + 1}: ${this.families[row.family]}`,
          description: row.family === 0 ? 'No family bonus' : `${row.coefficientPercent}% coefficient per matching stat`,
          gains: row.gains, bonusPercent: row.bonusPercent,
        })),
      ];
      this.preview = {
        breakdown, ancestors, talents, talentBonuses,
        rows: [
          { label: 'Base species cap', description: 'Before any modifiers', values: breakdown.base, delta: false },
          { label: 'Ancestry', description: 'Parents, grandparents, and diversity bonus', values: breakdown.ancestryGains, delta: true },
          { label: 'Size', description: this.options.size === 'large' ? 'HP/MP 150%; other stats 110%' : 'Small: all stats 100%', values: breakdown.sizeAdjustment, delta: true },
          { label: 'Action trait', description: `${breakdown.action.name}: retain ${breakdown.action.multiplier * 100}% of scaled caps`, values: breakdown.actionAdjustment, delta: true },
          { label: 'Rounding', description: 'Round down after all multipliers', values: breakdown.roundingAdjustment, delta: true },
          { label: 'Personality', description: this.options.personality, values: breakdown.personality, delta: true },
          { label: 'Talents', description: 'Total unlocked flat stat-cap boosts', values: talentBonuses, delta: true },
          { label: 'Equipment and other', description: 'Your additional flat modifiers', values: this.options.extraBonuses, delta: true },
        ],
      };
    } catch (error) {
      this.previewError = error instanceof Error ? error.message : 'Unable to preview stats.';
    }
  }
}
