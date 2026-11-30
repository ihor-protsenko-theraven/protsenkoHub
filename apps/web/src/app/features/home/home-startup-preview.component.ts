import { DatePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import type { CachedHomePreview } from '../../core/models/home-startup.model';

@Component({
  selector: 'app-home-startup-preview',
  imports: [DatePipe],
  templateUrl: './home-startup-preview.component.html',
  styleUrl: './home-startup-preview.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class HomeStartupPreview {
  readonly preview = input.required<CachedHomePreview>();
}
