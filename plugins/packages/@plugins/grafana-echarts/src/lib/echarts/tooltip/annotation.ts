import { dateTimeFormat, systemDateFormats } from '@grafana/data';
import { type TimeZone } from '@grafana/schema';
import { type ResolvedAnnotation } from 'lib/grafana/annotations';
import { type TooltipModel } from 'lib/echarts/tooltip/types';

/**
 * The tooltip of an annotation marker, as core's `getAnnotationTooltip`: the time in the full
 * date format, and ` - <end>` for a region. The sources give the data links, as core `AnnotationMarker`.
 * https://github.com/grafana/grafana/blob/main/public/app/plugins/panel/timeseries/plugins/annotations/getAnnotationTooltip.tsx
 * https://github.com/grafana/grafana/blob/main/packages/grafana-data/src/datetime/formatter.ts
 *
 * A cluster shows the number of its annotations and its time range, then the time, the title, the text and
 * the tags of each annotation, as core's `AnnotationTooltipCluster`.
 * https://github.com/grafana/grafana/blob/main/public/app/plugins/panel/timeseries/plugins/annotations/AnnotationTooltipCluster.tsx
 */
export function buildAnnotationTooltipModel(annotation: ResolvedAnnotation, timeZone?: TimeZone): TooltipModel {
  const format = (value: number) => dateTimeFormat(value, { format: systemDateFormats.fullDate, timeZone });
  const timeOf = ({ time, timeEnd }: ResolvedAnnotation) =>
    timeEnd == null ? format(time) : `${format(time)} - ${format(timeEnd)}`;
  const time = timeOf(annotation);
  const { links, id, dashboardUID, cluster } = annotation;
  if (cluster) {
    return {
      header: { label: `${cluster.length} annotations`, value: time },
      rows: [],
      annotation: {
        tags: [],
        cluster: cluster.map((event) => ({
          time: timeOf(event),
          title: event.title,
          text: event.text,
          tags: event.tags ?? [],
        })),
      },
    };
  }
  return {
    header: { label: '', value: time },
    rows: [],
    annotation: {
      title: annotation.title,
      text: annotation.text,
      tags: annotation.tags ?? [],
      ...(links && { sources: links.fields.map((field) => ({ field, rowIndex: links.rowIndex })) }),
      ...(id != null &&
        dashboardUID != null && {
          saved: { id, dashboardUID, from: annotation.time, to: annotation.timeEnd ?? annotation.time },
        }),
    },
  };
}
