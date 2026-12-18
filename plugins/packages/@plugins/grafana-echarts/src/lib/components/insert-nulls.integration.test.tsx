import { type DataFrame, FieldType, toDataFrame } from '@grafana/data';
import { render } from '@testing-library/react';
import { SERIES_ZLEVEL } from 'test/canvas';
import { getCanvasEvents, getComponent } from 'test/panel';

// "Disconnect values" (`custom.insertNulls`, see `lib/grafana/insertNulls.ts`) as drawn primitives. A
// break in the line starts a new subpath (`moveTo`), so the count of `moveTo` calls in the line
// paths of the series layer is the count of line pieces.

const STEP = 15 * 60_000;
const START = 1783137094497;
// Steps between the rows: 1, 1, 4, 1. The data has no null.
const TIMES = [0, 1, 2, 6, 7].map((step) => START + step * STEP);

const frame = (custom: { insertNulls?: boolean | number; spanNulls?: boolean }) =>
  toDataFrame({
    fields: [
      { name: 'time', type: FieldType.time, values: TIMES },
      { name: 'cpu', type: FieldType.number, values: [1, 3, 2, 4, 3], config: { displayName: 'cpu', custom } },
    ],
  });

/** The line pieces of a render: the `moveTo` calls of each path that has a `lineTo`. */
const pieces = async (frames: DataFrame[]) => {
  const { container, unmount } = render(
    getComponent(frames, 'line', { zLevel: { series: SERIES_ZLEVEL }, animation: { enabled: false } })
  );
  const { seriesEvents } = await getCanvasEvents(container);
  unmount();
  let total = 0;
  let path: string[] = [];
  const close = () => {
    if (path.includes('lineTo')) {
      total += path.filter((type) => type === 'moveTo').length;
    }
    path = [];
  };
  for (const { type } of seriesEvents) {
    if (type === 'beginPath') {
      close();
    }
    path.push(type);
  }
  close();
  return total;
};

describe('Disconnect values: drawn line pieces', () => {
  it('draws one piece when `false`', async () => {
    expect(await pieces([frame({ insertNulls: false })])).toBe(1);
  });

  it('breaks the line at a gap that is longer than the threshold', async () => {
    expect(await pieces([frame({ insertNulls: 2 * STEP })])).toBe(2);
  });

  it('draws one piece when no gap is longer than the threshold', async () => {
    expect(await pieces([frame({ insertNulls: 4 * STEP })])).toBe(1);
  });

  it('connects across the gap when Connect null values is Always', async () => {
    expect(await pieces([frame({ insertNulls: 2 * STEP, spanNulls: true })])).toBe(1);
  });
});
