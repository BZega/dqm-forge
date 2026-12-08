import { ComponentFixture, TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import records from '../../data/dqm4-monsters.json';
import progressions from '../../data/dqm4-talent-stat-bonuses.json';
import traits from '../../data/dqm4-traits.json';
import talents from '../../data/dqm4-talents.json';
import { ModernMonster } from '../../data/dark-prince';
import { calculateDqm4MaxStats, calculateDqm4StatBreakdown, calculateTalentBonuses, Dqm4StatOptions, getActionTrait } from './dqm4-max-stats';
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
    fixture.componentRef.setInput('talents', talents);
    fixture.componentRef.setInput('traits', traits);
    fixture.componentRef.setInput('talentProgressions', progressions);
    fixture.detectChanges();
    plus = fixture.nativeElement.querySelector('#dqm4-plus');
    const dialog = fixture.nativeElement.querySelector('#dqm4-stat-breakdown') as HTMLDialogElement;
    dialog.showModal = vi.fn(() => { dialog.open = true; });
    dialog.close = vi.fn(() => { dialog.open = false; });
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

  it('shows family boosts and signed personality effects before selection and keeps their original values', async () => {
    await fixture.whenStable();
    fixture.detectChanges();
    const root: HTMLElement = fixture.nativeElement;
    for (const id of ['dqm4-parent-0', 'dqm4-grandparent-0']) {
      const select = root.querySelector<HTMLSelectElement>(`#${id}`)!;
      expect(select.options[0].textContent).toBe('Unknown / none');
      expect(select.options[1].textContent).toBe('Slime (HP, AGI, WIS)');
      expect(select.options[8].textContent).toBe('??? (HP, ATK, WIS)');
      select.value = select.options[8].value;
      select.dispatchEvent(new Event('change'));
    }
    const input = root.querySelector<HTMLInputElement>('#dqm4-personality')!;
    expect(input.value).toBe('Professional (No change)');
    input.dispatchEvent(new Event('focus'));
    fixture.detectChanges();
    const labels = Array.from(root.querySelectorAll('[role="option"]')).map(option => option.textContent);
    expect(labels).toContain('Drudge (++HP, -MP, -AGI)');
    expect(labels).toContain('Daredevil (+ATK, -DEF, +AGI, -WIS)');
    input.value = 'Drudge';
    input.dispatchEvent(new Event('input'));
    fixture.detectChanges();
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    fixture.detectChanges();
    expect(input.value).toBe('Drudge (++HP, -MP, -AGI)');
    const component = fixture.componentInstance;
    expect(component.options.personality).toBe('Drudge');
    expect(component.options.parents).toEqual([8, 0]);
    expect(component.options.grandparents).toEqual([8, 0, 0, 0]);
    expect(component.personalityChanges.map(change => change.value)).toEqual([200, -100, 0, 0, -100, 0]);
    component.calculate();
    expect(component.result).toEqual(calculateDqm4MaxStats(find('Slime'), component.options));
  });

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

  it('updates per-ancestor gains, diversity status, and final caps without clicking Calculate', () => {
    fixture.nativeElement.querySelector('[aria-controls="dqm4-stat-breakdown"]').click();
    fixture.detectChanges();
    const family = (id: string, value: number) => {
      const select = fixture.nativeElement.querySelector(`#${id}`) as HTMLSelectElement;
      select.value = select.options[value].value;
      select.dispatchEvent(new Event('change'));
      fixture.detectChanges();
    };
    family('dqm4-parent-0', 1);
    family('dqm4-parent-1', 4);
    for (const [index, value] of [1, 3, 4, 7].entries()) family(`dqm4-grandparent-${index}`, value);
    expect(fixture.componentInstance.result).toBeUndefined();
    expect(fixture.componentInstance.preview!.breakdown.parents[0].gains.hp).toBe(1.704);
    expect(fixture.nativeElement.querySelector('.contribution-table tbody tr td').textContent).toContain('+1.704');
    expect(fixture.nativeElement.querySelector('.diversity-summary').textContent).toContain('Active');
    expect(fixture.componentInstance.preview!.breakdown.values.agility).toBe(653);
    expect(fixture.nativeElement.querySelectorAll('.stat-grid dd')[4].textContent).toBe('653');
    family('dqm4-grandparent-3', 0);
    expect(fixture.nativeElement.querySelector('.diversity-summary').textContent).toContain('Inactive');
    expect(fixture.componentInstance.preview!.breakdown.diversity.gains.agility).toBe(0);
    expect(fixture.nativeElement.querySelectorAll('.stat-grid dd')[4].textContent).toBe('652');
  });

  it('shows each talent and its total at the selected points without double-counting or keeping invalid previews', () => {
    fixture.nativeElement.querySelector('[aria-controls="dqm4-stat-breakdown"]').click();
    fixture.detectChanges();
    fixture.componentInstance.selectTalent(0, 115);
    fixture.componentInstance.selectTalent(1, 64);
    fixture.detectChanges();
    expect(fixture.componentInstance.preview!.talents.map(talent => talent.bonuses.hp)).toEqual([200, 12, 0]);
    expect(fixture.componentInstance.preview!.talentBonuses.hp).toBe(212);
    const points = fixture.nativeElement.querySelector('#dqm4-talent-points-1') as HTMLInputElement;
    points.value = '10';
    points.dispatchEvent(new Event('input'));
    fixture.detectChanges();
    expect(fixture.componentInstance.preview!.talents[1].bonuses.hp).toBe(4);
    expect(fixture.componentInstance.preview!.talentBonuses.hp).toBe(204);
    expect(fixture.nativeElement.querySelector('[aria-label="Talent 2 stat boosts"] dd').textContent).toBe('+4');
    expect(fixture.nativeElement.querySelector('[aria-label="Total talent stat boosts"] dd').textContent).toBe('+204');
    expect(fixture.nativeElement.querySelector('.stat-grid dd').textContent).toBe('1624');
    points.value = '0';
    points.dispatchEvent(new Event('input'));
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelectorAll('.talent-contribution')[1].textContent).toContain('No unlocked flat stat-cap boosts');
    points.value = '86';
    points.dispatchEvent(new Event('input'));
    fixture.detectChanges();
    expect(fixture.componentInstance.preview).toBeUndefined();
    expect(fixture.nativeElement.querySelector('.alert').textContent).toContain('0 to 85');
    expect(fixture.nativeElement.querySelector('.stat-grid')).toBeNull();
  });

  it('previews cumulative max-point talent bonuses in options and preserves point-dependent calculation', async () => {
    await fixture.whenStable();
    fixture.detectChanges();
    const root: HTMLElement = fixture.nativeElement;
    const input = root.querySelector<HTMLInputElement>('#dqm4-talent-0')!;
    input.dispatchEvent(new Event('focus'));
    fixture.detectChanges();
    const labels = Array.from(root.querySelectorAll('[role="option"]')).map(option => option.textContent);
    expect(labels).toContain('Agility Booster I (+12 HP, +32 AGI)');
    expect(labels).toContain('Wisdom Booster IV (+400 WIS)');
    expect(labels).toContain('None');
    expect(labels.some(label => label?.includes('(No stat boosts)'))).toBe(true);
    input.value = 'Agility Booster I';
    input.dispatchEvent(new Event('input'));
    fixture.detectChanges();
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    fixture.detectChanges();
    expect(input.value).toBe('Agility Booster I (+12 HP, +32 AGI)');
    const component = fixture.componentInstance;
    expect(component.talentSlots[0]).toEqual({ talentId: 64, points: 85 });
    expect(component.preview!.talentBonuses).toMatchObject({ hp: 12, agility: 32 });
    const points = root.querySelector<HTMLInputElement>('#dqm4-talent-points-0')!;
    points.value = '10';
    points.dispatchEvent(new Event('input'));
    fixture.detectChanges();
    expect(component.preview!.talentBonuses).toMatchObject({ hp: 4, agility: 4 });
    expect(input.value).toBe('Agility Booster I (+12 HP, +32 AGI)');
  });

  it('reports unresolved talent bonus data rather than advertising zero boosts', () => {
    fixture.componentRef.setInput('traits', []);
    fixture.detectChanges();
    expect(fixture.componentInstance.talentOptionsError).toContain('Missing trait');
    expect(fixture.nativeElement.querySelector('[role="alert"]').textContent).toContain('Missing trait');
    expect(fixture.componentInstance.talentOptions).toEqual([{ value: null, label: 'None' }]);
  });

  it('opens a read-only modal with a family map and percentage multipliers, and closes on navigation', () => {
    const button = fixture.nativeElement.querySelector('[aria-controls="dqm4-stat-breakdown"]') as HTMLButtonElement;
    const panel = fixture.nativeElement.querySelector('#dqm4-stat-breakdown') as HTMLDialogElement;
    expect(button.getAttribute('aria-haspopup')).toBe('dialog');
    expect(panel.open).toBe(false);
    button.click();
    fixture.detectChanges();
    expect(panel.showModal).toHaveBeenCalledOnce();
    expect(panel.open).toBe(true);
    expect(panel.querySelectorAll('input, select, textarea')).toHaveLength(0);
    const slime = Array.from(panel.querySelectorAll('.family-map-row'))
      .find(row => row.querySelector('.family-pill')!.textContent === 'Slime')!;
    expect(Array.from(slime.querySelectorAll('.pill'), pill => pill.textContent)).toEqual(['HP', 'AGI', 'WIS']);
    const size = fixture.nativeElement.querySelector('#dqm4-size') as HTMLSelectElement;
    size.value = 'large';
    size.dispatchEvent(new Event('change'));
    fixture.detectChanges();
    expect(panel.querySelector('.formula-flow')!.textContent).toContain('150%');
    expect(panel.querySelector('.formula-flow')!.textContent).toContain('110%');
    expect(panel.querySelector('.formula-flow')!.textContent).toContain('80%');
    expect(panel.querySelector('.formula-flow')!.textContent).not.toContain('0.8');
    panel.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
    fixture.detectChanges();
    expect(panel.open).toBe(false);
    button.click();
    (panel.querySelector('.modal-close') as HTMLButtonElement).click();
    fixture.detectChanges();
    expect(panel.open).toBe(false);
    button.click();
    window.dispatchEvent(new HashChangeEvent('hashchange'));
    fixture.detectChanges();
    expect(panel.open).toBe(false);
  });

  it('displays a 17% ancestry boost as a percentage rather than a fractional multiplier', () => {
    const rankS = monsters.find(monster => monster.rank === 'S');
    if (!rankS) throw new Error('Missing rank S test monster.');
    fixture.componentRef.setInput('monsters', [rankS]);
    fixture.detectChanges();
    fixture.componentInstance.options.parents = [1, 4];
    fixture.componentInstance.options.grandparents = [1, 3, 4, 7];
    fixture.componentInstance.clearResult();
    fixture.detectChanges();
    fixture.nativeElement.querySelector('[aria-controls="dqm4-stat-breakdown"]').click();
    fixture.detectChanges();
    const agility = fixture.nativeElement.querySelectorAll('.contribution-table .total-row td')[4] as HTMLTableCellElement;
    expect(agility.firstChild!.textContent!.trim()).toBe('+17%');
    expect(fixture.componentInstance.preview!.breakdown.ancestryPercent.agility).toBe(17);
  });
});

