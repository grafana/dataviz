// The Table view of the Renderer. Spike: https://github.com/grafana/dataviz/issues/670
import { act, fireEvent, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { stubIntersectionObserver } from 'test/intersectionObserver';
import { fixtureSpec } from 'test/rendererFixtures';
import { render } from './index';

// jsdom has no `IntersectionObserver`, which the list of the frame picker (`Combobox`) uses.
stubIntersectionObserver();

interface FrameJson {
  schema: { fields: Array<{ name: string; config?: { displayNameFromDS: string } }> };
}

/** The time series set with other frames. */
const specWith = (change: (frames: FrameJson[]) => FrameJson[]) => {
  const spec = fixtureSpec('smoke-timeseries');
  const { A } = (spec.data as { results: Record<string, { frames: FrameJson[] }> }).results;
  A.frames = change(A.frames);
  return spec;
};

describe('the Table view', () => {
  let el: HTMLElement;
  // As in `handle.integration.test.tsx`: `render` draws outside `act`, and React logs that.
  beforeEach(() => {
    jest.spyOn(console, 'error').mockImplementation(() => {});
    el = document.createElement('div');
    el.style.width = '600px';
    el.style.height = '300px';
    document.body.appendChild(el);
  });
  afterEach(() => {
    jest.restoreAllMocks();
    el.remove();
  });

  const ready = () => waitFor(() => expect(el.getAttribute('data-viz-state')).toBe('ready'));
  const headers = () => screen.getAllByRole('columnheader').map((header) => header.textContent);
  const pickSecondFrame = async () => {
    await userEvent.click(screen.getByRole('combobox', { name: 'Frame' }));
    await userEvent.keyboard('{ArrowDown}{Enter}');
  };

  it('shows the frames of a chart as a table, and then the chart again, with no request to the App', async () => {
    const onRefresh = jest.fn();
    const handle = render(el, fixtureSpec('smoke-timeseries'), { onRefresh });
    await ready();
    expect(el.querySelector('canvas')).not.toBeNull();

    fireEvent.click(screen.getByRole('button', { name: 'Table view' }));
    // The module of the table loads, so `toImage` must reject.
    expect(el.getAttribute('data-viz-state')).toBe('rendering');
    await expect(handle.toImage()).rejects.toThrow();
    expect(await screen.findByRole('grid')).toBeInTheDocument();
    expect(screen.getAllByRole('columnheader').length).toBeGreaterThan(1);
    expect(el.querySelector('canvas')).toBeNull();
    await ready();

    // The set has one frame for each series: the frame picker shows the second one.
    expect(headers()).toEqual(['Time', 'api-0']);
    await pickSecondFrame();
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
  });

  it('keeps the selected frame when update moves it, and shows the first frame while it is gone', async () => {
    const handle = render(el, fixtureSpec('smoke-timeseries'), { onRefresh: jest.fn() });
    await ready();
    await userEvent.click(screen.getByRole('button', { name: 'Table view' }));
    await screen.findByRole('grid');
    await pickSecondFrame();
    await waitFor(() => expect(headers()).toEqual(['Time', 'api-1']));

    act(() => handle.update(specWith(([a, b]) => [b, a])));
    await waitFor(() => expect(screen.getByRole('combobox', { name: 'Frame' })).toHaveValue('api-1'));
    expect(headers()).toEqual(['Time', 'api-1']);

    act(() => handle.update(specWith(([a]) => [a])));
    await waitFor(() => expect(headers()).toEqual(['Time', 'api-0']));

    act(() => handle.update(specWith(([a, b]) => [a, b])));
    await waitFor(() => expect(headers()).toEqual(['Time', 'api-1']));
    act(() => handle.destroy());
  });

  it('finds a selected frame by its position among the frames with the same name', async () => {
    // Two frames with the name `same`. The name of the time field tells which one shows.
    const same = (frame: FrameJson, time: string): FrameJson => {
      const [timeField, value] = structuredClone(frame.schema.fields);
      return {
        ...frame,
        schema: {
          ...frame.schema,
          fields: [
            { ...timeField, name: time },
            { ...value, config: { displayNameFromDS: 'same' } },
          ],
        },
      };
    };
    const handle = render(
      el,
      specWith(([a, b]) => [same(a, 'first'), same(b, 'second')]),
      { onRefresh: jest.fn() }
    );
    await ready();
    await userEvent.click(screen.getByRole('button', { name: 'Table view' }));
    await screen.findByRole('grid');
    await pickSecondFrame();
    await waitFor(() => expect(headers()).toEqual(['second', 'same']));

    act(() => handle.update(specWith(([a, b]) => [a, same(a, 'first'), same(b, 'second')])));
    await waitFor(() => expect(headers()).toEqual(['second', 'same']));
    act(() => handle.destroy());
  });
});
