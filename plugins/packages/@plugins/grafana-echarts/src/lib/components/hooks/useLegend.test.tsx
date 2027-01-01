import { type EventBus, type FieldConfigSource, FieldType, toDataFrame } from '@grafana/data';
import { type VizLegendOptions } from '@grafana/schema';
import {
  LegendDisplayMode,
  SeriesVisibilityChangeBehavior,
  SeriesVisibilityChangeMode,
  type VizLegend,
} from '@grafana/ui';
import { render, renderHook, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { toggleSeriesVisibilityConfig } from 'lib/grafana/fields/seriesConfig';
import { type SeriesType } from 'editor/types';
import { type ChartContext, type ChartModule } from 'lib/echarts/charts/types';
import React from 'react';
import { useLegend } from './useLegend';

const ctx = { seriesType: 'line' } as unknown as ChartContext;
const eventBus = { publish: jest.fn(), getStream: jest.fn(), subscribe: jest.fn() } as unknown as EventBus;
const fieldConfig: FieldConfigSource = { defaults: {}, overrides: [] };

const resolvedLegend = {
  displayMode: LegendDisplayMode.List,
  placement: 'bottom',
  calcs: [],
} as unknown as VizLegendOptions;

const chartModule = {
  buildLegendItems: () => [
    { label: 'CPU', color: 'red', yAxis: 1 },
    { label: 'Memory', color: 'blue', yAxis: 1 },
  ],
} as unknown as ChartModule;

const defaultSeriesType: SeriesType = 'line';

const options = (overrides: Partial<Parameters<typeof useLegend>[0]> = {}) => ({
  legendClass: 'legend',
  chartModule,
  chartContext: ctx,
  resolvedLegend,
  isVizLegend: true,
  seriesType: defaultSeriesType,
  fieldConfig,
  onFieldConfigChange: jest.fn(),
  eventBus,
  ...overrides,
});

// `@grafana/ui` exports the component but not its props type.
type VizLegendProps = React.ComponentProps<typeof VizLegend>;

/**
 * The props this hook composes onto `VizLegend`, read off the returned element
 * tree (`VizLayout.Legend` > `PanelContextProvider` > `VizLegend`) rather than
 * inferred from rendered DOM.
 */
function legendProps(element: React.ReactElement): VizLegendProps {
  const provider = React.Children.only((element.props as { children: React.ReactElement }).children);
  return React.Children.only((provider.props as { children: React.ReactElement }).children)
    .props as unknown as VizLegendProps;
}

describe('useLegend', () => {
  it('returns the family items so the caller can decide whether to reserve layout', () => {
    const { result } = renderHook(() => useLegend(options()));

    expect(result.current.items.map((item) => item.label)).toEqual(['CPU', 'Memory']);
  });

  it('renders the items through VizLegend', () => {
    const { result } = renderHook(() => useLegend(options()));

    render(result.current.renderLegend());

    expect(screen.getByText('CPU')).toBeInTheDocument();
    expect(screen.getByText('Memory')).toBeInTheDocument();
  });

  it('returns no items when the Grafana legend is hidden', () => {
    const { result } = renderHook(() => useLegend(options({ isVizLegend: false })));

    expect(result.current.items).toEqual([]);
  });

  it('passes the resolved legend placement and display mode through', () => {
    const { result } = renderHook(() => useLegend(options()));

    const props = legendProps(result.current.renderLegend());

    expect(props.placement).toBe('bottom');
    expect(props.displayMode).toBe(LegendDisplayMode.List);
    expect(props.isSortable).toBe(true);
  });

  it('moves a right legend to the bottom when VizLayout does, on a narrow page', () => {
    document.body.style.width = '784px';
    const { result } = renderHook(() =>
      useLegend(options({ resolvedLegend: { ...resolvedLegend, placement: 'right' } as VizLegendOptions }))
    );

    expect(legendProps(result.current.renderLegend()).placement).toBe('bottom');
    document.body.style.width = '';
  });

  it('keeps a right legend on the right on a wide page', () => {
    document.body.style.width = '1400px';
    const { result } = renderHook(() =>
      useLegend(options({ resolvedLegend: { ...resolvedLegend, placement: 'right' } as VizLegendOptions }))
    );

    expect(legendProps(result.current.renderLegend()).placement).toBe('right');
    document.body.style.width = '';
  });

  it('updates a right legend placement when the page width changes', () => {
    document.body.style.width = '784px';
    const opts = options({ resolvedLegend: { ...resolvedLegend, placement: 'right' } as VizLegendOptions });
    const { result, rerender } = renderHook(() => useLegend(opts));

    expect(legendProps(result.current.renderLegend()).placement).toBe('bottom');

    document.body.style.width = '1400px';
    rerender();
    expect(legendProps(result.current.renderLegend()).placement).toBe('right');

    document.body.style.width = '784px';
    rerender();
    expect(legendProps(result.current.renderLegend()).placement).toBe('bottom');
    document.body.style.width = '';
  });

  it('isolates other series on click for per-field families', () => {
    const { result } = renderHook(() => useLegend(options()));

    // Core's default: clicking one series hides the rest.
    expect(legendProps(result.current.renderLegend()).seriesVisibilityChangeBehavior).toBe(
      SeriesVisibilityChangeBehavior.Isolate
    );
  });

  it('hides just the clicked item for slice and multi-value families', () => {
    // Pie slices and candlestick dimensions are not 1:1 with fields, so isolating
    // "the others" has no coherent meaning.
    const seriesTypes: SeriesType[] = ['pie', 'funnel', 'candlestick', 'boxplot'];
    for (const seriesType of seriesTypes) {
      const { result } = renderHook(() => useLegend(options({ seriesType })));

      expect(legendProps(result.current.renderLegend()).seriesVisibilityChangeBehavior).toBe(
        SeriesVisibilityChangeBehavior.Hide
      );
    }
  });

  it('wires both field-config handlers onto the legend context', () => {
    const onFieldConfigChange = jest.fn();
    const { result } = renderHook(() => useLegend(options({ onFieldConfigChange })));

    // `VizLegend` reads these off PanelContext, not props, so the provider value
    // is the only place they can arrive.
    const provider = React.Children.only(
      (result.current.renderLegend().props as { children: React.ReactElement }).children
    );
    const { value } = provider.props as { value: { onSeriesColorChange: (l: string, c: string) => void } };

    value.onSeriesColorChange('CPU', 'red');

    expect(onFieldConfigChange).toHaveBeenCalledTimes(1);
  });

  describe('the series visibility filter', () => {
    // Two field names give the "By name" group, so the data has something to filter on.
    const frames = [
      toDataFrame({
        fields: [
          { name: 'time', type: FieldType.time, values: [1] },
          { name: 'CPU', type: FieldType.number, values: [1] },
          { name: 'Memory', type: FieldType.number, values: [2] },
        ],
      }),
    ];
    const filterContext = (enableFacetedFilter: boolean) =>
      ({ seriesType: 'line', frames, options: { legend: { enableFacetedFilter } } }) as unknown as ChartContext;
    const filterAction = (overrides: Partial<Parameters<typeof useLegend>[0]>) =>
      legendProps(renderHook(() => useLegend(options(overrides))).result.current.renderLegend()).filterAction;

    it('gives the legend the filter button when the option is on and the data has names to filter on', () => {
      expect(filterAction({ chartContext: filterContext(true) })).toBeDefined();
    });

    it('clears a saved filter after a remount, where the selection is empty', async () => {
      // The saved dashboard: the filter kept only CPU. A new mount has no selection state.
      const saved = toggleSeriesVisibilityConfig(fieldConfig, ['CPU'], SeriesVisibilityChangeMode.SetExactly, []);
      const onFieldConfigChange = jest.fn();
      const { result } = renderHook(() =>
        useLegend(options({ chartContext: filterContext(true), fieldConfig: saved, onFieldConfigChange }))
      );
      render(result.current.renderLegend());

      await userEvent.click(screen.getByRole('button', { name: 'Series visibility' }));
      await userEvent.click(screen.getByRole('button', { name: 'Clear all' }));

      // No override is left, so each series shows. `true` replaces the field config (`useSeriesVisibility`).
      expect(onFieldConfigChange).toHaveBeenCalledWith({ defaults: {}, overrides: [] }, true);
    });

    it('gives no filter button when the option is off', () => {
      expect(filterAction({ chartContext: filterContext(false) })).toBeUndefined();
    });

    it('gives no filter button to a read-only legend', () => {
      const readonlyModule = { ...chartModule, legendReadonly: true } as unknown as ChartModule;

      expect(filterAction({ chartContext: filterContext(true), chartModule: readonlyModule })).toBeUndefined();
    });
  });

  it('keeps renderLegend stable across a re-render with unchanged inputs', () => {
    const opts = options();
    const { result, rerender } = renderHook(() => useLegend(opts));
    const first = result.current.renderLegend;

    rerender();

    expect(result.current.renderLegend).toBe(first);
  });
});