describe('DQM4 max stats', () => {
  it('separates each family contribution and only activates diversity for four different known families', () => {
    const options = defaults();
    options.plus = 3;
    options.parents = [1, 4];
    options.grandparents = [1, 3, 4, 7];
    const breakdown = calculateDqm4StatBreakdown(find('Slime'), options);
    expect(breakdown.parents.map(parent => parent.gains.agility)).toEqual([0.78, 0.78]);
    expect(breakdown.grandparents.map(grandparent => grandparent.gains.agility)).toEqual([0.39, 0.39, 0.39, 0.39]);
    expect(breakdown.diversity).toMatchObject({ active: true, distinctFamilies: 4, bonusPercent: 0.12 });
    expect(breakdown.diversity.gains.agility).toBe(0.78);
    expect(breakdown.ancestryPercent.agility).toBe(0.6);
    expect(breakdown.ancestryGains.agility).toBe(3.9);
    for (const grandparents of [[1, 3, 4, 1], [1, 3, 4, 0]] as const) {
      options.grandparents = [...grandparents];
      const inactive = calculateDqm4StatBreakdown(find('Slime'), options);
      expect(inactive.diversity.active).toBe(false);
      expect(inactive.diversity.gains.agility).toBe(0);
    }
    options.grandparents = [1, 3, 4, 7];
    options.plus = 0;
    const zeroPlus = calculateDqm4StatBreakdown(find('Slime'), options);
    expect(zeroPlus.diversity.active).toBe(true);
    expect(zeroPlus.ancestryGains.agility).toBe(0);
  });

  it('reconciles ancestry, size, action, rounding, and flat bonuses to the exact final cap', () => {
    const options = defaults();
    options.plus = 3;
    options.parents = [1, 4];
    options.grandparents = [1, 3, 4, 7];
    options.size = 'large';
    options.personality = 'Drudge';
    options.extraBonuses.hp = 37;
    const breakdown = calculateDqm4StatBreakdown(find('Slime'), options);
    expect(breakdown.ancestryGains.hp).toBe(5.112);
    expect(breakdown.sizeAdjustment.hp).toBeCloseTo(712.556, 6);
    expect(breakdown.actionAdjustment.hp).toBeCloseTo(-427.5336, 6);
    expect(breakdown.roundingAdjustment.hp).toBeCloseTo(-0.1344, 6);
    expect(breakdown.rounded.hp).toBe(1710);
    expect(breakdown.values.hp).toBe(1947);
    const sum = breakdown.base.hp! + breakdown.ancestryGains.hp! + breakdown.sizeAdjustment.hp! +
      breakdown.actionAdjustment.hp! + breakdown.roundingAdjustment.hp! + breakdown.personality.hp + options.extraBonuses.hp;
    expect(sum).toBeCloseTo(breakdown.values.hp!, 8);
    options.extraBonuses.hp = 0;
    const withoutFlatBonus = calculateDqm4StatBreakdown(find('Slime'), options);
    expect(breakdown.values.hp! - withoutFlatBonus.values.hp!).toBe(37);
  });

  it('does not invent family gains or final totals for unavailable base stats', () => {
    const options = defaults();
    options.extraBonuses.hp = 200;
    const breakdown = calculateDqm4StatBreakdown(find('King Guzzle Slime'), options);
    expect(breakdown.base.hp).toBeNull();
    expect(breakdown.parents[0].gains.hp).toBeNull();
    expect(breakdown.ancestryGains.hp).toBeNull();
    expect(breakdown.rounded.hp).toBeNull();
    expect(breakdown.values.hp).toBeNull();
  });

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
