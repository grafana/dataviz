import { css, cx } from '@emotion/css';
import { autoUpdate, offset, shift, size, useFloating } from '@floating-ui/react';
import { type GrafanaTheme2, type TimeOption, type TimeRange } from '@grafana/data';
import { t } from '@grafana/i18n';
import { type TimeZone } from '@grafana/schema';
import { ButtonGroup, Portal, ToolbarButton, Tooltip, useStyles2, useTheme2, type WeekStart } from '@grafana/ui';
import { TimeRangeSelector } from '@grafana/ui/unstable';
import { useDialog } from '@react-aria/dialog';
import { FocusScope } from '@react-aria/focus';
import { useOverlay } from '@react-aria/overlays';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useMedia } from 'react-use';
import { rootClassName } from '../rootStyles';
import { flipWhenShort, MAX_HEIGHT_VAR } from './floating';
import { formattedRange } from './pickerLabelHelpers';
import { TimePickerButtonLabel } from './TimePickerButtonLabel';
import { TimePickerTooltip } from './TimePickerTooltip';

// The picker shell and timezone helpers derive from Grafana UI (Apache-2.0).
// https://github.com/grafana/grafana/tree/b231896a5c7d9de5a5569e09650ea38b9962e66e/packages/grafana-ui/src
export function TimeRangePicker(props: TimeRangePickerProps) {
  const [isOpen, setOpen] = useState(false);

  const {
    value,
    timeZone,
    fiscalYearStartMonth,
    history,
    quickRanges,
    hideQuickRanges,
    isOnCanvas = true,
    onToolbarTimePickerClick,
    weekStart,
  } = props;

  const onChange = (timeRange: TimeRange) => {
    props.onChange(timeRange);
    setOpen(false);
  };

  useEffect(() => {
    if (isOpen && onToolbarTimePickerClick) {
      onToolbarTimePickerClick();
    }
  }, [isOpen, onToolbarTimePickerClick]);

  const onToolbarButtonSwitch = () => {
    setOpen((prevState) => !prevState);
  };

  const onClose = () => {
    setOpen(false);
  };

  const overlayRef = useRef<HTMLElement>(null);
  const buttonRef = useRef<HTMLElement>(null);
  const backdropRef = useRef<HTMLDivElement>(null);
  const theme = useTheme2();
  const isNarrow = useMedia(theme.breakpoints.down('sm').replace('@media ', ''));
  const placement = 'bottom-end';
  const { refs, floatingStyles } = useFloating({
    open: isOpen,
    placement,
    strategy: 'fixed',
    // a transform would misplace fixed children, like the time zone Select menu.
    transform: false,
    // The picker keeps its placement on both tabs: it caps its height to the space below the button and scrolls,
    // where flip would move it each time a tab changes its height. It opens above only when the space below is too small.
    middleware: [
      offset(4),
      flipWhenShort(4, 8),
      shift({ padding: 8 }),
      size({
        padding: 8,
        apply: ({ availableHeight, elements }) =>
          elements.floating.style.setProperty(MAX_HEIGHT_VAR, `${Math.max(0, availableHeight)}px`),
      }),
    ],
    whileElementsMounted: autoUpdate,
  });
  const setOverlayRef = useCallback(
    (node: HTMLElement | null) => {
      overlayRef.current = node;
      refs.setFloating(node);
    },
    [refs]
  );
  const { overlayProps, underlayProps } = useOverlay(
    {
      onClose,
      isDismissable: true,
      isOpen,
      shouldCloseOnInteractOutside: (element) => {
        // the backdrop is in the portal container too, so check it first.
        if (backdropRef.current?.contains(element)) {
          return true;
        }
        return !buttonRef.current?.contains(element) && !overlayRef.current?.contains(element);
      },
    },
    overlayRef
  );
  const { dialogProps } = useDialog(
    { 'aria-label': t('time-picker.range-picker.dialog-label', 'Time range picker') },
    overlayRef
  );

  const styles = useStyles2(getStyles);

  const variant = isOnCanvas ? 'canvas' : 'default';

  const isFromAfterTo = value?.to?.isBefore(value.from);
  const timePickerIcon = isFromAfterTo ? 'exclamation-triangle' : 'clock-nine';

  const currentTimeRange = formattedRange(value, timeZone, quickRanges);

  const setReference = useCallback((node: HTMLDivElement | null) => refs.setReference(node), [refs]);
  return (
    <ButtonGroup className={styles.container} ref={setReference}>
      <Tooltip
        ref={buttonRef}
        content={<TimePickerTooltip timeRange={value} timeZone={timeZone} />}
        placement="bottom"
        interactive
      >
        <ToolbarButton
          data-testid="data-testid TimePicker Open Button"
          aria-label={t('time-picker.range-picker.current-time-selected', 'Time range selected: {{currentTimeRange}}', {
            currentTimeRange,
          })}
          aria-controls="TimePickerContent"
          onClick={onToolbarButtonSwitch}
          icon={timePickerIcon}
          isOpen={isOpen}
          type="button"
          variant={variant}
        >
          <TimePickerButtonLabel {...props} />
        </ToolbarButton>
      </Tooltip>
      {isOpen && (
        <Portal zIndex={theme.zIndex.modal}>
          <div data-testid="data-testid TimePicker Overlay Content">
            <div ref={backdropRef} role="presentation" className={styles.backdrop} {...underlayProps} />
            <FocusScope contain autoFocus restoreFocus>
              <section
                className={cx(rootClassName(theme), styles.content)}
                ref={setOverlayRef}
                style={isNarrow ? undefined : floatingStyles}
                {...overlayProps}
                {...dialogProps}
              >
                <TimeRangeSelector
                  className={styles.selector}
                  // Use the popover width so wide screens keep the compact tabs.
                  widthOverride={300}
                  compactDesign="tabs"
                  hideTimeZone
                  hideFiscalYear
                  onChangeTimeZone={() => {}}
                  timeZone={timeZone}
                  fiscalYearStartMonth={fiscalYearStartMonth}
                  value={value}
                  onChange={onChange}
                  quickOptions={quickRanges}
                  history={history}
                  showHistory={!props.hideHistory}
                  hideQuickRanges={hideQuickRanges}
                  weekStart={weekStart}
                />
              </section>
            </FocusScope>
          </div>
        </Portal>
      )}
    </ButtonGroup>
  );
}

