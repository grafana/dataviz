import { debug, LOG_LEVELS } from 'development';
import { type ChartContext, type EChartBuildOption } from 'lib/echarts/charts/types';
import { type EChartsType } from 'lib/echarts/echarts';
import { applyGeoView, type GeoViewState, readLiveGeoView } from 'lib/echarts/geo/liveView';
import { buildPanelChartOption } from 'lib/echarts/options/panelOption';
import {
  type LiveForceLayout,
  prepareForceStart,
  readLiveForceLayout,
  restoreForcePositions,
} from 'lib/echarts/relations/options/forcePositions';
import {
  type InteractedRelationsView,
  readLiveRelationsView,
  type RelationsViewState,
} from 'lib/echarts/relations/options/view';
import { applyForceLayoutHoverFade } from 'lib/echarts/relations/forceHoverFade';
import {
  getParallelAxesKey,
  type ParallelSelectionState,
  recordParallelSelection,
  restoreParallelSelections,
} from 'lib/echarts/parallelSelection';
import { applyTreemapBreadcrumb, restoreTreemapRoot } from 'lib/echarts/treemapDrillDown';
import { DISABLE_TIME_BRUSH_ACTION, ENABLE_TIME_BRUSH_ACTION } from 'lib/echarts/timeBrush';
import { getTooltipTrigger } from 'lib/echarts/tooltip/option';
import { type TooltipSink } from 'lib/echarts/tooltip/types';
import { type ComposeOption } from 'echarts';
import type { YAXisOption } from 'echarts/types/src/coord/cartesian/AxisModel';
import { type RefObject, useEffect, useRef, useState } from 'react';
import { type EChartsTooltipController } from '../tooltip/types';

interface Options {
  brushEnabled?: boolean;
  /** True when the panel renders a Grafana DOM legend instead of ECharts' native legend. */
  isGrafanaLegend: boolean;
  /** Width in pixels that Grafana allocated to the ECharts plot. */
  plotWidth: number;
  /** Height in pixels that Grafana allocated to the ECharts plot. */
  plotHeight: number;
  /** The first pixel of the chart that the plot shows (`BaseOptionParts.plotTop`). A new value builds the option again. */
  plotTop?: number;
  /** True for a family with a layout in pixels of the plot (`ChartModule.rebuildOnResize`). */
  rebuildOnResize?: boolean;
  /** The frame that the user zoomed into, for a chart with `ChartModule.getViewport` (`useFlameGraphZoom`). */
  viewRoot?: string;
  /** Receives hovered tooltip content; threaded into the option's formatters. */
  tooltipSink: TooltipSink;
  /** The time under the cursor, for a family whose tooltip needs the hovered point. */
  tooltipPointerTime?: () => number | null;
  /** Told the resolved `trigger` after each rebuild, which drives hide behavior. */
  reportTooltipTrigger: EChartsTooltipController['reportTrigger'];
  /** Keeps an interacted Relations view while empty states replace the chart. */
  relationsViewRef: RefObject<InteractedRelationsView | undefined>;
  /** The node id of the treemap view root after a drill down (`useTreemapDrillDown`). */
  treemapRoot?: string;
  /** The live state of the chart instance that this instance replaced. */
  replacedStateRef?: RefObject<ReplacedChartState | undefined>;
  /** Gets the y axes of each option that the chart draws, as a new list (`useValueAxisPan`). */
  yAxesRef?: RefObject<YAXisOption[]>;
}

/**
 * The state that only the live chart has: the force layout, and the view after a zoom, a pan or a reset.
 * A new chart instance has none of it.
 */
export interface ReplacedChartState {
  forceLayout: LiveForceLayout;
  geoView?: GeoViewState;
  relationsView?: RelationsViewState;
}

/** Read the live state of a chart. Call it before `dispose()`, for the instance that replaces the chart. */
export function readReplacedChartState(chart: EChartsType): ReplacedChartState {
  return {
    forceLayout: readLiveForceLayout(chart),
    geoView: readLiveGeoView(chart),
    relationsView: readLiveRelationsView(chart),
  };
}

type ViewVariant = InteractedRelationsView['variant'];

/** Return the Relations variants that own a roamable view. */
function getViewVariant(chartContext: ChartContext): ViewVariant | undefined {
  return chartContext.seriesType === 'graph' || chartContext.seriesType === 'sankey'
    ? chartContext.seriesType
    : undefined;
}

/** The geo view options: a change of them gives the start view again. */
function getGeoViewKey(chartContext: ChartContext): string | undefined {
  return chartContext.family === 'geo' ? JSON.stringify(chartContext.options.view ?? null) : undefined;
}

/** Apply only the transient view to the newly built first series. */
function applyRelationsView(option: EChartBuildOption, view: RelationsViewState): void {
  const first = Array.isArray(option.series) ? option.series[0] : option.series;
  if (first == null || (first.type !== 'graph' && first.type !== 'sankey')) {
    return;
  }
  if (view.zoom != null) {
    first.zoom = view.zoom;
  }
  if (view.center != null) {
    first.center = view.center;
  }
}

