import { Directive, ElementRef, afterNextRender, inject } from '@angular/core';

/** Ставить фокус на поле, щойно форма з’явилась: атрибут `autofocus` діє лише при завантаженні сторінки. */
@Directive({ selector: '[appAutofocus]' })
export class AutofocusDirective {
  constructor() {
    const element = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
    afterNextRender(() => element.focus({ preventScroll: true }));
  }
}
