import { ComponentFixture, TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it } from 'vitest';
import { SearchableSelectComponent } from './searchable-select.component';

describe('SearchableSelectComponent', () => {
  let fixture: ComponentFixture<SearchableSelectComponent<string | number | null>>;
  let input: HTMLInputElement;

  beforeEach(async () => {
    await TestBed.configureTestingModule({ imports: [SearchableSelectComponent] }).compileComponents();
    fixture = TestBed.createComponent(SearchableSelectComponent);
    fixture.componentRef.setInput('inputId', 'test-picker');
    fixture.componentRef.setInput('options', [
      { value: null, label: '' },
      { value: 1, label: 'King Slime' },
      { value: 2, label: 'King Bubble Slime' },
      ...Array.from({ length: 580 }, (_, index) => ({ value: index + 3, label: `Monster ${index}` })),
    ]);
    fixture.componentRef.setInput('value', 1);
    fixture.componentRef.setInput('emptyValue', null);
    fixture.detectChanges();
    input = fixture.nativeElement.querySelector('input');
  });

  const type = (text: string) => {
    input.value = text;
    input.dispatchEvent(new Event('input'));
    fixture.detectChanges();
  };
  const key = (key: string) => {
    const event = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true });
    input.dispatchEvent(event);
    fixture.detectChanges();
    return event;
  };

  it('filters a long list by case-insensitive words and selects with arrow keys and Enter', () => {
    input.focus();
    type('sLiMe kING');
    const options = fixture.nativeElement.querySelectorAll('[role="option"]') as NodeListOf<HTMLElement>;
    expect(Array.from(options, option => option.textContent?.trim())).toEqual(['King Slime', 'King Bubble Slime']);
    expect(fixture.componentInstance.value()).toBeNull();
    expect(input.value).toBe('sLiMe kING');
    expect(input.getAttribute('aria-expanded')).toBe('true');
    key('ArrowDown');
    expect(input.getAttribute('aria-activedescendant')).toBe(options[1].id);
    expect(key('Enter').defaultPrevented).toBe(true);
    expect(fixture.componentInstance.value()).toBe(2);
    expect(input.value).toBe('King Bubble Slime');
    expect(input.getAttribute('aria-expanded')).toBe('false');
    expect(document.activeElement).toBe(input);
  });

  it('does not select a stale option when no matches are found', () => {
    type('unknown monster');
    expect(fixture.nativeElement.textContent).toContain('No matches found.');
    expect(input.getAttribute('aria-activedescendant')).toBeNull();
    key('ArrowDown');
    key('Enter');
    expect(fixture.componentInstance.value()).toBeNull();
    expect(input.value).toBe('unknown monster');
    key('Escape');
    expect(input.value).toBe('');
    expect(input.getAttribute('aria-expanded')).toBe('false');
  });

  it('selects a clicked option without blurring and responds to an external reset', () => {
    type('bubble');
    const option = fixture.nativeElement.querySelector('[role="option"]') as HTMLElement;
    const mouse = new MouseEvent('mousedown', { bubbles: true, cancelable: true });
    option.dispatchEvent(mouse);
    expect(mouse.defaultPrevented).toBe(true);
    option.click();
    fixture.detectChanges();
    expect(fixture.componentInstance.value()).toBe(2);
    fixture.componentRef.setInput('value', null);
    fixture.detectChanges();
    expect(input.value).toBe('');
  });

  it('closes on Tab without trapping focus and restores a required selection on Escape', () => {
    fixture.componentRef.setInput('emptyValue', undefined);
    fixture.detectChanges();
    type('bubble');
    expect(fixture.componentInstance.value()).toBe(1);
    expect(key('Escape').defaultPrevented).toBe(true);
    expect(input.value).toBe('King Slime');
    input.focus();
    fixture.componentInstance.open();
    fixture.detectChanges();
    expect(key('Tab').defaultPrevented).toBe(false);
    expect(input.getAttribute('aria-expanded')).toBe('false');
  });

  it('preserves exact name resolution and clears the text when a planner consumes the selection', () => {
    type('king bubble slime');
    expect(fixture.componentInstance.value()).toBe(2);
    fixture.componentRef.setInput('value', null);
    fixture.detectChanges();
    expect(input.value).toBe('');
    fixture.componentRef.setInput('disabled', true);
    fixture.detectChanges();
    expect(input.disabled).toBe(true);
    expect(input.getAttribute('aria-expanded')).toBe('false');
  });

  it('keeps an exact typed name selected on Enter even when another substring match comes first', () => {
    fixture.componentRef.setInput('options', [
      { value: 3, label: 'Dark King Slime' }, { value: 1, label: 'King Slime' },
    ]);
    fixture.detectChanges();
    type('king slime');
    expect(input.getAttribute('aria-activedescendant')).toBe('test-picker-options-1');
    key('Enter');
    expect(fixture.componentInstance.value()).toBe(1);
    expect(input.value).toBe('King Slime');
  });

  it('clears the visible text and value when confirming a partial search in planner mode', () => {
    fixture.componentRef.setInput('clearOnSelect', true);
    const selections: (string | number | null)[] = [];
    fixture.componentInstance.selected.subscribe(value => selections.push(value));
    fixture.detectChanges();
    type('king sli');
    key('Enter');
    expect(selections).toEqual([1]);
    expect(fixture.componentInstance.value()).toBeNull();
    expect(input.value).toBe('');
    expect(input.getAttribute('aria-expanded')).toBe('false');
    key('Enter');
    expect(selections).toEqual([1]);
    type('king slime typo');
    key('Enter');
    expect(selections).toEqual([1]);
    type('KING SLIME');
    key('Enter');
    expect(selections).toEqual([1, 1]);
    expect(input.value).toBe('');
    type('bubble');
    fixture.nativeElement.querySelector('[role="option"]').click();
    fixture.detectChanges();
    expect(selections).toEqual([1, 1, 2]);
    expect(fixture.componentInstance.value()).toBeNull();
    expect(input.value).toBe('');
  });
});
