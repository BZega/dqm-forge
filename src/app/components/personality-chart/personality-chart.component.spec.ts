import { TestBed } from '@angular/core/testing';
import { describe, expect, it } from 'vitest';
import { PersonalityChartComponent } from './personality-chart.component';

describe('PersonalityChartComponent', () => {
  it('shows ++, +, and − marks by stat and filters by raised and protected stats', async () => {
    await TestBed.configureTestingModule({ imports: [PersonalityChartComponent] }).compileComponents();
    const fixture = TestBed.createComponent(PersonalityChartComponent);
    fixture.detectChanges();
    const element = fixture.nativeElement as HTMLElement;
    const headers = Array.from(element.querySelectorAll('thead th')).map(cell => cell.textContent?.trim());
    expect(headers).toEqual(['Personality ▲', 'HP', 'MP', 'ATK', 'DEF', 'AGI', 'WIS']);
    const drudge = Array.from(element.querySelectorAll('tbody tr')).find(row => row.querySelector('th')?.textContent === 'Drudge')!;
    expect(Array.from(drudge.querySelectorAll('td span[aria-hidden="true"]')).map(cell => cell.textContent)).toEqual(['++', '−', '', '', '−', '']);
    expect(drudge.querySelector('td')!.textContent).toContain('+200');

    const chips = Array.from(element.querySelectorAll<HTMLButtonElement>('.chip'));
    chips.filter(chip => chip.textContent?.trim() === 'ATK')[0].click();
    fixture.detectChanges();
    expect(fixture.componentInstance.rows().map(row => row.name)).toEqual(['Daredevil', 'Optimist', 'Trailblazer']);
    chips.filter(chip => chip.textContent?.trim() === 'AGI')[1].click();
    fixture.detectChanges();
    expect(fixture.componentInstance.rows().map(row => row.name)).toEqual(['Daredevil', 'Trailblazer']);
  });
});
