import { css, cx } from '@emotion/css';
import {
  type DataFrame,
  FIELD_NAME_FACET_KEY,
  getFieldDisplayName,
  type GrafanaTheme2,
  resolveFacetedFilterNames,
} from '@grafana/data';
import { t } from '@grafana/i18n';
import {
  Button,
  Checkbox,
  IconButton,
  SeriesVisibilityChangeMode,
  Toggletip,
  usePanelContext,
  useStyles2,
} from '@grafana/ui';
import React, { useState } from 'react';

interface Props {
  legendClass: string;
  /** The frames that the legend items come from. */
  frames: DataFrame[];
  /** The label keys and their values, from `extractFacetedLabels` of `@grafana/data`. */
  labels: Record<string, string[]>;
  /** True when the saved `hideSeriesFrom` override hides series (`hasHideSeriesOverride`). */
  restricted: boolean;
}

/**
 * The "Series visibility" filter of the legend, as in the core Time series panel: the user selects series names
 * or label values, and the series that do not match hide. It goes in the `filterAction` slot of `VizLegend`, so
 * it must render below the `PanelContextProvider` of `useLegend`.
 * https://github.com/grafana/grafana/blob/main/packages/grafana-ui/src/components/uPlot/PlotLegend.tsx
 *
 * shortcut: no pin to sidebar, no collapsed label groups and no "Select all" link in a group, replace this file
 * when `@grafana/ui` exports `FacetedLabelsFilter`.
 */
export function LegendSeriesFilter({ legendClass, frames, labels, restricted }: Props) {
  const styles = useStyles2(getStyles);
  const { onToggleSeriesVisibility } = usePanelContext();
  // The selection is not saved. The hidden series are saved, as the `hideSeriesFrom` override, so the active
  // state comes from that override: after a reload the button still shows that series are hidden, and
  // "Clear all" removes the override.
  const [selected, setSelected] = useState<Record<string, string[]>>({});

  const apply = (next: Record<string, string[]>) => {
    setSelected(next);
    // `null` (no selection) shows each series.
    onToggleSeriesVisibility?.(
      resolveFacetedFilterNames(frames, next, getFieldDisplayName),
      SeriesVisibilityChangeMode.SetExactly
    );
  };

  const toggle = (key: string, value: string) => {
    const current = selected[key] ?? [];
    apply({ ...selected, [key]: current.includes(value) ? current.filter((v) => v !== value) : [...current, value] });
  };

  const content = (
    <div className={cx(styles.content, legendClass)} data-testid="legend-series-filter">
      {Object.entries(labels).map(([key, values]) => (
        <fieldset key={key} className={styles.group}>
          <legend className={styles.groupName}>
            {key === FIELD_NAME_FACET_KEY ? t('grafana-ui.viz-legend.faceted-by-name', 'By name') : key}
          </legend>
          {values.map((value) => (
            <Checkbox
              key={value}
              label={value}
              value={selected[key]?.includes(value) ?? false}
              onChange={() => toggle(key, value)}
            />
          ))}
        </fieldset>
      ))}
      {restricted && (
        <Button variant="secondary" size="sm" icon="times" onClick={() => apply({})}>
          {t('grafana-ui.viz-legend.clear-filters', 'Clear all')}
        </Button>
      )}
    </div>
  );

  return (
    <Toggletip content={content} placement="bottom-start" fitContent>
      <IconButton
        name="eye"
        size="md"
        tooltip={t('grafana-ui.viz-legend.series-visibility', 'Series visibility')}
        variant={restricted ? 'primary' : undefined}
      />
    </Toggletip>
  );
}

const getStyles = (theme: GrafanaTheme2) => ({
  content: css({
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'flex-start',
    gap: theme.spacing(1),
    maxHeight: 400,
    overflow: 'auto',
  }),
  group: css({
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'flex-start',
    border: 'none',
    margin: 0,
    padding: 0,
  }),
  groupName: css({
    fontSize: theme.typography.bodySmall.fontSize,
    fontWeight: theme.typography.fontWeightMedium,
    color: theme.colors.text.secondary,
  }),
});
