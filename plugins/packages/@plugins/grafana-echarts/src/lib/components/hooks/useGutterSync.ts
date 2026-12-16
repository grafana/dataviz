import { DashboardCursorSync } from '@grafana/schema';
import { usePanelContext } from '@grafana/ui';
import { type EChartsType } from 'lib/echarts/echarts';
import { getPlotRect } from 'lib/echarts/plotArea';
import {
  getGutterPadding,
  type Gutter,
  GutterEvent,
  type GutterReport,
  NO_GUTTER,
  plotFits,
} from 'lib/grafana/gutterSync';
import { type RefObject, useEffect, useId, useRef, useState } from 'react';

const widest = (a: Gutter, b: Gutter): Gutter => ({
  left: Math.max(a.left, b.left),
  right: Math.max(a.right, b.right),
});

interface Layout {
  /** The data and the options of the chart. */
  chartContext: unknown;
  /** The size of the chart area (`box`). */
  width: number;
  height: number;
  /** The width of the panel: the chart area, and a legend on its right. */
  panelWidth: number;
}

/**
 * Aligns the plot of the chart with the plots of the other ECharts panels of its dashboard column (the panels
 * with the same left edge and the same width), so their x axes start and end at the same screen positions.
 * Returns the padding of the chart area (`box`). The y axis labels of each panel set the gutter that its plot
 * needs. Each panel sends its gutter on the event bus of the dashboard (`GutterEvent`), and the panels of a
 * column use the widest one.
 *
 * Only with the dashboard setting "Shared crosshair" or "Shared tooltip" (`PanelContext.sync`), so the setting and
 * its keyboard shortcut also control the alignment. The chart reads the setting when it draws.
 * https://grafana.com/docs/grafana/latest/dashboards/build-dashboards/modify-dashboard-settings/
 */
export function useGutterSync(
  chart: EChartsType | null,
  box: RefObject<HTMLElement | null>,
  { chartContext, width, height, panelWidth }: Layout
): Gutter {
  const { eventBus, sync } = usePanelContext();
  const id = useId();
  const [gutter, setGutter] = useState(NO_GUTTER);
  // The widest gutter that the chart reported for this layout. The padding changes the width of the chart, and
  // thus can change its gutter. A report that can only grow makes sure that the panels stop to send reports.
  const reported = useRef(NO_GUTTER);
  useEffect(() => {
    reported.current = NO_GUTTER;
  }, [chartContext, width, height, panelWidth]);
  // The values of the last render, for the listeners below, which stay for all renders. A host can give a new
  // `sync` function with each render.
  const latest = useRef({ sync, width, panelWidth });
  useEffect(() => {
    latest.current = { sync, width, panelWidth };
  });

  // A host with no cursor sync, for example the Renderer, has no panels to align.
  const canSync = sync != null;
  useEffect(() => {
    if (!chart || !canSync) {
      return undefined;
    }
    const peers = new Map<string, GutterReport>();
    let own: GutterReport | undefined;
    let natural = NO_GUTTER;
    const apply = () => {
      const next = own ? getGutterPadding(natural, own, peers.values()) : NO_GUTTER;
      setGutter((prior) => (prior.left === next.left && prior.right === next.right ? prior : next));
    };
    const send = (report: GutterReport) => eventBus.publish(new GutterEvent(report));
    const leave = () => {
      if (own) {
        own = undefined;
        send({ id, x: 0, width: 0, ...NO_GUTTER });
      }
      apply();
    };
    const measure = () => {
      const plot = getPlotRect(chart, true);
      const element = box.current;
      const { sync: cursorSync, width: areaWidth, panelWidth: fullWidth } = latest.current;
      // shortcut: the chart reads the setting and the position of the panel only when it draws, so a change of the
      // setting, or a panel that moves with no change of its size, shows after the next draw. Upgrade when
      // `PanelContext` tells these changes.
      if (!plot || !element || (cursorSync?.() ?? DashboardCursorSync.Off) === DashboardCursorSync.Off) {
        leave();
        return;
      }
      // A classic scrollbar is between the chart and the right edge of the chart area.
      const scrollbar = Math.max(0, element.offsetWidth - element.clientWidth);
      // A legend on the right of the chart area is a part of the right gutter, so the plots of a column have one
      // width. Whole pixels: the padding keeps the canvas on the pixel grid, and the plots align to 1 px.
      natural = {
        left: Math.round(plot.x),
        right: Math.round(chart.getWidth() - plot.x - plot.width + fullWidth - areaWidth) + scrollbar,
      };
      // A panel whose own plot is too small does not set the plot of the other panels.
      if (!plotFits(fullWidth, natural)) {
        leave();
        return;
      }
      reported.current = widest(reported.current, natural);
      const next = { id, x: Math.round(element.getBoundingClientRect().left), width: fullWidth, ...reported.current };
      if (!own || (['x', 'width', 'left', 'right'] as const).some((key) => own?.[key] !== next[key])) {
        own = next;
        send(own);
      }
      apply();
    };
    const subscription = eventBus.getStream(GutterEvent).subscribe(({ payload }) => {
      if (payload.id === id) {
        return;
      }
      const isNew = !peers.has(payload.id);
      // Before the answer: the bus calls the other panel at once, and that panel answers a panel it does not know.
      peers.set(payload.id, payload);
      // A panel that this panel did not know also does not know this panel.
      if (isNew && own) {
        send(own);
      }
      apply();
    });
    // https://echarts.apache.org/en/api.html#events.finished
    chart.on('finished', measure);
    return () => {
      // A disposed chart has no listeners (see `useBrushTimeZoom`).
      if (!chart.isDisposed()) {
        chart.off('finished', measure);
      }
      subscription.unsubscribe();
      leave();
    };
  }, [chart, box, eventBus, id, canSync]);

  return gutter;
}
