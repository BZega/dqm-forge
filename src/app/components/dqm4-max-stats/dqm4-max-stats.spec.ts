import { ComponentFixture, TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it } from 'vitest';
import records from '../../data/dqm4-monsters.json';
import progressions from '../../data/dqm4-talent-stat-bonuses.json';
import traits from '../../data/dqm4-traits.json';
import { ModernMonster } from '../../data/dark-prince';
import { calculateDqm4MaxStats, calculateTalentBonuses, Dqm4StatOptions, getActionTrait } from './dqm4-max-stats';
import { Dqm4MaxStatsComponent } from './dqm4-max-stats.component';

const monsters = records as ModernMonster[];
const find = (name: string) => {
  const monster = monsters.find(item => item.name === name);
  if (!monster) throw new Error(`Missing test monster: ${name}`);
  return monster;
};
const defaults = (): Dqm4StatOptions => ({
  size: 'small', plus: 0, parents: [0, 0], grandparents: [0, 0, 0, 0],
  personality: 'Professional', extraBonuses: { hp: 0, mp: 0, attack: 0, defense: 0, agility: 0, wisdom: 0 },
});

describe('DQM4 plus-value input', () => {
  let fixture: ComponentFixture<Dqm4MaxStatsComponent>;
  let plus: HTMLInputElement;

  beforeEach(async () => {
    await TestBed.configureTestingModule({ imports: [Dqm4MaxStatsComponent] }).compileComponents();
    fixture = TestBed.createComponent(Dqm4MaxStatsComponent);
    fixture.componentRef.setInput('monsters', [find('Slime'), find('Hunter Mech')]);
    fixture.detectChanges();
    plus = fixture.nativeElement.querySelector('#dqm4-plus');
  });

  const enterPlus = (value: string) => {
    plus.value = value;
    plus.dispatchEvent(new Event('input'));
    fixture.detectChanges();
  };

  const selectMonster = (name: string) => {
    const input = fixture.nativeElement.querySelector('#dqm4-stat-monster') as HTMLInputElement;
    input.value = name;
    input.dispatchEvent(new Event('input'));
    fixture.detectChanges();
  };

  it('defaults to the selected rank maximum and resets it when choosing another monster', () => {
    expect(plus.value).toBe('3');
    expect(plus.max).toBe('3');
    enterPlus('1');
    expect(fixture.componentInstance.options.plus).toBe(1);
    selectMonster('Hunter Mech');
    expect(plus.value).toBe('5');
    expect(plus.max).toBe('5');
    selectMonster('Slime');
    expect(plus.value).toBe('3');
    selectMonster('unfinished search');
    expect(plus.disabled).toBe(true);
    selectMonster('Slime');
    expect(plus.disabled).toBe(false);
    expect(plus.value).toBe('3');
  });

  it('clamps both the displayed value and calculation input while allowing lower values', () => {
    enterPlus('999');
    expect(plus.value).toBe('3');
    expect(fixture.componentInstance.options.plus).toBe(3);
    enterPlus('2');
    expect(plus.value).toBe('2');
    expect(fixture.componentInstance.options.plus).toBe(2);
    enterPlus('0');
    expect(fixture.componentInstance.options.plus).toBe(0);
    selectMonster('Hunter Mech');
    enterPlus('6');
    expect(plus.value).toBe('5');
    expect(fixture.componentInstance.options.plus).toBe(5);
    enterPlus('');
    fixture.componentInstance.calculate();
    expect(fixture.componentInstance.error).toContain('integer from 0 to 5');
    expect(fixture.componentInstance.result).toBeUndefined();
  });
});

describe('DQM4 max stats', () => {
  it('reproduces the published Hunter Mech example including action and personality', () => {
    const options = defaults();
    options.plus = 5;
    options.parents = [2, 1];
    options.grandparents = [2, 5, 1, 3];
    options.personality = 'Daredevil';
    expect(calculateDqm4MaxStats(find('Hunter Mech'), options).attack).toBe(715);
  });

  it('applies each known ancestor and the four-distinct-family bonus', () => {
    const options = defaults();
    options.plus = 3;
    options.parents = [1, 4];
    options.grandparents = [1, 3, 4, 7];
    expect(calculateDqm4MaxStats(find('Slime'), options).agility).toBe(653);
    options.grandparents = [1, 3, 4, 0];
    expect(calculateDqm4MaxStats(find('Slime'), options).agility).toBe(652);
    options.grandparents = [1, 3, 4, 1];
    expect(calculateDqm4MaxStats(find('Slime'), options).agility).toBe(653);
  });

  it('uses size-specific tactical traits and adds flat modifiers after rounding', () => {
    const slime = find('Slime');
    const options = defaults();
    options.size = 'large';
    options.personality = 'Drudge';
    options.extraBonuses.attack = 40;
    expect(getActionTrait(slime, 'small').name).toBe('None');
    expect(getActionTrait(slime, 'large').name).toBe('Tactical Genius');
    expect(calculateDqm4MaxStats(slime, options)).toEqual({
      hp: 1904, mp: 392, attack: 444, defense: 334, agility: 472, wisdom: 272,
    });
  });

  it('uses the recorded multiplier for each tactical action trait', () => {
    const slime = find('Slime');
    const cases = [[1, 1278], [2, 1136], [3, 1136], [4, 994]] as const;
    for (const [id, hp] of cases) {
      const monster = { ...slime, traits: { small: [{ id, level: 1 }], large: [] } };
      expect(calculateDqm4MaxStats(monster, defaults()).hp).toBe(hp);
    }
  });

  it('preserves unavailable base stats and rejects invalid plus values and bonuses', () => {
    const options = defaults();
    expect(calculateDqm4MaxStats(find('King Guzzle Slime'), options).hp).toBeNull();
    options.plus = 6;
    expect(() => calculateDqm4MaxStats(find('Hunter Mech'), options)).toThrow('0 to 5');
    options.plus = 0;
    options.extraBonuses.hp = NaN;
    expect(() => calculateDqm4MaxStats(find('Slime'), options)).toThrow('whole numbers');
  });

  it('adds every unlocked stat increase from three selected talents', () => {
    const selected = [
      { talentId: 115, points: 200 }, { talentId: 64, points: 85 }, { talentId: 119, points: 200 },
    ];
    expect(calculateTalentBonuses(selected, progressions, traits)).toEqual({
      hp: 212, mp: 0, attack: 200, defense: 0, agility: 32, wisdom: 0,
    });
    selected[1].points = 10;
    expect(calculateTalentBonuses(selected, progressions, traits).hp).toBe(204);
    expect(calculateTalentBonuses(selected, progressions, traits).agility).toBe(4);
    selected[1].points = 9;
    expect(calculateTalentBonuses(selected, progressions, traits).hp).toBe(200);
  });

  it('rejects invalid talent points and unresolved talent or trait data', () => {
    expect(() => calculateTalentBonuses([{ talentId: 64, points: 86 }], progressions, traits)).toThrow('0 to 85');
    expect(() => calculateTalentBonuses([{ talentId: 9999, points: 0 }], progressions, traits)).toThrow('No point data');
    expect(() => calculateTalentBonuses([{ talentId: 64, points: 5 }], progressions, [])).toThrow('Missing trait');
    expect(calculateTalentBonuses([{ talentId: null, points: 0 }], progressions, traits).hp).toBe(0);
  });
});
