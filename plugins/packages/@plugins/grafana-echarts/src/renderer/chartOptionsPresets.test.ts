// The guards of the presets of `chartOptions.ts`, with presets that the stat panel does not have.
import { chartOptions } from './chartOptions';

jest.mock('modules/stat/presets', () => ({
  STAT_PRESETS: [
    { name: 'Good', description: 'A preset with no problem', options: { colorMode: 'value' } },
    { name: 'Good', description: 'The same name', options: {} },
    { name: 'No description', options: {} },
    { name: 'Unknown', description: 'Values that are not options', options: { notAnOption: 1 } },
    { name: 'Field', description: 'A field value', fieldConfig: { defaults: { notAField: 1 }, overrides: [] } },
    {
      name: 'Override',
      description: 'A field override',
      fieldConfig: { defaults: {}, overrides: [{ matcher: { id: 'byName', options: 'a' }, properties: [] }] },
    },
  ],
}));

// contract-rule: delivery.39. The file cannot give these presets, so the build fails.
it('fails for a preset that chart-options.json cannot give', () => {
  const at = 'PRESETS.grafana-echartsstat-panel';
  let message = '';
  try {
    chartOptions();
  } catch (error) {
    message = String(error);
  }
  expect(message.split('\n  ').slice(1)).toEqual([
    `${at} Good: a preset needs a description and a name that no other preset of the chart has`,
    `${at} No description: a preset needs a description and a name that no other preset of the chart has`,
    `${at} Unknown: notAnOption is not a registered panel option`,
    `${at} Field: notAField is not a registered field option`,
    `${at} Override: a preset of chart-options.json cannot have a field override`,
  ]);
});
