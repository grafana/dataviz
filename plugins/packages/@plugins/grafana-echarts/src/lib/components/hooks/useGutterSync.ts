import { DashboardCursorSync } from '@grafana/schema';
import { usePanelContext } from '@grafana/ui';
import { type EChartsType } from 'lib/echarts/echarts';
import { getPlotSpan } from 'lib/echarts/plotArea';
import { getGutterPadding, type Gutter, GutterEvent, type GutterReport, NO_GUTTER } from 'lib/grafana/gutterSync';
import { type RefObject, useEffect, useId, useRef, useState } from 'react';

const widest = (a: Gutter, b: Gutter): Gutter => ({
  left: Math.max(a.left, b.left),
  right: Math.max(a.right, b.right),
});

/**
 * Aligns the plot of the chart with the plots of the other ECharts panels of the dashboard, so their x axes start
 * and end at the same screen positions. Returns the padding of the chart area (`box`). The y axis labels of each
 * panel set the gutter that its plot needs. Each panel sends its gutter on the event bus of the dashboard
 * (`GutterEvent`), and the panels use the widest one.
 *
 * Only with the dashboard setting "Shared crosshair" or "Shared tooltip" (`PanelContext.sync`), so the setting and
 * its keyboard shortcut also control the alignment. The chart reads the setting when it draws.
 * https://grafana.com/docs/grafana/latest/dashboards/build-dashboards/modify-dashboard-settings/
 *
 * `chartContext`, `width` and `height` are the values that change the plot of the panel.
 */
export function useGutterSync(
  chart: EChartsType | null,
  box: RefObject<HTMLElement | null>,
  chartContext: unknown,
  width: number,
  height: number
): Gutter {
  const { eventBus, sync } = usePanelContext();
  const id = useId();
  const [gutter, setGutter] = useState(NO_GUTTER);
  // The widest gutter that the chart reported for these values. The padding changes the width of the chart, and
  // thus can change its gutter. A report that can only grow makes sure that the panels stop to send reports.
  const reported = useRef(NO_GUTTER);
  useEffect(() => {
    reported.current = NO_GUTTER;
  }, [chartContext, width, height]);
  // A host can give a new `sync` function with each render. A ref keeps the subscription for all renders.
  const syncRef = useRef(sync);
  useEffect(() => {
    syncRef.current = sync;
  }, [sync]);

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
        send({ id, x0: 0, x1: 0, ...NO_GUTTER });
      }
      apply();
    };
    const measure = () => {
      const span = getPlotSpan(chart);
      const element = box.current;
      // shortcut: the chart reads the setting only when it draws, upgrade when `PanelContext` tells a change of it.
      if (!span || !element || (syncRef.current?.() ?? DashboardCursorSync.Off) === DashboardCursorSync.Off) {
        leave();
        return;
      }
      // A classic scrollbar is between the chart and the right edge of the chart area.
      const scrollbar = Math.max(0, element.offsetWidth - element.clientWidth);
      // Whole pixels: the padding keeps the canvas on the pixel grid, and the plots align to 1 px.
      natural = { left: Math.round(span.x), right: Math.round(chart.getWidth() - span.x - span.width) + scrollbar };
      reported.current = widest(reported.current, natural);
      const rect = element.getBoundingClientRect();
      const next = { id, x0: Math.round(rect.left), x1: Math.round(rect.right), ...reported.current };
      if (!own || (['x0', 'x1', 'left', 'right'] as const).some((key) => own?.[key] !== next[key])) {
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
