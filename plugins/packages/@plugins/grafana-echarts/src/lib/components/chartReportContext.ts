import { type EChartsType } from 'lib/echarts/echarts';
import { type ChartContext, type ChartModule } from 'lib/echarts/charts/types';
import { createContext, type RefObject } from 'react';

/** What the chart report of the Renderer reads from the chart on screen (`renderer.102`). */
export interface ChartReportSource {
  chart: RefObject<EChartsType | null>;
  chartModule: ChartModule;
  chartContext: ChartContext;
  /** The chart shows a legend (`renderer.107`). */
  legendShown: boolean;
}

/** Called with the source of each draw. The listener must be stable. */
export type ChartReportListener = (source: ChartReportSource) => void;

/** The listener of the host. Grafana gives no listener, so the default does nothing. */
export const ChartReportContext = createContext<ChartReportListener>(() => {});
