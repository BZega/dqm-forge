import { DOCUMENT } from '@angular/common';
import { TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import dqm4Monsters from '../../data/dqm4-monsters.json';
import { BreedingPair, BreedingParent, ModernMonster } from '../../data/dark-prince';
import { SynthesisPlannerComponent } from '../synthesis-planner/synthesis-planner.component';
import { TeamPlannerComponent } from './team-planner.component';

const dwm2Key = 'dqm-forge:dwm2:paddock';
const dqm4Key = 'dqm-forge:dqm4:paddock';
const monsters = dqm4Monsters as ModernMonster[];
const namedParent = (id: number | null, grandparents: number[] = []): BreedingParent => ({
  monsterId: id, familyId: null, rank: null,
  grandparents: grandparents.map(monsterId => ({ monsterId, familyId: null, rank: null })),
});
const synthesisRecipe = (parent1: BreedingParent, parent2: BreedingParent): BreedingPair =>
  ({ id: 1, parent1, parent2, areBothRankSpecific: null });

describe('saved paddocks', () => {
  const createCompletionPlanner = (game: 'dqm3' | 'dqm4', records: ModernMonster[], available: number[], target: number) => {
    const fixture = TestBed.createComponent(SynthesisPlannerComponent);
    fixture.componentRef.setInput('monsters', records);
    fixture.componentRef.setInput('game', game);
    fixture.detectChanges();
    const planner = fixture.componentInstance;
    planner.available.set(available);
    planner.targets.set([target]);
    planner.allowScouting.set(false);
    planner.calculate();
    fixture.detectChanges();
    const root = fixture.nativeElement as HTMLElement;
    const dialog = root.querySelector<HTMLDialogElement>('dialog[id$="-complete-dialog"]')!;
    dialog.showModal = vi.fn(() => { dialog.open = true; });
    dialog.close = vi.fn(() => { dialog.open = false; });
    const open = () => {
      root.querySelector<HTMLButtonElement>('.synthesize-step')!.click();
      fixture.detectChanges();
    };
    return { fixture, planner, root, dialog, open };
  };

  const createScoutPlanner = (game: 'dqm3' | 'dqm4') => {
    const records: ModernMonster[] = monsters.slice(0, 3).map(monster => ({ ...monster, breedingPairs: [], acquisition: [] }));
    records[0].acquisition = ['scout'];
    records[2].breedingPairs = [synthesisRecipe(namedParent(records[0].id), namedParent(records[0].id))];
    const setup = createCompletionPlanner(game, records, [records[1].id], records[2].id);
    setup.planner.allowScouting.set(true);
    setup.planner.calculate();
    setup.fixture.detectChanges();
    const dialog = setup.root.querySelector<HTMLDialogElement>('dialog[id$="-scout-dialog"]')!;
    dialog.showModal = vi.fn(() => { dialog.open = true; });
    dialog.close = vi.fn(() => { dialog.open = false; });
    const openScouts = () => {
      setup.root.querySelector<HTMLButtonElement>('.scout-list-button')!.click();
      setup.fixture.detectChanges();
    };
    return { ...setup, records, scoutDialog: dialog, openScouts };
  };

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

  it.each(['dqm3', 'dqm4'] as const)('submits only checked scout copies and refreshes remaining duplicate requirements for %s', game => {
    const { fixture, planner, root, records, scoutDialog, openScouts } = createScoutPlanner(game);
    const calculate = vi.spyOn(planner, 'calculate');
    const save = vi.spyOn(window.localStorage, 'setItem');
    openScouts();
    expect(scoutDialog.querySelectorAll('input[id*="-scout-copy-"]')).toHaveLength(2);
    const submit = scoutDialog.querySelector<HTMLButtonElement>('.button--primary')!;
    expect(submit.disabled).toBe(true);
    scoutDialog.querySelector<HTMLInputElement>(`#${game}-scout-copy-0`)!.click();
    fixture.detectChanges();
    submit.click();
    fixture.detectChanges();
    expect(planner.available()).toEqual([records[1].id, records[0].id]);
    expect(planner.scoutEntries()).toHaveLength(1);
    expect(calculate).toHaveBeenCalledTimes(1);
    expect(save).toHaveBeenCalledTimes(1);
    expect(JSON.parse(window.localStorage.getItem(`dqm-forge:${game}:paddock`)!)).toEqual(planner.available());
    expect(scoutDialog.open).toBe(false);
    openScouts();
    scoutDialog.querySelector<HTMLInputElement>('input')!.click();
    fixture.detectChanges();
    scoutDialog.querySelector<HTMLButtonElement>('.button--primary')!.click();
    fixture.detectChanges();
    expect(planner.available()).toEqual([records[1].id, records[0].id, records[0].id]);
    expect(root.querySelector('.scout-list-button')).toBeNull();
    expect(root.querySelector<HTMLButtonElement>('.synthesize-step')!.disabled).toBe(false);
    expect(document.activeElement).toBe(root.querySelector('.guide-heading h3'));
  });

  it('supports select all, clearing the selection, and cancelling without adding scouts', () => {
    const { fixture, planner, root, scoutDialog, openScouts } = createScoutPlanner('dqm4');
    const inventory = [...planner.available()];
    const original = planner.result();
    openScouts();
    const all = scoutDialog.querySelector<HTMLInputElement>('input')!;
    all.click();
    fixture.detectChanges();
    expect(planner.selectedScouts().size).toBe(2);
    all.click();
    fixture.detectChanges();
    expect(planner.selectedScouts().size).toBe(0);
    scoutDialog.querySelector<HTMLInputElement>('#dqm4-scout-copy-0')!.click();
    fixture.detectChanges();
    expect(all.indeterminate).toBe(true);
    expect(scoutDialog.querySelector('.completion-actions')!.parentElement).toBe(scoutDialog);
    scoutDialog.querySelector<HTMLButtonElement>('.button--secondary')!.click();
    fixture.detectChanges();
    expect(planner.available()).toEqual(inventory);
    expect(planner.result()).toBe(original);
    expect(planner.selectedScouts().size).toBe(0);
    expect(document.activeElement).toBe(root.querySelector('.scout-list-button'));
  });

  it.each(['inventory', 'plan'])('rejects a scout checklist when its %s changed', change => {
    const { fixture, planner, records, scoutDialog, openScouts } = createScoutPlanner('dqm4');
    openScouts();
    planner.selectAllScouts(true);
    if (change === 'inventory') planner.available.update(values => [...values, records[1].id]);
    else planner.calculate();
    const inventory = [...planner.available()];
    const original = planner.result();
    planner.submitScouts();
    fixture.detectChanges();
    expect(planner.scoutingError()).toContain('paddock or plan changed');
    expect(planner.available()).toEqual(inventory);
    expect(planner.result()).toBe(original);
    expect(scoutDialog.open).toBe(true);
  });

  it('collects scouts across targets and beyond the collapsed guide preview', () => {
    const records: ModernMonster[] = monsters.slice(0, 37).map(monster => ({ ...monster, breedingPairs: [], acquisition: [] }));
    records[0].acquisition = ['scout'];
    for (let index = 1; index < 36; index++) {
      records[index].breedingPairs = [synthesisRecipe(namedParent(records[index - 1].id), namedParent(records[0].id))];
    }
    records[36].breedingPairs = [synthesisRecipe(namedParent(records[0].id), namedParent(records[0].id))];
    const { fixture, planner, root } = createCompletionPlanner('dqm4', records, [], records[35].id);
    planner.targets.set([records[35].id, records[36].id]);
    planner.allowScouting.set(true);
    planner.calculate();
    fixture.detectChanges();
    expect(planner.result()![0].status).toBe('ready');
    expect(root.querySelectorAll('.plan-step')).toHaveLength(31);
    expect(planner.scoutEntries()).toHaveLength(38);
    expect(new Set(planner.scoutEntries().map(entry => entry.target))).toEqual(new Set([records[35].name, records[36].name]));
  });

  it.each(['dwm2', 'dqm3', 'dqm4'] as const)('turns setup into editable side curtains after creating a plan for %s', game => {
    vi.spyOn(document.documentElement, 'clientWidth', 'get').mockReturnValue(1200);
    const setup = () => {
      if (game === 'dwm2') {
        const fixture = TestBed.createComponent(TeamPlannerComponent);
        fixture.detectChanges();
        fixture.componentInstance.availableMonsters = ['Slime'];
        fixture.componentInstance.targetMonsters = ['Slime'];
        return { fixture, add: () => {
          const input = (fixture.nativeElement as HTMLElement).querySelector<HTMLInputElement>('#team-available')!;
          input.value = 'Slime';
          input.dispatchEvent(new Event('input', { bubbles: true }));
          fixture.detectChanges();
          input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
        } };
      }
      const { fixture, planner } = createCompletionPlanner(game, monsters, [monsters[0].id], monsters[0].id);
      return { fixture, add: () => planner.addAvailable(monsters[0].id) };
    };
    const { fixture, add } = setup();
    const root = fixture.nativeElement as HTMLElement;
    const paddock = root.querySelector<HTMLElement>('.curtain-panel--left')!;
    const targets = root.querySelector<HTMLElement>('.curtain-panel--right')!;
    expect(paddock.hasAttribute('inert')).toBe(false);
    root.querySelector<HTMLButtonElement>('.plan-actions > button')!.click();
    fixture.detectChanges();
    expect(root.querySelector('.curtain-layout')).not.toBeNull();
    expect(paddock.hasAttribute('inert')).toBe(true);
    expect(targets.hasAttribute('inert')).toBe(true);
    expect(document.activeElement).toBe(root.querySelector('.guide-heading h3'));
    const paddockTab = root.querySelector<HTMLButtonElement>('.curtain-tab--left')!;
    const targetsTab = root.querySelector<HTMLButtonElement>('.curtain-tab--right')!;
    paddockTab.click();
    fixture.detectChanges();
    expect(paddockTab.getAttribute('aria-expanded')).toBe('true');
    expect(paddock.hasAttribute('inert')).toBe(false);
    expect(paddock.contains(document.activeElement)).toBe(true);
    add();
    fixture.detectChanges();
    expect(paddock.querySelectorAll('.chips li')).toHaveLength(2);
    expect(paddock.hasAttribute('inert')).toBe(false);
    paddock.querySelector<HTMLElement>('.selection-heading')!.click();
    fixture.detectChanges();
    expect(paddock.hasAttribute('inert')).toBe(false);
    const heading = root.querySelector<HTMLElement>('.guide-heading h3')!;
    heading.focus();
    heading.click();
    fixture.detectChanges();
    expect(paddock.hasAttribute('inert')).toBe(true);
    expect(document.activeElement).toBe(heading);
    paddockTab.click();
    targetsTab.click();
    fixture.detectChanges();
    expect(paddock.hasAttribute('inert')).toBe(true);
    expect(targets.hasAttribute('inert')).toBe(false);
    expect(targets.contains(document.activeElement)).toBe(true);
    targets.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    fixture.detectChanges();
    expect(targets.hasAttribute('inert')).toBe(true);
    expect(document.activeElement).toBe(targetsTab);
    paddockTab.click();
    paddockTab.click();
    fixture.detectChanges();
    expect(paddock.hasAttribute('inert')).toBe(true);
    expect(document.activeElement).toBe(paddockTab);
  });

  it('keeps setup readable on narrow screens and switches curtains safely when resized', () => {
    const width = vi.spyOn(document.documentElement, 'clientWidth', 'get').mockReturnValue(600);
    const { fixture, root } = createCompletionPlanner('dqm4', monsters, [monsters[0].id], monsters[0].id);
    root.querySelector<HTMLButtonElement>('.plan-actions > button')!.click();
    fixture.detectChanges();
    expect(root.querySelector('.curtain-layout')).toBeNull();
    expect(root.querySelectorAll('[inert]')).toHaveLength(0);
    width.mockReturnValue(1200);
    window.dispatchEvent(new Event('resize'));
    fixture.detectChanges();
    expect(root.querySelector('.curtain-layout')).not.toBeNull();
    root.querySelector<HTMLButtonElement>('.curtain-tab--left')!.click();
    width.mockReturnValue(600);
    window.dispatchEvent(new Event('resize'));
    fixture.detectChanges();
    expect(root.querySelector('.curtain-layout')).toBeNull();
    expect(root.querySelectorAll('[inert]')).toHaveLength(0);
    expect(root.querySelector('.curtain-tab--left')!.getAttribute('aria-expanded')).toBe('false');
  });

  it('does not hide setup when creating a plan without targets', () => {
    vi.spyOn(document.documentElement, 'clientWidth', 'get').mockReturnValue(1200);
    const { fixture, planner, root } = createCompletionPlanner('dqm4', monsters, [], monsters[0].id);
    planner.targets.set([]);
    root.querySelector<HTMLButtonElement>('.plan-actions > button')!.click();
    fixture.detectChanges();
    expect(planner.error()).toContain('at least one target');
    expect(root.querySelector('.curtain-layout')).toBeNull();
    expect(root.querySelectorAll('[inert]')).toHaveLength(0);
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

  it.each(['dqm3', 'dqm4'] as const)('confirms selected duplicate copies, saves the result, and removes the step for %s', game => {
    const records: ModernMonster[] = monsters.slice(0, 3).map(monster => ({ ...monster, breedingPairs: [] }));
    const [ingredient, spare, target] = records;
    target.breedingPairs = [synthesisRecipe(namedParent(ingredient.id), namedParent(ingredient.id))];
    const inventory = [ingredient.id, ingredient.id, ingredient.id, spare.id];
    const { fixture, planner, root, dialog, open } = createCompletionPlanner(game, records, inventory, target.id);
    const opener = root.querySelector<HTMLButtonElement>('.synthesize-step')!;
    open();
    expect(dialog.open).toBe(true);
    expect(root.querySelectorAll('dialog input:checked')).toHaveLength(2);
    expect(root.querySelectorAll('dialog input')).toHaveLength(2);
    expect(dialog.textContent).not.toContain(spare.name);
    expect(opener.closest('.recipe-row')).not.toBeNull();
    expect(planner.available()).toEqual(inventory);
    Array.from(dialog.querySelectorAll('button')).find(button => button.textContent === 'Cancel')!.click();
    fixture.detectChanges();
    expect(dialog.open).toBe(false);
    expect(planner.available()).toEqual(inventory);
    expect(planner.result()![0].steps).toHaveLength(1);
    expect(document.activeElement).toBe(opener);
    open();
    dialog.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
    fixture.detectChanges();
    expect(dialog.open).toBe(false);
    expect(planner.available()).toEqual(inventory);
    open();
    dialog.querySelector<HTMLInputElement>(`#${game}-complete-copy-0`)!.click();
    fixture.detectChanges();
    expect(dialog.querySelectorAll('input')).toHaveLength(3);
    expect(dialog.querySelector('fieldset')!.querySelectorAll('input')).toHaveLength(2);
    dialog.querySelector<HTMLInputElement>(`#${game}-complete-copy-2`)!.click();
    fixture.detectChanges();
    expect(dialog.querySelectorAll('input')).toHaveLength(2);
    expect(dialog.querySelector(`#${game}-complete-copy-0`)).toBeNull();
    dialog.querySelector<HTMLButtonElement>('.button--primary')!.click();
    fixture.detectChanges();
    expect(planner.available()).toEqual([ingredient.id, spare.id, target.id]);
    expect(JSON.parse(window.localStorage.getItem(`dqm-forge:${game}:paddock`)!)).toEqual([ingredient.id, spare.id, target.id]);
    expect(planner.result()![0].status).toBe('owned');
    expect(root.querySelectorAll('.plan-step')).toHaveLength(0);
    expect(dialog.open).toBe(false);
    planner.confirmCompletion();
    expect(planner.available()).toEqual([ingredient.id, spare.id, target.id]);
    fixture.destroy();
    const reopened = TestBed.createComponent(SynthesisPlannerComponent);
    reopened.componentRef.setInput('monsters', records);
    reopened.componentRef.setInput('game', game);
    reopened.detectChanges();
    expect(reopened.componentInstance.available()).toEqual([ingredient.id, spare.id, target.id]);
  });

  it('accepts alternative valid ingredients but rejects a pair with a more-specific overriding recipe', () => {
    const records: ModernMonster[] = monsters.slice(0, 6).map((monster, i) => ({
      ...monster, type: [1, 2, 1, 2, 3, 4][i], rank: ['B', 'F', 'X', 'G', 'A', 'S'][i], breedingPairs: [],
    }));
    records[4].breedingPairs = [synthesisRecipe(
      { ...namedParent(null), familyId: 1, rank: 'B' }, { ...namedParent(null), familyId: 2, rank: 'B' })];
    records[5].breedingPairs = [synthesisRecipe(namedParent(records[2].id), namedParent(records[1].id))];
    const inventory = records.slice(0, 4).map(monster => monster.id);
    const { fixture, planner, dialog, open } = createCompletionPlanner('dqm4', records, inventory, records[4].id);
    open();
    planner.selectedCopies.set(new Set([0, 1]));
    fixture.detectChanges();
    dialog.querySelector<HTMLInputElement>('#dqm4-complete-copy-0')!.click();
    fixture.detectChanges();
    expect(dialog.querySelector('#dqm4-complete-copy-2')).toBeNull();
    planner.selectedCopies.set(new Set([1, 2]));
    fixture.detectChanges();
    expect(dialog.querySelector<HTMLButtonElement>('.button--primary')!.disabled).toBe(true);
    planner.confirmCompletion();
    expect(planner.available()).toEqual(inventory);
    expect(dialog.textContent).toContain('more specific recipe');
    dialog.querySelector<HTMLInputElement>('#dqm4-complete-copy-1')!.click();
    fixture.detectChanges();
    expect(dialog.querySelector('#dqm4-complete-copy-1')).toBeNull();
    dialog.querySelector<HTMLInputElement>('#dqm4-complete-copy-3')!.click();
    fixture.detectChanges();
    expect(dialog.querySelector<HTMLButtonElement>('.button--primary')!.disabled).toBe(false);
    dialog.querySelector<HTMLButtonElement>('.button--primary')!.click();
    fixture.detectChanges();
    expect(planner.available()).toEqual([records[0].id, records[1].id, records[4].id]);
  });

  it('shows all step ingredients when nothing is checked and narrows to compatible partners after choosing one', () => {
    const records: ModernMonster[] = monsters.slice(0, 5).map((monster, i) => ({
      ...monster, type: [1, 2, 1, 2, 3][i], rank: ['B', 'F', 'X', 'G', 'A'][i], breedingPairs: [],
    }));
    records[4].breedingPairs = [synthesisRecipe(
      { ...namedParent(null), familyId: 1, rank: 'B' }, { ...namedParent(null), familyId: 2, rank: 'B' })];
    const { fixture, planner, dialog, open } = createCompletionPlanner('dqm4', records,
      records.slice(0, 4).map(monster => monster.id), records[4].id);
    open();
    expect(dialog.querySelectorAll('input')).toHaveLength(2);
    planner.selectedCopies.set(new Set());
    fixture.detectChanges();
    expect(dialog.querySelectorAll('input')).toHaveLength(4);
    expect(dialog.querySelector('fieldset')!.querySelectorAll('input')).toHaveLength(2);
    dialog.querySelector<HTMLInputElement>('#dqm4-complete-copy-2')!.click();
    fixture.detectChanges();
    expect(dialog.querySelector('#dqm4-complete-copy-0')).toBeNull();
    expect(dialog.querySelectorAll('input')).toHaveLength(3);
    dialog.querySelector<HTMLInputElement>('#dqm4-complete-copy-1')!.click();
    fixture.detectChanges();
    expect(dialog.querySelectorAll('input')).toHaveLength(2);
    expect(dialog.querySelector('#dqm4-complete-copy-3')).toBeNull();
    expect(dialog.querySelector<HTMLButtonElement>('.button--primary')!.disabled).toBe(false);
  });

  it('blocks completion if the paddock changes while confirmation is open', () => {
    const records: ModernMonster[] = monsters.slice(0, 2).map(monster => ({ ...monster, breedingPairs: [] }));
    records[1].breedingPairs = [synthesisRecipe(namedParent(records[0].id), namedParent(records[0].id))];
    const { fixture, planner, dialog, open } = createCompletionPlanner('dqm4', records, [records[0].id, records[0].id], records[1].id);
    open();
    planner.removeAvailable(0);
    fixture.detectChanges();
    planner.confirmCompletion();
    expect(planner.available()).toEqual([records[0].id]);
    expect(dialog.textContent).toContain('paddock or plan changed');
    expect(planner.completionError()).toContain('paddock or plan changed');
  });

  it('adds a completed intermediate result and keeps only the next synthesis step', () => {
    const records: ModernMonster[] = monsters.slice(0, 5).map(monster => ({ ...monster, breedingPairs: [] }));
    records[3].breedingPairs = [synthesisRecipe(namedParent(records[0].id), namedParent(records[1].id))];
    records[4].breedingPairs = [synthesisRecipe(namedParent(records[3].id), namedParent(records[2].id))];
    const { fixture, planner, root, dialog, open } = createCompletionPlanner('dqm4', records,
      records.slice(0, 3).map(monster => monster.id), records[4].id);
    expect(root.querySelectorAll('.plan-step')).toHaveLength(2);
    expect(root.querySelectorAll<HTMLButtonElement>('.synthesize-step')[1].disabled).toBe(true);
    open();
    dialog.querySelector<HTMLButtonElement>('.button--primary')!.click();
    fixture.detectChanges();
    expect(planner.available()).toEqual([records[2].id, records[3].id]);
    expect(planner.result()![0].steps.map(step => step.result.monsterId)).toEqual([records[4].id]);
    expect(root.querySelectorAll('.plan-step')).toHaveLength(1);
    expect(root.querySelector('.synthesize-step')!.getAttribute('aria-label')).toBe(`Synthesize ${records[4].name}`);
    expect(root.querySelector<HTMLButtonElement>('.synthesize-step')!.disabled).toBe(false);
  });

  it.each(['dqm3', 'dqm4'] as const)('adds each scouted copy and enables synthesis only when all ingredients are owned for %s', game => {
    const records: ModernMonster[] = monsters.slice(0, 2).map(monster => ({ ...monster, breedingPairs: [] }));
    records[0].acquisition = ['scout'];
    records[1].breedingPairs = [synthesisRecipe(namedParent(records[0].id), namedParent(records[0].id))];
    const { fixture, planner, root, open } = createCompletionPlanner(game, records, [], records[1].id);
    planner.allowScouting.set(true);
    planner.calculate();
    fixture.detectChanges();
    expect(root.querySelector<HTMLButtonElement>('.synthesize-step')!.disabled).toBe(true);
    expect(root.querySelectorAll('button.step-kind--scout')).toHaveLength(2);
    root.querySelector<HTMLButtonElement>('button.step-kind--scout')!.click();
    fixture.detectChanges();
    expect(planner.available()).toEqual([records[0].id]);
    expect(root.querySelector<HTMLButtonElement>('.synthesize-step')!.disabled).toBe(true);
    expect(root.querySelectorAll('button.step-kind--scout')).toHaveLength(1);
    root.querySelector<HTMLButtonElement>('button.step-kind--scout')!.click();
    fixture.detectChanges();
    expect(planner.available()).toEqual([records[0].id, records[0].id]);
    expect(JSON.parse(window.localStorage.getItem(`dqm-forge:${game}:paddock`)!)).toEqual([records[0].id, records[0].id]);
    expect(root.querySelectorAll('button.step-kind--scout')).toHaveLength(0);
    expect(root.querySelector<HTMLButtonElement>('.synthesize-step')!.disabled).toBe(false);
    expect(root.querySelector('.switch-synthesis')).toBeNull();
    open();
    expect(planner.selectedCopies().size).toBe(2);
  });

  it('adds scouting ingredients from an incomplete plan without consuming other monsters', () => {
    const records: ModernMonster[] = monsters.slice(0, 3).map(monster => ({ ...monster, breedingPairs: [], acquisition: [] }));
    records[0].acquisition = ['scout'];
    records[2].breedingPairs = [synthesisRecipe(namedParent(records[0].id), namedParent(records[1].id))];
    const { fixture, planner, root } = createCompletionPlanner('dqm4', records, [], records[2].id);
    planner.allowScouting.set(true);
    planner.calculate();
    fixture.detectChanges();
    expect(planner.result()![0].status).toBe('blocked');
    root.querySelector<HTMLButtonElement>('button.step-kind--scout')!.click();
    fixture.detectChanges();
    expect(planner.available()).toEqual([records[0].id]);
    expect(planner.result()![0].status).toBe('blocked');
    expect(root.querySelector('button.step-kind--scout')).toBeNull();
  });

  it('switches suggested ingredients in the guide and resource usage without consuming the paddock', () => {
    const records: ModernMonster[] = monsters.slice(0, 6).map((monster, i) => ({
      ...monster, type: [1, 2, 1, 2, 3, 4][i], rank: ['B', 'F', 'A', 'G', 'A', 'G'][i], breedingPairs: [],
    }));
    records[4].breedingPairs = [synthesisRecipe(
      { ...namedParent(null), familyId: 1, rank: 'B' }, { ...namedParent(null), familyId: 2, rank: 'B' })];
    const inventory = records.slice(0, 4).map(monster => monster.id);
    const { fixture, planner, root, dialog } = createCompletionPlanner('dqm4', records, inventory, records[4].id);
    const stored = window.localStorage.getItem(dqm4Key);
    const switchButton = root.querySelector<HTMLButtonElement>('.switch-synthesis')!;
    expect(switchButton.closest('.plan-step-heading')).not.toBeNull();
    switchButton.click();
    fixture.detectChanges();
    for (const index of [...planner.selectedCopies()]) {
      dialog.querySelector<HTMLInputElement>(`#dqm4-complete-copy-${index}`)!.click();
      fixture.detectChanges();
    }
    dialog.querySelector<HTMLInputElement>('#dqm4-complete-copy-2')!.click();
    fixture.detectChanges();
    dialog.querySelector<HTMLInputElement>('#dqm4-complete-copy-1')!.click();
    fixture.detectChanges();
    expect(dialog.querySelector('.button--primary')!.textContent).toContain('Use suggested pair');
    dialog.querySelector<HTMLButtonElement>('.button--primary')!.click();
    fixture.detectChanges();
    expect(planner.available()).toEqual(inventory);
    expect(window.localStorage.getItem(dqm4Key)).toBe(stored);
    expect(planner.result()![0].steps[0].parents.map(parent => parent.monsterId)).toEqual([records[2].id, records[1].id]);
    expect(new Set(planner.result()![0].fromInventory)).toEqual(new Set([records[2].name, records[1].name]));
    expect(planner.pairPreferences()).toHaveLength(1);
    planner.addAvailable(records[5].id);
    fixture.detectChanges();
    expect(planner.result()![0].steps[0].parents.map(parent => parent.monsterId)).toEqual([records[2].id, records[1].id]);
    root.querySelector<HTMLButtonElement>('.synthesize-step')!.click();
    fixture.detectChanges();
    expect([...planner.selectedCopies()].sort()).toEqual([1, 2]);
    dialog.querySelector<HTMLButtonElement>('.button--primary')!.click();
    fixture.detectChanges();
    expect(planner.available()).toEqual([records[0].id, records[3].id, records[5].id, records[4].id]);
    expect(planner.result()![0].status).toBe('owned');
  });

  it('rejects a suggested pair needed by an earlier target instead of silently retaining a different pair', () => {
    const records: ModernMonster[] = monsters.slice(0, 6).map((monster, i) => ({
      ...monster, type: [1, 2, 1, 2, 3, 4][i], rank: ['B', 'F', 'A', 'G', 'A', 'S'][i], breedingPairs: [],
    }));
    records[4].breedingPairs = [synthesisRecipe(
      { ...namedParent(null), familyId: 1, rank: 'B' }, { ...namedParent(null), familyId: 2, rank: 'B' })];
    records[5].breedingPairs = [synthesisRecipe(namedParent(records[0].id), namedParent(records[3].id))];
    const inventory = records.slice(0, 4).map(monster => monster.id);
    const { fixture, planner, root, dialog } = createCompletionPlanner('dqm4', records, inventory, records[4].id);
    planner.targets.set([records[5].id, records[4].id]);
    planner.calculate();
    fixture.detectChanges();
    const original = planner.result();
    root.querySelector<HTMLButtonElement>('.switch-synthesis')!.click();
    fixture.detectChanges();
    planner.selectedCopies.set(new Set([0, 1]));
    fixture.detectChanges();
    dialog.querySelector<HTMLButtonElement>('.button--primary')!.click();
    fixture.detectChanges();
    expect(planner.completionError()).toContain('earlier step or target');
    expect(planner.result()).toBe(original);
    expect(planner.available()).toEqual(inventory);
    expect(planner.pairPreferences()).toHaveLength(0);
  });

  it('consumes four original grandparents in any checked order and adds their final result', () => {
    const records: ModernMonster[] = monsters.slice(0, 5).map(monster => ({ ...monster, breedingPairs: [] }));
    const ids = records.slice(0, 4).map(monster => monster.id);
    records[4].breedingPairs = [synthesisRecipe(namedParent(null, ids.slice(0, 2)), namedParent(null, ids.slice(2)))];
    const { fixture, planner, root, dialog, open } = createCompletionPlanner('dqm4', records, ids, records[4].id);
    expect(root.querySelectorAll('.plan-step')).toHaveLength(1);
    expect(root.textContent).not.toContain('Offspring of');
    open();
    expect(dialog.querySelectorAll('input:checked')).toHaveLength(4);
    planner.selectedCopies.set(new Set([3, 1, 0, 2]));
    fixture.detectChanges();
    dialog.querySelector<HTMLButtonElement>('.button--primary')!.click();
    fixture.detectChanges();
    expect(planner.available()).toEqual([records[4].id]);
    expect(JSON.parse(window.localStorage.getItem(dqm4Key)!)).toEqual([records[4].id]);
    expect(planner.result()![0].status).toBe('owned');
    expect(root.querySelectorAll('.plan-step')).toHaveLength(0);
  });

  it('reports invalid saved data without replacing it on load', () => {
    window.localStorage.setItem(dwm2Key, JSON.stringify(['Slime', 'not a monster']));
    const fixture = TestBed.createComponent(TeamPlannerComponent);
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('[role="alert"]').textContent).toContain('Unable to load your saved paddock');
    expect(window.localStorage.getItem(dwm2Key)).toBe(JSON.stringify(['Slime', 'not a monster']));
  });

  it('adds and clears partial DWM2 selections automatically but blocks searches with no matches', () => {
    const fixture = TestBed.createComponent(TeamPlannerComponent);
    fixture.detectChanges();
    const input = fixture.nativeElement.querySelector('#team-available') as HTMLInputElement;
    const type = (text: string) => {
      input.value = text;
      input.dispatchEvent(new Event('input'));
      fixture.detectChanges();
    };
    const enter = () => {
      input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
      fixture.detectChanges();
    };
    type('Sli');
    const topMatch = fixture.nativeElement.querySelector('[role="option"]').textContent.trim();
    enter();
    expect(fixture.componentInstance.availableMonsters).toEqual([topMatch]);
    expect(input.value).toBe('');
    type('Slime typo');
    enter();
    expect(fixture.componentInstance.availableMonsters).toEqual([topMatch]);
    expect((fixture.nativeElement.querySelector('[aria-label="Add available monster"]') as HTMLButtonElement).disabled).toBe(true);
    type('slime');
    expect(fixture.componentInstance.availableMonsters).toEqual([topMatch]);
    enter();
    expect(fixture.componentInstance.availableMonsters).toEqual([topMatch, 'Slime']);
    expect(input.value).toBe('');
    enter();
    expect(fixture.componentInstance.availableMonsters).toEqual([topMatch, 'Slime']);
    type('Sli');
    const option = Array.from((fixture.nativeElement as HTMLElement).querySelectorAll<HTMLElement>('[role="option"]'))
      .find(item => item.textContent?.trim() === 'Slime')!;
    option.click();
    fixture.detectChanges();
    expect(fixture.componentInstance.availableMonsters).toEqual([topMatch, 'Slime', 'Slime']);
    expect(input.value).toBe('');
    const target = fixture.nativeElement.querySelector('#team-target') as HTMLInputElement;
    target.value = 'KingSli';
    target.dispatchEvent(new Event('input'));
    fixture.detectChanges();
    target.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }));
    fixture.detectChanges();
    expect(fixture.componentInstance.targetMonsters).toEqual(['KingSlime']);
    expect(target.value).toBe('');
    target.value = 'KingSli';
    target.dispatchEvent(new Event('input'));
    fixture.detectChanges();
    target.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }));
    fixture.detectChanges();
    expect(fixture.componentInstance.targetMonsters).toEqual(['KingSlime']);
    expect(target.value).toBe('');
    fixture.componentInstance.addAvailable('not a monster');
    fixture.componentInstance.addTarget('not a monster');
    expect(fixture.componentInstance.availableMonsters).toEqual([topMatch, 'Slime', 'Slime']);
    expect(fixture.componentInstance.targetMonsters).toEqual(['KingSlime']);
    expect(fixture.componentInstance.error).toContain('valid monster');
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
