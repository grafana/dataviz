import { type DataFrame } from '@grafana/data';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { legacyToWide } from 'lib/echarts/relations/converters/legacyToWide';
import React, { useState } from 'react';

import { getChart } from 'test/canvas';
import { getComponent } from 'test/panel';
import { edgesFrame, emptyFieldConfig } from 'test/relations';
import { asPipelineWould, canvasOptions, type RelationsVariant } from 'test/relationsCanvas';

const LegendPanel = ({ frames, variant }: { frames: DataFrame[]; variant: RelationsVariant }) => {
  const [fieldConfig, onFieldConfigChange] = useState(emptyFieldConfig);
  return getComponent(frames, variant, canvasOptions(), undefined, { onFieldConfigChange }, 'relations', fieldConfig);
};

describe.each(['graph', 'sankey', 'chord'] as const)('relations: legend clicks on a %s', (variant) => {
  it.each([
    ['nodes with a field', asPipelineWould([edgesFrame])],
    ['nodes without a field', legacyToWide([edgesFrame])],
  ])('hide each node and show it again, for %s', async (_, frames) => {
    const { container } = render(<LegendPanel frames={frames} variant={variant} />);
    const nodeCount = () => {
      const { series } = getChart(container).chart!.getOption() as { series: Array<{ data: unknown[] }> };
      return series.flatMap(({ data }) => data).length;
    };
    const clickEachItem = async () => {
      for (const name of ['gateway', 'api', 'web', 'db']) {
        await userEvent.click(screen.getByText(name));
      }
    };
    expect(nodeCount()).toBe(4);

    await clickEachItem();
    expect(nodeCount()).toBe(0);

    await clickEachItem();
    expect(nodeCount()).toBe(4);
  });
});
