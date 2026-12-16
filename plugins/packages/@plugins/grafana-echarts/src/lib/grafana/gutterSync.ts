import { BusEventWithPayload } from '@grafana/data';

/** The space in pixels between the chart area and the plot, on each side. */
export interface Gutter {
  left: number;
  right: number;
}

export const NO_GUTTER: Gutter = { left: 0, right: 0 };

/** The gutter that the plot of one panel needs, and the screen position of its chart area. */
export interface GutterReport extends Gutter {
  /** The panel that sends the report. */
  id: string;
  /** The screen position in pixels of the left and the right edge of the chart area. */
  x0: number;
  x1: number;
}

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
 * The padding that moves the plot of a panel to the plot edges of the other panels. `natural` is the gutter of
 * the plot with no padding, and `own` is the report of the panel. The left edges align between the chart areas
 * that start at the same screen position, and the right edges between those that end at the same position.
 */
export function getGutterPadding(natural: Gutter, own: GutterReport, peers: Iterable<GutterReport>): Gutter {
  let { left, right } = own;
  for (const peer of peers) {
    if (peer.x0 === own.x0) {
      left = Math.max(left, peer.left);
    }
    if (peer.x1 === own.x1) {
      right = Math.max(right, peer.right);
    }
  }
  return { left: left - natural.left, right: right - natural.right };
}
