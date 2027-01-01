import { type CustomSeriesRenderItemAPI, type CustomSeriesRenderItemParams } from 'echarts';
import { buildExemplarMarkerSeries, EXEMPLAR_SERIES_ID } from 'lib/echarts/options/exemplarMarkers';
import { type TooltipModel } from 'lib/echarts/tooltip/types';

const points = [
  { x: 1000, y: 2.5 },
  { x: 1500, y: 0.5 },
];

/** The element of the item at `dataIndex`, with a coordinate system that maps `[x, y]` to `[x / 10, 300 - y * 10]`. */
const renderItemAt = (series: ReturnType<typeof buildExemplarMarkerSeries>, dataIndex: number) => {
  const renderItem = series?.renderItem;
  const data = series?.data as number[][];
  if (typeof renderItem !== 'function') {
    throw new Error('no renderItem');
  }
  // `renderItem` reads `value` and `coord` only.
  const api = {
    value: (dim: number) => data[dataIndex][dim],
    coord: ([x, y]: number[]) => [x / 10, 300 - y * 10],
  } as unknown as CustomSeriesRenderItemAPI;
  return renderItem({ dataIndex } as CustomSeriesRenderItemParams, api);
};

describe('buildExemplarMarkerSeries', () => {
  it('is a named custom series that the grid clips, with an item tooltip', () => {
    expect(buildExemplarMarkerSeries(points, { color: 'red', zlevel: 3 })).toMatchObject({
      id: EXEMPLAR_SERIES_ID,
      name: EXEMPLAR_SERIES_ID,
      type: 'custom',
      clip: true,
      progressive: 0,
      zlevel: 3,
      legendHoverLink: false,
      tooltip: { trigger: 'item' },
    });
  });

  // The Y extent comes from the encoded dimensions, so a marker does not change the Y axis.
  it('puts the Y of each point out of the encoded dimensions', () => {
    const series = buildExemplarMarkerSeries(points, { color: 'red' });
    expect(series?.encode).toEqual({ x: 0, y: 1 });
    expect(series?.data).toEqual([
      [1000, NaN, 2.5],
      [1500, NaN, 0.5],
    ]);
  });

  it('returns nothing when there is no point', () => {
    expect(buildExemplarMarkerSeries([], { color: 'red' })).toBeUndefined();
  });

  // [1000, 2.5] is the pixel [100, 275]. Core draws a box with a border of 1 px and 30% white over the hovered
  // marker. The box is 1 px smaller, so its stroke of 1 px covers the edge of the marker and not more.
  it('draws a square of 6 px on the pixel of the point, and the hover box of core in it', () => {
    expect(renderItemAt(buildExemplarMarkerSeries(points, { color: 'rgba(255,0,255,0.7)' }), 0)).toEqual({
      type: 'group',
      children: [
        { type: 'rect', shape: { x: 97, y: 272, width: 6, height: 6 }, style: { fill: 'rgba(255,0,255,0.7)' } },
        {
          type: 'rect',
          shape: { x: 97.5, y: 272.5, width: 5, height: 5 },
          style: { fill: 'rgba(255, 255, 255, 0.3)', stroke: 'white', lineWidth: 1, opacity: 0 },
          emphasis: { style: { opacity: 1 } },
        },
      ],
    });
  });

  it('draws no marker for a point with no pixel, as a value of 0 on a log axis', () => {
    const series = buildExemplarMarkerSeries([{ x: 1000, y: NaN }], { color: 'red' });
    expect(renderItemAt(series, 0)).toBeUndefined();
  });

  it('sends the tooltip of the hovered point to the sink', () => {
    const tooltip = jest.fn((index: number): TooltipModel => ({
      header: { label: 'Exemplar', value: `${index}` },
      rows: [],
    }));
    const sink = jest.fn();
    const formatter = buildExemplarMarkerSeries(points, { color: 'red', tooltip, sink })?.tooltip?.formatter;
    if (typeof formatter !== 'function') {
      throw new Error('no tooltip formatter');
    }
    // The formatter only reads `dataIndex` of the hovered item.
    formatter({ dataIndex: 1 } as Parameters<typeof formatter>[0], '', () => undefined);
    expect(tooltip).toHaveBeenCalledWith(1);
    expect(sink).toHaveBeenCalledWith({ header: { label: 'Exemplar', value: '1' }, rows: [] }, { dataIndex: 1 });
  });
});
