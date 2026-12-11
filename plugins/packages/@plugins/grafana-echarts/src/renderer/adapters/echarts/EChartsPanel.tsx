import { ChartInitContext, type ChartInitListener } from 'lib/components/chartInitContext';
import { Panel } from 'lib/components/Panel';
import { type PanelComponentProps } from 'lib/components/types';
import React, { useCallback } from 'react';
import { type AdapterProps } from '../../adapter';
import { chartPadding } from './padding';

type Props = AdapterProps & Pick<PanelComponentProps, 'family'>;

/**
 * The component of each ECharts adapter. The chart is `Panel`, not `plugin.panel`: that adds the tag search and the
 * error view of Grafana (see `lib/grafana/GrafanaPanelServices.tsx`, which the Renderer build replaces with
 * `src/renderer/GrafanaPanelServices.tsx`).
 */
export const EChartsPanel = ({ onReady, width, height, ...props }: Props) => {
  // `state.1`: a draw is complete at the ECharts `finished` event. The listener is stable, because `onReady` is:
  // `ChartInitContext` makes a new chart instance for a new listener.
  // https://echarts.apache.org/en/api.html#events.finished
  const onChartInit = useCallback<ChartInitListener>((chart) => chart.on('finished', onReady), [onReady]);
  const padding = chartPadding(props.family);
  return (
    <ChartInitContext.Provider value={onChartInit}>
      <div style={{ padding }}>
        <Panel {...props} width={Math.max(0, width - 2 * padding)} height={Math.max(0, height - 2 * padding)} />
      </div>
    </ChartInitContext.Provider>
  );
};
