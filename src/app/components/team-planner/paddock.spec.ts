import { DOCUMENT } from '@angular/common';
import { TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import dqm4Monsters from '../../data/dqm4-monsters.json';
import { ModernMonster } from '../../data/dark-prince';
import { SynthesisPlannerComponent } from '../synthesis-planner/synthesis-planner.component';
import { TeamPlannerComponent } from './team-planner.component';

const dwm2Key = 'dqm-forge:dwm2:paddock';
const dqm4Key = 'dqm-forge:dqm4:paddock';
const monsters = dqm4Monsters as ModernMonster[];

describe('saved paddocks', () => {
  beforeEach(() => {
    const values = new Map<string, string>();
    const storage: Storage = {
      get length() { return values.size; },
      clear: () => values.clear(),
      getItem: key => values.get(key) ?? null,
      key: index => [...values.keys()][index] ?? null,
      removeItem: key => { values.delete(key); },
      setItem: (key, value) => { values.set(key, value); },
    };
    vi.stubGlobal('localStorage', storage);
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('restores DWM2 duplicates and persists removals when the planner is recreated', () => {
    const first = TestBed.createComponent(TeamPlannerComponent);
    first.detectChanges();
    first.componentInstance.available = 'Slime';
    first.componentInstance.addAvailable();
    first.componentInstance.available = 'Slime';
    first.componentInstance.addAvailable();
    first.destroy();

    const reopened = TestBed.createComponent(TeamPlannerComponent);
    reopened.detectChanges();
    expect(reopened.componentInstance.availableMonsters).toEqual(['Slime', 'Slime']);
    expect(reopened.nativeElement.querySelectorAll('.chips li').length).toBe(2);
    reopened.nativeElement.querySelector('.chips button').click();
    reopened.detectChanges();
    expect(JSON.parse(window.localStorage.getItem(dwm2Key)!)).toEqual(['Slime']);
    reopened.destroy();

    const again = TestBed.createComponent(TeamPlannerComponent);
    again.detectChanges();
    expect(again.componentInstance.availableMonsters).toEqual(['Slime']);
  });

  it('restores the DQM4 paddock independently and uses it when planning', () => {
    window.localStorage.setItem(dwm2Key, JSON.stringify(['Slime']));
    const createPlanner = () => {
      const fixture = TestBed.createComponent(SynthesisPlannerComponent);
      fixture.componentRef.setInput('monsters', monsters);
      fixture.componentRef.setInput('game', 'dqm4');
      fixture.detectChanges();
      return fixture;
    };
    const first = createPlanner();
    const id = monsters[0].id;
    first.componentInstance.pendingAvailable.set(id);
    first.componentInstance.addAvailable();
    first.componentInstance.pendingAvailable.set(id);
    first.componentInstance.addAvailable();
    first.destroy();

    const reopened = createPlanner();
    expect(reopened.componentInstance.available()).toEqual([id, id]);
    reopened.componentInstance.pendingTarget.set(id);
    reopened.componentInstance.addTarget();
    reopened.componentInstance.calculate();
    expect(reopened.componentInstance.result()![0].status).toBe('owned');
    reopened.componentInstance.removeAvailable(0);
    expect(JSON.parse(window.localStorage.getItem(dqm4Key)!)).toEqual([id]);
    expect(JSON.parse(window.localStorage.getItem(dwm2Key)!)).toEqual(['Slime']);
  });

  it('reports invalid saved data without replacing it on load', () => {
    window.localStorage.setItem(dwm2Key, JSON.stringify(['Slime', 'not a monster']));
    const fixture = TestBed.createComponent(TeamPlannerComponent);
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('[role="alert"]').textContent).toContain('Unable to load your saved paddock');
    expect(window.localStorage.getItem(dwm2Key)).toBe(JSON.stringify(['Slime', 'not a monster']));
  });

  it('reports save failures and clears the error after a successful retry', () => {
    const fixture = TestBed.createComponent(TeamPlannerComponent);
    fixture.detectChanges();
    const setItem = vi.spyOn(TestBed.inject(DOCUMENT).defaultView!.localStorage, 'setItem')
      .mockImplementation(() => { throw new Error('Storage full'); });
    const addSlime = () => {
      const input = fixture.nativeElement.querySelector('#team-available') as HTMLInputElement;
      input.value = 'Slime';
      input.dispatchEvent(new Event('input'));
      fixture.detectChanges();
      (fixture.nativeElement.querySelector('[aria-label="Add available monster"]') as HTMLButtonElement).click();
      fixture.detectChanges();
    };
    addSlime();
    expect(setItem).toHaveBeenCalled();
    expect(fixture.componentInstance.paddockError).toContain('Storage full');
    expect(fixture.nativeElement.querySelector('[role="alert"]').textContent).toContain('Storage full');
    setItem.mockRestore();
    addSlime();
    expect(fixture.nativeElement.querySelector('[role="alert"]')).toBeNull();
    expect(JSON.parse(window.localStorage.getItem(dwm2Key)!)).toEqual(['Slime', 'Slime']);
  });
});
