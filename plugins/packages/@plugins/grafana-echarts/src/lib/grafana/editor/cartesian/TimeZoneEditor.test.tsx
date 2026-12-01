import { resolveTimeZone } from 'lib/grafana/editor/cartesian/TimeZoneEditor';

describe('resolveTimeZone', () => {
  it('uses the dashboard zone for no option and for the default zone', () => {
    expect(resolveTimeZone(undefined, 'browser')).toBe('browser');
    expect(resolveTimeZone([], 'browser')).toBe('browser');
    expect(resolveTimeZone([''], 'browser')).toBe('browser');
  });

  it('uses the first zone of the option', () => {
    expect(resolveTimeZone(['utc', 'Europe/Stockholm'], 'browser')).toBe('utc');
  });
});
