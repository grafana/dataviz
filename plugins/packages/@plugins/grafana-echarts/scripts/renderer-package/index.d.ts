import type { ChartSettings, FieldDefaults, VisibilityChart } from './chart-settings.js';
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

// A literal label belongs to the matched series only.
type OverrideFields = FieldDefaults & {
  displayName: string;
  'custom.hideFrom': { viz?: boolean; legend?: boolean; tooltip?: boolean };
};
type FieldProperty = {
  [K in keyof OverrideFields]-?: { id: K; value: Required<OverrideFields>[K] };
}[keyof OverrideFields];

type RelationChart = 'graph' | 'sankey' | 'chord';
type PropertyFor<K> = Exclude<
  FieldProperty,
  { id: (K extends RelationChart ? 'noValue' : never) | (K extends VisibilityChart ? never : 'custom.hideFrom') }
>;
interface Presentation<K = string> {
  title?: string;
  targets?: Array<{ refId: string }>;
  fieldConfig?: {
    defaults?: K extends RelationChart ? Omit<FieldDefaults, 'noValue'> : FieldDefaults;
    overrides?: Array<{
      matcher: { id: 'byName'; options: string };
      properties: Array<PropertyFor<K>>;
    }>;
  };
}

export type ExplicitSpec = {
  [K in keyof ChartSettings]: Presentation<K> & { vizType: K; task?: never } & ChartSettings[K];
}[keyof ChartSettings];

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
