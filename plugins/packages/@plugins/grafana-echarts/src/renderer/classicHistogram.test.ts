import { DataFrameType, FieldType, toDataFrame } from '@grafana/data';
import { classicHistogramRows } from './classicHistogram';

// contract-rule: renderer.116
it.each([
  { reason: 'multiple label sets', bounds: ['1', '+Inf'], pods: ['a', 'b'] },
  { reason: 'duplicate bounds', bounds: ['1', '1', '+Inf'], pods: ['a', 'a', 'a'] },
  { reason: 'missing +Inf', bounds: ['1', '2'], pods: ['a', 'a'] },
])('preserves input frames for $reason', ({ bounds, pods }) => {
  const frames = bounds.map((le, i) =>
    toDataFrame({
      meta: { type: DataFrameType.TimeSeriesMulti },
      fields: [
        { name: 'Time', type: FieldType.time, values: [1000] },
        { name: 'Value', type: FieldType.number, labels: { le, pod: pods[i] }, values: [1] },
      ],
    })
  );
  expect(classicHistogramRows(frames)).toBe(frames);
});
