import { type DataFrame, type Field, getFrameDisplayName } from '@grafana/data';
import { t } from '@grafana/i18n';
import { TableNG } from '@grafana/table';
import { Combobox, useTheme2 } from '@grafana/ui';
import React, { useEffect, useMemo, useState } from 'react';
import { type AdapterProps } from '../../adapter';

/**
 * A key for each frame that stays the same after a refresh: the query and the name in the picker. Frames with the same
 * query and name also get their position among each other.
 */
const frameKeys = (frames: DataFrame[]) => {
  const counts = new Map<string, number>();
  return frames.map((frame, index) => {
    const id = JSON.stringify([frame.refId, getFrameDisplayName(frame, index)]);
    const count = counts.get(id) ?? 0;
    counts.set(id, count + 1);
    return `${id} ${count}`;
  });
};

/**
 * The frames of a viz spec as a table. With more than one frame, a frame picker is below the table, as in the Table
 * panel of Grafana. Spike: https://github.com/grafana/dataviz/issues/670
 * https://github.com/grafana/grafana/blob/v13.3.0/public/app/plugins/panel/table/TablePanel.tsx
 */
export const TableView = ({ data, width, height, onReady }: AdapterProps) => {
  const theme = useTheme2();
  // shortcut: the selected frame lives in this component, so a toggle to the chart and back starts at the first
  // frame. Keep it by `PrepareInput.session` when this spike becomes #670.
  const [selected, setSelected] = useState('');
  // No dependency list: the table is DOM, so each commit is a complete draw (`state.1`).
  useEffect(onReady);

  const frames = data.series;
  const keys = frameKeys(frames);
  // A new viz spec can have the frames in another order. If it does not have the selected frame, the first one shows.
  const index = Math.max(0, keys.indexOf(selected));
  const frame = frames[index];
  const tableData = useMemo(
    () => ({
      ...frame,
      fields: frame.fields.map((field: Field<unknown, Record<string, unknown>>) => ({
        ...field,
        config: { ...field.config, custom: { ...field.config.custom, filterable: true } },
      })),
    }),
    [frame]
  );
  if (frames.length < 2) {
    return <TableNG data={tableData} tableRefreshEnabled width={width} height={height} />;
  }
  // The height of the picker and the space around it, as the Table panel of Grafana has them.
  const tableHeight = Math.max(0, height - theme.spacing.gridSize * (theme.components.height.md + 2));
  return (
    <>
      {/* The grid of `TableNG` fills the height of its parent, not its `height` prop, so the parent has the height. */}
      <div style={{ height: tableHeight }}>
        <TableNG data={tableData} tableRefreshEnabled width={width} height={tableHeight} />
      </div>
      <div style={{ padding: theme.spacing(1) }}>
        <Combobox
          aria-label={t('renderer.table-view-frame', 'Frame')}
          options={frames.map((frame, value) => ({ label: getFrameDisplayName(frame, value), value }))}
          value={index}
          onChange={(option) => setSelected(keys[option.value])}
        />
      </div>
    </>
  );
};
