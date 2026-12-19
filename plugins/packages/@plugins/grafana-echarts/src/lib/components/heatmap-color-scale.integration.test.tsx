import { render } from '@testing-library/react';
import { cellRects, heatmapCanvasOptions, leRowsFrame, matrixFrame, renderHeatmap } from 'test/heatmapCanvas';
import { getAxisCanvasEvents, getComponent, width } from 'test/panel';
import { type PanelOptions } from 'types';

type CanvasEvent = { type: string; props?: Record<string, unknown>; transform?: number[] };

const lastPaint = (events: CanvasEvent[]) =>
  events.slice(Math.max(0, events.map((e) => e.type).lastIndexOf('clearRect')));

const barPieces = (events: CanvasEvent[]) => {
  let fill: unknown;
  return lastPaint(events).flatMap(({ type, props, transform }) => {
    if (type === 'fillStyle') {
      fill = props?.value;
    }
    if (type !== 'rect' || !props || !transform) {
      return [];
    }
    const piece = {
      left: transform[4] + Number(props.x),
      top: transform[5] + Number(props.y),
      width: Number(props.width),
      height: Number(props.height),
      fill,
    };
    return piece.width === 9 || piece.height === 9 ? [piece] : [];
  });
};

const barBounds = (events: CanvasEvent[]) => {
  const pieces = barPieces(events);
  return {
    left: Math.min(...pieces.map((piece) => piece.left)),
    top: Math.min(...pieces.map((piece) => piece.top)),
    right: Math.max(...pieces.map((piece) => piece.left + piece.width)),
    bottom: Math.max(...pieces.map((piece) => piece.top + piece.height)),
  };
};

const fills = (events: CanvasEvent[]) => {
  let fillStyle: unknown;
  return lastPaint(events)
    .flatMap(({ type, props }) => {
      if (type === 'fillStyle') {
        fillStyle = props?.value;
      }
      return type === 'fill' ? [JSON.stringify({ path: props?.path, fillStyle })] : [];
    })
    .sort();
};

const labels = (events: CanvasEvent[]) => {
  let font = '';
  return lastPaint(events).flatMap((event) => {
    if (event.type === 'font') {
      font = String(event.props?.value);
    }
    return event.type === 'fillText' && font.startsWith('11px')
      ? [{ text: String(event.props?.text), x: event.transform?.[4], y: event.transform?.[5] }]
      : [];
  });
};

const oranges: Partial<PanelOptions> = { heatmapColorScheme: 'Oranges' };

describe('heatmap color scale width', () => {
  it.each([
    ['binned', leRowsFrame, {}],
    ['matrix', matrixFrame, { heatmapLayout: 'matrix' }],
  ] as const)('makes the column on the right as wide as the width option (%s)', async (_layout, frame, layout) => {
    const { defaultEvents } = await renderHeatmap([frame], {
      ...oranges,
      ...layout,
      heatmapColorScale: { placement: 'right', width: 120 },
    });
    expect(barBounds(defaultEvents)).toMatchObject({ left: width - 120 + 8, right: width - 120 + 17 });
  });
});

describe('heatmap color scale after a panel resize', () => {
  it.each([
    ['right', [leRowsFrame], { ...oranges }, { width: 400, height: 200 }],
    [
      'right, 35% wide',
      [leRowsFrame],
      { ...oranges, heatmapColorScale: { placement: 'right', width: '35%' } },
      { width: 600, height: 300 },
    ],
    ['bottom', [leRowsFrame], { ...oranges, heatmapColorScale: { placement: 'bottom' } }, { width: 260, height: 300 }],
    [
      'opacity',
      [leRowsFrame],
      { color: { mode: 'opacity', fill: 'blue', scale: 'linear' } },
      { width: 400, height: 200 },
    ],
    ['matrix', [matrixFrame], { heatmapLayout: 'matrix', ...oranges }, { width: 400, height: 160 }],
  ] as const)(
    'draws the color scale and the cells for the new size, as a first render at that size (%s)',
    async (_name, frames, options, size) => {
      const component = (panelSize?: { width: number; height: number }) =>
        getComponent([...frames], 'heatmap', heatmapCanvasOptions(options), undefined, panelSize, 'heatmap');
      const drawn = async (container: HTMLElement) => {
        const { defaultEvents, seriesEvents } = await getAxisCanvasEvents(container);
        return { colorScale: fills(defaultEvents), labels: labels(defaultEvents), cells: cellRects(seriesEvents) };
      };
      const first = render(component(size));
      const expected = await drawn(first.container);
      first.unmount();

      const start = component();
      const { container, rerender } = render(start);
      const before = await drawn(container);
      rerender(component({ ...start.props.children.props, ...size }));
      const after = await drawn(container);

      expect(before.colorScale).not.toEqual(expected.colorScale);
      expect(after).toEqual(expected);
    }
  );
});
