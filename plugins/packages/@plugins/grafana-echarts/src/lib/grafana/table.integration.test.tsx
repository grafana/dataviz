import { applyFieldOverrides, createTheme, FieldType, toDataFrame } from '@grafana/data';
import { TableNG } from '@grafana/table';
import { render, screen } from '@testing-library/react';
import React from 'react';

// The grid reads the size of its viewport from the client box. `jest-setup.js` gives the inline pixel size, and the
// grid has none, so the grid draws no rows.
beforeAll(() => {
  Object.defineProperties(HTMLElement.prototype, {
    clientWidth: { configurable: true, value: 800 },
    clientHeight: { configurable: true, value: 600 },
  });
});

// This package imports the table only from `@grafana/table`, not from `@grafana/ui/unstable`.
// https://github.com/grafana/dataviz/issues/805
describe('@grafana/table', () => {
  it('draws a table in this package', () => {
    const [data] = applyFieldOverrides({
      data: [
        toDataFrame({
          fields: [
            { name: 'Service', type: FieldType.string, values: ['checkout'] },
            { name: 'Errors', type: FieldType.number, values: [12.5], config: { unit: 'percent' } },
          ],
        }),
      ],
      fieldConfig: { defaults: {}, overrides: [] },
      replaceVariables: (value) => value,
      timeZone: 'utc',
      theme: createTheme(),
    });

    render(<TableNG data={data} width={800} height={600} />);

    expect(screen.getAllByRole('columnheader').map((header) => header.textContent)).toEqual(['Service', 'Errors']);
    expect(screen.getAllByRole('gridcell').map((cell) => cell.textContent)).toEqual(['checkout', '12.5%']);
  });
});
