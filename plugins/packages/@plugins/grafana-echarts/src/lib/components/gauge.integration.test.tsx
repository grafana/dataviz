import { type DataFrame, LoadingState } from '@grafana/data';
import { render, screen } from '@testing-library/react';
import { gaugeFrame, gaugeOptions, renderGauge } from 'test/gaugeCanvas';
import { getComponent, getSeriesCanvasEvents } from 'test/panel';

// Gauge renders that compare the drawn primitives of two renders. The baselines are in `gauge.canvas.test.tsx`.

type CanvasEvents = Awaited<ReturnType<typeof renderGauge>>['seriesEvents'];

/** The texts that the canvas drew, in draw order. */
const drawnTexts = (events: CanvasEvents) =>
  events.filter((event) => event.type === 'fillText').map((event) => String(event.props.text));

/** The number of shapes that the canvas filled or stroked. */
const drawnShapes = (events: CanvasEvents) =>
  events.filter((event) => event.type === 'fill' || event.type === 'stroke').length;

const oneValue = () => [gaugeFrame({ cpu: [10, 40, 72] })];

describe('gauge renders', () => {
  it('draws the value of one gauge and no name', async () => {
    const { seriesEvents } = await renderGauge(oneValue());
    expect(drawnTexts(seriesEvents)).toEqual(['72']);
  });

  it('draws the value and the name of each gauge when the panel has many values', async () => {
    const { seriesEvents } = await renderGauge([gaugeFrame({ cpu: [72], memory: [35] })]);
    expect(drawnTexts(seriesEvents).sort()).toEqual(['35', '72', 'cpu', 'memory']);
  });

  it.each(['gauge', 'circle'] as const)(
    'shortens only long names on a %s and keeps the full accessible name',
    async (shape) => {
      const name = 'production-eu-west-3 checkout-service p99 latency';
      const { seriesEvents } = await renderGauge([gaugeFrame({ [name]: [72], cpu: [35] })], { shape });
      const texts = drawnTexts(seriesEvents);
      expect(texts).toContainEqual(expect.stringMatching(/^production.*…$/));
      expect(texts).not.toContain(name);
      expect(texts).toContain('cpu');
      const chart = screen.getByRole('img', { name: `${name}: 72; cpu: 35` });
      expect(getComputedStyle(chart).letterSpacing).toBe('normal');
    }
  );

  it.each([
    ['value_and_name', ['72', 'cpu']],
    ['name', ['cpu']],
    ['none', []],
  ] as const)('draws the texts of text mode %s', async (textMode, texts) => {
    const { seriesEvents } = await renderGauge(oneValue(), { textMode });
    expect(drawnTexts(seriesEvents).sort()).toEqual([...texts].sort());
  });

  it('gives the chart the name and the value of each gauge as its accessible name', async () => {
    await renderGauge([gaugeFrame({ cpu: [72], memory: [35] })]);
    expect(screen.getByRole('img', { name: 'cpu: 72; memory: 35' })).toBeDefined();
  });

  it('draws the last value of each update while the data streams', async () => {
    const component = (frames: DataFrame[]) =>
      getComponent(frames, 'gauge', gaugeOptions(), { state: LoadingState.Streaming }, undefined, 'gauge');
    const { container, rerender } = render(component([gaugeFrame({ cpu: [35] })]));
    expect(drawnTexts((await getSeriesCanvasEvents(container)).seriesEvents)).toEqual(['35']);

    rerender(component(oneValue()));
    expect(drawnTexts((await getSeriesCanvasEvents(container)).seriesEvents)).toEqual(['72']);
  });

  it('draws the gauges for the new size after a panel resize, as a first render at that size', async () => {
    const frames = [gaugeFrame({ cpu: [72], memory: [35] })];
    const component = (size?: { width: number; height: number }) =>
      getComponent(frames, 'gauge', gaugeOptions(), undefined, size, 'gauge');
    const size = { width: 240, height: 200 };
    const first = render(component(size));
    const expected = (await getSeriesCanvasEvents(first.container)).seriesEvents;
    first.unmount();

    const start = component();
    const { container, rerender } = render(start);
    const before = (await getSeriesCanvasEvents(container)).seriesEvents;
    // The same data and options, so only the size changes.
    rerender(component({ ...start.props.children.props, ...size }));
    const after = (await getSeriesCanvasEvents(container)).seriesEvents;

    expect(before).not.toEqual(expected);
    expect(after).toEqual(expected);
  });

  it('draws fewer shapes with no threshold band', async () => {
    const withBand = await renderGauge(oneValue());
    const noBand = await renderGauge(oneValue(), { showThresholdMarkers: false });
    expect(drawnShapes(noBand.seriesEvents)).toBeLessThan(drawnShapes(withBand.seriesEvents));
  });
});
