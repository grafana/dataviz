import { isValidGrafanaDuration, rangeUtil } from '@grafana/data';
import React, { useMemo, useState } from 'react';
import { CompactTimePickerContent } from './CompactTimePickerContent';
import { getQuickOptions } from './options';
import { mapToHistoryOptions, useTimeOption } from './selectorHelpers';
import { type TimeRangeSelectorProps } from './selectorTypes';

export const TimeRangeSelector = (props: TimeRangeSelectorProps) => {
  const { quickOptions = getQuickOptions(), history, timeZone, value } = props;
  const historyOptions = mapToHistoryOptions(history, timeZone);
  const baseTimeOption = useTimeOption(value.raw, quickOptions);
  const [searchTerm, setSearchQuery] = useState('');
  const { filteredQuickOptions, customTimeOption } = useMemo(() => {
    const filtered = quickOptions.filter((o) => o.display.toLowerCase().includes(searchTerm.toLowerCase()));
    const customTimeOption = isValidGrafanaDuration(searchTerm) && rangeUtil.describeTextRange(searchTerm);

    if (customTimeOption) {
      const alreadyExists = filtered.some((o) => o.from === customTimeOption.from && o.to === customTimeOption.to);

      if (!alreadyExists) {
        return { filteredQuickOptions: [customTimeOption, ...filtered], customTimeOption };
      }
    }

    return { filteredQuickOptions: filtered, customTimeOption: undefined };
  }, [searchTerm, quickOptions]);

  return (
    <CompactTimePickerContent
      {...props}
      quickOptions={filteredQuickOptions}
      timeOption={customTimeOption || baseTimeOption}
      searchTerm={searchTerm}
      onSearch={setSearchQuery}
      historyOptions={historyOptions}
    />
  );
};
export type { TimeRangeSelectorProps } from './selectorTypes';
