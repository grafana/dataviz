import { render } from '@testing-library/react';
import { cellRects, heatmapCanvasOptions, leRowsFrame, matrixFrame, renderHeatmap } from 'test/heatmapCanvas';
import { getAxisCanvasEvents, getComponent, height, width } from 'test/panel';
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

describe('heatmap color scale, as the color scale of core Heatmap', () => {
  it('draws a bar 9 px wide and 20 px shorter than the panel, 8 px into a column on the right that fits the labels', async () => {
    const { defaultEvents } = await renderHeatmap([leRowsFrame], oranges);
    const column = 8 + 9 + 8 + 8 + 8;
    expect(barBounds(defaultEvents)).toEqual({
      left: width - column + 8,
      top: 10,
      right: width - column + 17,
      bottom: 290,
    });
    expect(labels(defaultEvents)).toEqual(
      ['0', '1', '3', '4', '5', '6', '8', '9'].map((text) => expect.objectContaining({ text, x: width - column + 25 }))
    );
  });

  it('draws the labels at the values, the lowest at the bottom of the bar and the highest at the top', async () => {
    const drawn = labels((await renderHeatmap([leRowsFrame], oranges)).defaultEvents);
    expect(drawn[0]).toMatchObject({ text: '0', y: 290 });
    expect(drawn[drawn.length - 1]).toMatchObject({ text: '9', y: 10 });
    expect(drawn[1].y).toBeCloseTo(290 - 280 / 9, 6);
  });

  it('draws the steps of the scheme with no space between them', async () => {
    const pieces = barPieces((await renderHeatmap([leRowsFrame], oranges)).defaultEvents)
      .filter((piece) => piece.height < 280)
      .sort((a, b) => a.top - b.top);
    expect(pieces.length).toBeGreaterThan(1);
    pieces.slice(1).forEach((piece, i) => expect(piece.top).toBeLessThanOrEqual(pieces[i].top + pieces[i].height));
  });

  it('makes the column on the right as wide as the width option', async () => {
    const { defaultEvents } = await renderHeatmap([leRowsFrame], {
      ...oranges,
      heatmapColorScale: { placement: 'right', width: 120 },
    });
    expect(barBounds(defaultEvents)).toMatchObject({ left: width - 120 + 8, right: width - 120 + 17 });
  });

  it('moves the cells away from a wider color scale column', async () => {
    const auto = await renderHeatmap([leRowsFrame], oranges);
    const wide = await renderHeatmap([leRowsFrame], {
      ...oranges,
      heatmapColorScale: { placement: 'right', width: 120 },
    });
    const right = (events: CanvasEvent[]) => Math.max(...cellRects(events).map((cell) => cell.x + cell.width));
    expect(right(auto.seriesEvents) - right(wide.seriesEvents)).toBeCloseTo(120 - 41, 0);
  });

  it('draws a bar of at most 300 px below the plot, 25 px from the left edge, with the labels below it', async () => {
    const { defaultEvents } = await renderHeatmap([leRowsFrame], {
      ...oranges,
      heatmapColorScale: { placement: 'bottom' },
    });
    expect(barBounds(defaultEvents)).toEqual({ left: 25, top: height - 35, right: 325, bottom: height - 26 });
    const drawn = labels(defaultEvents);
    expect(drawn.map(({ text }) => text)).toEqual(['0', '2', '4', '5', '7', '9']);
    drawn.forEach(({ text, x }) => expect(x).toBeCloseTo(25 + (Number(text) / 9) * 300, 6));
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
