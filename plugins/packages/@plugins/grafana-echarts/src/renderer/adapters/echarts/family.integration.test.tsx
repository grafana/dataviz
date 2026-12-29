import { act, waitFor } from '@testing-library/react';
import { registeredSeries } from 'test/registeredSeries';
import { fixtureSpec } from 'test/rendererFixtures';
import { render } from '../../index';

// Match the metadata-only plugin entries in the renderer webpack build.
jest.mock('lib/components/LazyPanel', () => jest.requireActual('../../LazyPanel'));

it('loads the selected family on first draw and on an update to a different panel', async () => {
  const el = document.createElement('div');
  el.style.width = '600px';
  el.style.height = '300px';
  document.body.appendChild(el);
  const handle = render(el, fixtureSpec('smoke-gauge'));
  try {
    await waitFor(() => expect(el.dataset.vizState).toBe('ready'));
    expect(registeredSeries('gauge')).toBeDefined();
    expect(registeredSeries('line')).toBeUndefined();
    act(() => handle.update(fixtureSpec('smoke-timeseries')));
    await waitFor(() => expect(registeredSeries('line')).toBeDefined());
    await waitFor(() => expect(el.dataset.vizState).toBe('ready'));
    expect(registeredSeries('graph')).toBeUndefined();
  } finally {
    act(() => handle.destroy());
    el.remove();
  }
});
