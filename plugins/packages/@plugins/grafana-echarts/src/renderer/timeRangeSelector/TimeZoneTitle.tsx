import { type TimeZoneDisplayInfo } from './timeZoneUtils';

export const getTimeZoneTitle = (info: Pick<TimeZoneDisplayInfo, 'name'>): string => {
  return info.name.split('/').at(-1)!.replace(/_/g, ' ');
};
