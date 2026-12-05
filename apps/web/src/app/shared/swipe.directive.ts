import { DestroyRef, Directive, ElementRef, inject, output } from '@angular/core';
import { SWIPE } from './swipe.config';

/**
 * Свайп рядка пальцем: вправо — `swipeRight`, вліво — `swipeLeft`. Лише для дотику:
 * мишею й клавіатурою ті самі дії робляться кнопками в рядку. Вертикальна прокрутка не заважає.
 */
@Directive({
  selector: '[appSwipe]',
  host: {
    style: 'touch-action: pan-y',
    '(pointerdown)': 'start($event)',
    '(pointermove)': 'move($event)',
    '(pointerup)': 'end()',
    '(pointercancel)': 'reset()',
  },
})
export class SwipeDirective {
  readonly swipeLeft = output<void>();
  readonly swipeRight = output<void>();
  private readonly host = inject(ElementRef<HTMLElement>).nativeElement as HTMLElement;
  private origin: { x: number; y: number; id: number } | null = null;
  private dx = 0;
  private active = false;
  private justSwiped = false;

  constructor() {
    // Дотик, що закінчив свайп, не має ще й натиснути кнопку в рядку.
    const swallowClick = (event: MouseEvent) => {
      if (!this.justSwiped) return;
      this.justSwiped = false;
      event.preventDefault();
      event.stopPropagation();
    };
    this.host.addEventListener('click', swallowClick, true);
    inject(DestroyRef).onDestroy(() => this.host.removeEventListener('click', swallowClick, true));
  }

  start(event: PointerEvent): void {
    if (event.pointerType === 'mouse') return;
    this.origin = { x: event.clientX, y: event.clientY, id: event.pointerId };
    this.dx = 0;
    this.active = false;
  }

  move(event: PointerEvent): void {
    if (!this.origin || event.pointerId !== this.origin.id) return;
    const dx = event.clientX - this.origin.x;
    const dy = event.clientY - this.origin.y;
    if (!this.active) {
      if (Math.abs(dy) > SWIPE.startPx && Math.abs(dy) > Math.abs(dx)) {
        this.origin = null;
        return;
      }
      if (Math.abs(dx) < SWIPE.startPx) return;
      this.active = true;
      try {
        // Палець може вийти за межі рядка: тримаємо жест за ним. Якщо вказівник уже зник — не страшно.
        this.host.setPointerCapture?.(event.pointerId);
      } catch {
        // Без захоплення жест працює, поки палець над рядком.
      }
    }
    this.dx = dx;
    this.host.style.transition = 'none';
    this.host.style.transform = `translateX(${dx * SWIPE.resistance}px)`;
    this.host.dataset['swipe'] = Math.abs(dx) >= SWIPE.thresholdPx ? (dx > 0 ? 'right' : 'left') : '';
  }

  end(): void {
    if (this.active && Math.abs(this.dx) >= SWIPE.thresholdPx) {
      this.justSwiped = true;
      if (this.dx > 0) this.swipeRight.emit();
      else this.swipeLeft.emit();
      setTimeout(() => { this.justSwiped = false; }, SWIPE.resetMs * 2);
    }
    this.reset();
  }

  reset(): void {
    this.origin = null;
    this.active = false;
    this.dx = 0;
    const reduce = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
    this.host.style.transition = reduce ? 'none' : `transform ${SWIPE.resetMs}ms ease`;
    this.host.style.transform = '';
    delete this.host.dataset['swipe'];
  }
}
