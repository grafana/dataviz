import { applyRendererPaint } from './paint';

it('applies independent fill and stroke alpha to named graph nodes and pie slices', () => {
  for (const type of ['graph', 'pie', 'funnel']) {
    const mark = { name: 'A', itemStyle: { color: '#ff0000', borderRadius: 3 } };
    const links = [{ lineStyle: { opacity: 1 } }];
    applyRendererPaint(
      [{ type, data: [mark], links }],
      [
        { width: 2, fill: 0.3, opacity: 0.7 },
        { field: 'A', fill: 0 },
        { field: 'A', style: 'dashed' },
      ]
    );
    expect(mark.itemStyle).toEqual({
      color: '#ff000000',
      borderColor: '#ff0000b3',
      borderRadius: 3,
      borderWidth: 2,
      borderType: 'dashed',
    });
    expect(links).toEqual([{ lineStyle: { opacity: 1 } }]);
  }
});

it('preserves line geometry and per-bar colors when applying paint overrides', () => {
  const line = { name: 'A', type: 'line', lineStyle: { width: 3, type: [10, 10] } };
  const bar = {
    name: 'B',
    type: 'bar',
    itemStyle: { color: 'blue', borderWidth: 2 },
    data: [{ itemStyle: { color: '#ff0000' } }],
  };
  applyRendererPaint([line, bar], [{ opacity: 0.5 }, { field: 'A', opacity: 0 }, { field: 'B', fill: 0.3 }]);
  expect(line.lineStyle).toEqual({ width: 3, type: [10, 10], opacity: 0 });
  expect(bar.data[0].itemStyle).toMatchObject({ color: '#ff00004d', borderWidth: 2 });
});

it('keeps boxplot markers separate and preserves the original stroke when changing the box fill', () => {
  const box = { type: 'boxplot', itemStyle: { color: '#ff00004d', borderColor: '#ff0000' } };
  const mean = { type: 'scatter', name: 'Mean', itemStyle: { color: '#ff0000' } };
  const outlier = { ...mean, name: 'Outlier' };
  applyRendererPaint([box, mean, outlier], [{ fill: 0, width: 4 }], 'boxplot');
  expect(box.itemStyle).toEqual({ color: '#ff000000', borderColor: '#ff0000', borderWidth: 4 });
  expect(mean.itemStyle).toEqual({ color: '#ff0000' });
  expect(outlier.itemStyle).toEqual({ color: '#ff0000' });
});

it.each(['scatter', 'effectScatter'])('paints %s symbols and individually colored points', (type) => {
  const series = { type, name: 'API', itemStyle: { color: '#ff0000' }, data: [{ itemStyle: { color: '#00ff00' } }] };
  applyRendererPaint([series], [{ fill: 0.25 }, { field: 'API', width: 3 }]);
  expect(series.itemStyle).toMatchObject({ color: '#ff000040', borderWidth: 3 });
  expect(series.data[0].itemStyle).toMatchObject({ color: '#00ff0040', borderColor: '#00ff00' });
});

it('paints both directions of a candlestick without changing wick colors', () => {
  const series = {
    type: 'candlestick',
    itemStyle: { color: '#ff0000', color0: '#00ff00', borderColor: '#111111', borderColor0: '#222222' },
  };
  applyRendererPaint([series], [{ fill: 0.5 }]);
  expect(series.itemStyle).toMatchObject({
    color: '#ff000080',
    color0: '#00ff0080',
    borderColor: '#111111',
    borderColor0: '#222222',
  });
});

it.each(['chord', 'sankey'])('preserves endpoint colors for %s ribbons while fading nodes', (type) => {
  const node = { name: 'A', itemStyle: { color: '#ff0000' } };
  const series = { type, data: [node], lineStyle: { color: 'gradient', opacity: 0.7 } };
  applyRendererPaint([series], [{ fill: 0.5 }, { field: 'A', fill: 0 }]);
  expect(node.itemStyle).toMatchObject({ color: '#ff0000', opacity: 0 });
  expect(series.lineStyle).toEqual({ color: 'gradient', opacity: 0.7 });
});
