import { css } from '@emotion/css';
import { type GrafanaTheme2, type TimeRange } from '@grafana/data';
import { type TimeZone } from '@grafana/schema';
import { useStyles2 } from '@grafana/ui';
import React from 'react';
import { TOOLBAR_HEIGHT_PX } from './layout';
import { type PresetOptions, PresetPicker } from './PresetPicker';
import { RefreshButton } from './RefreshButton';
import { type RefreshCause, type RefreshStatus } from './refresh';
import { TimePicker } from './TimePicker';
import { type TimeRangeCause } from './timeRangeRequest';
import { TOOLBAR_ATTRIBUTE } from './toImage';
import { ToolbarSlot } from './ToolbarSlot';

export interface RefreshOptions {
  status: RefreshStatus;
  onRequest: (cause: RefreshCause) => void;
  onPick: (cause: TimeRangeCause) => void;
}

interface Props {
  /** The Refresh and time picker controls. Only when the App gives `onRefresh` (`refresh.1`). */
  refresh?: RefreshOptions;
  /** The preset picker, before the time controls. Only for a chart that has presets (#751). */
  presets?: PresetOptions;
  /** The height from the bar to the end of `el`, for the list of the preset picker. */
  listMaxHeight: number;
  /** `toolbarStart` of the App (`renderer.81`). */
  start?: HTMLElement;
  /** `toolbarEnd` of the App, after the time controls (`renderer.113`). */
  end?: HTMLElement;
  /** The box of the bar, so the view can measure its height (`renderer.83`). */
  barRef?: (node: HTMLElement | null) => void;
  /** `data.range` of the viz spec. With no valid viz spec, there is no range and no time picker. */
  timeRange?: TimeRange;
  timeZone: TimeZone;
}

/**
 * The bar above the title and the chart (`renderer.79`): the element of the App at the start (`renderer.81`), then the
 * time picker and the Refresh button (`refresh.1`), then the element of the App at the end (`renderer.113`). While a
 * refresh is busy, the controls are disabled (`refresh.4`): the pickers have no `disabled` prop, so a disabled
 * `fieldset` disables their buttons. The elements of the App are not in the `fieldset`.
 * https://developer.mozilla.org/en-US/docs/Web/HTML/Element/fieldset#disabled
 */
export const RendererToolbar = ({
  refresh,
  presets,
  listMaxHeight,
  start,
  end,
  barRef,
  timeRange,
  timeZone,
}: Props) => {
  const styles = useStyles2(getStyles);
  return (
    <div className={styles.bar} ref={barRef} {...{ [TOOLBAR_ATTRIBUTE]: '' }}>
      {start && <ToolbarSlot element={start} place="start" />}
      <span className={styles.message} role="status" title={refresh?.status.message}>
        {refresh?.status.message}
      </span>
      {presets && (
        <div className={styles.controls}>
          <PresetPicker {...presets} maxHeight={listMaxHeight} />
        </div>
      )}
      {refresh && (
        <fieldset className={styles.controls} disabled={refresh.status.busy} aria-busy={refresh.status.busy}>
          {timeRange && <TimePicker value={timeRange} timeZone={timeZone} onPick={refresh.onPick} />}
          <RefreshButton busy={refresh.status.busy} onRequest={refresh.onRequest} />
        </fieldset>
      )}
      {end && <ToolbarSlot element={end} place="end" />}
    </div>
  );
};

const getStyles = (theme: GrafanaTheme2) => ({
  bar: css({
    // The positioned parent of the preset cards (`PresetPicker`).
    position: 'relative',
    display: 'flex',
    alignItems: 'center',
    gap: theme.spacing(1),
    // `renderer.83`: as high as its content. One row (`renderer.81`).
    minHeight: TOOLBAR_HEIGHT_PX,
    flexWrap: 'nowrap',
    padding: theme.spacing(0, 0.5),
  }),
  // `1 1 auto`: the message starts at the width of its text. It gives up width after `toolbarStart`, together with
  // `toolbarEnd`, so a wide element does not hide `refresh-failed` or `refresh-timeout`.
  message: css({
    flex: '1 1 auto',
    minWidth: 0,
    overflow: 'hidden',
    textOverflow: 'ellipsis',
    whiteSpace: 'nowrap',
    color: theme.colors.warning.text,
  }),
  // `flex: none`: the controls keep their own width, and the message gets the rest.
  controls: css({
    display: 'flex',
    flex: 'none',
    gap: theme.spacing(1),
    margin: 0,
    padding: 0,
    border: 'none',
  }),
});
