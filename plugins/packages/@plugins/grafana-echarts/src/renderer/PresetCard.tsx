import { css, cx } from '@emotion/css';
import { type GrafanaTheme2 } from '@grafana/data';
import { useStyles2 } from '@grafana/ui';
import { ChartErrorBoundary } from 'lib/components/ChartErrorBoundary';
import { PanelErrorContext } from 'lib/components/panelErrorContext';
import React from 'react';
import { AdapterView } from './AdapterView';
import { type ChartPreset } from './chartOptions';
import { type Prepared } from './prepare';
import { presetLabel } from './presets';

/** The size of the preview chart of a card. */
export const CARD_WIDTH_PX = 170;
const CARD_HEIGHT_PX = 100;

/** A preview with its own interaction state (`AdapterProps.session`). */
export interface PresetPreview {
  prepared: Prepared;
  session: object;
}

interface Props {
  preset: ChartPreset;
  preview: PresetPreview;
  selected: boolean;
  onPick: () => void;
}

const noop = () => {};

/**
 * Spike for #751: one preset as a small chart of the viz spec with the preset, as the preset cards of Grafana. The
 * signals of the preview go nowhere, so a preview does not change the state of the chart. The button covers the
 * card, so the preview gets no pointer event.
 */
export const PresetCard = ({ preset, preview: { prepared, session }, selected, onPick }: Props) => {
  const styles = useStyles2(getStyles);
  return (
    <div className={cx(styles.card, selected && styles.selected)}>
      <div className={styles.chart}>
        {prepared.kind === 'chart' && (
          <ChartErrorBoundary resetKeys={[prepared.props]} onError={noop} fallback={() => null}>
            <PanelErrorContext.Provider value={noop}>
              <AdapterView
                {...prepared.props}
                adapter={prepared.adapter}
                width={CARD_WIDTH_PX}
                height={CARD_HEIGHT_PX}
                onReady={noop}
                session={session}
              />
            </PanelErrorContext.Provider>
          </ChartErrorBoundary>
        )}
      </div>
      <div className={styles.name}>{presetLabel(preset.name)}</div>
      <button
        type="button"
        className={styles.button}
        aria-label={presetLabel(preset.name)}
        aria-pressed={selected}
        title={preset.description}
        onClick={onPick}
      />
    </div>
  );
};

const getStyles = (theme: GrafanaTheme2) => ({
  card: css({
    position: 'relative',
    width: CARD_WIDTH_PX,
    border: `1px solid ${theme.colors.border.weak}`,
    borderRadius: theme.shape.radius.default,
    overflow: 'hidden',
    '&:hover': { borderColor: theme.colors.border.strong },
  }),
  selected: css({ borderColor: theme.colors.primary.border }),
  chart: css({ position: 'relative', width: CARD_WIDTH_PX, height: CARD_HEIGHT_PX }),
  name: css({
    padding: theme.spacing(0.5, 1),
    fontSize: theme.typography.bodySmall.fontSize,
    overflow: 'hidden',
    textOverflow: 'ellipsis',
    whiteSpace: 'nowrap',
  }),
  button: css({
    position: 'absolute',
    inset: 0,
    width: '100%',
    background: 'transparent',
    border: 'none',
    '&:focus-visible': { outline: `2px solid ${theme.colors.primary.main}`, outlineOffset: -2 },
  }),
});
