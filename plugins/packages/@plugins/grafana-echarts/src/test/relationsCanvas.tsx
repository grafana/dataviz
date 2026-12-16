import { type DataFrame, type FieldConfigSource } from '@grafana/data';
import { render } from '@testing-library/react';
import { type EChartsType } from 'echarts';

import { type CanvasRenderingContext2DEvent } from 'jest-canvas-mock';
import { deriveNodes } from 'lib/echarts/relations/converters/deriveNodes';
import { legacyToWide } from 'lib/echarts/relations/converters/legacyToWide';
import { SERIES_ZLEVEL } from 'test/canvas';
import { getComponent, getSeriesCanvasEvents } from 'test/panel';
import { dispatch } from 'test/tooltipPointer';
import { type PanelOptions } from 'types';

import { type EChartsRelationsFieldConfig } from 'editor/relations/types';
/** Render harness shared by the relations canvas and integration suites. */

export type RelationsVariant = 'graph' | 'sankey' | 'chord';

/** The pipeline prefix a fixture is put through before it reaches the panel. */
export type PipelinePrefix = (frames: DataFrame[]) => DataFrame[];

/** Fixtures are written in Grafana's row form. */
export const asPipelineWould: PipelinePrefix = (frames) => deriveNodes(legacyToWide(frames));

export const canvasOptions = (extra: Partial<PanelOptions> = {}): Partial<PanelOptions> => ({
  zLevel: { series: SERIES_ZLEVEL },
  animation: { enabled: false },
  editorMode: 'advanced',
  relationsLayout: 'circular',
  ...extra,
});

interface RenderRelationsInput<FieldConfig> {
  frames: DataFrame[];
  /** Defaults to `graph`. Sankey and chord self-layout, so both drop `relationsLayout`. */
  variant?: RelationsVariant;
  options?: Partial<PanelOptions>;
  fieldConfig?: FieldConfigSource<FieldConfig>;
  /** The pipeline prefix to run the fixture through. */
  prefix?: PipelinePrefix;
  /** Apply a chart action before the canvas is captured. */
  beforeCapture?: (chart: EChartsType) => void | Promise<void>;
}

/** Render one relations variant and return its canvas events. */
export const renderRelations = async ({
  frames,
  variant = 'graph',
  options = {},
  fieldConfig,
  prefix = asPipelineWould,
  beforeCapture,
}: RenderRelationsInput<EChartsRelationsFieldConfig>) => {
  const merged = canvasOptions(options);
  const { container } = render(
    getComponent(
      prefix(frames),
      variant,
      variant === 'graph' ? merged : { ...merged, relationsLayout: undefined },
      undefined,
      undefined,
      'relations',
      fieldConfig
    )
  );
  // Some integration tests also inspect React controls.
  return { ...(await getSeriesCanvasEvents(container, beforeCapture)), container };
};

/** The text of every label actually painted, so a label test can assert what was drawn rather than only pin it. */
export const labelTexts = (events: CanvasRenderingContext2DEvent[]): string[] =>
  events.filter((event) => event.type === 'fillText').map((event) => String(event.props.text));

/** Return sorted unique labels. */
export const uniqueLabelTexts = (events: CanvasRenderingContext2DEvent[]): string[] =>
  [...new Set(labelTexts(events))].sort();

/** Every label drawn since `from`, in canvas coordinates. */
export const labelPositions = (events: CanvasRenderingContext2DEvent[], from = 0) =>
  events.slice(from).flatMap((event) => {
    if (event.type !== 'fillText') {
      return [];
    }
    const { text, x, y } = event.props as unknown as { text: string; x: number; y: number };
    // Apply the recorded zrender transform to each label offset.
    const [a, b, c, d, e, f] = (event as unknown as { transform: number[] }).transform;
    return [{ text: String(text), x: a * x + c * y + e, y: b * x + d * y + f }];
  });

/**
 * The pixel position of one graph node.
 * https://echarts.apache.org/en/api.html#echartsInstance.convertToPixel
 */
export const graphNodePixel = (chart: EChartsType, dataIndex: number): number[] => {
  // The series data layout is not in the public typings.
  const data = (
    chart as unknown as {
      getModel(): { getSeriesByIndex(index: number): { getData(): { getItemLayout(index: number): number[] } } };
    }
  )
    .getModel()
    .getSeriesByIndex(0)
    .getData();
  return chart.convertToPixel({ seriesIndex: 0 }, data.getItemLayout(dataIndex));
};

/**
 * Move a real pointer over one graph node, so ECharts runs its own hover emphasis.
 * https://echarts.apache.org/en/api.html#echartsInstance.convertToPixel
 */
export const hoverGraphNode = async (chart: EChartsType, dataIndex: number): Promise<void> => {
  const [x, y] = graphNodePixel(chart, dataIndex);
  await dispatch(chart, 'mousemove', x, y);
  // The hover fades in (`getRelationsHoverAnimation`). Apply the hover state, then jump to its end.
  chart.resize({ width: chart.getWidth(), height: chart.getHeight() });
  chart
    .getZr()
    .storage.getDisplayList(true, true)
    .forEach((el) => el.stopAnimation(undefined, true));
};
