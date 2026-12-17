import { type StandardEditorProps } from '@grafana/data';
import { Switch } from '@grafana/ui';
import React from 'react';

// The core "Enable annotation clustering" switch. It writes the core values: 24 for on, -1 for off.
// A copy of core `ClusteringSwitchEditor`
// (public/app/features/panel/options/builder/ClusteringSwitchEditor.tsx), which plugins cannot import.
// The switch is on for each value more than 0: these are the values that cluster (`readAnnotationDisplay`).
// https://grafana.com/developers/plugin-tools/how-to-guides/panel-plugins/custom-panel-option-editors

export function AnnotationClusteringSwitchEditor({ value, onChange, id }: StandardEditorProps<number | undefined>) {
  return (
    <Switch id={id} value={(value ?? 0) > 0} onChange={(event) => onChange(event.currentTarget.checked ? 24 : -1)} />
  );
}
