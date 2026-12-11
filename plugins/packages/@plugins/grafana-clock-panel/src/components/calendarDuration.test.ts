import moment from 'moment-timezone';
import { CalendarDuration, getCalendarDuration, getElapsedCalendarDuration } from './calendarDuration';

const utc = (iso: string) => moment.utc(iso);
const WALL_CLOCK_FORMAT = 'YYYY-MM-DDTHH:mm:ss.SSS';

const wall = (m: moment.Moment, zone: string) => moment.utc(m.clone().tz(zone).format(WALL_CLOCK_FORMAT));

const zero = { years: 0, months: 0, days: 0, hours: 0, minutes: 0, seconds: 0 };

type Direction = 'remaining' | 'elapsed';

const split = (from: moment.Moment, to: moment.Moment, zone: string, direction: Direction) =>
  direction === 'remaining' ? getCalendarDuration(from, to, zone) : getElapsedCalendarDuration(from, to, zone);

const units = ['years', 'months', 'days', 'hours', 'minutes', 'seconds'] as const;

// Replays the split in its own direction, from the end that does not move, back to the other end.
function replay(from: moment.Moment, to: moment.Moment, zone: string, direction: Direction): moment.Moment {
  const parts = split(from, to, zone, direction);
  const cursor = direction === 'remaining' ? wall(to, zone) : wall(from, zone);
  units.forEach((unit) => {
    // One unit at a time, like the split does: a single step of 5 months clamps differently.
    for (let step = 0; step < parts[unit]; step++) {
      if (direction === 'remaining') {
        cursor.subtract(1, unit);
      } else {
        cursor.add(1, unit);
      }
    }
  });
  return cursor;
}

// Plain assertions: the scans below call this on every sample, and jest matchers on each one dominate the runtime.
function assertSaneAndExact(from: moment.Moment, to: moment.Moment, zone: string, direction: Direction = 'remaining') {
  const parts = split(from, to, zone, direction);
  const problems: string[] = [];
  if (parts.years < 0) {
    problems.push(`years ${parts.years}`);
  }
  const bounds: Array<[keyof CalendarDuration, number]> = [
    ['months', 12],
    ['days', 31],
    ['hours', 24],
    ['minutes', 60],
    ['seconds', 60],
  ];
  if (bounds.some(([unit, limit]) => parts[unit] < 0 || parts[unit] >= limit)) {
    problems.push(`out of range ${JSON.stringify(parts)}`);
  }
  const expected = direction === 'remaining' ? wall(from, zone) : wall(to, zone);
  if (!replay(from, to, zone, direction).isSame(expected)) {
    problems.push(`replay does not reach ${expected.toISOString()}`);
  }
  if (problems.length > 0) {
    throw new Error(
      `${direction} split of ${from.toISOString()} to ${to.toISOString()} in ${zone}: ${problems.join('; ')}`
    );
  }
}

const rank = (parts: CalendarDuration) => [
  parts.years,
  parts.months,
  parts.days,
  parts.hours,
  parts.minutes,
  parts.seconds,
];

// The parts are read like the displayed text: years first, seconds last. The first part that changed may not grow.
function expectNotAfter(previous: number[], current: number[], at: string): void {
  const changed = current.findIndex((value, index) => value !== previous[index]);
  if (changed !== -1 && current[changed] > previous[changed]) {
    throw new Error(`text went up at ${at}: ${previous.join('/')} -> ${current.join('/')}`);
  }
}

// A countup grows, so the first part that changed may not shrink.
function expectNotBefore(previous: number[], current: number[], at: string): void {
  const changed = current.findIndex((value, index) => value !== previous[index]);
  if (changed !== -1 && current[changed] < previous[changed]) {
    throw new Error(`text went down at ${at}: ${previous.join('/')} -> ${current.join('/')}`);
  }
}

