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

/** The task records intent. The optional explicit mark pins the chart choice. */
export type VisualizationSpec = ({ task: 'trend'; vizType?: 'line' } | { task?: 'trend'; vizType: 'line' }) & {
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
};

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