export const getStyles = (theme: GrafanaTheme2) => {
  return {
    container: css({
      position: 'relative',
      display: 'flex',
      verticalAlign: 'middle',
    }),
    selector: css({
      // Sandboxed hosts can deny clipboard access.
      '& [data-testid="data-testid TimePicker copy button"], & [data-testid="data-testid TimePicker paste button"]': {
        display: 'none',
      },
    }),
    backdrop: css({
      position: 'fixed',
      zIndex: theme.zIndex.modalBackdrop,
      top: 0,
      right: 0,
      bottom: 0,
      left: 0,
      backgroundColor: theme.components.overlay.background,
      [theme.transitions.handleMotion('no-preference')]: {
        transition: theme.transitions.create('opacity', { duration: theme.transitions.duration.standard }),
      },
      display: 'none',
      [theme.breakpoints.down('sm')]: {
        display: 'block',
      },
    }),
    content: css({
      zIndex: theme.zIndex.dropdown,

      // Wider viewports are positioned by useFloating.
      [theme.breakpoints.down('sm')]: {
        position: 'fixed',
        right: '50%',
        top: '50%',
        left: 'auto',
        transform: 'translate(50%, -50%)',
        zIndex: theme.zIndex.modal,
      },
    }),
  };
};

export interface TimeRangePickerProps {
  /** Hide supplied history. Defaults to false; persistence remains the caller's responsibility. */
  hideHistory?: boolean;
  hideText?: boolean;
  value: TimeRange;
  timeZone?: TimeZone;
  fiscalYearStartMonth?: number;

  onChange: (timeRange: TimeRange) => void;
  history?: TimeRange[];
  /**
   * Replace the default quick-range presets, preserving the supplied order and labels.
   * An empty array shows no presets. Search can still create custom relative durations.
   */
  quickRanges?: TimeOption[];
  hideQuickRanges?: boolean;
  isOnCanvas?: boolean;
  onToolbarTimePickerClick?: () => void;
  /** Which day of the week the calendar should start on. Possible values: "saturday", "sunday" or "monday" */
  weekStart?: WeekStart;
}
