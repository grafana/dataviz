import { type DataFrame, type TimeRange } from '@grafana/data';
import { type PanelDataErrorViewProps } from '@grafana/runtime';
import { PanelContextProvider, ThemeContext, usePanelContext } from '@grafana/ui';
import { type RenderOptions } from '@grafana/viz-contract/renderer-api';
import { AnnotationFormHostContext } from 'lib/components/annotations/annotationFormHostContext';
import { ChartErrorBoundary } from 'lib/components/ChartErrorBoundary';
import { ChartNotices } from 'lib/components/ChartNotices';
import { PanelDataErrorViewContext } from 'lib/components/panelDataErrorViewContext';
import { PanelErrorContext, type PanelErrorSignal } from 'lib/components/panelErrorContext';
import { TimeDragContext } from 'lib/components/TimeDragContext';
import { TimeZoomOutContext } from 'lib/components/TimeZoomOutContext';
import { TooltipActionContext } from 'lib/components/tooltip/tooltipActionContext';
import React, { useEffect, useMemo } from 'react';
import { AdapterView } from './AdapterView';
import { type AnnotateController } from './annotate';
import { CommitSignal } from './CommitSignal';
import { dataIssueText } from './dataIssueText';
import { TITLE_HEIGHT_PX, TOOLBAR_HEIGHT_PX } from './layout';
import { errorMessage } from './messages';
import { NoDataView } from './NoDataView';
import { toChartNotices } from './notices';
import { askInChat } from './pointMessage';
import { type Prepared } from './prepare';
import { toAbsoluteTimeRange } from './timeRangeRequest';
import { type SpecPanelProps } from './toPanelProps';
import { RendererErrorView } from './RendererErrorView';
import { RendererTitle } from './RendererTitle';
import { type RefreshOptions, RendererToolbar } from './RendererToolbar';
import { type TableViewOptions } from './TableViewButton';
import { useBoxHeight } from './useBoxHeight';
import { useHasChildNodes } from './useHasChildNodes';
import { rootClassName } from './rootStyles';

interface Props {
  prepared: Prepared;
  onMessage?: RenderOptions['onMessage'];
  /** The Add annotation saves. Only when the App gives `onAnnotate` (`renderer.49`). */
  annotate?: AnnotateController;
  /** The saved annotations, which the chart draws with the annotations of the viz spec (`renderer.63`). */
  savedAnnotations?: DataFrame[];
  width: number;
  height: number;
  /** Called after a view with no chart (an error, no data) is on screen. */
  onViewShown: () => void;
  /** Called in the effects of the commit that shows `prepared`, immediately before the chart draws it. */
  onCommit: (prepared: Prepared) => void;
  /** The panel shows its own error view (`message`), or the view goes (`null`). */
  onPanelError: PanelErrorSignal;
  /** A child threw while it rendered. */
  onRenderError: (error: Error) => void;
  /** The ready signal of the adapter (`AdapterProps.onReady`). It must be stable. */
  onReady: () => void;
  /** The key of the interaction state of the adapter (`AdapterProps.session`). */
  session: object;
  timeNavigation?: {
    localRange?: TimeRange;
    onChangeTimeRange: SpecPanelProps['onChangeTimeRange'];
    onZoomOut: () => void;
  };
  /** `toolbarStart` of the App, at the start of the toolbar (`renderer.81`). */
  toolbarStart?: HTMLElement;
  /** `toolbarEnd` of the App, at the end of the toolbar (`renderer.113`). */
  toolbarEnd?: HTMLElement;
  /** The Refresh and time picker controls. Only when the App gives `onRefresh` (`refresh.1`). */
  refresh?: RefreshOptions;
  /** The Table view button of the toolbar. */
  tableView?: TableViewOptions;
}

const renderDataIssue = (props: PanelDataErrorViewProps) => <RendererErrorView message={dataIssueText(props)} />;

/**
 * What the Renderer shows for a viz spec, with the theme of the spec. The adapter of the panel type draws the chart
 * (`Adapter.render`). The notices are a badge in
 * the top-left corner, so they do not cover the notices of the panel in the top-right corner. `panel.title` is above
 * the chart, below the Refresh bar (`renderer.88`).
 * https://github.com/grafana/grafana/blob/main/packages/grafana-ui/src/themes/ThemeContext.tsx
 */
