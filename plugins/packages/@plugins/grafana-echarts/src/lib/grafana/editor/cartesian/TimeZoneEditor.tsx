import { type StandardEditorProps } from '@grafana/data';
import { Text, TimeZonePicker } from '@grafana/ui';
import { type ChartFamily } from 'lib/echarts/charts/autoSeriesType';
import React from 'react';

// The core "Time zone" option of Time series (`options.timezone`, a list of zones). Core `TimezonesEditor`
// (public/app/plugins/panel/timeseries/TimezonesEditor.tsx) adds one time axis row for each zone, and plugins
// cannot import it.
// shortcut: the chart draws one time axis, so the editor sets one zone; add the list when the chart draws more rows.
// https://grafana.com/developers/plugin-tools/how-to-guides/panel-plugins/custom-panel-option-editors

export function TimeZoneEditor({ value, onChange }: StandardEditorProps<string[] | undefined>) {
  // A panel that comes from core Time series can have more zones. The chart does not draw them, so say so.
  const moreZones = (value ?? []).slice(1).map((zone) => zone || 'Default');
  // As core: the "Default" zone (an empty string) clears the option.
  return (
    <>
      <TimeZonePicker
        includeInternal
        value={value?.[0] ?? ''}
        onChange={(zone) => onChange(zone ? [zone] : undefined)}
      />
      {moreZones.length > 0 && (
        <Text element="p" variant="bodySmall" color="warning">
          The chart draws one time axis. It does not draw: {moreZones.join(', ')}.
        </Text>
      )}
    </>
  );
}

/**
 * The time zone of the chart. For the cartesian panel, it is the first zone of the option. For an empty zone
 * (the default), for no option, and for each other panel, it is the dashboard zone.
 */
export const resolveTimeZone = (family: ChartFamily, zones: string[] | undefined, dashboardZone: string): string =>
  (family === 'cartesian' && zones?.[0]) || dashboardZone;
