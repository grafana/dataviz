import { type DataFrame, LoadingState } from '@grafana/data';
import { BigValueGraphMode, BigValueTextMode } from '@grafana/schema';
import { render, screen } from '@testing-library/react';
import { getChart } from 'test/canvas';
import { getComponent, getSeriesCanvasEvents, waitForFinished } from 'test/panel';
import { cpuFrame, drawnTexts, renderStat, seriesFrame, singlePointFrame, statCanvasOptions } from 'test/statCanvas';

// Stat integration tests: claims about what the panel draws, with no baseline. The pictures are in
// `stat.canvas.test.tsx`.

const strokeCount = (events: Array<{ type: string }>) => events.filter((event) => event.type === 'stroke').length;

describe('stat panel', () => {
  it('draws the last value of the series, with its unit', async () => {
    const { seriesEvents } = await renderStat([cpuFrame]);
    expect(drawnTexts(seriesEvents).join('')).toBe('72%');
  });

  it('draws the name of each value when the panel has more than one value', async () => {
    const { seriesEvents } = await renderStat([seriesFrame(2)]);
    expect(drawnTexts(seriesEvents)).toEqual(expect.arrayContaining(['server-1', 'server-2']));
  });

  it('draws no name for one value when the panel has a title', async () => {
    const { seriesEvents } = await renderStat([cpuFrame]);
    expect(drawnTexts(seriesEvents)).not.toContain('cpu');
  });

  it('draws the name of one value when the panel has no title', async () => {
    const { seriesEvents } = await renderStat([cpuFrame], {}, undefined, { title: '' });
    expect(drawnTexts(seriesEvents)).toContain('cpu');
  });

  it('draws only the name in the Name text mode', async () => {
    const { seriesEvents } = await renderStat([cpuFrame], { textMode: BigValueTextMode.Name });
    expect(drawnTexts(seriesEvents)).toEqual(['cpu']);
  });

  it('draws no text in the None text mode', async () => {
    const { seriesEvents } = await renderStat([cpuFrame], { textMode: BigValueTextMode.None });
    expect(drawnTexts(seriesEvents)).toEqual([]);
  });

  it('draws one sparkline line for each value', async () => {
    const { seriesEvents } = await renderStat([seriesFrame(2)]);
    expect(strokeCount(seriesEvents)).toBe(2);
  });

  it('draws no sparkline when the graph mode is None', async () => {
    const { seriesEvents } = await renderStat([cpuFrame], { graphMode: BigValueGraphMode.None });
    expect(strokeCount(seriesEvents)).toBe(0);
  });

  it('draws no sparkline for a series with one row', async () => {
    const { seriesEvents } = await renderStat([singlePointFrame]);
    expect(strokeCount(seriesEvents)).toBe(0);
    expect(drawnTexts(seriesEvents).join('')).toBe('35');
  });

  it('gives each cell the name and the value of its value as text for a screen reader', async () => {
    await renderStat([seriesFrame(2)]);
    expect(screen.getByText('server-1: 22')).toBeDefined();
    expect(screen.getByText('server-2: 11')).toBeDefined();
    expect(screen.queryByRole('img')).toBeNull();
  });

  it('gives the name of the value in the text of the cell when the text mode hides it', async () => {
    const { seriesEvents } = await renderStat([cpuFrame], { textMode: BigValueTextMode.Value });
    expect(drawnTexts(seriesEvents)).not.toContain('cpu');
    expect(screen.getByText('cpu: 72%')).toBeDefined();
  });

  it('draws the last value of each update while the data streams', async () => {
    const component = (frames: DataFrame[]) =>
      getComponent(frames, 'stat', statCanvasOptions(), { state: LoadingState.Streaming }, undefined, 'stat');
    const { container, rerender } = render(component([singlePointFrame]));
    expect(drawnTexts((await getSeriesCanvasEvents(container)).seriesEvents).join('')).toBe('35');

    rerender(component([cpuFrame]));
    expect(drawnTexts((await getSeriesCanvasEvents(container)).seriesEvents).join('')).toBe('72%');
  });

  it('moves the arrow of a percent change into its cell after a resize', async () => {
    const component = (width: number) =>
      getComponent(
        [seriesFrame(2)],
        'stat',
        statCanvasOptions({ showPercentChange: true }),
        undefined,
        { width },
        'stat'
      );
    const { container, rerender } = render(component(400));
    const chart = getChart(container).chart!;
    await waitForFinished(chart);
    // The arrows are the only `path` elements of the series.
    const arrowLefts = () =>
      chart
        .getZr()
        .storage.getDisplayList(true)
        .filter((element) => element.type === 'path')
        .map((element) => element.getBoundingRect().x)
        .sort((a, b) => a - b);
    // The two cells are side by side, so the second arrow is in the right half of the chart.
    expect(arrowLefts()[1]).toBeGreaterThan(200);

    rerender(component(800));
    await waitForFinished(chart);
    expect(arrowLefts()[1]).toBeGreaterThan(400);
  });

  it.each([50, 200])('draws the name of each of %s values, and no name is cut', async (count) => {
    const { seriesEvents } = await renderStat([seriesFrame(count)]);
    const names = Array.from({ length: count }, (_, index) => `server-${index + 1}`);
    expect(drawnTexts(seriesEvents)).toEqual(expect.arrayContaining(names));
  });
});
