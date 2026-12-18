import { applyFieldOverrides, createTheme, FieldType, toDataFrame } from '@grafana/data';
import { render, screen } from '@testing-library/react';
import { TableNG, type TableNGProps } from './index';

// The grid reads the size of its viewport from the client box. jsdom gives 0, and then the grid draws no rows.
beforeAll(() => {
	Object.defineProperties(HTMLElement.prototype, {
		clientWidth: { configurable: true, value: 800 },
		clientHeight: { configurable: true, value: 600 },
	});
});

describe('TableNG', () => {
	it('draws a frame with mixed field types', () => {
		const [data] = applyFieldOverrides({
			data: [
				toDataFrame({
					fields: [
						{ name: 'Time', type: FieldType.time, values: [Date.UTC(2026, 0, 2, 3, 4, 5)] },
						{ name: 'Service', type: FieldType.string, values: ['checkout'] },
						{ name: 'Errors', type: FieldType.number, values: [12.5], config: { unit: 'percent' } },
						{ name: 'Healthy', type: FieldType.boolean, values: [false] },
					],
				}),
			],
			fieldConfig: { defaults: {}, overrides: [] },
			replaceVariables: (value) => value,
			timeZone: 'utc',
			theme: createTheme(),
		});
		const props: TableNGProps = { data: data!, width: 800, height: 600 };

		render(<TableNG {...props} />);

		const headers = screen.getAllByRole('columnheader').map((header) => header.textContent);
		expect(headers).toEqual(['Time', 'Service', 'Errors', 'Healthy']);
		const cells = screen.getAllByRole('gridcell').map((cell) => cell.textContent);
		expect(cells).toEqual(['2026-01-02 03:04:05', 'checkout', '12.5%', 'false']);
	});
});
