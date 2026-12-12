import { css } from '@emotion/css';
import { type GrafanaTheme2, type TimeRange } from '@grafana/data';
import { type TimeZone } from '@grafana/schema';
import { Button, useStyles2 } from '@grafana/ui';
import React from 'react';
import { TOOLBAR_HEIGHT_PX } from './layout';
import { RefreshButton } from './RefreshButton';
import { type RefreshCause, type RefreshStatus } from './refresh';
import { TimePicker } from './TimePicker';
import { type TimeRangeCause } from './timeRangeRequest';
import { TOOLBAR_ATTRIBUTE } from './toImage';
import { ToolbarSlot } from './ToolbarSlot';

export interface RefreshOptions {
  status: RefreshStatus;
  reset?: { disabled: boolean; onClick: () => void };
  onRequest: (cause: RefreshCause) => void;
  onPick: (cause: TimeRangeCause) => void;
}

interface Props {
  /** The Refresh and time picker controls. Only when the App gives `onRefresh` (`refresh.1`). */
  refresh?: RefreshOptions;
  /** `toolbarStart` of the App (`renderer.81`). */
  start?: HTMLElement;
  /** The box of the bar, so the view can measure its height (`renderer.83`). */
  barRef?: (node: HTMLElement | null) => void;
  /** `data.range` of the viz spec. With no valid viz spec, there is no range and no time picker. */
  timeRange?: TimeRange;
  timeZone: TimeZone;
}

/**
 * The bar above the title and the chart (`renderer.79`): the element of the App at the start (`renderer.81`), then the
 * time picker and the Refresh button (`refresh.1`). While a refresh is busy, the controls are disabled (`refresh.4`): the pickers have no
 * `disabled` prop, so a disabled `fieldset` disables their buttons. The element of the App is not in the `fieldset`.
 * https://developer.mozilla.org/en-US/docs/Web/HTML/Element/fieldset#disabled
 */
export const RendererToolbar = ({ refresh, start, barRef, timeRange, timeZone }: Props) => {
  const styles = useStyles2(getStyles);
  return (
    <div className={styles.bar} ref={barRef} {...{ [TOOLBAR_ATTRIBUTE]: '' }}>
      {start && <ToolbarSlot element={start} />}
      <span className={styles.message} role="status" title={refresh?.status.message}>
        {refresh?.status.message}
      </span>
      {refresh && (
        <fieldset className={styles.controls} disabled={refresh.status.busy} aria-busy={refresh.status.busy}>
          {timeRange && <TimePicker value={timeRange} timeZone={timeZone} onPick={refresh.onPick} />}
          {refresh.reset && (
            <Button
              variant="secondary"
              aria-label="Reset time range"
              data-viz-control="reset-with-refresh"
              disabled={refresh.reset.disabled}
              onClick={refresh.reset.onClick}
            >
              Reset
            </Button>
          )}
          <RefreshButton busy={refresh.status.busy} onRequest={refresh.onRequest} />
        </fieldset>
      )}
    </div>
  );
};

const getStyles = (theme: GrafanaTheme2) => ({
  bar: css({
    display: 'flex',
    alignItems: 'center',
    gap: theme.spacing(1),
    // `renderer.83`: as high as its content. One row (`renderer.81`).
    minHeight: TOOLBAR_HEIGHT_PX,
    flexWrap: 'nowrap',
    padding: theme.spacing(0, 0.5),
  }),
  // `1 1 auto`: the message starts at the width of its text, and gives up width with the element of the App, so a
  // wide element does not hide `refresh-failed` or `refresh-timeout`.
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
