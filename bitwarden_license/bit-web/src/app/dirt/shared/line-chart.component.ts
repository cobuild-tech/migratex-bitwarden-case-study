import {
  ChangeDetectionStrategy,
  OnDestroy,
  Component,
  input,
  viewChild,
  ElementRef,
  effect,
  signal,
  afterNextRender,
  untracked,
} from "@angular/core";
import { Chart, ChartConfiguration, ChartDataset } from "chart.js";

import {
  buildLineChartOptions,
  ChartConfig,
  LineData,
  mapLinesToDatasets,
} from "./line-chart-options";

export type { ChartConfig, LineData } from "./line-chart-options";

@Component({
  selector: "line-chart",
  templateUrl: "./line-chart.component.html",
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class LineChartComponent implements OnDestroy {
  readonly chart = signal<Chart | null>(null);
  readonly chartCanvas = viewChild.required<ElementRef<HTMLCanvasElement>>("chartCanvas");

  readonly lines = input<LineData[]>([]);
  readonly configuration = input<ChartConfig>({
    xAxisType: "default",
  });

  constructor() {
    afterNextRender(() => {
      this.initChart(this.lines(), this.configuration());
    });

    effect(() => {
      const configuration = this.configuration();
      const chart = untracked(() => this.chart());
      if (!chart) {
        return;
      }
      chart.options = this.buildOptions(configuration);
      chart.update();
    });

    effect(() => {
      const lineData = this.lines();
      const chart = untracked(() => this.chart());
      if (!chart) {
        return;
      }
      chart.data.datasets = this.mapLinesToDatasetObjects(lineData);
      chart.update();
    });
  }

  ngOnDestroy(): void {
    this.chart()?.destroy();
  }

  private initChart(lineData: LineData[], configuration: ChartConfig): void {
    const canvas = this.chartCanvas().nativeElement;
    const ctx = canvas.getContext("2d");

    if (!ctx) {
      return;
    }

    const config: ChartConfiguration<"line"> = {
      type: "line",
      data: {
        datasets: this.mapLinesToDatasetObjects(lineData),
      },
      options: this.buildOptions(configuration),
    };

    this.chart.set(new Chart(ctx, config));
  }

  private buildOptions(
    configuration: ChartConfig,
  ): NonNullable<ChartConfiguration<"line">["options"]> {
    return buildLineChartOptions(configuration);
  }

  private mapLinesToDatasetObjects(lines: LineData[]): ChartDataset<"line">[] {
    return mapLinesToDatasets(lines);
  }
}
