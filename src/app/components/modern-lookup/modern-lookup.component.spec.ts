import { TestBed } from '@angular/core/testing';
import { describe, expect, it } from 'vitest';
import { ModernMonster } from '../../data/dark-prince';
import talents from '../../data/talents.json';
import traits from '../../data/traits.json';
import { monsters } from '../max-stats/max-stats';
import { ModernLookupComponent } from './modern-lookup.component';

const rankOrder = ['G', 'F', 'E', 'D', 'C', 'B', 'A', 'S', 'X'];

async function render(records: ModernMonster[] = monsters) {
  await TestBed.configureTestingModule({ imports: [ModernLookupComponent] }).compileComponents();
  const fixture = TestBed.createComponent(ModernLookupComponent);
  fixture.componentRef.setInput('monsters', records);
  fixture.componentRef.setInput('talents', talents);
  fixture.componentRef.setInput('traits', traits);
  fixture.detectChanges();
  const element = fixture.nativeElement as HTMLElement;
  const chip = (label: string) => Array.from(element.querySelectorAll<HTMLButtonElement>('.chip'))
    .find(button => button.textContent?.trim() === label)!;
  return { fixture, component: fixture.componentInstance, element, chip };
}

describe('ModernLookupComponent', () => {
  it('sorts by family, then rank, by default', async () => {
    const { component } = await render();
    const rows = component.rows();
    expect(rows).toHaveLength(monsters.length);
    for (let index = 1; index < rows.length; index++) {
      const previous = rows[index - 1];
      const current = rows[index];
      expect(previous.type).toBeLessThanOrEqual(current.type);
      if (previous.type === current.type) expect(rankOrder.indexOf(previous.rank)).toBeLessThanOrEqual(rankOrder.indexOf(current.rank));
    }
  });

  it('combines family, rank, and acquisition filters and sorts by a stat column', async () => {
    const { fixture, component, element, chip } = await render();
    chip('Dragon').click();
    chip('Slime').click();
    chip('C').click();
    chip('Scout').click();
    fixture.detectChanges();
    const filtered = component.rows();
    expect(filtered).toHaveLength(9);
    for (const monster of filtered) {
      expect([1, 2]).toContain(monster.type);
      expect(monster.rank).toBe('C');
      expect(monster.acquisition).toContain('scout');
    }
    expect(element.querySelector('[role="status"]')!.textContent).toContain(`Showing ${filtered.length} of ${monsters.length}`);

    Array.from(element.querySelectorAll<HTMLButtonElement>('th .sort-button')).find(button => button.textContent?.includes('HP'))!.click();
    fixture.detectChanges();
    const hp = component.rows().map(monster => Number(monster.maxStat.hp));
    expect(hp).toEqual([...hp].sort((a, b) => b - a));
    expect(element.querySelector('th[aria-sort="descending"]')!.textContent).toContain('HP');

    (element.querySelector('.text-button') as HTMLButtonElement).click();
    fixture.detectChanges();
    expect(component.rows()).toHaveLength(monsters.length);
  });

  it('keeps unavailable stats last in either direction and opens details from a row', async () => {
    const withMissing = [...monsters.slice(0, 3), { ...monsters[3], maxStat: { ...monsters[3].maxStat, hp: null } }];
    const { fixture, component, element } = await render(withMissing as ModernMonster[]);
    component.sort.select('hp');
    expect(component.rows().at(-1)!.id).toBe(monsters[3].id);
    component.sort.flip();
    expect(component.rows().at(-1)!.id).toBe(monsters[3].id);

    fixture.detectChanges();
    (element.querySelector('tbody tr') as HTMLElement).click();
    fixture.detectChanges();
    const heading = document.querySelector('#dqm3-detail-heading')!;
    expect(heading.textContent).toContain(component.rows()[0].name);
    (document.querySelector('.drawer-close') as HTMLButtonElement).click();
    fixture.detectChanges();
    expect(document.querySelector('app-detail-drawer')).toBeNull();
  });
});
