import { makeHeaderValueFormatter } from './panelTooltip';

// The time of the tooltip header, from an item of a time axis.
describe('makeHeaderValueFormatter', () => {
  const header = makeHeaderValueFormatter('utc', undefined);
  const time = Date.parse('2026-01-01T01:00:00Z');

  it('reads the time from the x value of the item', () => {
    expect(header({ value: [time, 10], name: '' })?.coordinate).toEqual({ type: 'time', value: time });
  });

  // Bar alignment (#122): the x value of a moved bar is not its time. The item name has the time.
  it('reads the time from the name of a bar that "Bar alignment" moves', () => {
    const moved = { value: [time - 720000, 10], name: new Date(time).toISOString() };
    expect(header(moved)?.coordinate).toEqual({ type: 'time', value: time });
  });

  it('gives no header for an item with no time', () => {
    expect(header({ value: 10 })).toBeUndefined();
  });
});
