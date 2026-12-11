import { DataFrameType, FieldType, toDataFrame } from '@grafana/data';
import { cellRects, renderHeatmap } from 'test/heatmapCanvas';
import { classicHistogramRows } from './classicHistogram';

// Regression for grafana/mcp-grafana#1869.
it('draws the same cells as heatmap rows with disjoint bucket counts', async () => {
  const time = { name: 'Time', type: FieldType.time, values: [1783137094497, 1783140694497, 1783144294497] };
  const bucket = (le: string, values: number[]) => ({
    name: 'duration_seconds_bucket',
    labels: { __name__: 'duration_seconds_bucket', le },
    type: FieldType.number,
    values,
  });
  const raw = ['+Inf', '0.1', '1'].map((le) =>
    toDataFrame({ meta: { type: DataFrameType.TimeSeriesMulti }, fields: [time, bucket(le, [4, 12, 20])] })
  );
  const expected = toDataFrame({
    meta: { type: DataFrameType.HeatmapRows },
    fields: [time, bucket('0.1', [4, 12, 20]), bucket('1', [0, 0, 0]), bucket('+Inf', [0, 0, 0])],
  });
  const options = { filterValues: { le: 0 }, yAxis: { unit: 's' } };
  const actual = cellRects((await renderHeatmap(classicHistogramRows(raw), options)).seriesEvents);
  expect(actual).toHaveLength(3);
  expect(actual).toEqual(cellRects((await renderHeatmap([expected], options)).seriesEvents));
});
