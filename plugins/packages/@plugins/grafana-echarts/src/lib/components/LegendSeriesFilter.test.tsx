import { extractFacetedLabels, FieldType, toDataFrame } from '@grafana/data';
import { PanelContextProvider, type PanelContext, SeriesVisibilityChangeMode } from '@grafana/ui';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import React from 'react';
import { LegendSeriesFilter } from './LegendSeriesFilter';

const frames = [
  toDataFrame({
    fields: [
      { name: 'time', type: FieldType.time, values: [1, 2] },
      { name: 'cpu', type: FieldType.number, values: [1, 2], labels: { host: 'a' } },
      { name: 'mem', type: FieldType.number, values: [3, 4], labels: { host: 'b' } },
    ],
  }),
];

function setup(restricted = false) {
  const onToggleSeriesVisibility = jest.fn();
  render(
    // The filter reads only the visibility handler of the context.
    <PanelContextProvider value={{ onToggleSeriesVisibility } as unknown as PanelContext}>
      <LegendSeriesFilter
        legendClass="legend"
        frames={frames}
        labels={extractFacetedLabels(frames)}
        restricted={restricted}
      />
    </PanelContextProvider>
  );
  return onToggleSeriesVisibility;
}

describe('LegendSeriesFilter', () => {
  it('keeps the series that match the selected label value', async () => {
    const onToggle = setup();

    await userEvent.click(screen.getByRole('button', { name: 'Series visibility' }));
    await userEvent.click(screen.getByRole('checkbox', { name: 'b' }));

    expect(onToggle).toHaveBeenLastCalledWith(['mem b'], SeriesVisibilityChangeMode.SetExactly);
  });

  it('has no Clear all when no saved override hides series', async () => {
    setup();

    await userEvent.click(screen.getByRole('button', { name: 'Series visibility' }));

    expect(screen.queryByRole('button', { name: 'Clear all' })).not.toBeInTheDocument();
  });

  it('shows each series on Clear all when a saved override hides series and there is no selection', async () => {
    const onToggle = setup(true);

    await userEvent.click(screen.getByRole('button', { name: 'Series visibility' }));
    await userEvent.click(screen.getByRole('button', { name: 'Clear all' }));

    expect(onToggle).toHaveBeenLastCalledWith(null, SeriesVisibilityChangeMode.SetExactly);
  });

  it('filters by series name', async () => {
    const onToggle = setup();

    await userEvent.click(screen.getByRole('button', { name: 'Series visibility' }));
    await userEvent.click(screen.getByRole('checkbox', { name: 'cpu' }));

    expect(onToggle).toHaveBeenLastCalledWith(['cpu a'], SeriesVisibilityChangeMode.SetExactly);
  });
});
