import { useLayoutEffect, useMemo, useRef, useState } from 'react';

import { applyFieldOverrides, type FieldConfig, FieldType, type GrafanaTheme2, toDataFrame } from '@grafana/data';
import { TableNG } from '@grafana/table';
import { useTheme2 } from '@grafana/ui';

import type { Snapshot } from '../utils/snapshot.ts';

type Row = [string, string, number, number | null];

export function numericRows(data: Snapshot) {
  const rows: Row[] = [];
  for (const [refId, result] of Object.entries(data.results)) {
    for (const frame of result.frames ?? []) {
      frame.schema.fields.forEach((field, index) => {
        if (field.type === 'number') {
          const values = frame.data.values[index];
          const latest = values.at(-1);
          rows.push([
            refId,
            field.name,
            values.reduce<number>((count, v) => (v == null ? count : count + 1), 0),
            typeof latest === 'number' ? latest : null,
          ]);
        }
      });
    }
  }
  return rows;
}

function tableFrame(rows: Row[], theme: GrafanaTheme2) {
  const field = (name: string, type: FieldType, index: number, config?: FieldConfig) => ({
    name,
    type,
    values: rows.map((row) => row[index]),
    config,
  });
  const [data] = applyFieldOverrides({
    data: [
      toDataFrame({
        fields: [
          field('Query', FieldType.string, 0),
          field('Field', FieldType.string, 1),
          field('Samples', FieldType.number, 2, { decimals: 0 }),
          field('Latest', FieldType.number, 3, { decimals: 2, noValue: '—' }),
        ],
      }),
    ],
    fieldConfig: { defaults: {}, overrides: [] },
    replaceVariables: (value) => value,
    theme,
  });

  return data;
}

export function Inspector({ rows }: { rows: Row[] }) {
  const theme = useTheme2();
  const data = useMemo(() => tableFrame(rows, theme), [rows, theme]);
  const container = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ width: 0, height: 0 });
  useLayoutEffect(() => {
    const observer = new ResizeObserver(([entry]) => setSize(entry.contentRect));
    observer.observe(container.current!);
    return () => observer.disconnect();
  }, []);
  return (
    <div className="panel-body" ref={container}>
      {size.width > 0 && size.height > 0 && (
        <TableNG data={data} width={size.width} height={size.height} tableRefreshEnabled noPanelPadding />
      )}
    </div>
  );
}
