import { type EventBus, extractFacetedLabels, type FieldConfigSource } from '@grafana/data';
import { type VizLegendOptions } from '@grafana/schema';
import {
  PanelContextProvider,
  SeriesVisibilityChangeBehavior,
  usePanelContext,
  useTheme2,
  type VizLayoutLegendProps,
  type VizLegendItem,
  VizLayout,
  VizLegend,
} from '@grafana/ui';
import { partToWholeSeriesTypes } from 'editor/pie';
import { type SeriesType } from 'editor/types';
import { isHierarchySeriesType, isMultiValueSeriesType, isRelationsSeriesType } from 'lib/echarts/charts/narrowing';
import { type ChartContext, type ChartModule } from 'lib/echarts/charts/types';
import { LegendSeriesFilter } from 'lib/components/LegendSeriesFilter';
import { getRenderedLegendPlacement } from 'lib/echarts/options/legend';
import { listedLegendItems } from 'lib/echarts/options/legendItems';
import React, { useCallback, useMemo } from 'react';
import { useLegendItems } from './useLegendItems';
import { useSeriesColorChange } from './useSeriesColorChange';
import { hasHideSeriesOverride } from 'lib/grafana/fields/seriesConfig';
import { useSeriesVisibility } from './useSeriesVisibility';

interface Options {
  legendClass: string;
  chartModule: ChartModule;
  chartContext: ChartContext;
  /** Chart-family defaults merged under the user's `options.legend`. */
  resolvedLegend: VizLegendOptions;
  /** True when the Grafana DOM legend is the one rendering (not ECharts' native). */
  isVizLegend: boolean;
  seriesType: SeriesType;
  fieldConfig: FieldConfigSource;
  onFieldConfigChange: (config: FieldConfigSource) => void;
  /**
   * Also the channel legend hover reaches the chart on: `VizLegend` publishes
   * `DataHoverEvent` here on mouse-over. See `useLegendHighlight`.
   */
  eventBus: EventBus;
}

/**
 * The panel's Grafana DOM legend: its items, and the render prop `VizLayout`
 * takes.
 *
 * Owns the interaction wiring too, because `VizLegend` reads both handlers off
 * `PanelContext` rather than props: a color pick and a visibility toggle are
 * persisted as field-config overrides (see `useSeriesColorChange` /
 * `useSeriesVisibility`), which is what makes them survive a reload.
 *
 * `items` is returned alongside `renderLegend` so the caller can decide whether
 * to give `VizLayout` a legend at all — an empty legend still reserves layout.
 */
export function useLegend({
  legendClass,
  chartModule,
  chartContext,
  resolvedLegend,
  isVizLegend,
  seriesType,
  fieldConfig,
  onFieldConfigChange,
  eventBus,
}: Options): { items: VizLegendItem[]; renderLegend: () => React.ReactElement<VizLayoutLegendProps> } {
  const panelContext = usePanelContext();
  const theme = useTheme2();
  const placement = getRenderedLegendPlacement(resolvedLegend, theme);
  // The toggle below gets each item, also an item with `hideFrom.legend`. The legend shows the others.
  const allItems = useLegendItems(chartModule, chartContext, resolvedLegend, isVizLegend);
  const items = useMemo(() => listedLegendItems(allItems), [allItems]);
  const onSeriesColorChange = useSeriesColorChange(fieldConfig, onFieldConfigChange);
  // A family whose field universe is wider than its legend says so, or the
  // exclude-mode visibility override would hide the fields the legend never listed.
  // See `ChartModule.getOverrideTargetNames`.
  const overrideTargetNames = useMemo(
    () => chartModule.getOverrideTargetNames?.(chartContext),
    [chartModule, chartContext]
  );
  const onToggleSeriesVisibility = useSeriesVisibility(fieldConfig, onFieldConfigChange, allItems, overrideTargetNames);

  const legendContextValue = useMemo(
    () => ({
      ...panelContext,
      eventBus,
      onSeriesColorChange,
      onToggleSeriesVisibility,
    }),
    [panelContext, eventBus, onSeriesColorChange, onToggleSeriesVisibility]
  );

  // Part-to-whole slices (pie/funnel), hierarchy roots (treemap/sunburst),
  // candlestick/boxplot series and relations nodes map to legend items individually (not 1:1 with fields), so each click
  // toggles that one item (Hide behavior) rather than the isolate-others default
  // used by per-field families. For relations specifically, isolating a node would
  // leave a graph of one node and no links, which says nothing — hiding it and its
  // links is the useful operation.
  const seriesVisibilityChangeBehavior =
    partToWholeSeriesTypes.includes(seriesType) ||
    isHierarchySeriesType(seriesType) ||
    isMultiValueSeriesType(seriesType) ||
    isRelationsSeriesType(seriesType)
      ? SeriesVisibilityChangeBehavior.Hide
      : SeriesVisibilityChangeBehavior.Isolate;

  // The "Series visibility" filter (cartesian option `legend.enableFacetedFilter`). No labels and one name give
  // nothing to filter on, so the legend has no filter button.
  const { frames, options } = chartContext;
  const filterLabels = useMemo(
    () => (isVizLegend && options?.legend?.enableFacetedFilter ? extractFacetedLabels(frames) : {}),
    [isVizLegend, options, frames]
  );
  const hasFilter = !chartModule.legendReadonly && Object.keys(filterLabels).length > 0;

  const renderLegend = useCallback(
    () => (
      <VizLayout.Legend placement={placement} width={resolvedLegend.width}>
        <PanelContextProvider value={legendContextValue}>
          <VizLegend
            className={legendClass}
            items={items}
            displayMode={resolvedLegend.displayMode}
            placement={placement}
            seriesVisibilityChangeBehavior={seriesVisibilityChangeBehavior}
            sortBy={resolvedLegend.sortBy}
            sortDesc={resolvedLegend.sortDesc}
            isSortable={true}
            limit={resolvedLegend.limit}
            readonly={chartModule.legendReadonly}
            filterAction={
              hasFilter ? (
                <LegendSeriesFilter
                  legendClass={legendClass}
                  frames={frames}
                  labels={filterLabels}
                  restricted={hasHideSeriesOverride(fieldConfig)}
                />
              ) : undefined
            }
          />
        </PanelContextProvider>
      </VizLayout.Legend>
    ),
    [
      legendClass,
      legendContextValue,
      items,
      placement,
      resolvedLegend,
      seriesVisibilityChangeBehavior,
      chartModule.legendReadonly,
      hasFilter,
      fieldConfig,
      frames,
      filterLabels,
    ]
  );

  return { items, renderLegend };
}
