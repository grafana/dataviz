import { fitSunburstLabels } from './sunburstLabels';

const fit = (roots: Parameters<typeof fitSunburstLabels>[0], radius = 150) =>
  fitSunburstLabels(roots, radius, { lineHeight: 15, formatter: ({ name, value }) => `${name}\n${value}` });

const getText = ({ label }: ReturnType<typeof fit>[number]) =>
  label?.show === false ? undefined : label?.formatter?.();

describe('fitSunburstLabels', () => {
  it('keeps each line of a label with sufficient space', () => {
    const [prod] = fit([
      { name: 'prod', value: 90 },
      { name: 'dev', value: 90 },
    ]);

    expect(getText(prod)).toBe('prod\n90');
  });

  it('keeps the first lines and the color of a label that is too high', () => {
    const [, dev] = fit([
      { name: 'prod', value: 93 },
      { name: 'dev', value: 7, label: { color: '#000' } },
    ]);

    expect(dev.label?.color).toBe('#000');
    expect(getText(dev)).toBe('dev');
  });

  it('hides the label of a node that is too small for one line', () => {
    const [, dev] = fit([
      { name: 'prod', value: 99 },
      { name: 'dev', value: 1 },
    ]);

    expect(dev.label?.show).toBe(false);
  });

  it('divides the radius by the number of levels', () => {
    const tree = [{ name: 'production', value: 1, children: [{ name: 'production', value: 1 }] }];

    expect(getText(fit([{ name: 'production', value: 1 }], 40)[0])).toBe('production\n1');
    expect(fit(tree, 40)[0].children?.[0].label?.show).toBe(false);
  });

  it('does not count a negative value, as ECharts does', () => {
    const [, dev] = fit([
      { name: 'refund', value: -1000 },
      { name: 'dev', value: 50 },
      { name: 'prod', value: 50 },
    ]);

    expect(getText(dev)).toBe('dev\n50');
  });

  it.each([undefined, NaN])('uses the sum of the children for a parent with the value %s, as ECharts does', (value) => {
    const children = [
      { name: 'api', value: 93 },
      { name: 'db', value: NaN },
    ];
    const [service, dev] = fit([
      { name: 'service', value, children },
      { name: 'dev', value: 7 },
    ]);

    expect(getText(service)).toBe('service\n93');
    expect(dev.label?.show).toBe(false);
  });
});
