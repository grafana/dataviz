import { type DataFrame, type Field, FieldType, type GrafanaTheme2 } from '@grafana/data';
import { type VizAnnotations } from '@grafana/schema';
import { DEFAULT_ANNOTATION_COLOR } from '@grafana/ui';
import { isObject } from 'lib/grafana/panelChange/objects';

// Reads the annotation frames of `PanelData.annotations` into a chart-agnostic model that the
// ECharts option builder (lib/echarts/options/annotations.ts) draws. Grafana's dashboard layer
// already gives each event its `time`, `timeEnd`, `isRegion` and `color` fields.
// https://grafana.com/docs/grafana/latest/dashboards/build-dashboards/annotate-visualizations/
// Core reference: public/app/plugins/panel/timeseries/plugins/AnnotationsPlugin.tsx (the `draw` hook).

/** One annotation event: a point at `time`, or a region from `time` to `timeEnd`. */
export interface ResolvedAnnotation {
  time: number;
  /** Set only for a region. */
  timeEnd?: number;
  color: string;
  /** The tooltip content. `title` and `text` can contain HTML, which the tooltip sanitizes. */
  title?: string;
  text?: string;
  tags?: string[];
  alertState?: string;
  alertText?: string;
  avatarUrl?: string;
  /**
   * The fields of the frame that have data links, and the row of the event. Set only when a field
   * has links. The tooltip shows a link only when the host gave the field its `getLinks`, as core
   * `getFieldDisplayLinks`. Grafana 13.2 does not do this for annotation frames (grafana/grafana#119619).
   * https://github.com/grafana/grafana/blob/main/packages/grafana-ui/src/components/VizTooltip/utils.ts
   */
  links?: { fields: Field[]; rowIndex: number };
  /** The index of the frame of the event in the frames that draw: its row of multi-lane markers. */
  lane?: number;
  /**
   * The id of an annotation that Grafana saved, for edit and delete. Set only with `dashboardUID`, and never
   * for the id 0, as core.
   * https://github.com/grafana/grafana/blob/main/public/app/plugins/panel/timeseries/plugins/annotations/getAnnotationTooltip.tsx
   */
  id?: string;
  /** The dashboard of a saved annotation: the argument of `PanelContext.canEditAnnotations`. */
  dashboardUID?: string;
  /** Set only for a cluster: the events that it joins (`clusterAnnotationMarks`). */
  cluster?: ResolvedAnnotation[];
}

/** The annotation panel options (`options.annotations`) as the chart draws them. */
export interface AnnotationDisplay {
  /** `undefined` uses the default of the chart. 0 draws no line. */
  lineWidth?: number;
  /** `undefined` uses the default of the chart. 0 draws no band. */
  regionOpacity?: number;
  multiLane: boolean;
  /** Join the markers that are near each other. As core, each `clustering` value more than 0 is on. */
  clustering: boolean;
}

/**
 * Resolve the annotation frames to points and regions with theme colors.
 *
 * As core, a frame named `exemplar` or `xymark`, an empty frame, and a frame with no time
 * field draw nothing (`getXAnnotationFrames`). An event is a region only when `isRegion` is
 * true and it has a `timeEnd`.
 */
