import { DOCUMENT } from '@angular/common';
import {
  afterNextRender, afterRenderEffect, Component, ElementRef, inject, input, OnDestroy, output, viewChild,
} from '@angular/core';
import { DrawerHistory } from '../../shared/drawer-history';

@Component({
  selector: 'app-detail-drawer',
  templateUrl: './detail-drawer.component.html',
  styleUrl: './detail-drawer.component.scss',
})
export class DetailDrawerComponent implements OnDestroy {
  readonly heading = input.required<string>();
  readonly headingId = input.required<string>();
  readonly overline = input('');
  readonly closed = output<void>();
  readonly history = inject(DrawerHistory);
  private readonly headingElement = viewChild.required<ElementRef<HTMLElement>>('headingElement');
  private readonly document = inject(DOCUMENT);
  private readonly opener = this.document.activeElement as HTMLElement | null;
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;

  constructor() {
    // Render over the current page even when the page that owns this panel is hidden.
    afterNextRender(() => this.document.body.appendChild(this.host));
    afterRenderEffect(() => {
      this.heading();
      this.headingElement().nativeElement.focus({ preventScroll: true });
    });
  }

  close(): void {
    this.history.clear();
    this.closed.emit();
  }

  ngOnDestroy(): void {
    // Once moved to <body>, the panel is no longer removed along with its owning page.
    this.host.remove();
    if (this.opener?.isConnected && this.opener.offsetParent !== null) this.opener.focus({ preventScroll: true });
  }
}
