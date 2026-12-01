import { type TimeOption, type TimeRange, type TimeZone } from '@grafana/data';
import { type WeekStart } from '@grafana/ui';

export interface TimeRangeSelectorProps {
  value: TimeRange;
  onChange: (timeRange: TimeRange) => void;
  timeZone?: TimeZone;
  fiscalYearStartMonth?: number;
  quickOptions?: TimeOption[];
  history?: TimeRange[];
  showHistory?: boolean;
  className?: string;
  hideQuickRanges?: boolean;
  weekStart?: WeekStart;
}
