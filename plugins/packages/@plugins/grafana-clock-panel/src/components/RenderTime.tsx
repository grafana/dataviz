import { t } from '@grafana/i18n';
import moment, { Moment } from 'moment-timezone';
import React from 'react';
import { ClockMode, ClockOptions, ClockStyle, ClockType, TimeSettings } from 'types';
import { CalendarDuration, getCalendarDuration, getElapsedCalendarDuration } from './calendarDuration';
import { DigitalTime } from './digital/DigitalTime';
import { getHeights } from './digital/utils';
import { useClockStyles } from 'hooks/useClockStyles';
import { TEST_IDS } from '../constants';

function getStrings() {
  const oneYear = t('components.RenderTime.getStrings.oneYear', '1 year');
  const oneMonth = t('components.RenderTime.getStrings.oneMonth', '1 month');
  const oneDay = t('components.RenderTime.getStrings.oneDay', '1 day');
  const oneHour = t('components.RenderTime.getStrings.oneHour', '1 hour');
  const oneMinute = t('components.RenderTime.getStrings.oneMinute', '1 minute');
  const oneSecond = t('components.RenderTime.getStrings.oneSecond', '1 second');
  const years = t('components.RenderTime.getStrings.years', 'years');
  const months = t('components.RenderTime.getStrings.months', 'months');
  const days = t('components.RenderTime.getStrings.days', 'days');
  const hours = t('components.RenderTime.getStrings.hours', 'hours');
  const minutes = t('components.RenderTime.getStrings.minutes', 'minutes');
  const seconds = t('components.RenderTime.getStrings.seconds', 'seconds');

  return {
    oneYear,
    oneMonth,
    oneDay,
    oneHour,
    oneMinute,
    oneSecond,
    years,
    months,
    days,
    hours,
    minutes,
    seconds,
  };
}

function formatCalendarParts(parts: CalendarDuration): string {
  const { oneYear, oneMonth, oneDay, oneHour, oneMinute, oneSecond, years, months, days, hours, minutes, seconds } =
    getStrings();
  let formatted = '';
  let previous = '';

  if (parts.years > 0) {
    formatted = parts.years === 1 ? `${oneYear}, ` : `${parts.years} ${years}, `;
    previous = years;
  }
  if (parts.months > 0 || previous === years) {
    formatted += parts.months === 1 ? `${oneMonth}, ` : `${parts.months} ${months}, `;
    previous = months;
  }
  if (parts.days > 0 || previous === months) {
    formatted += parts.days === 1 ? `${oneDay}, ` : `${parts.days} ${days}, `;
    previous = days;
  }
  if (parts.hours > 0 || previous === days) {
    formatted += parts.hours === 1 ? `${oneHour}, ` : `${parts.hours} ${hours}, `;
    previous = hours;
  }
  if (parts.minutes > 0 || previous === hours) {
    formatted += parts.minutes === 1 ? `${oneMinute}, ` : `${parts.minutes} ${minutes}, `;
  }

  formatted += parts.seconds === 1 ? `${oneSecond} ` : `${parts.seconds} ${seconds}`;
  return formatted;
}

// A moment built from a named zone returns that name; a browser-zone clock returns nothing, so guess.
function calendarZone(now: Moment): string {
  return now.tz() || moment.tz.guess();
}

function getCountdownText({
  countdownSettings,
  targetTime,
  now,
}: {
  countdownSettings: ClockOptions['countdownSettings'];
  targetTime: Moment;
  now: Moment;
}): string {
  let timeDiff = moment.duration(targetTime.diff(now));
  if (timeDiff.asSeconds() <= 0) {
    return countdownSettings.endText;
  }

  if (countdownSettings.customFormat === 'auto') {
    return (timeDiff as any).format();
  }

  if (countdownSettings.customFormat) {
    return (timeDiff as any).format(countdownSettings.customFormat);
  }

  return formatCalendarParts(getCalendarDuration(now, targetTime, calendarZone(now)));
}

function getCountupText({
  countupSettings,
  targetTime,
  now,
}: {
  countupSettings: ClockOptions['countupSettings'];
  targetTime: Moment;
  now: Moment;
}): string {
  let timeDiff = moment.duration(now.diff(targetTime));
  if (timeDiff.asSeconds() <= 0) {
    return countupSettings.beginText;
  }

  if (countupSettings.customFormat === 'auto') {
    return (timeDiff as any).format();
  }

  if (countupSettings.customFormat) {
    return (timeDiff as any).format(countupSettings.customFormat);
  }

  return formatCalendarParts(getElapsedCalendarDuration(targetTime, now, calendarZone(now)));
}

function getTimeFormat(clockType: ClockType, timeSettings: TimeSettings): string {
  if (clockType === ClockType.Custom && timeSettings.customFormat) {
    return timeSettings.customFormat;
  }

  if (clockType === ClockType.H12) {
    return 'h:mm:ss A';
  }

  return 'HH:mm:ss';
}

interface RenderTimeProps {
  now: moment.Moment;
  options: ClockOptions;
  targetTime: moment.Moment;
  err: string | null;
  width: number;
  height: number;
}

export function RenderTime({ now, options, targetTime, err, width, height }: RenderTimeProps) {
  const { clockType, timeSettings, mode } = options;
  const { time } = useClockStyles(options);

  let display = '';
  if (err !== null) {
    return <h2 className={time}>{err}</h2>;
  }

  switch (mode) {
    case ClockMode.countdown:
      display = getCountdownText({
        countdownSettings: options.countdownSettings,
        targetTime: targetTime,
        now: now,
      });
      break;
    case ClockMode.countup:
      display = getCountupText({
        countupSettings: options.countupSettings,
        targetTime: targetTime,
        now: now,
      });
      break;
    default:
      display = targetTime.format(getTimeFormat(clockType, timeSettings));
      break;
  }

  if (options.style === ClockStyle.digital) {
    return <DigitalTime text={display} width={width} height={getHeights(height, options).time} options={options} />;
  }

  return (
    <h2 className={time} data-testid={TEST_IDS.clockPanelTime}>
      {display}
    </h2>
  );
}
