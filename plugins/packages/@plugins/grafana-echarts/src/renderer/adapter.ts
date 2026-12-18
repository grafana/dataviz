// What one visualization gives the Renderer. The Renderer finds the adapter of a viz spec by `panel.type`, and has no
// code of a visualization. `adapters/index.ts` is the list of the adapters of the bundle.
// https://github.com/grafana/dataviz/issues/267
import {
  type CustomTransformOperator,
  type DataFrame,
  type DataTransformerConfig,
  type FieldConfigSource,
  type GrafanaTheme2,
  type PanelPlugin,
  type PanelProps,
} from '@grafana/data';
import { type Notice } from '@grafana/viz-contract/renderer-api';
import { type ReactElement } from 'react';
import { type VizSpec } from './vizSpec';

/** The transformations that a panel registers on Grafana with `setSystemTransformations`. */
type SystemTransformations = (ctx: {
  series: DataFrame[];
}) => Array<DataTransformerConfig | CustomTransformOperator> | undefined;

/** The props of `Adapter.render`: the props of a Grafana panel, and the ready signal. */
export interface AdapterProps extends PanelProps {
  /** The adapter calls it when a draw is complete, also after each later draw (`state.1`). It is stable. */
  onReady: () => void;
  /** `PrepareInput.session` of this `render` call. */
  session: object;
}

/** The input of `Adapter.report`. */
export interface ReportInput {
  /** `PrepareInput.session` of the `render` call that drew the chart. */
  session: object;
  /** `panel.type`, `panel.options` and `panel.fieldConfig` of the viz spec, as the spec gives them. */
  panelType: string;
  specOptions: Record<string, unknown>;
  specFieldConfig: Record<string, unknown>;
  /** The options and the field config defaults after the defaults of the panel. */
  options: Record<string, unknown>;
  fieldDefaults: Record<string, unknown>;
  theme: GrafanaTheme2;
}

export interface PrepareInput {
  spec: VizSpec;
  /** The options and the field config of the viz spec, with the defaults of `Adapter.plugin`. */
  options: Record<string, unknown>;
  fieldConfig: FieldConfigSource;
  /** The frames of the viz spec, before the field overrides. */
  series: DataFrame[];
  /**
   * One object for each `render` call, until `destroy`. An adapter keeps its interaction state in a `WeakMap` with
   * this key, so `update` draws each new viz spec with that state.
   */
  session: object;
  /** Prepares and draws the last viz spec again. The state and the notices do not change. */
  redraw: () => void;
}

/** What `Adapter.prepare` replaces. A property that is not set does not change. */
export interface PrepareOutput extends Partial<Pick<PanelProps, 'fieldConfig' | 'onFieldConfigChange'>> {
  options?: object;
  series?: DataFrame[];
  /** The notices of the adapter. They show after the notices of the Renderer, and before the notices of the viz spec. */
  notices?: Notice[];
}

export interface Adapter {
  /**
   * The option defaults and the field config registry of the panel. It needs no `plugin.json`.
   * https://grafana.com/developers/plugin-tools/how-to-guides/panel-plugins/add-panel-options
   */
  plugin: PanelPlugin;
  /**
   * Called with the frames before the field overrides, as Grafana does. The Renderer calls it itself: the
   * `@grafana/data` of the App can lack `setSystemTransformations` (see `lib/grafana/panelDataTransformations.ts`).
   */
  systemTransformations?: SystemTransformations;
  /** Runs after the defaults of `plugin`, and before the field overrides. */
  prepare?: (input: PrepareInput) => PrepareOutput;
  /** Draws the panel. Each call must give an element of the same component, so that React keeps its state. */
  render: (props: AdapterProps) => ReactElement;
  /**
   * The data URL of `canvas` at `scale`, for `toImage` of the handle. With `undefined`, the image has the pixels of
   * the canvas on screen. With `null`, the image has no `canvas`: the data URL of another canvas shows it.
   */
  canvasImage?: (canvas: HTMLCanvasElement, scale: number) => string | null | undefined;
  /**
   * The chart report of the chart on screen, for `toReport` of the handle (`renderer.102`). With no function, the
   * promise of `toReport` rejects.
   */
  report?: (input: ReportInput) => string;
}
