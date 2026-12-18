import { BusEventWithPayload } from '@grafana/data';

/** The space in pixels between the edge of the panel and the plot, on each side. */
export interface Gutter {
  left: number;
  right: number;
}

export const NO_GUTTER: Gutter = { left: 0, right: 0 };

/** The gutter that the plot of one panel needs, and the position of the panel in the dashboard. */
export interface GutterReport extends Gutter {
  /** The panel that sends the report. */
  id: string;
  /** The screen position in pixels of the left edge of the panel. */
  x: number;
  /** The width in pixels of the panel, with a legend on the right of the chart. */
  width: number;
}

/** The smallest part of the panel width that the plot keeps. */
const MIN_PLOT_SHARE = 0.5;

/**
 * True when a plot with these gutters keeps the smallest part of the panel width. A panel with a smaller plot
 * does not align: the purpose of the alignment is to compare plots, and a plot this small shows too little.
 */
export const plotFits = (width: number, { left, right }: Gutter): boolean =>
  width - left - right >= width * MIN_PLOT_SHARE;

/**
 * A panel tells the other ECharts panels of the dashboard which gutter its plot needs. The event bus of a dashboard
 * sends each event to all its panels. Each panel plugin has its own bundle, and the bus finds an event by its
 * `type`, so the event goes from one plugin to another.
 * https://grafana.com/developers/plugin-tools/how-to-guides/panel-plugins/subscribe-events
 */
export class GutterEvent extends BusEventWithPayload<GutterReport> {
  static type = 'grafana-echarts-gutter';
}

/**
 * The padding that moves the plot of a panel to the plot edges of the panels of its column: the panels with the
 * same left edge and the same width, to 1 px. `natural` is the gutter of the plot with no padding, and `own` is the report
 * of the panel. The plots of a column then have one position and one width. No padding when the plot does not
 * fit (`plotFits`): the panel keeps its own plot.
 */
export function getGutterPadding(natural: Gutter, own: GutterReport, peers: Iterable<GutterReport>): Gutter {
  let { left, right } = own;
  for (const peer of peers) {
    // To 1 px: the left edges of two panels of a column can round to different pixels.
    if (Math.abs(peer.x - own.x) <= 1 && Math.abs(peer.width - own.width) <= 1) {
      left = Math.max(left, peer.left);
      right = Math.max(right, peer.right);
    }
  }
  return plotFits(own.width, { left, right }) ? { left: left - natural.left, right: right - natural.right } : NO_GUTTER;
}
