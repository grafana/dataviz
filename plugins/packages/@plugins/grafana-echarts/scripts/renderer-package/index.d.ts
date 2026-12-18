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

/** Save this resource independently of query results. The panel format is experimental. */
export interface Visualization {
  apiVersion: 'visualization.grafana.app/v0alpha0';
  kind: 'Visualization';
  metadata?: Record<string, unknown>;
  spec: { type: string; [field: string]: unknown };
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
