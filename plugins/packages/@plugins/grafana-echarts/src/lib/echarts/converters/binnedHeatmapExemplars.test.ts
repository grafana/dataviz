import { type DataFrame, DataFrameType, FieldType, type Labels, toDataFrame } from '@grafana/data';
import { type BinnedHeatmapRowsScale, frameToBinnedHeatmap } from 'lib/echarts/converters/binnedHeatmap';
import { placeHeatmapExemplars } from 'lib/echarts/converters/binnedHeatmapExemplars';
import { denseCellsFrame, leRowsFrame, namedRowsFrame, sparseCellsFrame } from 'test/heatmapCanvas';

/** Heatmap rows with one row for each label set, in this order. */
const rowsFrame = (rowLabels: Labels[]) =>
  toDataFrame({
    meta: { type: DataFrameType.HeatmapRows },
    fields: [
      { name: 'time', type: FieldType.time, values: [100, 200] },
      ...rowLabels.map((labels, i) => ({ name: `r${i}`, type: FieldType.number, values: [1, 2], labels })),
    ],
  });

/** An exemplar frame, as Prometheus gives it: the time, the value, and a field for each label. */
const exemplarFrame = (values: Array<number | null>, labels: Record<string, string[]> = {}) =>
  toDataFrame({
    name: 'exemplar',
    fields: [
      { name: 'Time', type: FieldType.time, values: values.map((_, i) => (i + 1) * 1000) },
      { name: 'Value', type: FieldType.number, values },
      ...Object.entries(labels).map(([name, labelValues]) => ({ name, type: FieldType.string, values: labelValues })),
    ],
  });

const place = (frames: DataFrame[], exemplars: DataFrame, rowsScale?: BinnedHeatmapRowsScale) => {
  const data = frameToBinnedHeatmap(frames, frames, { rowsScale });
  if (!data) {
    throw new Error('The frames give no heatmap');
  }
  return placeHeatmapExemplars(data, exemplars);
};

describe('placeHeatmapExemplars on ordinal rows', () => {
  // `leRowsFrame` has the rows 0 to 1, 1 to 4, 4 to 16 and 16 to +Inf. Row r goes from r to r + 1.
  it('puts an exemplar at the center of the row of its le label', () => {
    const exemplars = exemplarFrame([9, 0.5, 40], { le: ['16', '1', '+Inf'] });
    expect(place([leRowsFrame], exemplars)).toEqual([
      { x: 1000, y: 2.5, rowIndex: 0 },
      { x: 2000, y: 0.5, rowIndex: 1 },
      { x: 3000, y: 3.5, rowIndex: 2 },
    ]);
  });

  // Core gives it row -1, draws it under the rows and extends the Y axis to it.
  it('gives no marker to an exemplar with a label that no row has', () => {
    expect(place([leRowsFrame], exemplarFrame([3, 9], { le: ['5', '16'] }))).toEqual([
      { x: 2000, y: 2.5, rowIndex: 1 },
    ]);
  });

  it('puts an exemplar with no le field in the le bucket of its value', () => {
    // A value at a bound is in the bucket of that bound, as `le` says: 1 is in the bucket 0 to 1.
    const points = place([leRowsFrame], exemplarFrame([0.5, 1, 4.5, 16, 100]));
    expect(points.map(({ y }) => y)).toEqual([0.5, 0.5, 2.5, 2.5, 3.5]);
  });

  it('gives no marker to a value above the last le bound, or to no value', () => {
    const frame = rowsFrame([{ le: '1' }, { le: '4' }, { le: '16' }]);
    expect(place([frame], exemplarFrame([20, null, 3])).map(({ y }) => y)).toEqual([1.5]);
  });

  it('puts an exemplar with no ge field in the ge bucket of its value', () => {
    const frame = rowsFrame([{ ge: '0' }, { ge: '1' }, { ge: '4' }]);
    const points = place([frame], exemplarFrame([0.5, 1, 10, -1]));
    expect(points.map(({ y, rowIndex }) => [y, rowIndex])).toEqual([
      [0.5, 0],
      [1.5, 1],
      [2.5, 2],
    ]);
  });

  it('puts an exemplar on the first row of its label, as core', () => {
    const frame = rowsFrame([{ job: 'api' }, { job: 'api' }]);
    expect(place([frame], exemplarFrame([1], { job: ['api'] })).map(({ y }) => y)).toEqual([0.5]);
  });

  // As core `yMatchWithLabel`, the name of the first label of the first row.
  it('matches the first label of the first row', () => {
    const frame = rowsFrame([{ job: 'api' }, { job: 'db' }]);
    const exemplars = exemplarFrame([1, 2, 3], { job: ['db', 'api', 'queue'] });
    expect(place([frame], exemplars).map(({ y }) => y)).toEqual([1.5, 0.5]);
  });

  it('gives no marker for a label that cannot give a bucket from the value', () => {
    expect(place([rowsFrame([{ job: 'api' }, { job: 'db' }])], exemplarFrame([1, 2]))).toEqual([]);
  });

  // Core puts each exemplar at its value on the row axis, which does not give a row.
  it('gives no marker on rows with no label', () => {
    expect(place([namedRowsFrame], exemplarFrame([0.5, 1.5], { le: ['1', '2'] }))).toEqual([]);
  });
});

describe('placeHeatmapExemplars on a numeric Y axis', () => {
  it.each([
    ['le rows on a linear Y bucket scale', [leRowsFrame], { type: 'linear' }],
    ['le rows on a log Y bucket scale', [leRowsFrame], { type: 'log', log: 2 }],
    ['sparse heatmap cells', [sparseCellsFrame()], undefined],
    ['dense heatmap cells, as a calculated heatmap', [denseCellsFrame()], undefined],
  ] as Array<[string, DataFrame[], BinnedHeatmapRowsScale | undefined]>)(
    'puts each exemplar at its value for %s, also with an le label',
    (_case, frames, rowsScale) => {
      const exemplars = exemplarFrame([0.75, 9], { le: ['1', '16'] });
      expect(place(frames, exemplars, rowsScale)).toEqual([
        { x: 1000, y: 0.75, rowIndex: 0 },
        { x: 2000, y: 9, rowIndex: 1 },
      ]);
    }
  );

  it('skips an exemplar with no time or no value', () => {
    const exemplars = toDataFrame({
      name: 'exemplar',
      fields: [
        { name: 'Time', type: FieldType.time, values: [null, 2000, 3000] },
        { name: 'Value', type: FieldType.number, values: [1, null, 3] },
      ],
    });
    expect(place([sparseCellsFrame()], exemplars)).toEqual([{ x: 3000, y: 3, rowIndex: 2 }]);
  });
});