export function readAnnotations(frames: DataFrame[] | undefined, theme: GrafanaTheme2): ResolvedAnnotation[] {
  return (frames ?? []).filter(isTimeAnnotationFrame).flatMap((frame, lane) => {
    const time = fieldByName(frame, 'time');
    const timeEnd = fieldByName(frame, 'timeEnd');
    const isRegion = fieldByName(frame, 'isRegion');
    const color = fieldByName(frame, 'color');
    const title = fieldByName(frame, 'title');
    const text = fieldByName(frame, 'text');
    const tags = fieldByName(frame, 'tags');
    const id = fieldByName(frame, 'id');
    const dashboardUID = fieldByName(frame, 'dashboardUID');
    const alertId = fieldByName(frame, 'alertId');
    const alertUID = fieldByName(frame, 'alertUID');
    const newState = fieldByName(frame, 'newState');
    const data = fieldByName(frame, 'data');
    const login = fieldByName(frame, 'login');
    const avatarUrl = fieldByName(frame, 'avatarUrl');
    if (!time) {
      return [];
    }
    // Core reads the links of each field of the frame (`AnnotationMarker`).
    const linkFields = frame.fields.filter((field) => (field.config.links?.length ?? 0) > 0);
    const events: ResolvedAnnotation[] = [];
    for (let i = 0; i < frame.length; i++) {
      const start: unknown = time.values[i];
      if (typeof start !== 'number') {
        continue;
      }
      const end: unknown = timeEnd?.values[i];
      const name: unknown = color?.values[i];
      const isAlert = Boolean(alertUID?.values[i]) || alertId?.values[i] !== undefined;
      // `getColorByName` gives a CSS color for a palette name and keeps a CSS color as it is.
      const resolved = theme.visualization.getColorByName(
        typeof name === 'string' && name !== '' ? name : DEFAULT_ANNOTATION_COLOR
      );
      events.push({
        time: start,
        ...(isRegion?.values[i] === true && typeof end === 'number' ? { timeEnd: end } : {}),
        color: resolved,
        title: asText(title?.values[i]),
        text: asText(text?.values[i]),
        tags: asTags(tags?.values[i]),
        alertState: isAlert ? asText(newState?.values[i]) : undefined,
        alertText: asAlertText(data?.values[i]),
        avatarUrl: login?.values[i] ? asText(avatarUrl?.values[i]) : undefined,
        ...(linkFields.length > 0 ? { links: { fields: linkFields, rowIndex: i } } : {}),
        lane,
        // As core, only an event with a truthy id and a dashboard is a saved annotation. An event of a query can
        // have an `id` column, and an alert rule from Loki has the id 0: an edit or a delete of those would change
        // an annotation that is not related. Grafana gives the id as a number; `AnnotationEventUIModel.id` is a string.
        ...(id?.values[i] && asText(dashboardUID?.values[i]) !== undefined
          ? { id: String(id.values[i]), dashboardUID: asText(dashboardUID?.values[i]) }
          : {}),
      });
    }
    return events;
  });
}

/** The number of marker lanes: one for each annotation frame that draws (core `annotationLanes`). */
export function countAnnotationLanes(frames: DataFrame[] | undefined): number {
  return (frames ?? []).filter(isTimeAnnotationFrame).length;
}

/**
 * Read the core annotation panel options (`VizAnnotations` in @grafana/schema).
 * Core draws the lines and the bands only when both the line width and the band opacity are more than 0.
 * With `multiLane` and no width or opacity, core draws no lines and no bands.
 * Core reference: `shouldRenderAnnotationLine` and `shouldRenderAnnotationRegion` in
 * public/app/plugins/panel/timeseries/plugins/utils.ts, and the `draw` hook of `AnnotationsPlugin.tsx`.
 */
export function readAnnotationDisplay(options: VizAnnotations | undefined): AnnotationDisplay {
  const multiLane = options?.multiLane === true;
  const clustering = (options?.clustering ?? 0) > 0;
  const width = options?.lines?.width;
  const opacity = options?.regions?.opacity;
  const isOn = (value: number | undefined) => (value === undefined ? !multiLane : value > 0);
  if (!isOn(width) || !isOn(opacity)) {
    return { lineWidth: 0, regionOpacity: 0, multiLane, clustering };
  }
  return { lineWidth: width, regionOpacity: opacity, multiLane, clustering };
}

/** Core's filter of the frames that draw on the x axis (`getXAnnotationFrames`). */
function isTimeAnnotationFrame(frame: DataFrame): boolean {
  return (
    frame.name !== 'exemplar' &&
    frame.name !== 'xymark' &&
    frame.length > 0 &&
    frame.fields.some((field) => field.type === FieldType.time)
  );
}

/** A non-empty string, else `undefined`. */
function asText(value: unknown): string | undefined {
  return typeof value === 'string' && value !== '' ? value : undefined;
}

/** The string tags of an event (core's `tags` field holds a string array for each event). */
function asTags(value: unknown): string[] | undefined {
  return Array.isArray(value) ? value.filter((tag): tag is string => typeof tag === 'string') : undefined;
}

function asAlertText(data: unknown): string | undefined {
  const matches = Array.isArray(data) ? data : isObject(data) && data.evalMatches;
  if (Array.isArray(matches)) {
    return asText(matches.filter(isObject).flatMap(asMatchText).join(', '));
  }
  return isObject(data) && data.error ? `Error: ${data.error}` : undefined;
}

function asMatchText({ metric, value, Metric = metric, Value = value }: Record<string, unknown>): string[] {
  return Metric !== undefined && Value !== undefined ? [`${Metric}=${Value}`] : [];
}

function fieldByName(frame: DataFrame, name: string): Field | undefined {
  return frame.fields.find((field) => field.name === name);
}
