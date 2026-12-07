import { Component, computed, effect, ElementRef, input, model, output, signal, untracked, viewChildren } from '@angular/core';

export interface SearchOption<T> {
  value: T;
  label: string;
}

@Component({
  selector: 'app-searchable-select',
  templateUrl: './searchable-select.component.html',
  styleUrl: './searchable-select.component.scss',
})
export class SearchableSelectComponent<T extends string | number | null> {
  readonly options = input.required<readonly SearchOption<T>[]>();
  readonly inputId = input.required<string>();
  readonly placeholder = input('Type to search...');
  readonly disabled = input(false);
  readonly emptyValue = input<T>();
  readonly value = model.required<T>();
  readonly clearOnSelect = input(false);
  readonly selected = output<T>();

  readonly text = signal('');
  readonly query = signal('');
  readonly isOpen = signal(false);
  readonly activeIndex = signal(0);
  readonly listId = computed(() => `${this.inputId()}-options`);
  readonly filtered = computed(() => {
    const words = this.query().trim().toLowerCase().split(/\s+/);
    return this.options().filter(option => words.every(word => option.label.toLowerCase().includes(word)));
  });
  readonly activeId = computed(() => this.isOpen() && this.filtered()[this.activeIndex()]
    ? `${this.listId()}-${this.activeIndex()}` : null);
  private readonly optionElements = viewChildren<ElementRef<HTMLElement>>('optionElement');

  constructor() {
    effect(() => {
      const value = this.value();
      const options = this.options();
      const current = untracked(this.text);
      // Clearing an unresolved selection must not erase the search being typed.
      if (value === this.emptyValue() && untracked(this.isOpen) && current &&
        !options.some(option => option.label.toLowerCase() === current.trim().toLowerCase())) return;
      this.text.set(options.find(option => option.value === value)?.label ?? '');
    });
    effect(() => {
      if (this.disabled()) this.close();
    });
  }

  open(): void {
    if (this.disabled()) return;
    this.query.set('');
    this.activeIndex.set(Math.max(0, this.options().findIndex(option => option.value === this.value())));
    this.isOpen.set(true);
  }

  onInput(text: string): void {
    this.text.set(text);
    this.query.set(text);
    this.isOpen.set(true);
    const match = this.options().find(option => option.label.toLowerCase() === text.trim().toLowerCase());
    this.activeIndex.set(match ? this.filtered().findIndex(option => option.value === match.value) : 0);
    if (match) this.value.set(match.value);
    else {
      const empty = this.emptyValue();
      if (empty !== undefined) this.value.set(empty);
    }
  }

  choose(option: SearchOption<T>): void {
    this.value.set(option.value);
    this.close();
    const empty = this.emptyValue();
    if (this.clearOnSelect() && empty !== undefined) {
      this.value.set(empty);
      this.text.set('');
    }
    this.selected.emit(option.value);
  }

  close(): void {
    this.isOpen.set(false);
    this.query.set('');
    this.text.set(this.options().find(option => option.value === this.value())?.label ?? '');
  }

  onKeydown(event: KeyboardEvent): void {
    if (event.key === 'Escape' && this.isOpen()) {
      event.preventDefault();
      event.stopPropagation();
      this.close();
    } else if (event.key === 'Tab') {
      this.close();
    } else if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      if (!this.isOpen()) {
        this.open();
      } else {
        const direction = event.key === 'ArrowDown' ? 1 : -1;
        this.activeIndex.update(index => Math.max(0, Math.min(this.filtered().length - 1, index + direction)));
      }
      this.optionElements()[this.activeIndex()]?.nativeElement.scrollIntoView?.({ block: 'nearest' });
    } else if (event.key === 'Enter' && this.isOpen()) {
      event.preventDefault();
      const option = this.filtered()[this.activeIndex()];
      if (option) this.choose(option);
    }
  }
}
