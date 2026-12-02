import { type StandardEditorsRegistryItem } from '@grafana/data';
import { render, screen } from '@testing-library/react';
import { resolveTimeZone, TimeZoneEditor } from 'lib/grafana/editor/cartesian/TimeZoneEditor';
import React from 'react';

describe('resolveTimeZone', () => {
  it('uses the dashboard zone for no option and for the default zone', () => {
    expect(resolveTimeZone('cartesian', undefined, 'browser')).toBe('browser');
    expect(resolveTimeZone('cartesian', [], 'browser')).toBe('browser');
    expect(resolveTimeZone('cartesian', [''], 'browser')).toBe('browser');
  });

  it('uses the first zone of the option', () => {
    expect(resolveTimeZone('cartesian', ['utc', 'Europe/Stockholm'], 'browser')).toBe('utc');
  });

  it('uses the dashboard zone for a panel that does not register the option', () => {
    expect(resolveTimeZone('timeline', ['utc'], 'browser')).toBe('browser');
  });
});

describe('TimeZoneEditor', () => {
  const renderEditor = (value: string[] | undefined) =>
    render(
      <TimeZoneEditor
        value={value}
        onChange={jest.fn()}
        item={{} as StandardEditorsRegistryItem}
        context={{ data: [] }}
      />
    );

  it('names the zones of a core panel that the chart does not draw', () => {
    renderEditor(['', 'Asia/Tokyo']);
    expect(screen.getByText(/does not draw: Asia\/Tokyo/)).toBeInTheDocument();
  });

  it('shows no note for one zone', () => {
    renderEditor(['Asia/Tokyo']);
    expect(screen.queryByText(/does not draw/)).not.toBeInTheDocument();
  });
});
