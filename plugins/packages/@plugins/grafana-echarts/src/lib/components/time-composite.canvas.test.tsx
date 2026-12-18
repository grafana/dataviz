import { FieldType, toDataFrame } from '@grafana/data';
import { StackingMode } from '@grafana/schema';
import { render } from '@testing-library/react';
import { type CartesianSingleValueSeriesType } from 'editor/types';
import { AXIS_ZLEVEL, normalizeCanvasEvents, SERIES_ZLEVEL } from 'test/canvas';
import { getAxisCanvasEvents, getCanvasEvents, getComponent, height, width } from 'test/panel';
import { type PanelOptions } from 'types';

// Canvas baselines of series of different types on a time x axis (#1027). The field override
// `custom.seriesType` gives one field a series type that is different from the series type of the panel.

// 30 minutes between rows, so the rows are in the 3 h test time range.
const times = [1, 2, 3, 4, 5].map((i) => 1783137094497 + i * 30 * 60_000);

type FieldSpec = { name: string; values: number[]; seriesType?: CartesianSingleValueSeriesType; unit?: string };

const component = (panelType: CartesianSingleValueSeriesType, fields: FieldSpec[], options?: Partial<PanelOptions>) =>
  getComponent(
    [
      toDataFrame({
        fields: [
          { name: 'time', type: FieldType.time, values: times },
          ...fields.map(({ name, values, seriesType, unit }) => ({
            name,
            type: FieldType.number,
            values,
            config: { unit, custom: seriesType ? { seriesType } : {} },
          })),
        ],
      }),
    ],
    panelType,
    { editorMode: 'advanced', zLevel: { series: SERIES_ZLEVEL }, animation: { enabled: false }, ...options }
  );

const a = { name: 'a', values: [20, 14, 25, 11, 18] };
const b = { name: 'b', values: [23, 10, 30, 11, 15] };

describe('cartesian series of different types on a time x axis', () => {
  // The type is on the table: the suite shape rule does not read `it.each<T>(`.
  it.each([
    {
      name: 'draws a line field over the bars of a bar panel',
      panelType: 'bar',
      fields: [a, b, { name: 'target', values: [30, 22, 35, 20, 26], seriesType: 'line' }],
    },
    {
      name: 'draws a bar field in a line panel',
      panelType: 'line',
      fields: [a, { ...b, seriesType: 'bar' }],
    },
    {
      name: 'draws a scatter field in a line panel',
      panelType: 'line',
      fields: [a, { ...b, seriesType: 'scatter' }],
    },
    {
      // The total of the stack is higher than each value of `target`, so the line is below the top of the stack.
      name: 'draws a line field from its own values over stacked bars',
      panelType: 'bar',
      fields: [a, b, { name: 'target', values: [30, 22, 35, 20, 26], seriesType: 'line' }],
      stacking: StackingMode.Normal,
    },
  ] as Array<{
    name: string;
    panelType: CartesianSingleValueSeriesType;
    fields: FieldSpec[];
    stacking?: StackingMode;
  }>)('$name', async ({ panelType, fields, stacking }) => {
    const { container } = render(component(panelType, fields, { stacking }));
    const { defaultEvents, seriesEvents } = await getCanvasEvents(container);
    expect(normalizeCanvasEvents(seriesEvents)).toMatchCanvasSnapshot(defaultEvents, { width, height });
  });

  // The y axes are on their own layer, and that layer is the baseline.
  it('draws one y axis for each unit of a bar field and a line field', async () => {
    const { container } = render(
      component(
        'bar',
        [
          { ...a, unit: 'bytes' },
          { ...b, unit: 'percent', seriesType: 'line' },
        ],
        { zLevel: { series: SERIES_ZLEVEL, axis: AXIS_ZLEVEL } }
      )
    );
    const { defaultEvents, seriesEvents, axisEvents } = await getAxisCanvasEvents(container);
    expect(normalizeCanvasEvents(axisEvents)).toMatchCanvasSnapshot([...defaultEvents, ...seriesEvents], {
      width,
      height,
    });
  });
});
