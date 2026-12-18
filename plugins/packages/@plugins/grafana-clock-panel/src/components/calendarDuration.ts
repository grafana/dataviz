import moment, { Moment } from 'moment-timezone';

export interface CalendarDuration {
  years: number;
  months: number;
  days: number;
  hours: number;
  minutes: number;
  seconds: number;
}

// Wall-clock values, kept without an offset so the units are counted on the calendar rather than on the timeline.
const WALL_CLOCK_FORMAT = 'YYYY-MM-DDTHH:mm:ss.SSS';

type Unit = 'years' | 'months' | 'days' | 'hours' | 'minutes';

const toWallClock = (m: Moment, zone: string) => moment.utc(m.clone().tz(zone).format(WALL_CLOCK_FORMAT));

/**
 * The time left, from `from` to `to`, in calendar units, read in `zone`.
 *
 * `moment.duration(milliseconds)` splits with an average month, so January 1 to March 1 is "1 month, 28 days".
 * The units are counted back from `to` here:
 *
 * - `from` and `to` are read in one zone, so a query target in the browser zone and a clock in the panel zone
 *   still give one difference, and no unit comes out negative.
 * - The difference is taken on wall-clock values, so a local time that does not exist around a daylight-saving
 *   change cannot move the cursor past `to` and make the next unit negative.
 * - The units are counted from the target, the end that does not move while the clock runs. Counting forward from
 *   the moving start gains a day at midnight near a month end.
 *
 * Each part is >= 0 and smaller than one of the next larger unit. The parts do not always add up the other way
 * round: Aug 31 minus 5 months lands on Mar 30, so Feb 28 to Aug 31 reads 5 months and 29 days. Adding up from
 * Feb 28 would claim 6 months and 2 days, but that count moves with the clock, so the target-side parts win.
 */
export function getCalendarDuration(from: Moment, to: Moment, zone: string): CalendarDuration {
  const start = toWallClock(from, zone);
  const cursor = toWallClock(to, zone);

  return {
    years: countBack(cursor, start, 'years'),
    months: countBack(cursor, start, 'months'),
    days: countBack(cursor, start, 'days'),
    hours: countBack(cursor, start, 'hours'),
    minutes: countBack(cursor, start, 'minutes'),
    seconds: cursor.diff(start, 'seconds'),
  };
}

/**
 * The time passed, from `from` to `to`, in calendar units, read in `zone`.
 *
 * The countup mirror of getCalendarDuration: the units are counted forward from `from`, the end that does not
 * move while the clock runs, with the same zone and wall-clock rules. For a pair where the two directions clamp
 * differently (Aug 31 back to Feb 28), this reads 6 months and 2 days while the countdown reads 5 months and 29
 * days; each is exact from its own fixed end.
 */
export function getElapsedCalendarDuration(from: Moment, to: Moment, zone: string): CalendarDuration {
  const cursor = toWallClock(from, zone);
  const target = toWallClock(to, zone);

  return {
    years: countForward(cursor, target, 'years'),
    months: countForward(cursor, target, 'months'),
    days: countForward(cursor, target, 'days'),
    hours: countForward(cursor, target, 'hours'),
    minutes: countForward(cursor, target, 'minutes'),
    seconds: target.diff(cursor, 'seconds'),
  };
}

// countBack removes whole units from the cursor while the result is not before the limit, so the count is the
// largest that fits and the cursor is left at the remainder for the next smaller unit.
function countBack(cursor: Moment, limit: Moment, unit: Unit): number {
  let count = 0;
  while (cursor.clone().subtract(1, unit).isSameOrAfter(limit)) {
    cursor.subtract(1, unit);
    count++;
  }
  return count;
}

// countForward adds whole units to the cursor while the result is not after the limit, the mirror of countBack.
function countForward(cursor: Moment, limit: Moment, unit: Unit): number {
  let count = 0;
  while (cursor.clone().add(1, unit).isSameOrBefore(limit)) {
    cursor.add(1, unit);
    count++;
  }
  return count;
}
