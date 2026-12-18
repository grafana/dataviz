import { DataTopic, FieldType, toDataFrame } from '@grafana/data';

// The frames of the annotation text suites (`annotation-text.canvas.test.tsx` and
// `annotation-text.integration.test.tsx`), which set the "Show text" option of the cartesian panel.

export const times = [1783137094497, 1783140694497, 1783144294497, 1783147894497];

export const seriesFrame = toDataFrame({
  fields: [
    { name: 'time', type: FieldType.time, values: times },
    { name: 'cpu', type: FieldType.number, values: [10, 20, 30, 10] },
  ],
});

export const ohlcFrame = toDataFrame({
  name: 'BTC',
  fields: [
    { name: 'time', type: FieldType.time, values: times },
    { name: 'open', type: FieldType.number, values: [10, 18, 22, 15] },
    { name: 'high', type: FieldType.number, values: [20, 25, 28, 24] },
    { name: 'low', type: FieldType.number, values: [5, 12, 18, 11] },
    { name: 'close', type: FieldType.number, values: [18, 22, 15, 21] },
  ],
});

/** The text that the chart cuts: the next annotation is near. It contains HTML. */
export const CUT_TEXT = 'Version 1.2 to production';
/** The text with no space: the next annotation is nearer than the minimum width. */
export const HIDDEN_TEXT = 'Rollback';
/** The text of the last point. It has space as far as the region. */
export const FULL_TEXT = 'Hotfix';
/** The title of the region, which has no text. */
export const REGION_TITLE = 'Maintenance';

// Three points, then a region. On the 400 px panel, the second point is about 50 px after the
// first, and the third point is about 13 px after the second.
export const annotationFrame = toDataFrame({
  meta: { dataTopic: DataTopic.Annotations },
  fields: [
    { name: 'time', type: FieldType.time, values: [1783138000000, 1783139500000, 1783139900000, 1783143000000] },
    { name: 'timeEnd', type: FieldType.time, values: [null, null, null, 1783145500000] },
    { name: 'isRegion', type: FieldType.boolean, values: [false, false, false, true] },
    { name: 'color', type: FieldType.string, values: ['red', 'red', 'red', 'rgba(0, 211, 255, 1)'] },
    { name: 'title', type: FieldType.string, values: ['Deploy', 'Deploy', 'Deploy', REGION_TITLE] },
    {
      name: 'text',
      type: FieldType.string,
      values: ['Version <b>1.2</b> to production', HIDDEN_TEXT, FULL_TEXT, null],
    },
  ],
});

// A point at the first candle and a region from the second candle to the last one.
export const candleAnnotationFrame = toDataFrame({
  meta: { dataTopic: DataTopic.Annotations },
  fields: [
    { name: 'time', type: FieldType.time, values: [times[0], times[1]] },
    { name: 'timeEnd', type: FieldType.time, values: [null, times[3]] },
    { name: 'isRegion', type: FieldType.boolean, values: [false, true] },
    { name: 'color', type: FieldType.string, values: ['red', 'rgba(0, 211, 255, 1)'] },
    { name: 'text', type: FieldType.string, values: [FULL_TEXT, 'Database failover'] },
  ],
});
