import { ChangeDetectionStrategy, Component, DestroyRef, ElementRef, computed, inject, input, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { APP_LOCALE } from '../../core/configs/locale.config';
import type { ChildSex } from '../family/family.model';
import { GROWTH_CHART } from './measurements.config';
import type { EnrichedMeasurement, GrowthMetric } from './measurements.model';
import { WHO_GROWTH } from './who-growth.data';
import { ageInDays, centileCurve, lmsAt, percentileFromZ, zScore } from './who-growth.util';

const PAD = { left: 40, right: 14, top: 22, bottom: 28 } as const;

interface ChartPoint { x: number; y: number; label: string; }

/** Графік росту дитини поверх норм ВООЗ: смуги 3–97 і 15–85 перцентилів, медіана й виміри. */
@Component({
  selector: 'app-growth-chart',
  imports: [RouterLink],
  templateUrl: './growth-chart.component.html',
  styleUrl: './growth-chart.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class GrowthChart {
  readonly childName = input('');
  readonly birthDate = input<string | null>(null);
  readonly sex = input<ChildSex | null>(null);
  readonly measurements = input<readonly EnrichedMeasurement[]>([]);
  readonly metrics = GROWTH_CHART.metrics;
  readonly metric = signal<GrowthMetric>('weight');
  /** Ширина графіка дорівнює ширині картки: підписи лишаються звичайного розміру на будь-якому екрані. */
  readonly width = signal<number>(GROWTH_CHART.defaultWidth);
  readonly height = computed(() => (this.width() < GROWTH_CHART.wideFrom ? GROWTH_CHART.heightNarrow : GROWTH_CHART.heightWide));
  readonly pad = PAD;

  constructor() {
    const host = inject(ElementRef<HTMLElement>).nativeElement as HTMLElement;
    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(([entry]) => {
      // Ширина картки мінус її внутрішні відступи й рамка.
      const width = Math.round(entry.contentRect.width) - GROWTH_CHART.panelInsetPx;
      if (width > 0) this.width.set(width);
    });
    observer.observe(host);
    inject(DestroyRef).onDestroy(() => observer.disconnect());
  }

  private readonly meta = computed(() => GROWTH_CHART.metrics.find((item) => item.value === this.metric())!);
  private readonly number = computed(() => new Intl.NumberFormat(APP_LOCALE, { maximumFractionDigits: this.meta().digits }));
  private readonly date = new Intl.DateTimeFormat(APP_LOCALE, { day: 'numeric', month: 'long', timeZone: 'UTC' });

  /** Виміри обраного показника з віком у днях. */
  private readonly points = computed(() => {
    const birth = this.birthDate();
    if (!birth) return [];
    const key = this.metric() === 'weight' ? 'weightKg' : this.metric() === 'height' ? 'heightCm' : 'headCircumferenceCm';
    return this.measurements()
      .filter((item) => item[key] != null)
      .map((item) => ({ ageDays: ageInDays(birth, item.measuredAt), value: item[key] as number, measuredAt: item.measuredAt }))
      .filter((item) => item.ageDays >= 0 && item.ageDays <= GROWTH_CHART.maxDays)
      .sort((a, b) => a.ageDays - b.ageDays);
  });

  readonly chart = computed(() => {
    const sex = this.sex();
    const birth = this.birthDate();
    if (!sex || !birth) return null;
    const table = WHO_GROWTH[this.metric()][sex];
    const todayDays = ageInDays(birth, new Date().toISOString());
    const lastDays = Math.max(todayDays, ...this.points().map((point) => point.ageDays), 0);
    const months = Math.min(24, Math.max(GROWTH_CHART.minMonths, Math.ceil(lastDays / GROWTH_CHART.daysPerMonth) + GROWTH_CHART.aheadMonths));
    const maxDays = Math.min(GROWTH_CHART.maxDays, Math.round(months * GROWTH_CHART.daysPerMonth));
    const { z } = GROWTH_CHART;
    const curves = {
      p3: centileCurve(table, z.p3, maxDays), p15: centileCurve(table, z.p15, maxDays), p50: centileCurve(table, z.p50, maxDays),
      p85: centileCurve(table, z.p85, maxDays), p97: centileCurve(table, z.p97, maxDays),
    };
    const values = [...curves.p3.map((p) => p.value), ...curves.p97.map((p) => p.value), ...this.points().map((p) => p.value)];
    const span = Math.max(...values) - Math.min(...values);
    const yMin = Math.min(...values) - span * 0.04;
    const yMax = Math.max(...values) + span * 0.04;
    const W = this.width();
    const H = this.height();
    const x = (days: number) => PAD.left + (days / maxDays) * (W - PAD.left - PAD.right);
    const y = (value: number) => H - PAD.bottom - ((value - yMin) / (yMax - yMin)) * (H - PAD.top - PAD.bottom);
    const line = (curve: { ageDays: number; value: number }[]) => curve.map((p, i) => `${i ? 'L' : 'M'}${x(p.ageDays).toFixed(1)} ${y(p.value).toFixed(1)}`).join(' ');
    const band = (low: typeof curves.p3, high: typeof curves.p3) =>
      `${line(high)} ${[...low].reverse().map((p) => `L${x(p.ageDays).toFixed(1)} ${y(p.value).toFixed(1)}`).join(' ')} Z`;

    const step = (months <= 6 ? 1 : months <= 12 ? 2 : 3) * (W < GROWTH_CHART.wideFrom && months > 6 ? 2 : 1);
    const xTicks = Array.from({ length: Math.floor(months / step) + 1 }, (_, i) => i * step)
      .map((month) => ({ x: x(month * GROWTH_CHART.daysPerMonth), label: month === 0 ? '0' : `${month} міс` }));
    const yStep = niceStep((yMax - yMin) / 4);
    const yTicks: { y: number; label: string }[] = [];
    for (let v = Math.ceil(yMin / yStep) * yStep; v <= yMax; v += yStep) yTicks.push({ y: y(v), label: this.number().format(v) });

    const unit = this.meta().unit;
    const dots: ChartPoint[] = this.points().map((point) => {
      const percentile = percentileFromZ(zScore(point.value, lmsAt(table, point.ageDays)));
      return {
        x: x(point.ageDays), y: y(point.value),
        label: `${this.date.format(new Date(point.measuredAt))}: ${this.number().format(point.value)} ${unit} — ${percentile}-й перцентиль`,
      };
    });
    const last = this.points().at(-1);
    const lastPercentile = last ? percentileFromZ(zScore(last.value, lmsAt(table, last.ageDays))) : null;
    return {
      outer: band(curves.p3, curves.p97),
      inner: band(curves.p15, curves.p85),
      median: line(curves.p50),
      child: dots.length > 1 ? dots.map((d, i) => `${i ? 'L' : 'M'}${d.x.toFixed(1)} ${d.y.toFixed(1)}`).join(' ') : null,
      dots,
      xTicks,
      yTicks,
      lastLabel: last ? `${this.number().format(last.value)} ${unit} · ${lastPercentile}-й` : null,
      summary: last && lastPercentile !== null
        ? `${this.meta().label} ${this.number().format(last.value)} ${unit} (${this.date.format(new Date(last.measuredAt))}) — ${lastPercentile}-й перцентиль${lastPercentile < 3 || lastPercentile > 97 ? ': поза межами 3–97-го, варто обговорити з лікарем.' : ': у межах норми ВООЗ.'}`
        : `Ще немає вимірів: «${this.meta().label.toLowerCase()}» з’явиться на графіку після першого запису.`,
    };
  });
}

/** Крок сітки 1, 2 або 5 × 10ⁿ, найближчий до бажаного. */
function niceStep(raw: number): number {
  const power = Math.pow(10, Math.floor(Math.log10(raw)));
  const unit = raw / power;
  return (unit < 1.5 ? 1 : unit < 3.5 ? 2 : 5) * power;
}