describe('getCalendarDuration', () => {
  it('counts January 1 to March 1 as two months', () => {
    expect(getCalendarDuration(utc('2026-01-01T00:00:00Z'), utc('2026-03-01T00:00:00Z'), 'UTC')).toEqual({
      ...zero,
      months: 2,
    });
  });

  it('counts 31 days from January 1 as one month', () => {
    expect(getCalendarDuration(utc('2026-01-01T00:00:00Z'), utc('2026-02-01T00:00:00Z'), 'UTC')).toEqual({
      ...zero,
      months: 1,
    });
  });

  it('keeps the smaller units after a calendar month', () => {
    expect(getCalendarDuration(utc('2026-01-01T00:00:00Z'), utc('2026-03-01T02:30:05Z'), 'UTC')).toEqual({
      ...zero,
      months: 2,
      hours: 2,
      minutes: 30,
      seconds: 5,
    });
  });

  // Review finding 2: a forward month count left 33 days. Counting back from Aug 31, five months land on Mar 30,
  // so the remainder is 29 days, under one month. Each direction is measured from its fixed end, so the countup
  // test below reads the same pair as 6 months and 2 days.
  it('keeps the days under a month at a month end', () => {
    expect(getCalendarDuration(utc('2029-02-28T19:45:15Z'), utc('2029-08-31T07:15:16Z'), 'UTC')).toEqual({
      ...zero,
      months: 5,
      days: 29,
      hours: 11,
      minutes: 30,
      seconds: 1,
    });
  });

  // Review finding 1: the clock was in America/Chicago and the query target in UTC, and the mixed zones gave
  // "9 months, 0 days, 0 hours, -12 minutes, -34 seconds". Both ends are read in the clock zone here.
  it('reads a query target in UTC from the panel zone', () => {
    const now = moment.tz('2020-03-31T23:12:34', 'America/Chicago');
    const target = moment.utc('2021-01-01T00:00:00');
    expect(getCalendarDuration(now, target, 'America/Chicago')).toEqual({
      ...zero,
      months: 8,
      days: 29,
      hours: 18,
      minutes: 47,
      seconds: 26,
    });
  });

  // Review finding 3: one second past midnight on January 28, 2021, the forward count turned
  // "1 month, 0 days, 0 hours, 0 minutes, 1 second" into "1 month, 1 day, ..." because January 29 to 31 plus a
  // month all clamp to February 28. Counting back from March 1 keeps the parts and only the seconds move.
  it('does not gain a day one second past midnight near a month end', () => {
    const target = utc('2021-03-01T00:00:00');
    const before = getCalendarDuration(utc('2021-01-28T23:59:59'), target, 'UTC');
    const after = getCalendarDuration(utc('2021-01-29T00:00:00'), target, 'UTC');
    expect(before).toEqual({ ...zero, months: 1, days: 3, seconds: 1 });
    expect(after).toEqual({ ...zero, months: 1, days: 3 });
    expectNotAfter(rank(before), rank(after), '2021-01-29T00:00:00');
  });

  // Review point 4 from adela: pin the month-end behaviour as deliberate. A month is only counted when a whole
  // step back from the target fits: Feb 28 minus one month is Jan 28, before Jan 30 and Jan 31, so those read in
  // days, while Mar 1 back to Feb 1 does fit.
  it('only counts a month when the step back from the target fits', () => {
    expect(getCalendarDuration(utc('2026-01-30T00:00:00'), utc('2026-02-28T00:00:00'), 'UTC')).toEqual({
      ...zero,
      days: 29,
    });
    expect(getCalendarDuration(utc('2026-01-31T00:00:00'), utc('2026-02-28T00:00:00'), 'UTC')).toEqual({
      ...zero,
      days: 28,
    });
    expect(getCalendarDuration(utc('2026-01-31T00:00:00'), utc('2026-03-01T00:00:00'), 'UTC')).toEqual({
      ...zero,
      months: 1,
      days: 1,
    });
  });

  // The inline case from adela: stepping days forward across the spring change in New York overshot the target
  // and gave "-20 minutes". The wall-clock split reads 03:10 back to 02:30 as 40 minutes, never negative.
  describe('across the spring daylight-saving change in New York', () => {
    it.each([
      ['2026-03-01T02:30:00', '2026-03-08T03:10:00', { ...zero, days: 7, minutes: 40 }],
      ['2026-02-08T02:30:00', '2026-03-08T03:10:00', { ...zero, months: 1, minutes: 40 }],
    ])('splits %s to %s on wall-clock values', (from, to, expected) => {
      const zone = 'America/New_York';
      expect(getCalendarDuration(moment.tz(from, zone), moment.tz(to, zone), zone)).toEqual(expected);
      expect(getElapsedCalendarDuration(moment.tz(from, zone), moment.tz(to, zone), zone)).toEqual(expected);
    });
  });

  // The same overshoot class when the clocks go back and a day step covers 25 hours.
  it('stays non-negative across the autumn daylight-saving change in New York', () => {
    const zone = 'America/New_York';
    expect(
      getCalendarDuration(moment.tz('2026-10-24T01:30:00', zone), moment.tz('2026-11-01T01:15:00', zone), zone)
    ).toEqual({ ...zero, days: 7, hours: 23, minutes: 45 });
  });

  // Reviewers' scan: 15 months of hourly samples towards one target, the text never goes up and no part is out
  // of range. Every third hour still crosses every midnight, where the reported jump happens.
  it('never moves the text up over a 15 month scan', () => {
    const target = utc('2021-03-01T00:00:00');
    let previous: number[] | null = null;
    for (let now = utc('2020-01-01T00:00:00'); now.isBefore(target); now = now.clone().add(3, 'hour')) {
      const parts = getCalendarDuration(now, target, 'UTC');
      assertSaneAndExact(now, target, 'UTC');
      if (previous) {
        expectNotAfter(previous, rank(parts), now.toISOString());
      }
      previous = rank(parts);
    }
  });

  it('never moves the text up second by second across a month end', () => {
    const target = utc('2021-03-01T00:00:00');
    let previous: number[] | null = null;
    for (
      let now = utc('2021-01-28T23:59:50');
      now.isBefore(utc('2021-01-29T00:00:10'));
      now = now.clone().add(1, 'second')
    ) {
      const parts = getCalendarDuration(now, target, 'UTC');
      assertSaneAndExact(now, target, 'UTC');
      if (previous) {
        expectNotAfter(previous, rank(parts), now.toISOString());
      }
      previous = rank(parts);
    }
  });

  // gtk's countup scan started at a month end: a day step forward left more than 30 days in 528 of 17520 hourly
  // samples. The elapsed split counts forward from that fixed start, so the days stay under a month and the text
  // never goes down. The same pair of dates reads 6 months and 2 days here, the "calendar answer".
  it('counts a countup forward from its fixed start, under a month of days', () => {
    expect(getElapsedCalendarDuration(utc('2029-02-28T19:45:15Z'), utc('2029-08-31T07:15:16Z'), 'UTC')).toEqual({
      ...zero,
      months: 6,
      days: 2,
      hours: 11,
      minutes: 30,
      seconds: 1,
    });

    const start = utc('2029-02-28T12:00:00');
    const end = utc('2030-03-31T00:00:00');
    let previous: number[] | null = null;
    for (let now = start.clone(); now.isBefore(end); now = now.clone().add(3, 'hour')) {
      const parts = getElapsedCalendarDuration(start, now, 'UTC');
      assertSaneAndExact(start, now, 'UTC', 'elapsed');
      if (previous) {
        expectNotBefore(previous, rank(parts), now.toISOString());
      }
      previous = rank(parts);
    }
  });

  it('keeps mixed-zone pairs in range and exact in both directions', () => {
    // Deterministic pseudo-random generator so a failure can be reproduced.
    let seed = 0x20260781;
    const random = () => {
      seed = (seed + 0x6d2b79f5) | 0;
      let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
    const zones = ['UTC', 'America/New_York', 'America/Chicago', 'Europe/Berlin', 'Asia/Tokyo', 'Australia/Sydney'];
    const base = Date.UTC(2020, 0, 1);
    const span = Date.UTC(2030, 0, 1) - base;
    for (let i = 0; i < 1000; i++) {
      const zone = zones[Math.floor(random() * zones.length)];
      const otherZone = zones[Math.floor(random() * zones.length)];
      const from = moment.tz(base + Math.floor((random() * span) / 60000) * 60000, zone);
      const to = moment.tz(base + Math.floor((random() * span) / 60000) * 60000, otherZone);
      if (from.isAfter(to)) {
        continue;
      }
      assertSaneAndExact(from, to, zone, 'remaining');
      assertSaneAndExact(from, to, zone, 'elapsed');
    }
  });
});
