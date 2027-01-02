import { FieldType, type PanelOptionsEditorBuilder } from '@grafana/data';
import { candlestickDefaultNames } from 'editor/cartesian';
import { seriesTypePath } from 'editor/constants';
import { type PanelOptions } from 'types';

/** The field pickers, with the names and the descriptions of core `getCandlestickFieldsInfo`. */
const pickers = [
  { key: 'open', name: 'Open', description: 'Value at the start of the period' },
  { key: 'high', name: 'High', description: 'Maximum value within the period' },
  { key: 'low', name: 'Low', description: 'Minimum value within the period' },
  { key: 'close', name: 'Close', description: 'Value at the end of the period' },
  { key: 'volume', name: 'Volume', description: 'Sample count within the period. The panel does not draw it yet.' },
] as const;

/**
 * Register the style and field pickers with the paths of core Candlestick.
 * https://github.com/grafana/grafana/blob/main/public/app/plugins/panel/candlestick/module.tsx
 */
export function addCartesianCandlestickOptions(builder: PanelOptionsEditorBuilder<PanelOptions>) {
  const showIf = (options: PanelOptions) => options[seriesTypePath] === 'candlestick';
  builder.addRadio({
    path: 'candleStyle',
    name: 'Candle style',
    category: ['Candlestick'],
    defaultValue: 'candles',
    settings: {
      options: [
        { label: 'Candles', value: 'candles' },
        { label: 'OHLC bars', value: 'ohlcbars' },
      ],
    },
    showIf,
  });

  for (const { key, name, description } of pickers) {
    builder.addFieldNamePicker({
      path: `fields.${key}`,
      name,
      description,
      category: ['Candlestick'],
      settings: {
        filter: (field) => field.type === FieldType.number,
        placeholderText: `Auto (${candlestickDefaultNames[key].join(', ')})`,
      },
      showIf,
    });
  }
}
