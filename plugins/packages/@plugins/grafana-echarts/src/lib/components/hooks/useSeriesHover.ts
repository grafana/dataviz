import { DashboardCursorSync } from '@grafana/schema';
import { usePanelContext } from '@grafana/ui';
import { type ECElementEvent } from 'echarts/core';
import { type ChartContext, type ChartModule } from 'lib/echarts/charts/types';
import { type EChartsType } from 'lib/echarts/echarts';
import { createSeriesHoverPublisher } from 'lib/grafana/seriesHover';
import { type RefObject, useEffect, useRef } from 'react';

interface Options {
  chartModule: ChartModule;
  chartContext: ChartContext;
  pinned: boolean;
}

export function useSeriesHover(
  chart: EChartsType | null,
  containerRef: RefObject<HTMLElement | null>,
  { chartModule, chartContext, pinned }: Options
): void {
  const { eventBus, sync } = usePanelContext();
  const latest = useRef({ chartModule, chartContext, pinned, sync });
  useEffect(() => {
    latest.current = { chartModule, chartContext, pinned, sync };
  });

  const settleRef = useRef<(() => void) | null>(null);
  useEffect(() => {
    settleRef.current?.();
  }, [pinned]);

  useEffect(() => {
    const container = containerRef.current;
    if (!chart || !container || eventBus == null) {
      return;
    }
    const zr = chart.getZr();
    const publish = createSeriesHoverPublisher(eventBus, () => latest.current.sync?.() ?? DashboardCursorSync.Off);
    let hovered: string | null = null;
    let touching = false;
    let scheduled = false;

    const settle = () => {
      scheduled = false;
      if (!latest.current.pinned) {
        publish(hovered);
      }
    };
    const hover = (label: string | null) => {
      if (touching) {
        return;
      }
      hovered = label;
      if (!scheduled) {
        scheduled = true;
        queueMicrotask(settle);
      }
    };

    const onMark = ({ componentType, seriesName }: ECElementEvent) => {
      const { chartModule, chartContext } = latest.current;
      const isLegendSeries =
        componentType === 'series' &&
        seriesName != null &&
        chartModule.getLegendHighlightTargets?.(chartContext, seriesName).length;
      hover(isLegendSeries ? seriesName : null);
    };
    const onLeave = () => hover(null);
    const onTouchStart = () => {
      touching = true;
    };
    const onTouchEnd = () => {
      setTimeout(() => {
        touching = false;
      }, 0);
    };

    settleRef.current = settle;
    zr.on('mousemove', onLeave);
    zr.on('globalout', onLeave);
    chart.on('mouseout', onLeave);
    chart.on('mouseover', onMark);
    chart.on('mousemove', onMark);
    container.addEventListener('touchstart', onTouchStart, true);
    container.addEventListener('touchend', onTouchEnd, true);
    container.addEventListener('touchcancel', onTouchEnd, true);
    return () => {
      settleRef.current = null;
      if (!chart.isDisposed()) {
        zr.off('mousemove', onLeave);
        zr.off('globalout', onLeave);
        chart.off('mouseout', onLeave);
        chart.off('mouseover', onMark);
        chart.off('mousemove', onMark);
      }
      container.removeEventListener('touchstart', onTouchStart, true);
      container.removeEventListener('touchend', onTouchEnd, true);
      container.removeEventListener('touchcancel', onTouchEnd, true);
      hovered = null;
      publish(null);
    };
  }, [chart, containerRef, eventBus]);
}
