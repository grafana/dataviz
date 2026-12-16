import { DataFrameType, FieldType, toDataFrame } from '@grafana/data';
import { cellRects, renderHeatmap } from 'test/heatmapCanvas';
import { classicHistogramRows } from './classicHistogram';

// Regression for grafana/mcp-grafana#1869.
it('draws the same cells as heatmap rows with disjoint bucket counts', async () => {
  const time = { name: 'Time', type: FieldType.time, values: [1783137094497, 1783140694497, 1783144294497] };
  const bucket = (le: string, values: number[]) => ({
    name: 'Value',
    labels: { le },
    type: FieldType.number,
    values,
  });
  const cumulative = [
    bucket('+Inf', [0.1 + 0.2, 2, 2]),
    bucket('0.1', [0.3, 0, 2]),
    bucket('0.5', [0.1 + 0.2, 0, 2]),
    bucket('1', [0.1 + 0.2, 2, 2]),
  ];
  const raw = cumulative.map((field, index) =>
    toDataFrame({
      meta: {
        type: DataFrameType.TimeSeriesMulti,
        executedQueryString:
          index === 0
            ? 'Expr: sum by (le) (rate(beyond_test_request_duration_seconds_bucket[1m]))\nStep: 15s'
            : undefined,
      },
      fields: [time, field],
    })
  );
  const expected = toDataFrame({
    meta: { type: DataFrameType.HeatmapRows },
    fields: [
      time,
      bucket('0.1', [0.3, 0, 2]),
      bucket('0.5', [0, 0, 0]),
      bucket('1', [0, 2, 0]),
      bucket('+Inf', [0, 0, 0]),
    ],
  });
  const options = { filterValues: { le: 1e-9 }, yAxis: { unit: 's' } };
  const actual = cellRects((await renderHeatmap(classicHistogramRows(raw), options)).seriesEvents);
  expect(actual).toHaveLength(3);
  expect(actual).toEqual(cellRects((await renderHeatmap([expected], options)).seriesEvents));
});
