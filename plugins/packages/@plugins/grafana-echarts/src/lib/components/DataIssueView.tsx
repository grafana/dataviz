import { type PanelDataErrorViewProps } from '@grafana/runtime';
import React, { useContext, useEffect } from 'react';
import { PanelDataErrorViewContext } from './panelDataErrorViewContext';
import { PanelErrorContext } from './panelErrorContext';

/**
 * The error view for a data issue of the chart module (`ChartModule.getDataIssue`), in place of the chart. It shows
 * the error view of Grafana, and it gives the signal of `PanelErrorContext` when it shows and when it goes.
 * https://github.com/grafana/grafana/blob/main/packages/grafana-runtime/src/components/PanelDataErrorView.tsx
 */
export const DataIssueView = (props: PanelDataErrorViewProps & { message: string }) => {
  const signal = useContext(PanelErrorContext);
  const renderErrorView = useContext(PanelDataErrorViewContext);
  const { message } = props;
  // A new signal or the unmount gives `null` first.
  useEffect(() => () => signal(null), [signal]);
  // Each commit gives the message again, not only a new message: `update` of the Renderer starts its signals
  // again, and this view can stay on screen.
  useEffect(() => signal(message));
  // The view shows the message that the signal gives (#252).
  // Each error view sets `data-viz-state` to `error` (AGENTS.md).
  return (
    <div
      data-viz-state="error"
      // A message can have more than one line, as the message of core for too many points.
      style={{ width: '100%', height: '100%', whiteSpace: 'pre-line' }}
    >
      {renderErrorView(props)}
    </div>
  );
};
