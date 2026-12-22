// The Table view of the Renderer. Spike: https://github.com/grafana/dataviz/issues/670
import { act, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { stubIntersectionObserver } from 'test/intersectionObserver';
import { fixtureSpec } from 'test/rendererFixtures';
import { render } from './index';

// jsdom has no `IntersectionObserver`, which the list of the frame picker (`Combobox`) uses.
stubIntersectionObserver();

describe('the Table view', () => {
  // As in `handle.integration.test.tsx`: `render` draws outside `act`, and React logs that.
  beforeEach(() => jest.spyOn(console, 'error').mockImplementation(() => {}));
  afterEach(() => jest.restoreAllMocks());

  it('shows the frames of a chart as a table, and then the chart again, with no request to the App', async () => {
    const el = document.createElement('div');
    el.style.width = '600px';
    el.style.height = '300px';
    document.body.appendChild(el);
    const onRefresh = jest.fn();
    const handle = render(el, fixtureSpec('smoke-timeseries'), { onRefresh });
    const ready = () => waitFor(() => expect(el.getAttribute('data-viz-state')).toBe('ready'));
    await ready();
    expect(el.querySelector('canvas')).not.toBeNull();

    await userEvent.click(screen.getByRole('button', { name: 'Table view' }));
    expect(await screen.findByRole('grid')).toBeInTheDocument();
    expect(screen.getAllByRole('columnheader').length).toBeGreaterThan(1);
    expect(el.querySelector('canvas')).toBeNull();
    await ready();

    // The set has one frame for each series: the frame picker shows the second one.
    const headers = () => screen.getAllByRole('columnheader').map((header) => header.textContent);
    expect(headers()).toEqual(['Time', 'api-0']);
    await userEvent.click(screen.getByRole('combobox', { name: 'Frame' }));
    await userEvent.keyboard('{ArrowDown}{Enter}');
    await waitFor(() => expect(headers()).toEqual(['Time', 'api-1']));

    // `update` keeps the view.
    act(() => handle.update(fixtureSpec('smoke-barchart')));
    await ready();
    expect(screen.getByRole('grid')).toBeInTheDocument();

    await userEvent.click(screen.getByRole('button', { name: 'Table view' }));
    await waitFor(() => expect(el.querySelector('canvas')).not.toBeNull());
    expect(screen.queryByRole('grid')).toBeNull();
    await ready();
    expect(onRefresh).not.toHaveBeenCalled();

    act(() => handle.destroy());
    el.remove();
  });
});
