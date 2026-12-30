import { css } from '@emotion/css';
import { type GrafanaTheme2, type TimeRange } from '@grafana/data';
import { t } from '@grafana/i18n';
import { type TimeZone } from '@grafana/schema';
import { Button, useStyles2 } from '@grafana/ui';
import React from 'react';
import { TOOLBAR_HEIGHT_PX } from './layout';
import { RefreshButton } from './RefreshButton';
import { TableViewButton, type TableViewOptions } from './TableViewButton';
import { type RefreshCause, type RefreshStatus } from './refresh';
import { TimePicker } from './TimePicker';
import { type TimeRangeCause } from './timeRangeRequest';
import { TOOLBAR_ATTRIBUTE } from './toImage';
import { FIRST_SHRINK, ToolbarSlot } from './ToolbarSlot';
import { useFits } from './useFits';

export interface RefreshOptions {
  status: RefreshStatus;
  onRequest: (cause: RefreshCause) => void;
  onPick: (cause: TimeRangeCause) => void;
}

interface Props {
  /** The Refresh and time picker controls. Only when the App gives `onRefresh` (`refresh.1`). */
  refresh?: RefreshOptions;
  /** The Table view button. It is not in the `fieldset`, so it works while a refresh is busy. */
  tableView?: TableViewOptions;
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
export const RendererToolbar = ({ refresh, tableView, start, end, barRef, timeRange, timeZone }: Props) => {
  const styles = useStyles2(getStyles);
  const [fits, tableViewRef] = useFits();
  const showsBack = tableView?.on && !fits;
  return (
    <div ref={barRef} {...{ [TOOLBAR_ATTRIBUTE]: '' }}>
      <div className={styles.bar}>
        {start && <ToolbarSlot element={start} place="start" />}
        <span className={styles.message} role="status" title={refresh?.status.message}>
          {refresh?.status.message}
        </span>
        {tableView && (
          // Hidden, not removed: its width tells when it fits again.
          <div className={styles.tableView} ref={tableViewRef} style={{ visibility: showsBack ? 'hidden' : undefined }}>
            <TableViewButton {...tableView} />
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
      {/* Below the row, so it takes no width from `toolbarEnd` (`renderer.113`). */}
      {showsBack && (
        <Button size="sm" variant="secondary" fill="text" onClick={() => tableView.onChange(false)}>
          {t('renderer.back-to-chart', 'Back to chart')}
        </Button>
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
  // The contract has no rule for the Table view button, so it takes no width from `toolbarEnd` (`renderer.113`): it
  // gives up width after `toolbarStart` and before the message and `toolbarEnd`, and cuts what does not fit. In the
  // Table view, Back to chart then shows below the row.
  tableView: css({
    display: 'flex',
    flexShrink: Math.sqrt(FIRST_SHRINK),
    minWidth: 0,
    overflow: 'hidden',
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
