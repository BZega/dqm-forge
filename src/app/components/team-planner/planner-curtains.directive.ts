import { DOCUMENT } from '@angular/common';
import { ChangeDetectorRef, Directive, HostListener, OnInit, computed, inject, signal } from '@angular/core';

@Directive({
  selector: '[appPlannerCurtains]',
  exportAs: 'plannerCurtains',
  host: { '[class.curtain-layout]': 'isLayout()' },
})
export class PlannerCurtainsDirective implements OnInit {
  private readonly document = inject(DOCUMENT);
  private readonly changeDetector = inject(ChangeDetectorRef);
  private readonly active = signal(false);
  private readonly desktop = signal(false);
  private opener: HTMLButtonElement | undefined;
  private panel: HTMLElement | undefined;
  readonly open = signal<'paddock' | 'targets' | null>(null);
  readonly isLayout = computed(() => this.active() && this.desktop());

  ngOnInit(): void {
    this.resize();
  }

  @HostListener('window:resize')
  resize(): void {
    this.desktop.set(this.document.documentElement.clientWidth >= 900);
    if (!this.desktop()) this.close(false);
  }

  activate(valid: boolean, headingId: string): void {
    if (!valid) return;
    this.active.set(true);
    this.close(false);
    this.changeDetector.detectChanges();
    this.document.getElementById(headingId)?.focus({ preventScroll: true });
  }

  toggle(side: 'paddock' | 'targets', opener: HTMLButtonElement, panel: HTMLElement): void {
    if (this.open() === side) {
      this.close();
      return;
    }
    this.opener = opener;
    this.panel = panel;
    this.open.set(side);
    this.changeDetector.detectChanges();
    const input = panel.querySelector<HTMLInputElement>('input:not(:disabled)');
    (input ?? panel).focus({ preventScroll: true });
  }

  close(restoreFocus = true): void {
    const wasOpen = this.open() !== null;
    this.open.set(null);
    if (wasOpen) this.changeDetector.detectChanges();
    if (restoreFocus) this.opener?.focus({ preventScroll: true });
    this.opener = undefined;
    this.panel = undefined;
  }

  @HostListener('document:click', ['$event'])
  outsideClick(event: Event): void {
    const target = event.target;
    if (!this.isLayout() || !this.open() || !(target instanceof Node) ||
      this.panel?.contains(target) || this.opener?.contains(target)) return;
    this.close(false);
  }

  @HostListener('keydown.escape', ['$event'])
  escape(event: Event): void {
    if (!this.isLayout() || !this.open() || event.defaultPrevented) return;
    event.preventDefault();
    event.stopPropagation();
    this.close();
  }

  @HostListener('window:hashchange')
  navigate(): void {
    this.close(false);
  }
}
