import { type StandardEditorProps } from '@grafana/data';
import { TimeZonePicker } from '@grafana/ui';
import React from 'react';

// The core "Time zone" option of Time series (`options.timezone`, a list of zones). Core `TimezonesEditor`
// (public/app/plugins/panel/timeseries/TimezonesEditor.tsx) adds one time axis row for each zone, and plugins
// cannot import it.
// shortcut: the chart draws one time axis, so the editor sets one zone; add the list when the chart draws more rows.
// https://grafana.com/developers/plugin-tools/how-to-guides/panel-plugins/custom-panel-option-editors

export function TimeZoneEditor({ value, onChange }: StandardEditorProps<string[] | undefined>) {
  // As core: the "Default" zone (an empty string) clears the option.
  return (
    <TimeZonePicker includeInternal value={value?.[0] ?? ''} onChange={(zone) => onChange(zone ? [zone] : undefined)} />
  );
}

/** The time zone of the chart: the first zone of the option, else the dashboard zone. An empty zone is the default. */
export const resolveTimeZone = (zones: string[] | undefined, dashboardZone: string): string =>
  zones?.[0] || dashboardZone;
