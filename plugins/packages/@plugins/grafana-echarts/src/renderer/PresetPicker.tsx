import { t } from '@grafana/i18n';
import { Combobox } from '@grafana/ui';
import React from 'react';
import { type ChartPreset } from './chartOptions';

export interface PresetOptions {
  /** The presets of the chart on screen. */
  list: ChartPreset[];
  /** The name of the preset that the user picked. */
  value?: string;
  onPick: (name: string | undefined) => void;
}

/** `threshold-value` as `Threshold value`. */
const label = (name: string) => name.charAt(0).toUpperCase() + name.slice(1).replaceAll('-', ' ');

/**
 * Spike for #751: the user picks a preset of the chart. A clear goes back to the options of the viz spec.
 * https://developers.grafana.com/ui/latest/index.html?path=/docs/inputs-combobox--docs
 */
export const PresetPicker = ({ list, value, onPick }: PresetOptions) => (
  <Combobox
    aria-label={t('renderer.preset', 'Preset')}
    placeholder={t('renderer.preset', 'Preset')}
    width={28}
    isClearable
    options={list.map(({ name, description }) => ({ value: name, label: label(name), description }))}
    value={value ?? null}
    onChange={(option) => onPick(option?.value)}
  />
);
