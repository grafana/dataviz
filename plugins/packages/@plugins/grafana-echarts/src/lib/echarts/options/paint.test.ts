import { applyRendererPaint } from './paint';

it('applies independent fill and stroke alpha to named graph nodes and pie slices', () => {
  for (const type of ['graph', 'pie']) {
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
