import { FieldType, toDataFrame } from '@grafana/data';
import { type FunnelLabelPosition, type PieLabel } from 'editor/types';
import { type EChartsType } from 'echarts';
import { dispatch, renderTooltipPanel, tooltipText } from 'test/tooltipPointer';

it('draws the sum of the slices in the donut center', async () => {
  const chart = await renderTooltipPanel({
    frames: [
      toDataFrame({
        fields: [
          { name: 'Sales', type: FieldType.number, values: [13] },
          { name: 'Other', type: FieldType.number, values: [29] },
        ],
      }),
    ],
    seriesType: 'pie',
    family: 'part-to-whole',
    options: {
      editorMode: 'advanced',
      reduceOptions: { values: false, calcs: ['sum'] },
      pieType: 'donut',
      displayLabels: ['value'],
      labelPosition: 'center',
      centerValueReducer: 'sum',
    },
  });
  const labels = chart
    .getZr()
    .storage.getDisplayList(true)
    .filter((element) => 'text' in element.style && element.style.text === '42');
  expect(labels).toHaveLength(1);
});

// Regression #1300: ECharts shows the label of a hovered funnel slice by default.
describe('funnel labels on hover', () => {
  /** The slice labels that the chart draws now. */
  function sliceLabels(chart: EChartsType): string[] {
    return chart
      .getZr()
      .storage.getDisplayList(true)
      .map((element) => ('text' in element.style ? String(element.style.text) : ''))
      .filter((text) => ['Sales', 'Other'].includes(text));
  }

  it.each<{ displayLabels: PieLabel[]; funnelLabelPosition: FunnelLabelPosition; labels: string[] }>([
    { displayLabels: [], funnelLabelPosition: 'inside', labels: [] },
    { displayLabels: [], funnelLabelPosition: 'right', labels: [] },
    { displayLabels: ['name'], funnelLabelPosition: 'inside', labels: ['Other', 'Sales'] },
  ])(
    'draws $labels with displayLabels: $displayLabels ($funnelLabelPosition)',
    async ({ displayLabels, funnelLabelPosition, labels }) => {
      const chart = await renderTooltipPanel({
        frames: [
          toDataFrame({
            fields: [
              { name: 'Sales', type: FieldType.number, values: [13] },
              { name: 'Other', type: FieldType.number, values: [29] },
            ],
          }),
        ],
        seriesType: 'funnel',
        family: 'part-to-whole',
        options: {
          editorMode: 'advanced',
          reduceOptions: { values: false, calcs: ['sum'] },
          displayLabels,
          funnelLabelPosition,
        },
      });
      expect(sliceLabels(chart).sort()).toEqual(labels);

      // The top slice is the widest one, so a point in the upper half of the center line is on it.
      await dispatch(chart, 'mousemove', chart.getWidth() / 2, chart.getHeight() / 3);

      // The tooltip shows that the pointer is on the slice.
      expect(tooltipText()).toContain('Other');
      expect(sliceLabels(chart).sort()).toEqual(labels);
    }
  );
});
