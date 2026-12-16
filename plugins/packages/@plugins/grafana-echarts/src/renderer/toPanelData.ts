// The frames of the viz spec as the `PanelData` of the panel (`spec.11` to `spec.13`).
import { type DataFrame, dataFrameFromJSON, DataTopic, dateTime, LoadingState, type TimeRange } from '@grafana/data';
import { of } from 'rxjs';
import { classicHistogramRows } from './classicHistogram';
import { frameWithoutCallOuts } from './callOuts';
import { type PanelEntry } from './panels';
import { orderedResults } from './results';
import { type VizSpec } from './vizSpec';

/** The parts of `PanelData` that come from the viz spec. The field overrides are applied in `toPanelProps`. */
export interface SpecData {
  classicHistogram?: { unit?: string };
  state: LoadingState;
  series: DataFrame[];
  annotations: DataFrame[];
  timeRange: TimeRange;
}

/** `data.range` as an absolute `TimeRange`. */
export function toTimeRange(range: VizSpec['data']['range']): TimeRange {
  const from = dateTime(range.from);
  const to = dateTime(range.to);
  return { from, to, raw: { from, to } };
}

/**
 * Runs the system transformations of a panel. They are rxjs operators of the bundled rxjs, so they run here and not
 * in the `transformDataFrame` of the `@grafana/data` of the App. The relations operators are synchronous (`map`);
 * an operator that does not give a value at once is an error.
 * https://grafana.com/developers/plugin-tools/how-to-guides/panel-plugins/panel-data-transformations
 */
export function runSystemTransformations(entry: PanelEntry, series: DataFrame[]): DataFrame[] {
  const steps = entry.systemTransformations?.({ series }) ?? [];
  if (steps.length === 0) {
    return series;
  }
  const ctx = { interpolate: (value: string) => value };
  let output: DataFrame[] | undefined;
  const source = steps.reduce((frames$, step) => {
    if (typeof step !== 'function') {
      // A transformer id needs the transformer registry of Grafana core, which the Renderer does not have.
      throw new Error(`The system transformation ${step.id} is not supported`);
    }
    return frames$.pipe(step(ctx));
  }, of(series));
  source.subscribe((frames) => (output = frames)).unsubscribe();
  if (output === undefined) {
    throw new Error('A system transformation gave no value at once');
  }
  return output;
}

/**
 * Reads the frames of all entries of `data.results`, in the order of `panel.targets` (`spec.11`). An entry with an
 * error keeps its frames. The failed queries go to the notices of the Renderer, not to `PanelData.errors`: with
 * errors, the panel does not check the data shape, so a `panel-error` would not show.
 * Frames with `meta.dataTopic` `annotations` go to `annotations` (`spec.12`). No frame keeps the data links and actions
 * that a data source put in its field config (`renderer.12`).
 * https://grafana.com/developers/plugin-tools/key-concepts/data-frames
 */
export function toSpecData(spec: VizSpec, entry: PanelEntry): SpecData {
  const annotations: DataFrame[] = [];
  let classicHistogram: SpecData['classicHistogram'];
  const rows = orderedResults(spec.panel.targetRefIds, spec.data.results).flatMap(([refId, result]) => {
    const series: DataFrame[] = [];
    for (const json of result.frames) {
      const frame = frameWithoutCallOuts(dataFrameFromJSON(json));
      const output = frame.meta?.dataTopic === DataTopic.Annotations ? annotations : series;
      output.push(frame.refId ? frame : { ...frame, refId });
    }
    if (entry.family !== 'heatmap' || !spec.panel.heatmapRefIds?.includes(refId)) {
      return series;
    }
    const converted = classicHistogramRows(series);
    if (converted !== series) {
      const metric = series[0].fields[1].labels?.__name__ ?? series[0].meta?.executedQueryString?.split('\n')[0];
      const unit = metric?.match(/_(seconds|bytes)_bucket\b/)?.[1];
      const inferred = unit === 'seconds' ? 's' : unit;
      classicHistogram = { unit: classicHistogram && classicHistogram.unit !== inferred ? undefined : inferred };
    }
    return converted;
  });
  return {
    classicHistogram,
    state: LoadingState.Done,
    series: runSystemTransformations(entry, rows),
    annotations,
    timeRange: toTimeRange(spec.data.range),
  };
}
