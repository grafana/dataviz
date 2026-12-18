import type { DataFrame } from '@grafana/data';
import type { Notice, RenderHandle as ContractHandle, RenderOptions } from './renderer.js';

export { version, optionalControls } from './renderer.js';
export type {
  AnnotateRequest,
  ChartImage,
  LogEntry,
  LogLevel,
  MessageRequest,
  Notice,
  OptionalControl,
  PointRef,
  RefreshRequest,
  RenderError,
  RenderOptions,
  RenderState,
  SeriesRef,
} from './renderer.js';

interface FieldDefaults {
  unit?: string;
  decimals?: number;
  min?: number;
  max?: number;
}

type FieldProperty = {
  [K in keyof FieldDefaults]-?: { id: K; value: Required<FieldDefaults>[K] };
}[keyof FieldDefaults];

interface Presentation {
  title?: string;
  targets?: Array<{ refId: string }>;
  legend?: {
    showLegend?: boolean;
    displayMode?: 'list' | 'table' | 'hidden';
    placement?: 'bottom' | 'right';
    calcs?: Array<'min' | 'max' | 'mean' | 'sum' | 'last' | 'lastNotNull'>;
  };
  tooltip?: { mode?: 'single' | 'multi' | 'none' };
  fieldConfig?: {
    defaults?: FieldDefaults;
    overrides?: Array<{ matcher: { id: 'byName'; options: string }; properties: FieldProperty[] }>;
  };
}

export interface ExplicitSpec extends Presentation {
  vizType:
    | 'line'
    | 'bar'
    | 'scatter'
    | 'effectScatter'
    | 'candlestick'
    | 'boxplot'
    | 'histogram'
    | 'pie'
    | 'donut'
    | 'funnel'
    | 'treemap'
    | 'sunburst'
    | 'flamegraph'
    | 'radar'
    | 'parallel'
    | 'graph'
    | 'sankey'
    | 'chord'
    | 'heatmap'
    | 'matrix'
    | 'map'
    | 'streamgraph'
    | 'bubble'
    | 'gauge'
    | 'stat'
    | 'stateTimeline'
    | 'statusHistory';
  task?: never;
}

/** Authored intent is preserved for hosts. This preview cannot render it. */
export interface IntentSpec extends Presentation {
  task: 'auto' | 'trend' | 'compare' | 'distribution' | 'composition' | 'correlation';
  vizType?: ExplicitSpec['vizType'];
}

/** The document format includes optional extensions that a renderer may not support. */
export type VisualizationSpec = ExplicitSpec | IntentSpec;

/** Save this resource independently of query results. The panel format is experimental. */
export interface Visualization {
  apiVersion: 'visualization.grafana.app/v0alpha0';
  kind: 'Visualization';
  metadata?: Record<string, unknown>;
  spec: VisualizationSpec;
}

export interface RenderContext {
  /** Absolute bounds and capture time in Unix milliseconds. */
  timeRange: { from: number; to: number };
  capturedAt: number;
  data: DataFrame[];
  /** Query failures keyed by reference ID, including queries without frames. */
  errors?: Record<string, string>;
  theme?: 'light' | 'dark';
  timeZone?: string;
  notices?: Notice[];
}

export interface RenderHandle extends Omit<ContractHandle, 'update'> {
  /** Omit the resource to keep the current panel. */
  update(context: RenderContext, resource?: Visualization): void;
}

export declare function render(
  element: HTMLElement,
  resource: Visualization,
  context: RenderContext,
  options?: RenderOptions
): RenderHandle;
