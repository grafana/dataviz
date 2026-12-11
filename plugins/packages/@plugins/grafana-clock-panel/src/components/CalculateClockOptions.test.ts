import { LoadingState, PanelData } from '@grafana/data';
import moment from 'moment-timezone';
import {
  ClockMode,
  ClockOptions,
  ClockRefresh,
  ClockSource,
  ClockType,
  CountdownQueryCalculation,
  CountupQueryCalculation,
  DescriptionSource,
  FontWeight,
  ZoneFormat,
} from '../types';
import { CalculateClockOptions } from './CalculateClockOptions';

// Keep the template service mocked: the pre-fix line resolved the zone through getMoment(), so a revert should fail
// on the hour, not on a missing Grafana runtime.
jest.mock('@grafana/runtime', () => ({
  getTemplateSrv: () => ({ replace: (v: string) => v }),
}));

const zone = 'Europe/Berlin';

function clockOptions(endCountdownTime: string, panelZone = zone): ClockOptions {
  return {
    mode: ClockMode.countdown,
    refresh: ClockRefresh.dashboard,
    clockType: ClockType.H24,
    timezone: panelZone,
    countdownSettings: {
      source: ClockSource.input,
      endCountdownTime,
      queryCalculation: CountdownQueryCalculation.lastNotNull,
      queryField: '',
      endText: '00:00:00',
      noValueText: 'no value found',
      invalidValueText: 'invalid value',
    },
    countupSettings: {
      source: ClockSource.input,
      beginCountupTime: undefined,
      queryCalculation: CountupQueryCalculation.lastNotNull,
      queryField: '',
      beginText: '00:00:00',
      noValueText: 'no value found',
      invalidValueText: 'invalid value',
    },
    descriptionSettings: {
      source: DescriptionSource.input,
      descriptionText: '',
      queryField: '',
      noValueText: '',
      fontSize: '20px',
      fontWeight: FontWeight.normal,
    },
    dateSettings: {
      showDate: false,
      dateFormat: 'YYYY-MM-DD',
      locale: 'en-US',
      fontSize: '20px',
      fontWeight: FontWeight.normal,
    },
    timeSettings: { fontSize: '20px', fontWeight: FontWeight.normal },
    timezoneSettings: {
      showTimezone: false,
      zoneFormat: ZoneFormat.name,
      fontSize: '20px',
      fontWeight: FontWeight.normal,
    },
  };
}

const data = { state: LoadingState.Done, series: [] } as unknown as PanelData;

function targetFor(endCountdownTime: string, panelZone = zone): moment.Moment {
  return CalculateClockOptions({
    options: clockOptions(endCountdownTime, panelZone),
    timezone: panelZone,
    data,
    replaceVariables: (value: string) => value,
    now: moment.tz('2026-07-01T00:00:00', panelZone),
  })[0];
}

describe('CalculateClockOptions', () => {
  afterEach(() => {
    jest.useRealTimers();
  });

  // jest runs with TZ=UTC (jest.config.js), so the browser zone renders offset-bearing text as UTC.

  it('parses a typed ISO date with the offset of its own date, not the offset of today', () => {
    // Pin the system time in summer: the old line applied July's +02:00 offset to a December target.
    jest.useFakeTimers();
    jest.setSystemTime(new Date('2026-07-01T00:00:00Z'));

    // The target has a different UTC offset than the day the test runs, because of the daylight saving change on
    // 2026-10-25.
    expect(targetFor('2026-12-25T00:00:00').utc().format()).toBe('2026-12-24T23:00:00Z');
  });

  // The box is free text, and moment.tz only applies the zone to ISO strings, so the text is parsed first and its
  // wall time is placed in the zone.
  it.each([
    ['07/01/2027 00:00', '2027-06-30T22:00:00Z'],
    ['Dec 25 2026 10:00', '2026-12-25T09:00:00Z'],
  ])('reads the free-text date %s as a wall time in the zone', (text, expected) => {
    expect(targetFor(text).utc().format()).toBe(expected);
  });

  it('keeps the wall time of a date that carries an offset', () => {
    // Unchanged from before this fix: the text renders as a wall time in the viewer's browser zone, and that wall
    // time is the target in the panel zone. With the test browser in UTC, 00:00-05:00 is 05:00 wall time, which is
    // 20:00Z the day before in Tokyo.
    expect(targetFor('2027-07-01T00:00:00-05:00', 'Asia/Tokyo').utc().format()).toBe('2027-06-30T20:00:00Z');
  });
});
