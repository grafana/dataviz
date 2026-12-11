// An adapter with no ECharts code, no canvas and no `plugin.json` draws through the lifecycle of the handle
// (grafana/dataviz#267).
import './setup';
import { PanelPlugin } from '@grafana/data';
import { act, waitFor } from '@testing-library/react';
import React, { useEffect } from 'react';
import { fixtureSpec } from 'test/rendererFixtures';
import { type Adapter, type AdapterProps } from './adapter';
import { createRenderer } from './handle';

/** One list item for each field, as a table has one column for each field. */
const FieldList = ({ data, onReady }: AdapterProps) => {
  // No dependency list: each commit is a complete draw.
  useEffect(onReady);
  return (
    <ul>{data.series.flatMap((frame) => frame.fields.map((field) => <li key={`${frame.refId}-${field.name}`} />))}</ul>
  );
};

const spec = fixtureSpec('smoke-stat');
const panel = spec.panel as { type: string };
// `parseSpec` accepts only the panel types of the contract, so the adapter takes the place of a panel type.
const adapters: Record<string, Adapter> = {
  [panel.type]: {
    plugin: new PanelPlugin(null),
    prepare: () => ({ notices: [{ code: 'adapter-notice', message: 'A notice of the adapter.' }] }),
    render: (props) => <FieldList {...props} />,
  },
};

describe('an adapter that is not ECharts', () => {
  it('draws through render, update and destroy', async () => {
    const el = document.createElement('div');
    el.style.width = '600px';
    el.style.height = '300px';
    document.body.appendChild(el);
    const onState = jest.fn();

    const handle = createRenderer(el, spec, { onState }, adapters);
    await waitFor(() => expect(el.getAttribute('data-viz-state')).toBe('ready'));
    expect(el.querySelectorAll('li').length).toBeGreaterThan(0);
    expect(el.querySelector('canvas')).toBeNull();
    expect(onState).toHaveBeenLastCalledWith(
      expect.objectContaining({ notices: [{ code: 'adapter-notice', message: 'A notice of the adapter.' }] })
    );

    act(() => handle.update({ ...spec, panel: { ...panel, title: 'Next title' } }));
    await waitFor(() => expect(el.getAttribute('data-viz-state')).toBe('ready'));
    expect(el.textContent).toContain('Next title');
    expect(el.querySelectorAll('li').length).toBeGreaterThan(0);

    act(() => handle.destroy());
    expect(el.childElementCount).toBe(0);
    expect(el.hasAttribute('data-viz-state')).toBe(false);
    el.remove();
  });
});
