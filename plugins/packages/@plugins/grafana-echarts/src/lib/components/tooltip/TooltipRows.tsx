import {
  VizTooltipColorIndicator,
  VizTooltipColorPlacement,
  VizTooltipContent,
  type VizTooltipItem,
} from '@grafana/ui';
import { type TooltipModel, type TooltipRow } from 'lib/echarts/tooltip/types';
import React from 'react';
import { TooltipColorScale } from './TooltipColorScale';
import { TooltipHistogram } from './TooltipHistogram';

interface Props extends Pick<TooltipModel, 'histogram' | 'colorScale'> {
  rows: TooltipRow[];
  activeSeriesIndex: number | null;
  isPinned: boolean;
  scrollable: boolean;
  maxHeight?: number;
}

/**
 * Map a model row to a `VizTooltipItem`.
 *
 * The active (bold) row is the row's own `emphasis` when the model set one (pie
 * marks its hovered slice), otherwise the proximity-focused series. Core only
 * emphasises a row in Multi mode — in Single mode there is one row and bolding
 * it would just be noise — so `activeSeriesIndex` is passed as `null` there.
 */
function rowToItem(row: TooltipRow, activeSeriesIndex: number | null): VizTooltipItem {
  return {
    label: row.label,
    value: row.value,
    color: row.color,
    colorIndicator: VizTooltipColorIndicator.series,
    colorPlacement: VizTooltipColorPlacement.first,
    isActive: row.emphasis ?? (row.seriesIndex != null && row.seriesIndex === activeSeriesIndex),
  };
}

const TooltipRowsComponent: React.FC<Props> = ({ rows, activeSeriesIndex, histogram, colorScale, ...content }) => (
  <VizTooltipContent items={rows.map((row) => rowToItem(row, activeSeriesIndex))} {...content}>
    {histogram && <TooltipHistogram {...histogram} />}
    {colorScale && <TooltipColorScale {...colorScale} />}
  </VizTooltipContent>
);

export const TooltipRows = React.memo(TooltipRowsComponent);
