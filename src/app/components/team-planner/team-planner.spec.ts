import { TestBed } from '@angular/core/testing';
import { describe, expect, it } from 'vitest';
import { planBreedingGuide } from './team-planner';
import { TeamPlannerComponent } from './team-planner.component';

describe('team breeding guide', () => {
  it('counts duplicate ingredients when a recipe uses the same monster twice', () => {
    const complete = planBreedingGuide(['Slime', 'Slime'], ['KingSlime'], true).targets[0];
    expect(complete.canBreed).toBe(true);
    expect(complete.steps).toEqual([{ baseMonster: 'Slime', mateMonster: 'Slime', offspringMonster: 'KingSlime' }]);
    expect(complete.stepRuns).toEqual([1]);
    expect(complete.resourceSummary.find(item => item.monsterName === 'Slime')).toMatchObject({
      startingAvailable: 2, consumed: 2, shortage: 0,
    });

    const incomplete = planBreedingGuide(['Slime'], ['KingSlime'], true).targets[0];
    expect(incomplete.canBreed).toBe(false);
    expect(incomplete.resourceSummary.find(item => item.monsterName === 'Slime')?.shortage).toBe(1);
  });

  it('preserves inventory after a failed target and consumes it after success', () => {
    const targets = planBreedingGuide(['Slime', 'Copycat'], ['KingSlime', 'HaloSlime'], true).targets;
    expect(targets[0].canBreed).toBe(false);
    expect(targets[1].canBreed).toBe(true);
    expect(targets[1].steps).toEqual([{ baseMonster: 'Slime', mateMonster: 'Copycat', offspringMonster: 'HaloSlime' }]);

    const spent = planBreedingGuide(['Slime', 'Slime', 'Copycat'], ['KingSlime', 'HaloSlime'], true).targets;
    expect(spent[0].canBreed).toBe(true);
    expect(spent[1].canBreed).toBe(false);
  });

  it('reserves completed targets rather than using them for later targets', () => {
    const targets = planBreedingGuide(['Slime', 'Slime', 'MetalDrak'], ['KingSlime', 'MetalKing'], true).targets;
    expect(targets[0].canBreed).toBe(true);
    expect(targets[1].canBreed).toBe(false);
  });

  it('plans intermediate monsters before their consumers', () => {
    const result = planBreedingGuide(['Slime', 'Slime', 'MetalDrak'], ['MetalKing'], true).targets[0];
    expect(result.canBreed).toBe(true);
    expect(result.steps).toEqual([
      { baseMonster: 'Slime', mateMonster: 'Slime', offspringMonster: 'KingSlime' },
      { baseMonster: 'KingSlime', mateMonster: 'MetalDrak', offspringMonster: 'MetalKing' },
    ]);
  });

  it('refreshes an existing breeding guide as ingredients and intermediate results enter the paddock', () => {
    const fixture = TestBed.createComponent(TeamPlannerComponent);
    fixture.detectChanges();
    const planner = fixture.componentInstance;
    planner.availableMonsters = [];
    planner.direct = true;
    const enterMonster = (inputId: string, name: string) => {
      const input = fixture.nativeElement.querySelector(`#${inputId}`) as HTMLInputElement;
      input.value = name;
      input.dispatchEvent(new Event('input'));
      fixture.detectChanges();
      input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }));
      fixture.detectChanges();
    };
    const addAvailable = (name: string) => enterMonster('team-available', name);
    enterMonster('team-target', 'MetalKing');
    fixture.nativeElement.querySelector('.button--primary').click();
    fixture.detectChanges();
    expect(planner.result!.targets[0].canBreed).toBe(false);
    addAvailable('Slime');
    addAvailable('Slime');
    addAvailable('MetalDrak');
    expect(planner.result!.targets[0].canBreed).toBe(true);
    expect(planner.result!.targets[0].steps.map(step => step.offspringMonster)).toEqual(['KingSlime', 'MetalKing']);
    addAvailable('KingSlime');
    expect(planner.result!.targets[0].steps.map(step => step.offspringMonster)).toEqual(['MetalKing']);
    addAvailable('MetalKing');
    expect(planner.result!.targets[0].steps).toEqual([]);
    fixture.nativeElement.querySelector('[aria-label="Remove available MetalKing"]').click();
    fixture.detectChanges();
    expect(planner.result!.targets[0].steps.map(step => step.offspringMonster)).toEqual(['MetalKing']);
    expect(fixture.nativeElement.querySelectorAll('.plan-step').length).toBe(1);
  });

  it('displays each breeding result in its own numbered section', () => {
    const fixture = TestBed.createComponent(TeamPlannerComponent);
    fixture.componentInstance.result = planBreedingGuide(['Slime', 'Slime', 'MetalDrak'], ['MetalKing'], true);
    fixture.detectChanges();
    const sections = Array.from(fixture.nativeElement.querySelectorAll('.plan-step')) as HTMLElement[];
    expect(sections.map(section => section.querySelector('h5 button')!.textContent!.trim())).toEqual(['KingSlime', 'MetalKing']);
    expect(sections.map(section => section.querySelector('.recipe-number')!.textContent!.trim())).toEqual(['1', '2']);
    expect(sections[0].querySelector('.recipe-row')!.textContent!.replace(/\s+/g, '')).toContain('Slime+Slime=KingSlime');
    expect(sections[1].querySelector('.recipe-row')!.textContent!.replace(/\s+/g, '')).toContain('KingSlime+MetalDrak=MetalKing');
    expect(sections[0].textContent).toContain('1 time(s)');
  });

  it('resolves family ingredients and provides suggestions when unavailable', () => {
    const available = planBreedingGuide(['Slime', 'Catapila'], ['Snaily'], false).targets[0];
    expect(available.canBreed).toBe(true);
    expect(available.steps).toEqual([{ baseMonster: 'Slime', mateMonster: 'Catapila', offspringMonster: 'Snaily' }]);

    const overridden = planBreedingGuide(['Slime', 'GiantMoth'], ['Snaily'], false).targets[0];
    expect(overridden.canBreed).toBe(false);

    const missing = planBreedingGuide(['Slime'], ['Snaily'], false).targets[0];
    expect(missing.canBreed).toBe(false);
    expect(missing.missing.some(item => item.monsterName === 'Any BUG family monster' && item.suggestions.length > 0)).toBe(true);
  });

  it('does not report success when the chosen family pair has a specific overriding recipe', () => {
    const targets = planBreedingGuide(['GulpBeast', 'Copycat'], ['Skullroo', 'SuperTen'], false).targets;
    expect(targets[0].canBreed).toBe(false);
    expect(targets[0].recipeConflicts).toContain('GulpBeast + Copycat produces SuperTen instead of Skullroo.');
    expect(targets[1].canBreed).toBe(true);
  });

  it('rejects invalid input and recognizes an already-owned target', () => {
    expect(() => planBreedingGuide([], [], true)).toThrow();
    expect(() => planBreedingGuide(['missing'], ['Slime'], true)).toThrow();
    expect(planBreedingGuide(['slime'], ['SLIME'], true).targets[0]).toMatchObject({
      targetMonster: 'Slime', canBreed: true, steps: [],
    });
  });
});
