import { createTheme, FieldType, toDataFrame } from '@grafana/data';
import { act, renderHook } from '@testing-library/react';
import { useChartOption } from 'lib/components/hooks/useChartOption';
import { type ChartContext } from 'lib/echarts/charts/types';
import * as echarts from 'lib/echarts/echarts';
import { type InteractedRelationsView } from 'lib/echarts/relations/options/view';
import { NOOP_TOOLTIP_SINK } from 'lib/echarts/tooltip/model';
import { DEFAULT_LAYER_SELECTOR, readCanvasLayer } from 'test/canvas';
import { type PanelOptions } from 'types';

const theme = createTheme({ colors: { mode: 'dark' } });

function makeContext(frames: Array<ReturnType<typeof toDataFrame>>): ChartContext {
  return {
    family: 'multivariate',
    seriesType: 'parallel',
    frames,
    theme,
    options: {
      animation: { enabled: false },
      editorMode: 'advanced',
    } as PanelOptions,
    fieldConfig: { defaults: {}, overrides: [] },
    valueFields: [],
    panelId: 1,
    hasTimeField: false,
    legend: { items: [], isGrafanaLegend: false },
    replaceVariables: (s: string) => s,
    scopedVars: {},
    timeRange: undefined,
  } as unknown as ChartContext;
}

describe('parallel axis selection across data refreshes', () => {
  it('keeps selected axis ranges after a data refresh and clears them when axes change', () => {
    const container = document.createElement('div');
    document.body.appendChild(container);
    const chart = echarts.init(container, undefined, { width: 400, height: 300 });
    const relationsViewRef = { current: undefined as InteractedRelationsView | undefined };

    const initialFrames = [
      toDataFrame({
        fields: [
          { name: 'team', type: FieldType.string, values: ['A', 'B'] },
          { name: 'Speed', type: FieldType.number, values: [20, 80] },
          { name: 'Power', type: FieldType.number, values: [40, 90] },
        ],
      }),
    ];

    const refreshedFrames = [
      toDataFrame({
        fields: [
          { name: 'team', type: FieldType.string, values: ['A', 'B'] },
          { name: 'Speed', type: FieldType.number, values: [30, 75] },
          { name: 'Power', type: FieldType.number, values: [50, 85] },
        ],
      }),
    ];

    const changedAxesFrames = [
      toDataFrame({
        fields: [
          { name: 'team', type: FieldType.string, values: ['A', 'B'] },
          { name: 'Speed', type: FieldType.number, values: [30, 75] },
          { name: 'Latency', type: FieldType.number, values: [10, 50] },
        ],
      }),
    ];

    const hookOptions = {
      isGrafanaLegend: false,
      plotWidth: 400,
      plotHeight: 300,
      tooltipSink: NOOP_TOOLTIP_SINK,
      reportTooltipTrigger: () => undefined,
      relationsViewRef,
    };

    try {
      const { rerender } = renderHook(({ ctx }) => useChartOption(chart, ctx, hookOptions), {
        initialProps: { ctx: makeContext(initialFrames) },
      });

      // Simulate an interactive axis brush selection on Speed (the first parallel axis).
      act(() => {
        chart.dispatchAction({
          type: 'axisAreaSelect',
          parallelAxisId: '\u0000Speed\u00000',
          intervals: [[65, 90]],
        });
      });

      rerender({ ctx: makeContext(refreshedFrames) });

      // Unselected polyline (Speed=30) must stay faded (`globalAlpha < 0.2`) after refresh.
      const eventsAfterRefresh = readCanvasLayer(container, DEFAULT_LAYER_SELECTOR);
      const fadedStrokesAfterRefresh = eventsAfterRefresh.filter(
        (call) => call.type === 'globalAlpha' && typeof call.props.value === 'number' && call.props.value < 0.2
      );
      expect(fadedStrokesAfterRefresh.length).toBeGreaterThan(0);

      // Verify the axis model retains `activeIntervals` after refresh.
      const modelAfterRefresh = (
        chart as unknown as { getModel(): { getComponent(t: string, i: number): { activeIntervals: number[][] } } }
      )
        .getModel()
        .getComponent('parallelAxis', 0);
      expect(modelAfterRefresh.activeIntervals).toEqual([[65, 90]]);

      // Changing the axis set removes the kept selection.
      rerender({ ctx: makeContext(changedAxesFrames) });
      const modelAfterAxisChange = (
        chart as unknown as { getModel(): { getComponent(t: string, i: number): { activeIntervals: number[][] } } }
      )
        .getModel()
        .getComponent('parallelAxis', 0);
      expect(modelAfterAxisChange.activeIntervals).toEqual([]);
    } finally {
      chart.dispose();
      container.remove();
    }
  });
});
