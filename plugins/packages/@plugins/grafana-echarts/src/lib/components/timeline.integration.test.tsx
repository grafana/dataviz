import { type DataFrame, FieldType } from '@grafana/data';
import { VisibilityMode } from '@grafana/schema';
import { fireEvent, render, screen } from '@testing-library/react';
import { TIMELINE_ISSUE_MESSAGES } from 'lib/grafana/timeline/prepareTimeline';
import { getAxisCanvasEvents, getComponent, renderWithGrafana } from 'test/panel';
import {
  barRects,
  barTexts,
  DENSE_ROWS,
  denseFrame,
  renderTimeline,
  shortStateFrame,
  singleLaneFrame,
  startEndFrame,
  statusGridFrame,
  stringsFrame,
  timelineCanvasOptions,
} from 'test/timelineCanvas';

// State timeline core-parity claims, stated as counts and as differences between two
// renders. No baselines here: the drawn geometry is pinned next door in
// `timeline.canvas.test.tsx`. See `test/timelineCanvas.tsx` for the fixtures.

const bars = async (...args: Parameters<typeof renderTimeline>) =>
  barRects((await renderTimeline(...args)).seriesEvents);

describe('state timeline bars', () => {
  it('draws more bars with mergeValues off than on', async () => {
    const merged = await bars([stringsFrame()], { mergeValues: true });
    const unmerged = await bars([stringsFrame()], { mergeValues: false });
    // Two lanes of nine rows, less one null: 17 rows, and fewer merged states.
    expect(unmerged).toHaveLength(17);
    expect(merged.length).toBeLessThan(unmerged.length);
  });

  it('draws a gap for a null', async () => {
    const [laneA, laneB] = [0, 1].map(async (lane) => {
      const rects = await bars([stringsFrame()], { mergeValues: false });
      const tops = [...new Set(rects.map((rect) => rect.y))].sort((a, b) => a - b);
      return rects.filter((rect) => rect.y === tops[lane]);
    });
    // Lane B has one null row, so one bar less than lane A, and the bars do not touch there.
    expect((await laneA).length - (await laneB).length).toBe(1);
    const b = await laneB;
    const gaps = b.slice(1).filter((rect, i) => rect.x > b[i].x + b[i].width);
    expect(gaps).toHaveLength(1);
  });

  it('draws shorter bars with a lower rowHeight', async () => {
    const tall = await bars([stringsFrame()], { rowHeight: 0.9 });
    const short = await bars([stringsFrame()], { rowHeight: 0.5 });
    expect(short[0].height).toBeLessThan(tall[0].height);
    expect(short[0].height / tall[0].height).toBeCloseTo(0.5 / 0.9, 1);
  });

  it('fills the full height with a single lane, whatever the rowHeight', async () => {
    const one = await bars([singleLaneFrame()], { rowHeight: 0.5 });
    const two = await bars([stringsFrame()], { rowHeight: 1 });
    const top = Math.min(...two.map((rect) => rect.y));
    const bottom = Math.max(...two.map((rect) => rect.y + rect.height));
    expect(one[0].y).toBe(top);
    expect(one[0].y + one[0].height).toBe(bottom);
  });

  it('runs the last state of a lane to the end of the time range', async () => {
    const rects = await bars([startEndFrame()]);
    const one = await bars([singleLaneFrame()]);
    // The Gantt shape ends at its end time; a plain frame ends at the right grid edge.
    const right = (list: typeof rects) => Math.max(...list.map((rect) => rect.x + rect.width));
    expect(right(rects)).toBeLessThan(right(one));
  });

  it('draws a state that ends at its start as a 1 px bar', async () => {
    const frame = startEndFrame();
    const [start, end] = frame.fields;
    end.values = [end.values[0], start.values[1], end.values[2]];
    const rects = (await bars([frame])).sort((a, b) => a.x - b.x);
    expect(rects).toHaveLength(3);
    expect(rects[1].width).toBe(1);
  });
});

describe('state timeline dense lanes', () => {
  it('draws at most one 1 px bar per pixel column', async () => {
    const thin = (await bars([denseFrame()])).filter((rect) => rect.width === 1);
    expect(thin.length).toBeGreaterThan(100);
    expect(new Set(thin.map((rect) => rect.x)).size).toBe(thin.length);
  });

  it('draws fewer bars than states, with no gap in the lane', async () => {
    const rects = await bars([denseFrame()]);
    expect(rects.length).toBeLessThan(DENSE_ROWS / 2);
    const sorted = [...rects].sort((a, b) => a.x - b.x);
    const gaps = sorted.slice(1).filter((rect, i) => rect.x > sorted[i].x + sorted[i].width);
    expect(gaps).toHaveLength(0);
  });
});

