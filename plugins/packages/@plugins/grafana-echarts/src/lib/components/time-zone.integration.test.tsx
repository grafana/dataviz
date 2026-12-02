import { FieldType, toDataFrame } from '@grafana/data';
import { render } from '@testing-library/react';
import { AXIS_ZLEVEL, SERIES_ZLEVEL } from 'test/canvas';
import { defaultTimeRange, getAxisCanvasEvents, getComponent } from 'test/panel';

// The core "Time zone" option of Time series (#131): the time axis of the cartesian panel uses the zone of
// `options.timezone` in place of the dashboard zone. The harness gives the dashboard zone `utc`.
const START = defaultTimeRange.from.valueOf();
const frame = toDataFrame({
  fields: [
    { name: 'time', type: FieldType.time, values: [0, 1, 2, 3].map((i) => START + i * 45 * 60_000) },
    { name: 'cpu', type: FieldType.number, values: [10, 40, 20, 50] },
  ],
});

/** The hour of each `HH:MM` label of the x axis. */
const xAxisHours = async (timezone: string[] | undefined) => {
  const { container, unmount } = render(
    getComponent([frame], 'line', {
      timezone,
      zLevel: { series: SERIES_ZLEVEL, axis: AXIS_ZLEVEL },
      animation: { enabled: false },
    })
  );
  const { defaultEvents } = await getAxisCanvasEvents(container);
  unmount();
  return defaultEvents
    .filter((event) => event.type === 'fillText')
    .map((event) => String(event.props.text))
    .filter((text) => /^\d{2}:\d{2}$/.test(text))
    .map((text) => Number(text.slice(0, 2)));
};

describe('Time zone option', () => {
  it('moves the time axis labels to the zone of the option', async () => {
    const utc = await xAxisHours(undefined);
    const tokyo = await xAxisHours(['Asia/Tokyo']);

    expect(utc.length).toBeGreaterThan(1);
    // Tokyo is 9 hours after UTC, with no daylight saving time.
    expect(tokyo).toEqual(utc.map((hour) => (hour + 9) % 24));
  });

  it('keeps the dashboard zone for the default zone of the option', async () => {
    expect(await xAxisHours([''])).toEqual(await xAxisHours(undefined));
  });
});