/**
 * Rebuild the panel's ECharts option and push it to the instance whenever the
 * chart context changes.
 *
 * `chartContext` is memoized upstream (Panel.tsx), so this effect — and the
 * option build inside it — skips incidental hover, legend, and size re-renders.
 * With `rebuildOnResize`, a new plot size also builds the option again.
 * Building in an effect rather than a `useMemo` keeps the work off the render path.
 */
export function useChartOption(
  chart: EChartsType | null,
  chartContext: ChartContext,
  {
    brushEnabled = true,
    isGrafanaLegend,
    plotWidth,
    plotHeight,
    plotTop = 0,
    rebuildOnResize = false,
    viewRoot,
    tooltipSink,
    tooltipPointerTime,
    reportTooltipTrigger,
    relationsViewRef,
    treemapRoot,
    replacedStateRef,
    yAxesRef,
  }: Options
): void {
  // A new size runs the build effect only for a family with a layout in pixels.
  const sizeKey = rebuildOnResize ? `${plotWidth}x${plotHeight}` : undefined;
  const [fontLoadVersion, setFontLoadVersion] = useState(0);
  const optionsRef = useRef({
    isGrafanaLegend,
    plotWidth,
    plotHeight,
    plotTop,
    viewRoot,
    tooltipSink,
    tooltipPointerTime,
    reportTooltipTrigger,
  });
  const brushChart = useRef<EChartsType | null>(null);
  const cursorAction = brushEnabled ? ENABLE_TIME_BRUSH_ACTION : DISABLE_TIME_BRUSH_ACTION;
  const brushAction = useRef(cursorAction);
  // A refresh can disable the brush without rebuilding the chart option.
  useEffect(() => {
    brushAction.current = cursorAction;
    if (chart && chart === brushChart.current) {
      chart.dispatchAction(cursorAction);
    }
  }, [chart, cursorAction]);
  const variant = getViewVariant(chartContext);
  const isParallel = chartContext.seriesType === 'parallel';
  const parallelSelectionRef = useRef<ParallelSelectionState | undefined>(undefined);
  // The geo view after a zoom or a pan of the user, with the view options that it is for. Core Geomap keeps the
  // OpenLayers view across data updates.
  const geoViewRef = useRef<{ key: string; view: GeoViewState } | undefined>(undefined);
  const geoViewKey = getGeoViewKey(chartContext);
  useEffect(() => {
    optionsRef.current = {
      isGrafanaLegend,
      plotWidth,
      plotHeight,
      plotTop,
      viewRoot,
      tooltipSink,
      tooltipPointerTime,
      reportTooltipTrigger,
    };
  }, [
    isGrafanaLegend,
    plotHeight,
    plotTop,
    plotWidth,
    reportTooltipTrigger,
    tooltipSink,
    tooltipPointerTime,
    viewRoot,
  ]);

  // A size measured before its font loads uses the fallback font. Draw the panel again when the document
  // loads a font, so the fitted text uses the loaded font.
  useEffect(() => {
    const fonts = typeof document === 'undefined' ? undefined : document.fonts;
    if (!fonts?.addEventListener) {
      return;
    }
    const onFontsLoaded = () => setFontLoadVersion((version) => version + 1);
    fonts.addEventListener('loadingdone', onFontsLoaded);
    return () => fonts.removeEventListener('loadingdone', onFontsLoaded);
  }, []);

  useEffect(() => {
    if (relationsViewRef.current?.variant !== variant) {
      relationsViewRef.current = undefined;
    }
    if (!chart || variant == null) {
      return;
    }

    const event = `${variant}roam`;
    const markInteracted = () => {
      if (!chart.isDisposed()) {
        relationsViewRef.current = { variant, view: readLiveRelationsView(chart) };
      }
    };
    chart.on(event, markInteracted);

    return () => {
      if (!chart.isDisposed()) {
        chart.off(event, markInteracted);
      }
    };
  }, [chart, relationsViewRef, variant]);

  useEffect(() => {
    if (!chart || geoViewKey == null) {
      return;
    }
    // https://echarts.apache.org/en/api.html#events.geoRoam
    const markInteracted = () => {
      const view = chart.isDisposed() ? undefined : readLiveGeoView(chart);
      if (view) {
        geoViewRef.current = { key: geoViewKey, view };
      }
    };
    chart.on('georoam', markInteracted);
    return () => {
      if (!chart.isDisposed()) {
        chart.off('georoam', markInteracted);
      }
    };
  }, [chart, geoViewKey]);

  useEffect(() => {
    if (!isParallel) {
      parallelSelectionRef.current = undefined;
      return;
    }
    if (!chart) {
      return;
    }
    const onAxisAreaSelected = (payload: unknown) => {
      if (!chart.isDisposed() && parallelSelectionRef.current != null) {
        recordParallelSelection(parallelSelectionRef.current, payload);
      }
    };
    chart.on('axisareaselected', onAxisAreaSelected);
    return () => {
      if (!chart.isDisposed()) {
        chart.off('axisareaselected', onAxisAreaSelected);
      }
    };
  }, [chart, isParallel]);

  useEffect(() => {
    if (!chart) {
      return;
    }

    const current = optionsRef.current;
    // A new chart instance has no live state, so it gets the state of the instance that it replaced.
    const replaced = replacedStateRef?.current;
    const interacted = relationsViewRef.current;
    if (interacted != null && interacted.variant !== variant) {
      relationsViewRef.current = undefined;
    } else if (interacted != null) {
      const liveView = readLiveRelationsView(chart) ?? replaced?.relationsView;
      if (liveView != null) {
        interacted.view = liveView;
      }
    }
    const option = buildPanelChartOption(chartContext, current);
    brushChart.current = option && 'brush' in option ? chart : null;
    if (yAxesRef) {
      const { yAxis }: ComposeOption<YAXisOption> = option ?? {};
      yAxesRef.current = Array.isArray(yAxis) ? [...yAxis] : [];
    }

    // Nothing to draw from this data: clear the canvas and leave the panel empty
    // rather than throwing, which would replace the panel with an error boundary.
    // A response the family cannot *read* throws from inside the build instead, so
    // the user sees a message rather than a blank panel — see `buildPanelChartOption`.
    if (!option) {
      debug('No echart option', LOG_LEVELS.debug, chartContext);
      chart.clear();
      return;
    }

    applyTreemapBreadcrumb(option, treemapRoot);

    const retained = relationsViewRef.current;
    if (retained != null && retained.variant === variant && retained.view != null) {
      applyRelationsView(option, retained.view);
    }
    // Keep the geo view of the user while the view options are the same. The live view also has a reset and the
    // view after a resize, which set the start view again.
    const geoView = geoViewRef.current;
    if (geoView != null && geoView.key !== geoViewKey) {
      geoViewRef.current = undefined;
    } else if (geoView != null) {
      applyGeoView(option, readLiveGeoView(chart) ?? replaced?.geoView ?? geoView.view);
    }

    // A new option with the same nodes, for example after a zoom or an option change, keeps the force layout.
    const liveForceLayout = readLiveForceLayout(chart);
    const forceLayout = liveForceLayout.positions.size === 0 && replaced ? replaced.forceLayout : liveForceLayout;
    const keepForceLayout = prepareForceStart(option, forceLayout, {
      isPreview: chartContext.options?.isPreview === true,
    });

    const parallelAxesKey = getParallelAxesKey(option);
    if (parallelAxesKey == null) {
      parallelSelectionRef.current = undefined;
    } else if (parallelSelectionRef.current?.axesKey !== parallelAxesKey) {
      parallelSelectionRef.current = { axesKey: parallelAxesKey, selections: new Map() };
    }

    // Tell the tooltip controller the resolved trigger so it hides item tooltips
    // on `mouseout` but keeps axis ("All") tooltips open across the grid.
    current.reportTooltipTrigger(getTooltipTrigger(option));

    // `notMerge` replaces the previous option outright (removing any components
    // the new option omits) instead of merging into it. This effect rebuilds the
    // whole option on every change and the panel switches across chart families
    // with different structures (grid/axes, visualMap, radar), so a merge would
    // leave stale components behind. Replacing in place also keeps the instance
    // warm for transitions, unlike a full chart.clear() + setOption reset.
    // https://echarts.apache.org/en/api.html#echartsInstance.setOption
    // `lazyUpdate` delays the layout until the positions are on the new series model. With a brush, it leaves
    // the update to the brush action below. Without it, `setOption` and the action each update and paint
    // the chart, which draws each element two times.
    const lazyUpdate = keepForceLayout || brushChart.current != null;
    chart.setOption(option, lazyUpdate ? { notMerge: true, lazyUpdate: true } : { notMerge: true });
    if (keepForceLayout) {
      restoreForcePositions(chart, option, forceLayout.positions);
    }
    applyForceLayoutHoverFade(chart, option);

    // `notMerge` recreates the brush component, so arm it after each brush rebuild.
    // Removing the component disposes its controller and releases the pan mutex.
    if (brushChart.current) {
      // `flush` paints in this task, as `setOption` does when it runs the update.
      // https://echarts.apache.org/en/api.html#echartsInstance.dispatchAction
      chart.dispatchAction(brushAction.current, { flush: true });
    }
    // `notMerge` also resets the treemap view root, so set the drilled-down root again.
    if (treemapRoot != null) {
      restoreTreemapRoot(chart, option, treemapRoot);
    }
    // `notMerge` replaces parallel axis models (`activeIntervals`), so restore kept selections.
    if (parallelSelectionRef.current && parallelSelectionRef.current.selections.size > 0) {
      restoreParallelSelections(chart, parallelSelectionRef.current);
    }
    // `tooltipSink`/`reportTooltipTrigger` are stable (see useEChartsTooltip), so
    // this effect still only re-runs on chart, context, size, or legend changes.
  }, [
    chart,
    chartContext,
    fontLoadVersion,
    geoViewKey,
    isGrafanaLegend,
    plotTop,
    relationsViewRef,
    yAxesRef,
    tooltipSink,
    reportTooltipTrigger,
    replacedStateRef,
    sizeKey,
    treemapRoot,
    variant,
    viewRoot,
  ]);
}
