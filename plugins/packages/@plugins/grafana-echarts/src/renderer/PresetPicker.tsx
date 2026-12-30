import { css } from '@emotion/css';
import { type GrafanaTheme2 } from '@grafana/data';
import { t } from '@grafana/i18n';
import { Button, useStyles2 } from '@grafana/ui';
import React, { useState } from 'react';
import { type ChartPreset } from './chartOptions';
import { CARD_WIDTH_PX, PresetCard, type PresetPreview } from './PresetCard';
import { presetLabel } from './presets';

export interface PresetOptions {
  /** The presets of the chart on screen. */
  list: ChartPreset[];
  /** The name of the preset that the user picked. */
  value?: string;
  onPick: (name: string | undefined) => void;
  /** The preview of a preset. The result is the same object until the next viz spec. */
  preview: (name: string) => PresetPreview;
}

interface Props extends PresetOptions {
  /** The largest height of the list, so it stays in the element of the App and scrolls. */
  maxHeight: number;
}

/** The largest number of cards in one row. */
const MAX_COLUMNS = 3;

/**
 * Spike for #751: the user picks a preset of the chart from a list of cards. The cards are below the toolbar, at
 * its end, and draw only while the list is open. "No preset" goes back to the options of the viz spec.
 * https://developers.grafana.com/ui/latest/index.html?path=/docs/inputs-button--docs
 */
export const PresetPicker = ({ list, value, onPick, preview, maxHeight }: Props) => {
  const [open, setOpen] = useState(false);
  const styles = useStyles2(getStyles);
  const pick = (name: string | undefined) => {
    setOpen(false);
    onPick(name);
  };
  return (
    // Escape closes the list: https://www.w3.org/WAI/ARIA/apg/patterns/disclosure/
    <div onKeyDown={(event) => event.key === 'Escape' && setOpen(false)}>
      <Button variant="secondary" icon="angle-down" aria-expanded={open} onClick={() => setOpen(!open)}>
        {value ? presetLabel(value) : t('renderer.preset', 'Preset')}
      </Button>
      {open && (
        <div
          className={styles.list}
          style={{
            maxHeight,
            gridTemplateColumns: `repeat(${Math.min(list.length, MAX_COLUMNS)}, ${CARD_WIDTH_PX}px)`,
          }}
        >
          {list.map((preset) => (
            <PresetCard
              key={preset.name}
              preset={preset}
              preview={preview(preset.name)}
              selected={preset.name === value}
              onPick={() => pick(preset.name)}
            />
          ))}
          {value !== undefined && (
            <Button className={styles.clear} variant="secondary" fill="text" onClick={() => pick(undefined)}>
              {t('renderer.preset-none', 'No preset')}
            </Button>
          )}
        </div>
      )}
    </div>
  );
};

const getStyles = (theme: GrafanaTheme2) => ({
  // The toolbar is the positioned parent (`RendererToolbar`).
  list: css({
    position: 'absolute',
    top: '100%',
    right: theme.spacing(0.5),
    zIndex: theme.zIndex.dropdown,
    display: 'grid',
    gap: theme.spacing(1),
    maxWidth: '100%',
    // The rows keep the height of the cards, so the list scrolls when `maxHeight` is lower.
    gridAutoRows: 'max-content',
    overflow: 'auto',
    padding: theme.spacing(1),
    background: theme.colors.background.primary,
    border: `1px solid ${theme.colors.border.medium}`,
    borderRadius: theme.shape.radius.default,
    boxShadow: theme.shadows.z3,
  }),
  clear: css({ gridColumn: '1 / -1', justifySelf: 'start' }),
});
