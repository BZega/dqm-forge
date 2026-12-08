import { TestBed } from '@angular/core/testing';
import { describe, expect, it } from 'vitest';
import { calculateMaxStats, monsters, statNames } from './max-stats';
import { MaxStatsComponent } from './max-stats.component';

describe('max stats', () => {
  const slime = monsters[0];
  it('previews family boosts in parent and grandparent choices without changing calculation values', async () => {
    const fixture = TestBed.createComponent(MaxStatsComponent);
    fixture.detectChanges();
    await fixture.whenStable();
    const root: HTMLElement = fixture.nativeElement;
    for (const id of ['parent-0', 'grandparent-0']) {
      const select = root.querySelector<HTMLSelectElement>(`#${id}`)!;
      expect(select.options[0].textContent).toBe('None');
      expect(select.options[1].textContent).toBe('Slime (HP, AGI, WIS)');
      expect(select.options[8].textContent).toBe('Boss (HP, ATK, WIS)');
      select.value = select.options[1].value;
      select.dispatchEvent(new Event('change'));
    }
    fixture.detectChanges();
    const component = fixture.componentInstance;
    expect(component.parents).toEqual([1, 0]);
    expect(component.grandparents).toEqual([1, 0, 0, 0]);
    component.calculate();
    expect(component.result!.maxStat).toEqual(
      calculateMaxStats(slime, [1, 0], [10, 10], [1, 0, 0, 0], 50).maxStat);
    expect(root.querySelector('.profile-name .tag')!.textContent).toBe('Slime');
  });

  it('includes the full Dark Prince roster with unique IDs and complete stats', () => {
    expect(monsters).toHaveLength(526);
    expect(new Set(monsters.map(monster => monster.id)).size).toBe(monsters.length);
    expect(new Set(monsters.map(monster => monster.name.toLowerCase())).size).toBe(monsters.length);
    for (const monster of monsters) {
      expect(monster.type).toBeGreaterThanOrEqual(1);
      expect(monster.type).toBeLessThanOrEqual(8);
      expect(monster.tacticalType).toBeGreaterThanOrEqual(0);
      expect(monster.tacticalType).toBeLessThanOrEqual(4);
      for (const stat of statNames) {
        expect(Number(monster.maxStat[stat])).toBeGreaterThan(0);
      }
    }
    expect(monsters.find(monster => monster.name === 'Gryphon')?.id).toBe(384);
    expect(monsters.find(monster => monster.id === 394)?.name).toBe('Moosifer');
  });
  it('uses verified base stats for completed and newly imported monsters', () => {
    expect(monsters.find(monster => monster.name === 'Abyss Diver')?.maxStat).toEqual({
      hp: '1350', mp: '320', attack: '580', defense: '630', agility: '550', wisdom: '290', size: 0,
    });
    expect(monsters.find(monster => monster.name === 'Bullfinch')?.maxStat).toEqual({
      hp: '1320', mp: '390', attack: '620', defense: '530', agility: '490', wisdom: '480', size: 0,
    });
    expect(monsters.find(monster => monster.name === 'Gem Slime')?.maxStat.hp).toBe('840');
  });
  it('applies imported small and large tactical traits', () => {
    const dragooner = monsters.find(monster => monster.name === 'Dread Dragooner')!;
    expect(calculateMaxStats(dragooner, [0, 0], [10, 10], [0, 0, 0, 0], 50).maxStat.hp).toBe('1152');
    expect(calculateMaxStats(dragooner, [0, 0], [10, 10], [0, 0, 0, 0], 100).maxStat.hp).toBe('1728');
    const nardragon = monsters.find(monster => monster.name === 'Nardragon')!;
    expect(calculateMaxStats(nardragon, [0, 0], [10, 10], [0, 0, 0, 0], 100).maxStat.hp).toBe('1692');
  });
  it('retains the base stats at size 50 without family bonuses', () => {
    const result = calculateMaxStats(slime, [0, 0], [10, 10], [0, 0, 0, 0], 50);
    expect(result.maxStat).toEqual({ ...slime.maxStat, size: 50 });
  });
  it('applies tactical penalties and size adjustments', () => {
    const result = calculateMaxStats(slime, [0, 0], [10, 10], [0, 0, 0, 0], 100);
    expect(result.maxStat).toEqual({ hp: '1692', mp: '516', attack: '404', defense: '375', agility: '513', wisdom: '228', size: 100 });
  });
  it('applies both parent bonuses and rejects invalid sizes', () => {
    const result = calculateMaxStats(slime, [1, 2], [100, 100], [0, 0, 0, 0], 50);
    expect(result.maxStat.hp).toBe('1522');
    expect(() => calculateMaxStats(slime, [0, 0], [10, 10], [0, 0, 0, 0], 0)).toThrow();
  });
});
