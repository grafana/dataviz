import { TableNG } from '@grafana/table';
import React, { useEffect } from 'react';
import { type AdapterProps } from '../../adapter';

/** The frames of a viz spec as a table. Spike: https://github.com/grafana/dataviz/issues/670 */
export const TableView = ({ data, width, height, onReady }: AdapterProps) => {
  // No dependency list: the table is DOM, so each commit is a complete draw (`state.1`).
  useEffect(onReady);
  // shortcut: only the first frame shows. Add the frame picker of the Table panel when this spike becomes #670.
  return <TableNG data={data.series[0]} width={width} height={height} />;
};
