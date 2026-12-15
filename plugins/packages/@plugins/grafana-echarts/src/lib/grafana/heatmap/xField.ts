import { type DataFrame, FieldType } from '@grafana/data';

// In its own file, so the editor of the heatmap panel can use it without the cell converter.
// https://grafana.com/developers/dataplane/heatmap

/**
 * Whether the x field of a heatmap frame is a time field. The x field is the first field of a
 * heatmap-rows frame. For a heatmap-cells frame, it is `xMin`, `xMax`, `x` or the first time field,
 * in that order. The cell builders (lib/echarts/converters/binnedHeatmap.ts) read the x field with this rule.
 */
export function frameXIsTime(frame: DataFrame): boolean {
  if (frame.meta?.type === 'heatmap-cells') {
    const byName = (name: string) => frame.fields.find((field) => field.name === name);
    const xField =
      byName('xMin') ?? byName('xMax') ?? byName('x') ?? frame.fields.find((field) => field.type === FieldType.time);
    return xField?.type === FieldType.time;
  }
  return frame.fields[0]?.type === FieldType.time;
}
