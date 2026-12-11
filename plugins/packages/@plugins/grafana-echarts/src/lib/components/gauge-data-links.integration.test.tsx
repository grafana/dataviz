import { type DataFrame } from '@grafana/data';
import { render, screen } from '@testing-library/react';
import { getChart } from 'test/canvas';
import { gaugeFieldConfig, gaugeFrame, gaugeOptions, renderGauge } from 'test/gaugeCanvas';
import { getComponent, height, waitForFinished, width } from 'test/panel';
import { clickAt, renderTooltipPanel } from 'test/tooltipPointer';

// Data links of the gauge panel: a click on a gauge, through the real pointer pipeline of ZRender. The claims
// are about the DOM (the opened link, the menu), as in `stat-data-links.integration.test.tsx`.

const renderPanel = (frames: DataFrame[]) =>
  renderTooltipPanel({ frames, seriesType: 'gauge', family: 'gauge', options: gaugeOptions() });

/** A field config with `count` data links, with the titles "Link 1", "Link 2", and so on. */
const linkedConfig = (count: number) =>
  gaugeFieldConfig({
    links: Array.from({ length: count }, (_, index) => ({
      title: `Link ${index + 1}`,
      url: `http://example.com/${index + 1}`,
    })),
  });

const center: [number, number] = [width / 2, height / 2];

describe('gauge data links', () => {
  // The host and the path of each opened link, as in the stat suite.
  let hrefs: string[];
  const onDocumentClick = (event: MouseEvent) => {
    if (event.target instanceof HTMLAnchorElement) {
      hrefs.push(`${event.target.host}${event.target.pathname}`);
      // jsdom has no navigation.
      event.preventDefault();
    }
  };
  beforeEach(() => {
    hrefs = [];
    document.addEventListener('click', onDocumentClick);
  });
  afterEach(() => document.removeEventListener('click', onDocumentClick));

  it('opens the link of a value with one link on a click', async () => {
    const chart = await renderPanel([gaugeFrame({ cpu: [72] }, linkedConfig(1))]);
    await clickAt(chart, ...center);
    expect(hrefs).toEqual(['example.com/1']);
    expect(screen.queryByText('Data links')).toBeNull();
  });

  // The bar of a gauge takes pointer events also. The pointer target is above it (`z` of `getGaugeHitSeries`).
  it('opens the link of a value on a click on the bar of the gauge', async () => {
    const chart = await renderPanel([gaugeFrame({ cpu: [72] }, linkedConfig(1))]);
    await clickAt(chart, 80, 90);
    expect(hrefs).toEqual(['example.com/1']);
  });

  it('opens a menu with each link of a value with two links on a click', async () => {
    const chart = await renderPanel([gaugeFrame({ cpu: [72] }, linkedConfig(2))]);
    await clickAt(chart, ...center);
    expect(hrefs).toEqual([]);
    expect(screen.getByRole('menuitem', { name: 'Link 1' }).getAttribute('href')).toContain('example.com/1');
    expect(screen.getByRole('menuitem', { name: 'Link 2' }).getAttribute('href')).toContain('example.com/2');
  });

  it('does nothing on a click of a value with no link', async () => {
    const chart = await renderPanel([gaugeFrame({ cpu: [72] })]);
    await clickAt(chart, ...center);
    expect(hrefs).toEqual([]);
    expect(screen.queryByText('Data links')).toBeNull();
  });

  it('opens the links of the clicked value when the panel has more than one value', async () => {
    const frame = gaugeFrame({ cpu: [72], memory: [35] });
    // The second value has the link, and the first has none. The two gauges are side by side.
    frame.fields[1].config = linkedConfig(1);
    const chart = await renderPanel([frame]);
    await clickAt(chart, width / 4, height / 2);
    expect(hrefs).toEqual([]);
    await clickAt(chart, (width * 3) / 4, height / 2);
    expect(hrefs).toEqual(['example.com/1']);
  });

  it('moves the pointer targets to the new cells after a panel resize', async () => {
    const frame = gaugeFrame({ cpu: [72], memory: [35] });
    // The second value has the link. After the resize, its cell is the right half of the wider panel.
    frame.fields[1].config = linkedConfig(1);
    const start = getComponent([frame], 'gauge', gaugeOptions(), undefined, undefined, 'gauge');
    const { container, rerender } = render(start);
    const { chart } = getChart(container);
    await waitForFinished(chart);
    // The same data and options, so only the size changes.
    const props = { ...start.props.children.props, width: width * 2 };
    rerender(getComponent([frame], 'gauge', undefined, undefined, props, 'gauge'));
    await waitForFinished(chart);

    // The right half of the old panel is now in the cell of the first value.
    await clickAt(chart!, (width * 3) / 4, height / 2);
    expect(hrefs).toEqual([]);
    await clickAt(chart!, (width * 3) / 2, height / 2);
    expect(hrefs).toEqual(['example.com/1']);
  });

  it('draws a value with links as a value with no link', async () => {
    const plain = await renderGauge([gaugeFrame({ cpu: [72] })]);
    const linked = await renderGauge([gaugeFrame({ cpu: [72] }, linkedConfig(2))]);
    expect(linked.seriesEvents).toEqual(plain.seriesEvents);
  });
});
