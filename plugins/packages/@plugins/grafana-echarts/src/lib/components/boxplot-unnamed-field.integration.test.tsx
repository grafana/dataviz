import { type DataFrame, FieldType } from '@grafana/data';
import { screen } from '@testing-library/react';
import React from 'react';
import { getComponent, renderWithGrafana } from 'test/panel';

// Records the props of the Grafana error view.
const mockPanelDataErrorView = jest.fn((props: { message?: string }) => (
  <div data-testid="panel-data-error-view">{props.message}</div>
));

jest.mock('@grafana/runtime', () => ({
  ...jest.requireActual('@grafana/runtime'),
  PanelDataErrorView: (props: { message?: string }) => mockPanelDataErrorView(props),
}));

// A malformed frame: its fields have no `name` (#867). The data plane spec expects a name on each field:
// https://grafana.com/developers/dataplane/
const unnamedFrame = {
  length: 2,
  fields: [
    { type: FieldType.string, values: ['a', 'b'], config: {} },
    { type: FieldType.number, values: [1, 2], config: {} },
  ],
} as unknown as DataFrame;

describe('Boxplot: frame with unnamed fields', () => {
  // The number field is raw data for a boxplot, so the check of the field names gives the issue. The panel shows
  // the data error view (#189), not a render error (#867).
  it('shows the data error view and does not throw', () => {
    const { container } = renderWithGrafana(getComponent([unnamedFrame], 'boxplot', { animation: { enabled: false } }));
    expect(screen.getByTestId('panel-data-error-view')).toHaveTextContent('Two fields have the name undefined.');
    // The data error view sets data-viz-state="error" (#864). A throw would show the render error view in its place.
    expect(container.querySelectorAll('[data-viz-state="error"]')).toHaveLength(1);
    expect(container.querySelector('canvas')).toBeNull();
  });
});
