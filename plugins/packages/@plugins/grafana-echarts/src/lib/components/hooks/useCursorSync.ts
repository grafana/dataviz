import { DashboardCursorSync } from '@grafana/schema';
import { usePanelContext } from '@grafana/ui';
import { timeAtPixel } from 'lib/echarts/annotationGestures';
import { type EChartsType } from 'lib/echarts/echarts';
import { CROSSHAIR_COLOR } from 'lib/echarts/tooltip/option';
import { type SyncedTooltip } from 'lib/echarts/tooltip/types';
import { readGridRect, type Rect } from 'lib/echarts/touchNav';
import { connectCursorSync, type CursorSync } from 'lib/grafana/cursorSync';
import { type CSSProperties, type RefObject, useEffect, useRef } from 'react';
import { type EChartsTooltipController } from '../tooltip/types';

const SCROLLBAR_WIDTH = 16;

export const CURSOR_SYNC_LINE_STYLE: CSSProperties = {
  position: 'absolute',
  top: 0,
  left: 0,
  width: 1,
  display: 'none',
  pointerEvents: 'none',
  backgroundImage: `repeating-linear-gradient(to bottom, ${CROSSHAIR_COLOR} 0 4px, transparent 4px 6px)`,
};

interface Options {
  tooltip: Pick<EChartsTooltipController, 'state' | 'showSynced' | 'hideSynced'>;
  syncedTooltip?: SyncedTooltip;
  showTooltip: boolean;
  width: number;
  height: number;
}

export function useCursorSync(
  chart: EChartsType | null,
  containerRef: RefObject<HTMLElement | null>,
  lineRef: RefObject<HTMLElement | null>,
  { tooltip, syncedTooltip, showTooltip, width, height }: Options
): void {
  const { eventBus, sync } = usePanelContext();
  const latest = useRef({ tooltip, syncedTooltip, showTooltip, sync });
  useEffect(() => {
    latest.current = { tooltip, syncedTooltip, showTooltip, sync };
  });
  const grid = useRef<Rect | null | undefined>(undefined);
  const connection = useRef<{ cursorSync: CursorSync; hide: () => void } | null>(null);

  useEffect(() => {
    grid.current = undefined;
    connection.current?.hide();
  }, [chart, syncedTooltip, width, height]);

  const pinned = tooltip.state.pinned;
  useEffect(() => {
    if (!pinned) {
      connection.current?.cursorSync.clear();
    }
  }, [pinned]);

  useEffect(() => {
    const line = lineRef.current;
    const container = containerRef.current;
    if (!chart || !line || !container || eventBus == null) {
      return;
    }
    const zr = chart.getZr();
    let inside = false;
    const isPinned = () => latest.current.tooltip.state.pinned;

    const hide = () => {
      line.style.display = 'none';
      latest.current.tooltip.hideSynced();
    };

    const show = (time: number, mode: DashboardCursorSync) => {
      if (inside || isPinned() || chart.isDisposed()) {
        return;
      }
      grid.current ??= readGridRect(chart);
      const rect = grid.current;
      const x: unknown = chart.convertToPixel({ xAxisIndex: 0 }, time);
      if (!rect || typeof x !== 'number' || !Number.isFinite(x) || x < rect.x || x > rect.x + rect.width) {
        hide();
        return;
      }
      line.style.height = `${rect.height}px`;
      line.style.transform = `translate(${Math.round(x)}px, ${rect.y}px)`;
      line.style.display = 'block';

      const box = container.getBoundingClientRect();
      const left = box.left + rect.x;
      const top = box.top + rect.y;
      const visible =
        left >= 0 &&
        top >= 0 &&
        left + rect.width <= window.innerWidth - SCROLLBAR_WIDTH &&
        top + rect.height <= window.innerHeight - SCROLLBAR_WIDTH;
      const { tooltip, syncedTooltip, showTooltip } = latest.current;
      const model = mode === DashboardCursorSync.Tooltip && showTooltip && visible ? syncedTooltip?.(time) : null;
      if (model) {
        tooltip.showSynced(model, { x: box.left + x, y: top + rect.height / 2 });
      } else {
        tooltip.hideSynced();
      }
    };

    const cursorSync = connectCursorSync(eventBus, () => latest.current.sync?.() ?? DashboardCursorSync.Off, {
      hover: show,
      clear: hide,
    });
    connection.current = { cursorSync, hide };

    const onMove = (event: { offsetX: number; offsetY: number }) => {
      inside = true;
      hide();
      if (isPinned()) {
        return;
      }
      const time = timeAtPixel(chart, event.offsetX, event.offsetY);
      if (time == null) {
        cursorSync.clear();
      } else {
        cursorSync.hover(time);
      }
    };
    const onOut = () => {
      inside = false;
      if (!isPinned()) {
        cursorSync.clear();
      }
    };
    const onScroll = () => latest.current.tooltip.hideSynced();

    zr.on('mousemove', onMove);
    zr.on('globalout', onOut);
    window.addEventListener('scroll', onScroll, true);
    return () => {
      if (!chart.isDisposed()) {
        zr.off('mousemove', onMove);
        zr.off('globalout', onOut);
      }
      window.removeEventListener('scroll', onScroll, true);
      cursorSync.dispose();
      connection.current = null;
      hide();
    };
  }, [chart, containerRef, eventBus, lineRef]);
}
