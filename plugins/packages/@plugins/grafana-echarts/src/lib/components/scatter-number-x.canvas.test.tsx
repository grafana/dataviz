import { FieldType, toDataFrame } from '@grafana/data';
import { render } from '@testing-library/react';
import { normalizeCanvasEvents, SERIES_ZLEVEL } from 'test/canvas';
import { getCanvasEvents, getComponent, height, width } from 'test/panel';

// Canvas baseline of a scatter panel with no time field (issue #1065). The first number field is X, on a
// number x axis: the points are at the distances of the X values, not at equal steps.

describe('scatter on a number x axis', () => {
  it('draws the second number field against the first, with number spacing on x', async () => {
    const frame = toDataFrame({
      fields: [
        { name: 'duration', type: FieldType.number, values: [1, 2, 10, 20], config: { unit: 'ms' } },
        { name: 'size', type: FieldType.number, values: [5, 8, 30, 20] },
      ],
    });
    const { container } = render(
      getComponent([frame], 'scatter', {
        zLevel: { series: SERIES_ZLEVEL },
        animation: { enabled: false },
        editorMode: 'advanced',
      })
    );
    const { defaultEvents, seriesEvents } = await getCanvasEvents(container);

    expect(normalizeCanvasEvents(seriesEvents)).toMatchCanvasSnapshot(defaultEvents, { width, height });
  });

  // Core XY chart field settings (#1066). The X values are not in order: a line connects the points in row order.
  it.each([
    ['square points with a wide stroke', { pointShape: 'square', pointStrokeWidth: 4, fillOpacity: 20 }],
    ['a dashed line with no points', { show: 'lines', lineWidth: 5, lineStyle: { fill: 'dash', dash: [10, 10] } }],
    ['a line and its points', { show: 'points+lines' }],
  ])('draws %s', async (_name, custom) => {
    const frame = toDataFrame({
      fields: [
        { name: 'duration', type: FieldType.number, values: [10, 1, 20, 2] },
        { name: 'size', type: FieldType.number, values: [30, 5, 20, 8], config: { custom } },
      ],
    });
    const { container } = render(
      getComponent([frame], 'scatter', { zLevel: { series: SERIES_ZLEVEL }, animation: { enabled: false } })
    );
    const { defaultEvents, seriesEvents } = await getCanvasEvents(container);

    expect(normalizeCanvasEvents(seriesEvents)).toMatchCanvasSnapshot(defaultEvents, { width, height });
  });
});