export const RendererView = ({
  prepared,
  onMessage,
  annotate,
  savedAnnotations,
  width,
  height,
  onViewShown,
  onCommit,
  onPanelError,
  onRenderError,
  onReady,
  session,
  timeNavigation,
  toolbarStart,
  toolbarEnd,
  refresh,
  tableView,
}: Props) => {
  // `renderer.79`, `renderer.82`, `renderer.114`: with no `onRefresh`, empty elements give no bar.
  // shortcut: the Table view button shows only in this bar, so there is none with no bar. Upgrade when the contract
  // has a rule for the button (grafana/viz-contract#97).
  const startHasChildNodes = useHasChildNodes(toolbarStart);
  const endHasChildNodes = useHasChildNodes(toolbarEnd);
  const hasToolbar = refresh !== undefined || startHasChildNodes || endHasChildNodes;
  // The way back to the chart is in the bar, so the chart comes back when the bar goes.
  useEffect(() => {
    if (!hasToolbar && tableView?.on) {
      tableView.onChange(false);
    }
  }, [hasToolbar, tableView]);
  const [toolbarHeight, toolbarRef] = useBoxHeight(TOOLBAR_HEIGHT_PX);
  // `renderer.10`, `renderer.88`, `renderer.79`, `renderer.83`: the bar, the title and the chart together fill `el`.
  const chartHeight = Math.max(
    0,
    height - (hasToolbar ? toolbarHeight : 0) - (prepared.title !== undefined ? TITLE_HEIGHT_PX : 0)
  );
  const rootClass = useMemo(() => rootClassName(prepared.theme), [prepared.theme]);
  const pointAction = useMemo(
    () => (prepared.kind === 'chart' && onMessage ? askInChat(prepared.props.data.series, onMessage) : undefined),
    [prepared, onMessage]
  );
  // The pan shows the moved range during the drag. Without `onRefresh`, it stops at the ends of `data.range`
  // (`renderer.42`). With `onRefresh`, it has no ends, and the App gets one request on release (`renderer.46`).
  const hasRefresh = refresh !== undefined;
  const timeDrag = useMemo(
    () => ({ bounds: hasRefresh || !prepared.timeRange ? undefined : toAbsoluteTimeRange(prepared.timeRange) }),
    [hasRefresh, prepared.timeRange]
  );
  // `renderer.49`: the panel shows the Add annotation UI when the panel context lets the user add annotations, as in
  // Grafana. The save goes to the App.
  // https://github.com/grafana/grafana/blob/main/packages/grafana-ui/src/components/PanelChrome/PanelContext.ts
  const basePanelContext = usePanelContext();
  const panelContext = useMemo(
    () =>
      annotate
        ? { ...basePanelContext, canAddAnnotations: () => true, onAnnotationCreate: annotate.save }
        : basePanelContext,
    [basePanelContext, annotate]
  );
  const data = useMemo(() => {
    if (prepared.kind !== 'chart') {
      return undefined;
    }
    const specData = prepared.props.data;
    return savedAnnotations?.length
      ? { ...specData, annotations: [...(specData.annotations ?? []), ...savedAnnotations] }
      : specData;
  }, [prepared, savedAnnotations]);
  useEffect(() => {
    if (prepared.kind !== 'chart') {
      onViewShown();
    }
  }, [prepared, onViewShown]);

  return (
    <ThemeContext.Provider value={prepared.theme}>
      <TimeZoomOutContext.Provider value={refresh?.status.busy ? null : timeNavigation?.onZoomOut}>
        <PanelErrorContext.Provider value={onPanelError}>
          <PanelDataErrorViewContext.Provider value={renderDataIssue}>
            {/* Before the chart, so its effect runs before the effect of the chart. */}
            <CommitSignal prepared={prepared} onCommit={onCommit} />
            <div className={rootClass} style={{ width, height }}>
              {hasToolbar && (
                <RendererToolbar
                  refresh={refresh}
                  tableView={tableView}
                  start={toolbarStart}
                  end={toolbarEnd}
                  barRef={toolbarRef}
                  timeRange={prepared.timeRange}
                  timeZone={prepared.timeZone}
                />
              )}
              {prepared.title !== undefined && <RendererTitle title={prepared.title} />}
              <div style={{ position: 'relative', width, height: chartHeight }}>
                {prepared.kind === 'error' && <RendererErrorView message={prepared.error.message} />}
                {prepared.kind === 'no-data' && (
                  <>
                    <NoDataView noValue={prepared.noValue} />
                    <ChartNotices notices={toChartNotices(prepared.notices)} corner="top-left" />
                  </>
                )}
                {prepared.kind === 'chart' && (
                  <ChartErrorBoundary
                    resetKeys={[prepared.props]}
                    onError={onRenderError}
                    fallback={() => (
                      <RendererErrorView message={errorMessage('render-error', { panelName: prepared.panelName })} />
                    )}
                  >
                    <TimeDragContext.Provider value={refresh?.status.busy ? null : timeDrag}>
                      <TooltipActionContext.Provider value={pointAction}>
                        <PanelContextProvider value={panelContext}>
                          <AnnotationFormHostContext.Provider value={annotate}>
                            <AdapterView
                              {...prepared.props}
                              adapter={prepared.adapter}
                              data={data ?? prepared.props.data}
                              width={width}
                              height={chartHeight}
                              timeRange={timeNavigation?.localRange ?? prepared.props.timeRange}
                              onChangeTimeRange={timeNavigation?.onChangeTimeRange ?? prepared.props.onChangeTimeRange}
                              onReady={onReady}
                              session={session}
                            />
                          </AnnotationFormHostContext.Provider>
                        </PanelContextProvider>
                      </TooltipActionContext.Provider>
                    </TimeDragContext.Provider>
                    <ChartNotices notices={toChartNotices(prepared.notices)} corner="top-left" />
                  </ChartErrorBoundary>
                )}
              </div>
            </div>
          </PanelDataErrorViewContext.Provider>
        </PanelErrorContext.Provider>
      </TimeZoomOutContext.Provider>
    </ThemeContext.Provider>
  );
};