describe('state timeline null values', () => {
  const gaps = (rects: Awaited<ReturnType<typeof bars>>) => {
    const sorted = [...rects].sort((a, b) => a.y - b.y || a.x - b.x);
    return sorted.slice(1).filter((rect, i) => rect.y === sorted[i].y && rect.x > sorted[i].x + sorted[i].width);
  };

  it('closes the gap of a null with Connect null values', async () => {
    const off = await bars([stringsFrame()], { mergeValues: false });
    const on = await bars([stringsFrame({ spanNulls: true })], { mergeValues: false });
    expect(gaps(off)).toHaveLength(1);
    expect(gaps(on)).toHaveLength(0);
  });

  it('keeps the gap when the null is longer than the Connect null values threshold', async () => {
    // The null row is 40 minutes from the value before to the value after it.
    const short = await bars([stringsFrame({ spanNulls: 30 * 60 * 1000 })], { mergeValues: false });
    const long = await bars([stringsFrame({ spanNulls: 50 * 60 * 1000 })], { mergeValues: false });
    expect(gaps(short)).toHaveLength(1);
    expect(gaps(long)).toHaveLength(0);
  });

  it('adds gaps with Disconnect values under the row interval', async () => {
    const off = await bars([stringsFrame()]);
    const on = await bars([stringsFrame({ insertNulls: 15 * 60 * 1000 })]);
    expect(gaps(on).length).toBeGreaterThan(gaps(off).length);
  });
});

describe('state timeline value text', () => {
  it('draws no text with showValue never', async () => {
    const { seriesEvents } = await renderTimeline([stringsFrame()], { showValue: VisibilityMode.Never });
    expect(barTexts(seriesEvents)).toEqual([]);
  });

  it('draws text on a one-character bar with showValue always, but not auto', async () => {
    const auto = barTexts((await renderTimeline([shortStateFrame()], { showValue: VisibilityMode.Auto })).seriesEvents);
    const always = barTexts(
      (await renderTimeline([shortStateFrame()], { showValue: VisibilityMode.Always })).seriesEvents
    );
    expect(auto).toEqual(['OK', 'OK']);
    expect(always).toEqual(['OK', 'E', 'OK']);
  });

  it('cuts text to the bar width without an ellipsis', async () => {
    const texts = barTexts((await renderTimeline([stringsFrame()])).seriesEvents);
    expect(texts).toContain('ERR');
    expect(texts.some((text) => text.includes('…') || text.includes('...'))).toBe(false);
  });
});

describe('state timeline pages', () => {
  it('shows the lanes of the selected page after a change of page', async () => {
    const { container } = render(
      getComponent(
        [statusGridFrame()],
        'custom',
        timelineCanvasOptions({ perPage: 2 }),
        undefined,
        undefined,
        'timeline'
      )
    );
    const laneNames = async () =>
      barTexts((await getAxisCanvasEvents(container)).axisEvents).filter((text) =>
        ['api', 'db', 'cache'].includes(text)
      );
    expect(await laneNames()).toEqual(expect.arrayContaining(['api', 'db']));
    expect(await laneNames()).not.toContain('cache');
    fireEvent.click(screen.getByRole('button', { name: '2' }));
    expect(await laneNames()).toEqual(['cache']);
  });

  const pagedPanel = (frames: DataFrame[], perPage: number) =>
    getComponent(frames, 'custom', timelineCanvasOptions({ perPage }), undefined, undefined, 'timeline');
  const axisTexts = async (container: HTMLElement) => barTexts((await getAxisCanvasEvents(container)).axisEvents);

  it('shows the last page when the data changes and the selected page no longer exists', async () => {
    const { container, rerender } = render(pagedPanel([statusGridFrame()], 2));
    fireEvent.click(screen.getByRole('button', { name: '2' }));
    expect(await axisTexts(container)).toContain('cache');
    rerender(pagedPanel([singleLaneFrame()], 2));
    expect(await axisTexts(container)).toContain('server A');
  });

  it('makes no page for a field that the panel cannot draw', async () => {
    const frame = stringsFrame();
    // Between the two lanes. Objects, because Grafana gives a type to an `other` field of numbers or strings.
    const values = frame.fields[0].values.map(() => ({}));
    frame.fields.splice(2, 0, { name: 'meta', type: FieldType.other, values, config: {} });
    const { container } = render(pagedPanel([frame], 1));
    fireEvent.click(screen.getByRole('button', { name: '2' }));
    expect(await axisTexts(container)).toContain('server B');
    expect(screen.queryByRole('button', { name: '3' })).toBeNull();
  });

  it('keeps the page buttons on a page with a data issue, to go to a page with data', async () => {
    const frame = stringsFrame();
    frame.fields[1].values = frame.fields[1].values.map(() => null);
    const { container } = renderWithGrafana(pagedPanel([frame], 1));
    expect(
      await screen.findByText(TIMELINE_ISSUE_MESSAGES['empty-state-fields'], { exact: false })
    ).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: '2' }));
    expect(await axisTexts(container)).toContain('server B');
  });

  it.each([
    ['no time field', (frame: DataFrame) => frame.fields.shift(), TIMELINE_ISSUE_MESSAGES['no-time-field']],
    [
      'no graphable field',
      (frame: DataFrame) => frame.fields.splice(1),
      TIMELINE_ISSUE_MESSAGES['no-graphable-fields'],
    ],
  ])('shows the same data issue with a page size for %s', async (_name, change, message) => {
    const frame = stringsFrame();
    change(frame);
    renderWithGrafana(pagedPanel([frame], 1));
    expect(await screen.findByText(message, { exact: false })).toBeInTheDocument();
  });

  it('shows no page buttons with no page size', async () => {
    await renderTimeline([statusGridFrame()]);
    expect(screen.queryByRole('navigation')).toBeNull();
  });
});
