import { createTheme, type DataFrame, type FieldConfigSource, FieldType, toDataFrame } from '@grafana/data';
import { radarToEChartsOption } from 'lib/echarts/converters/radar';

const theme = createTheme();

const tableFrame = (): DataFrame =>
  toDataFrame({
    fields: [
      { name: 'team', type: FieldType.string, values: ['Sales', 'Admin'] },
      { name: 'Budget', type: FieldType.number, values: [43, 10] },
      { name: 'Actual', type: FieldType.number, values: [50, 14] },
      { name: 'Forecast', type: FieldType.number, values: [30, 28] },
    ],
  });

const hide = (name: string): FieldConfigSource => ({
  defaults: {},
  overrides: [
    {
      matcher: { id: 'byName', options: name },
      properties: [{ id: 'custom.hideFrom', value: { viz: true, legend: false, tooltip: false } }],
    },
  ],
});

describe('radarToEChartsOption', () => {
  describe('number fields = indicators, rows = polygons', () => {
    it('maps each number field to an indicator and each row to a polygon', () => {
      const result = radarToEChartsOption([tableFrame()], theme);

      expect(result).not.toBeNull();
      expect(result!.indicator.map((i) => i.name)).toEqual(['Budget', 'Actual', 'Forecast']);

      expect(result!.data).toMatchObject([
        { name: 'Sales', value: [43, 50, 30] },
        { name: 'Admin', value: [10, 14, 28] },
      ]);
    });

    it('colors each polygon from its own palette color', () => {
      const result = radarToEChartsOption([tableFrame()], theme);
      const [first, second] = result!.data.map((polygon) => polygon.itemStyle.color);

      expect(first).toEqual(expect.any(String));
      expect(second).not.toBe(first);
    });

    it('takes a byName fixed-color override on the row name', () => {
      const fieldConfig: FieldConfigSource = {
        defaults: {},
        overrides: [
          {
            matcher: { id: 'byName', options: 'Admin' },
            properties: [{ id: 'color', value: { mode: 'fixed', fixedColor: 'red' } }],
          },
        ],
      };

      const result = radarToEChartsOption([tableFrame()], theme, fieldConfig);

      expect(result!.data[1].itemStyle.color).toBe(theme.visualization.getColorByName('red'));
    });

    it('computes per-indicator max as the largest polygon value on each axis', () => {
      const result = radarToEChartsOption([tableFrame()], theme);

      // Budget: max(43, 10) = 43; Actual: max(50, 14) = 50; Forecast: max(30, 28) = 30
      expect(result!.indicator).toEqual([
        { name: 'Budget', max: 43 },
        { name: 'Actual', max: 50 },
        { name: 'Forecast', max: 30 },
      ]);
    });

    it('leaves out a hidden row, from the polygons and from the indicator max', () => {
      const result = radarToEChartsOption([tableFrame()], theme, hide('Sales'));

      expect(result!.data.map((polygon) => polygon.name)).toEqual(['Admin']);
      expect(result!.items.map((item) => item.rowIndex)).toEqual([1]);
      expect(result!.indicator.map((i) => i.max)).toEqual([10, 14, 28]);
    });
  });

  describe('fallbacks', () => {
    it('uses row indices as polygon names when no string field exists', () => {
      const frame = toDataFrame({
        fields: [
          { name: 'Budget', type: FieldType.number, values: [1, 2] },
          { name: 'Actual', type: FieldType.number, values: [3, 4] },
          { name: 'Forecast', type: FieldType.number, values: [5, 6] },
        ],
      });

      const result = radarToEChartsOption([frame], theme);

      expect(result!.data).toMatchObject([
        { name: '0', value: [1, 3, 5] },
        { name: '1', value: [2, 4, 6] },
      ]);
    });

    it('uses the first frame that has a numeric field', () => {
      const noNumeric = toDataFrame({
        fields: [{ name: 'team', type: FieldType.string, values: ['a', 'b'] }],
      });

      const result = radarToEChartsOption([noNumeric, tableFrame()], theme);

      expect(result!.indicator.map((i) => i.name)).toEqual(['Budget', 'Actual', 'Forecast']);
    });

    it('sets the bounds of one indicator from the Min and Max of its field only', () => {
      const frame = tableFrame();
      frame.fields[2].config = { min: 5, max: 100 };
      // A cleared Max is saved as `null`: the data max applies.
      frame.fields[3].config = { min: 0, max: null };

      expect(radarToEChartsOption([frame], theme)!.indicator).toStrictEqual([
        { name: 'Budget', max: 43 },
        { name: 'Actual', min: 5, max: 100 },
        { name: 'Forecast', min: 0, max: 30 },
      ]);
    });

    it('draws a value outside Min or Max at the nearest bound of its axis', () => {
      const frame = tableFrame();
      // Budget [43, 10], Actual [50, 14]
      frame.fields[1].config = { min: 20 };
      frame.fields[2].config = { max: 30 };

      const result = radarToEChartsOption([frame], theme)!;

      expect(result.data.map((polygon) => polygon.value)).toEqual([
        [43, 30, 30],
        [20, 14, 28],
      ]);
      // The source row keeps the field values, for the tooltip.
      expect(result.items[1].values).toEqual([10, 14, 28]);
    });

    it('keeps the indicator max above Min when Min is set and no visible value is above Min', () => {
      const frame = tableFrame();
      // Budget [43, 10]: each value is below Min.
      frame.fields[1].config = { min: 100 };
      // Actual [50, 14]: with Sales hidden, the largest visible value (14) is below Min.
      frame.fields[2].config = { min: 20 };

      expect(radarToEChartsOption([frame], theme)!.indicator.slice(0, 2)).toStrictEqual([
        { name: 'Budget', min: 100, max: 200 },
        { name: 'Actual', min: 20, max: 50 },
      ]);

      const hidden = radarToEChartsOption([frame], theme, hide('Sales'))!;
      expect(hidden.indicator[1]).toStrictEqual({ name: 'Actual', min: 20, max: 40 });
      // The one visible polygon draws at the center of both axes.
      expect(hidden.data.map((polygon) => polygon.value)).toEqual([[100, 20, 28]]);
    });

    it('leaves the indicator max unset on an axis with no value', () => {
      const frame = toDataFrame({
        fields: [
          { name: 'team', type: FieldType.string, values: ['a'] },
          { name: 'Budget', type: FieldType.number, values: [null] },
          { name: 'Actual', type: FieldType.number, values: [3] },
        ],
      });

      expect(radarToEChartsOption([frame], theme)!.indicator).toEqual([{ name: 'Budget' }, { name: 'Actual', max: 3 }]);
    });
  });

  describe('no usable data', () => {
    it('returns null for an empty frame list', () => {
      expect(radarToEChartsOption([], theme)).toBeNull();
    });

    it('returns null when no frame has a numeric field', () => {
      const frame = toDataFrame({
        fields: [{ name: 'team', type: FieldType.string, values: ['a', 'b'] }],
      });

      expect(radarToEChartsOption([frame], theme)).toBeNull();
    });
  });
});
