import { TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AppComponent } from './app.component';
import { MonsterLookupComponent } from './components/monster-lookup/monster-lookup.component';
import { SynthesisPathComponent } from './components/synthesis-path/synthesis-path.component';
import { Dqm4MaxStatsComponent } from './components/dqm4-max-stats/dqm4-max-stats.component';
import { TeamPlannerComponent } from './components/team-planner/team-planner.component';
import { MaxStatsComponent } from './components/max-stats/max-stats.component';

describe('AppComponent', () => {
  beforeEach(async () => {
    await new Promise(resolve => setTimeout(resolve, 0));
    window.history.replaceState(null, '', window.location.pathname);
    window.localStorage?.removeItem('dqm-forge:dwm2:paddock');
    window.localStorage?.removeItem('dqm-forge:dqm3:paddock');
    window.localStorage?.removeItem('dqm-forge:dqm4:paddock');
  });

  it('displays details from the bundled data', async () => {
    await TestBed.configureTestingModule({ imports: [AppComponent] }).compileComponents();
    const fixture = TestBed.createComponent(AppComponent);
    fixture.detectChanges();
    const lookupElement = fixture.debugElement.query(By.directive(MonsterLookupComponent));
    const lookup = lookupElement.componentInstance as MonsterLookupComponent;
    lookup.open('Slime');
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('Firebal');
    expect(fixture.nativeElement.textContent).toContain('KingSlime');
  });

  it('switches tools without losing a team selection', async () => {
    await TestBed.configureTestingModule({ imports: [AppComponent] }).compileComponents();
    const fixture = TestBed.createComponent(AppComponent);
    fixture.detectChanges();
    const team = fixture.debugElement.query(By.directive(TeamPlannerComponent)).componentInstance as TeamPlannerComponent;
    team.available = 'Slime';
    team.addAvailable();
    const select = fixture.nativeElement.querySelector('#game-select') as HTMLSelectElement;
    select.value = 'dwm2';
    select.dispatchEvent(new Event('change'));
    await fixture.whenStable();
    fixture.detectChanges();
    fixture.nativeElement.querySelector('a[href="#team-plan"]').click();
    await fixture.whenStable();
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('#team-plan').hidden).toBe(false);
    expect(fixture.nativeElement.querySelector('#monster-finder').hidden).toBe(true);
    fixture.nativeElement.querySelector('a[href="#dwm2-lookup"]').click();
    await fixture.whenStable();
    fixture.detectChanges();
    fixture.nativeElement.querySelector('a[href="#team-plan"]').click();
    await fixture.whenStable();
    fixture.detectChanges();
    expect(team.availableMonsters).toEqual(['Slime']);
  });

  it('opens the DQM3 team planner from navigation and retains its targets when switching tools', async () => {
    window.history.replaceState(null, '', '#dqm3-team');
    const fixture = TestBed.createComponent(AppComponent);
    fixture.detectChanges();
    await vi.waitFor(() => expect(fixture.componentInstance.dqm3Loaded).toBe(true));
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    const page = fixture.nativeElement.querySelector('#dqm3-team') as HTMLElement;
    expect(page.hidden).toBe(false);
    expect(page.textContent).toContain('UP TO 8 TARGETS');
    expect(fixture.nativeElement.querySelector('a[href="#dqm3-team"][aria-current="page"]')).not.toBeNull();
    const target = page.querySelector('#dqm3-planner-target') as HTMLInputElement;
    const name = fixture.componentInstance.monsters[0].name;
    target.value = name;
    target.dispatchEvent(new Event('input'));
    fixture.detectChanges();
    target.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }));
    fixture.detectChanges();
    expect(page.querySelector('.chips')!.textContent).toContain(name);
    fixture.nativeElement.querySelector('a[href="#dark-prince-path"]').click();
    await fixture.whenStable();
    fixture.detectChanges();
    expect(page.hidden).toBe(true);
    fixture.nativeElement.querySelector('a[href="#dqm3-team"]').click();
    await fixture.whenStable();
    fixture.detectChanges();
    expect(page.hidden).toBe(false);
    expect(page.querySelector('.chips')!.textContent).toContain(name);
  });

  it('switches games, loads their libraries, and retains DWM2 state', async () => {
    await TestBed.configureTestingModule({ imports: [AppComponent] }).compileComponents();
    const fixture = TestBed.createComponent(AppComponent);
    fixture.detectChanges();
    const team = fixture.debugElement.query(By.directive(TeamPlannerComponent)).componentInstance as TeamPlannerComponent;
    team.available = 'Slime';
    team.addAvailable();
    const select = fixture.nativeElement.querySelector('#game-select') as HTMLSelectElement;
    select.value = 'dwm1';
    select.dispatchEvent(new Event('change'));
    await vi.waitFor(() => expect(fixture.componentInstance.dwmMonsters).toBeDefined());
    fixture.detectChanges();
    expect(fixture.componentInstance.activeView).toBe('dwm-lookup');
    expect(fixture.nativeElement.querySelector('#dwm-lookup').textContent).toContain('of 215 monsters');
    select.value = 'dqm4';
    select.dispatchEvent(new Event('change'));
    await vi.waitFor(() => expect(fixture.componentInstance.dqm4Data).toBeDefined());
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('#dqm4-lookup').textContent).toContain('of 580 monsters');
    expect(fixture.nativeElement.querySelector('#dqm4-monster-search')).not.toBeNull();
    select.value = 'dwm2';
    select.dispatchEvent(new Event('change'));
    fixture.detectChanges();
    expect(team.availableMonsters).toEqual(['Slime']);
    expect(fixture.nativeElement.querySelector('a[href="#team-plan"]')).not.toBeNull();
  });

  it('opens existing DWM2 fragment links in the correct game', async () => {
    window.history.replaceState(null, '', '#team-plan');
    await TestBed.configureTestingModule({ imports: [AppComponent] }).compileComponents();
    const fixture = TestBed.createComponent(AppComponent);
    fixture.detectChanges();
    expect(fixture.componentInstance.game).toBe('dwm2');
    expect(fixture.componentInstance.activeView).toBe('team-plan');
    expect(fixture.nativeElement.querySelector('#team-plan').hidden).toBe(false);
  });

  it('calculates DQM4 stats through the game-specific tool', async () => {
    window.history.replaceState(null, '', '#dqm4-max-stats');
    await TestBed.configureTestingModule({ imports: [AppComponent] }).compileComponents();
    const fixture = TestBed.createComponent(AppComponent);
    fixture.detectChanges();
    await vi.waitFor(() => expect(fixture.componentInstance.dqm4Data).toBeDefined());
    fixture.detectChanges();
    const tool = fixture.nativeElement.querySelector('#dqm4-max-stats') as HTMLElement;
    expect(tool.hidden).toBe(false);
    const size = tool.querySelector('#dqm4-size') as HTMLSelectElement;
    size.value = 'large';
    size.dispatchEvent(new Event('change'));
    fixture.detectChanges();
    tool.querySelector('button')!.click();
    await fixture.whenStable();
    fixture.detectChanges();
    expect(tool.textContent).toContain('Tactical Genius');
    expect(tool.querySelector('.stat-grid')!.textContent).toContain('1704');
    const talent = tool.querySelector('#dqm4-talent-0') as HTMLInputElement;
    talent.value = 'booster iv hp';
    talent.dispatchEvent(new Event('input'));
    fixture.detectChanges();
    talent.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }));
    await fixture.whenStable();
    fixture.detectChanges();
    const calculator = fixture.debugElement.query(By.directive(Dqm4MaxStatsComponent)).componentInstance as Dqm4MaxStatsComponent;
    expect(calculator.talentSlots[0]).toEqual({ talentId: 115, points: 200 });
    await fixture.whenStable();
    expect((tool.querySelector('#dqm4-talent-points-0') as HTMLInputElement).value).toBe('200');
    tool.querySelector('button')!.click();
    await fixture.whenStable();
    fixture.detectChanges();
    expect(tool.querySelector('.stat-grid')!.textContent).toContain('1904');
    const dialog = tool.querySelector('#dqm4-stat-breakdown') as HTMLDialogElement;
    dialog.showModal = vi.fn(() => { dialog.open = true; });
    dialog.close = vi.fn(() => { dialog.open = false; });
    (tool.querySelector('[aria-controls="dqm4-stat-breakdown"]') as HTMLButtonElement).click();
    fixture.detectChanges();
    expect(tool.querySelector('[aria-label="Total talent stat boosts"] dd')!.textContent).toBe('+200');
  });

  it('searches DQM3 max-stat monsters by keyboard and updates the selected profile', async () => {
    window.history.replaceState(null, '', '#monster-finder');
    await TestBed.configureTestingModule({ imports: [AppComponent] }).compileComponents();
    const fixture = TestBed.createComponent(AppComponent);
    fixture.detectChanges();
    const tool = fixture.nativeElement.querySelector('#monster-finder') as HTMLElement;
    const input = tool.querySelector('#stat-monster') as HTMLInputElement;
    input.value = 'slime king';
    input.dispatchEvent(new Event('input'));
    fixture.detectChanges();
    const option = tool.querySelector('[role="option"]')!.textContent!.trim();
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }));
    fixture.detectChanges();
    const calculator = fixture.debugElement.query(By.directive(MaxStatsComponent)).componentInstance as MaxStatsComponent;
    expect(calculator.name).toBe(option);
    expect(tool.querySelector('#stat-result-heading')!.textContent).toBe(option);
    tool.querySelector('button')!.click();
    fixture.detectChanges();
    expect(calculator.result?.name).toBe(option);
  });

  it('shows personality cap changes immediately and uses them in the DQM4 calculation', async () => {
    window.history.replaceState(null, '', '#dqm4-max-stats');
    await TestBed.configureTestingModule({ imports: [AppComponent] }).compileComponents();
    const fixture = TestBed.createComponent(AppComponent);
    fixture.detectChanges();
    await vi.waitFor(() => expect(fixture.componentInstance.dqm4Data).toBeDefined());
    fixture.detectChanges();
    const tool = fixture.nativeElement.querySelector('#dqm4-max-stats') as HTMLElement;
    const calculator = fixture.debugElement.query(By.directive(Dqm4MaxStatsComponent)).componentInstance as Dqm4MaxStatsComponent;
    const monsterInput = tool.querySelector('#dqm4-stat-monster') as HTMLInputElement;
    monsterInput.value = 'slime king';
    monsterInput.dispatchEvent(new Event('input'));
    fixture.detectChanges();
    const selectedName = tool.querySelector('[role="option"]')!.textContent!.trim();
    monsterInput.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }));
    fixture.detectChanges();
    expect(calculator.monster?.name).toBe(selectedName);
    expect(tool.querySelector('#dqm4-stat-result-heading')!.textContent).toBe(selectedName);
    calculator.calculate();
    const baseline = calculator.result!.hp!;
    const input = tool.querySelector('#dqm4-personality') as HTMLInputElement;
    input.value = 'DRU';
    input.dispatchEvent(new Event('input'));
    fixture.detectChanges();
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }));
    fixture.detectChanges();
    const changes = () => Array.from(tool.querySelectorAll('.personality-stats > div'),
      cell => `${cell.querySelector('dt')!.textContent} ${cell.querySelector('dd')!.textContent}`);
    expect(changes()).toEqual(['HP +200', 'MP -100', 'ATK 0', 'DEF 0', 'AGI -100', 'WIS 0']);
    expect(calculator.result).toBeUndefined();
    calculator.calculate();
    expect(calculator.result!.hp).toBe(baseline + 200);
    input.value = 'professional';
    input.dispatchEvent(new Event('input'));
    fixture.detectChanges();
    expect(changes()).toEqual(['HP 0', 'MP 0', 'ATK 0', 'DEF 0', 'AGI 0', 'WIS 0']);
  });

  it('plans a DQM4 team and lists recipes from the header navigation', async () => {
    window.history.replaceState(null, '', '#dqm4-team');
    await TestBed.configureTestingModule({ imports: [AppComponent] }).compileComponents();
    const fixture = TestBed.createComponent(AppComponent);
    fixture.detectChanges();
    await vi.waitFor(() => expect(fixture.componentInstance.dqm4Data).toBeDefined());
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    const element = fixture.nativeElement as HTMLElement;
    const monsters = fixture.componentInstance.dqm4Data!.monsters;
    const byId = new Map(monsters.map(monster => [monster.id, monster]));
    const direct = (monster: { id: number }, pair: typeof monsters[number]['breedingPairs'][number]) => pair.parent1.monsterId !== null &&
      pair.parent2.monsterId !== null && pair.parent1.monsterId !== pair.parent2.monsterId && !pair.minPlusTotal &&
      pair.parent1.monsterId !== monster.id && pair.parent2.monsterId !== monster.id;
    const target = monsters.find(monster => monster.breedingPairs.some(pair => direct(monster, pair)))!;
    const recipe = target.breedingPairs.find(pair => direct(target, pair))!;
    const parents = [byId.get(recipe.parent1.monsterId!)!, byId.get(recipe.parent2.monsterId!)!];
    const page = element.querySelector('#dqm4-team') as HTMLElement;
    expect(page.hidden).toBe(false);
    expect(element.querySelector('.site-nav a[aria-current="page"]')!.textContent).toContain('Team planner');
    const pick = (id: string, name: string) => {
      const input = page.querySelector(`#${id}`) as HTMLInputElement;
      input.value = name;
      input.dispatchEvent(new Event('input'));
      fixture.detectChanges();
      (input.closest('.add-row')!.querySelector('button') as HTMLButtonElement).click();
      fixture.detectChanges();
    };
    pick('dqm4-planner-available', parents[0].name);
    pick('dqm4-planner-available', parents[1].name);
    pick('dqm4-planner-target', target.name);
    Array.from(page.querySelectorAll<HTMLButtonElement>('button')).find(button => button.textContent?.includes('Create team plan'))!.click();
    fixture.detectChanges();
    const card = page.querySelector('.plan-card') as HTMLElement;
    expect(card.textContent).toContain(target.name);
    expect(card.textContent).toContain('READY TO SYNTHESIZE');
    expect(card.textContent).toContain(parents[0].name);

    (element.querySelector('.site-nav a[href="#dqm4-paths"]') as HTMLAnchorElement).click();
    await fixture.whenStable();
    fixture.detectChanges();
    const paths = element.querySelector('#dqm4-paths') as HTMLElement;
    expect(paths.hidden).toBe(false);
    const targetInput = paths.querySelector('#dqm4-path-target') as HTMLInputElement;
    targetInput.value = target.name;
    targetInput.dispatchEvent(new Event('input'));
    fixture.detectChanges();
    Array.from(paths.querySelectorAll<HTMLButtonElement>('button')).find(button => button.textContent?.includes('Find synthesis paths'))!.click();
    fixture.detectChanges();
    expect(paths.textContent).toContain(`${target.breedingPairs.length} RECIPES FOR`);
    window.history.replaceState(null, '', window.location.pathname);
  });

  it('opens a synthesis path monster in a details panel without leaving the page', async () => {
    window.history.replaceState(null, '', '#dark-prince-path');
    await TestBed.configureTestingModule({ imports: [AppComponent] }).compileComponents();
    const fixture = TestBed.createComponent(AppComponent);
    fixture.detectChanges();
    await vi.waitFor(() => expect(fixture.componentInstance.dqm3Loaded).toBe(true));
    const paths = fixture.debugElement.query(By.directive(SynthesisPathComponent)).componentInstance as SynthesisPathComponent;
    paths.lookup.emit(27);
    fixture.detectChanges();
    expect(fixture.componentInstance.activeView).toBe('dark-prince-path');
    expect(fixture.nativeElement.querySelector('#dark-prince-path').hidden).toBe(false);
    expect(document.querySelector('#dqm3-detail-heading')!.textContent).toContain('Dark Slime');
    window.history.replaceState(null, '', window.location.pathname);
  });

  it.each([['dqm3', '#dqm3-talents'], ['dqm4', '#dqm4-talents']] as const)(
    'opens %s talent unlocks, swaps to a linked skill in place, and goes back', async (game, talentsPage) => {
      window.history.replaceState(null, '', talentsPage);
      await TestBed.configureTestingModule({ imports: [AppComponent] }).compileComponents();
      const fixture = TestBed.createComponent(AppComponent);
      fixture.detectChanges();
      await vi.waitFor(() => expect(game === 'dqm3' ? fixture.componentInstance.dqm3Loaded : fixture.componentInstance.dqm4Data).toBeTruthy());
      fixture.detectChanges();
      const page = fixture.nativeElement.querySelector(talentsPage) as HTMLElement;
      expect(page.hidden).toBe(false);
      const search = page.querySelector(`#${game}-talent-search`) as HTMLInputElement;
      search.value = 'Slimer';
      search.dispatchEvent(new Event('input'));
      fixture.detectChanges();
      Array.from(page.querySelectorAll<HTMLButtonElement>('tbody .row-button')).find(button => button.textContent?.trim() === 'Slimer')!.click();
      fixture.detectChanges();
      const drawers = () => Array.from(document.querySelectorAll<HTMLElement>('app-detail-drawer'));
      expect(drawers()).toHaveLength(1);
      expect(drawers()[0].querySelector('h3')!.textContent).toContain('Slimer');
      expect(drawers()[0].querySelector('.drawer-back')).toBeNull();
      const unlocks = Array.from(drawers()[0].querySelectorAll('.link-list li')).map(item => item.textContent ?? '');
      expect(unlocks[0]).toContain('3 TP');
      expect(unlocks[0]).toContain('Frizz');
      expect(unlocks[0]).toContain('Fire');
      expect(unlocks[7]).toContain('100 TP');
      expect(unlocks[7]).toContain('Trait');

      Array.from(drawers()[0].querySelectorAll<HTMLButtonElement>('.monster-link')).find(button => button.textContent?.trim() === 'Frizz')!.click();
      fixture.detectChanges();
      expect(fixture.componentInstance.activeView).toBe(talentsPage.slice(1));
      expect(drawers()).toHaveLength(1);
      expect(drawers()[0].querySelector('h3')!.textContent).toContain('Frizz');
      expect(drawers()[0].textContent).toContain('Slimer');

      (drawers()[0].querySelector('.drawer-back') as HTMLButtonElement).click();
      fixture.detectChanges();
      expect(drawers()).toHaveLength(1);
      expect(drawers()[0].querySelector('h3')!.textContent).toContain('Slimer');
      expect(drawers()[0].querySelector('.drawer-back')).toBeNull();
      window.history.replaceState(null, '', window.location.pathname);
    });

  it('opens a team planner monster over the planner and closes it when changing pages', async () => {
    window.history.replaceState(null, '', '#team-plan');
    await TestBed.configureTestingModule({ imports: [AppComponent] }).compileComponents();
    const fixture = TestBed.createComponent(AppComponent);
    fixture.detectChanges();
    const team = fixture.debugElement.query(By.directive(TeamPlannerComponent)).componentInstance as TeamPlannerComponent;
    team.lookup.emit('KingSlime');
    fixture.detectChanges();
    expect(fixture.componentInstance.activeView).toBe('team-plan');
    expect(document.querySelector('app-detail-drawer')!.textContent).toContain('MPass');
    (fixture.nativeElement.querySelector('.site-nav a[href="#breeding-plan"]') as HTMLAnchorElement).click();
    fixture.detectChanges();
    expect(document.querySelector('app-detail-drawer')).toBeNull();
    window.history.replaceState(null, '', window.location.pathname);
  });
});
