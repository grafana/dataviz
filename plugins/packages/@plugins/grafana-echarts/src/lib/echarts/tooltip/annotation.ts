import { dateTimeFormat, systemDateFormats } from '@grafana/data';
import { type TimeZone } from '@grafana/schema';
import { type ResolvedAnnotation } from 'lib/grafana/annotations';
import { type AnnotationTooltipContent, type TooltipModel } from 'lib/echarts/tooltip/types';

/**
 * The tooltip of an annotation marker, as core's `getAnnotationTooltip`: the time in the full
 * date format, and ` - <end>` for a region. The sources give the data links, as core `AnnotationMarker`.
 * https://github.com/grafana/grafana/blob/main/public/app/plugins/panel/timeseries/plugins/annotations/getAnnotationTooltip.tsx
 * https://github.com/grafana/grafana/blob/main/packages/grafana-data/src/datetime/formatter.ts
 *
 * A cluster has its time range in the header, and the content of each annotation with its time, as core's
 * `AnnotationTooltipCluster`. The overlay shows the number of annotations.
 * https://github.com/grafana/grafana/blob/main/public/app/plugins/panel/timeseries/plugins/annotations/AnnotationTooltipCluster.tsx
 */
export function buildAnnotationTooltipModel(annotation: ResolvedAnnotation, timeZone?: TimeZone): TooltipModel {
  const format = (value: number) => dateTimeFormat(value, { format: systemDateFormats.fullDate, timeZone });
  const timeOf = ({ time, timeEnd }: ResolvedAnnotation) =>
    timeEnd == null ? format(time) : `${format(time)} - ${format(timeEnd)}`;
  const { cluster } = annotation;
  const contentOf = (event: ResolvedAnnotation): AnnotationTooltipContent => {
    const { links, id, dashboardUID, alertState, alertText, avatarUrl } = event;
    return {
      title: cluster || !alertText ? event.title : undefined,
      text: event.text,
      tags: event.tags ?? [],
      alertState,
      alertText,
      avatarUrl,
      ...(links && { sources: links.fields.map((field) => ({ field, rowIndex: links.rowIndex })) }),
      ...(id != null &&
        dashboardUID != null && { saved: { id, dashboardUID, from: event.time, to: event.timeEnd ?? event.time } }),
    };
  };
  return {
    header: { label: '', value: timeOf(annotation) },
    rows: [],
    annotation: cluster
      ? // Each annotation of a cluster keeps `saved`, for its own edit and delete buttons.
        { tags: [], cluster: cluster.map((event) => ({ time: timeOf(event), ...contentOf(event) })) }
      : contentOf(annotation),
  };
}
