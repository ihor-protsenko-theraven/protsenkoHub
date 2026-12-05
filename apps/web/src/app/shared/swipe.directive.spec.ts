import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { SWIPE } from './swipe.config';
import { SwipeDirective } from './swipe.directive';

@Component({
  imports: [SwipeDirective],
  template: `<div appSwipe (swipeLeft)="left = left + 1" (swipeRight)="right = right + 1"><button (click)="clicks = clicks + 1">Дія</button></div>`,
})
class Host {
  left = 0;
  right = 0;
  clicks = 0;
}

function pointer(el: Element, type: string, x: number, y = 0, pointerType = 'touch') {
  el.dispatchEvent(new PointerEvent(type, { clientX: x, clientY: y, pointerId: 1, pointerType, bubbles: true }));
}

describe('SwipeDirective', () => {
  function setup() {
    const fixture = TestBed.createComponent(Host);
    fixture.detectChanges();
    const row = (fixture.nativeElement as HTMLElement).querySelector('[appSwipe]')!;
    return { host: fixture.componentInstance, row };
  }

  it('fires right and left swipes past the threshold and swallows the click that ends a swipe', () => {
    const { host, row } = setup();
    pointer(row, 'pointerdown', 10);
    pointer(row, 'pointermove', 10 + SWIPE.thresholdPx + 5);
    pointer(row, 'pointerup', 10 + SWIPE.thresholdPx + 5);
    row.querySelector('button')!.click();
    expect(host.right).toBe(1);
    expect(host.clicks).toBe(0);

    pointer(row, 'pointerdown', 200);
    pointer(row, 'pointermove', 200 - SWIPE.thresholdPx - 5);
    pointer(row, 'pointerup', 200 - SWIPE.thresholdPx - 5);
    expect(host.left).toBe(1);
  });

  it('ignores short moves, vertical scrolls and the mouse', () => {
    const { host, row } = setup();
    pointer(row, 'pointerdown', 10);
    pointer(row, 'pointermove', 40);
    pointer(row, 'pointerup', 40);
    pointer(row, 'pointerdown', 10, 0);
    pointer(row, 'pointermove', 12, 120);
    pointer(row, 'pointerup', 12, 120);
    pointer(row, 'pointerdown', 10, 0, 'mouse');
    pointer(row, 'pointermove', 200, 0, 'mouse');
    pointer(row, 'pointerup', 200, 0, 'mouse');
    expect(host.left + host.right).toBe(0);
  });
});
