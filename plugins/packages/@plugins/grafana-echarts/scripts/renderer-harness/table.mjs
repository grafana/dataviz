// The test App of the TableNG sandbox check (`tests-renderer/table.spec.ts`). Not shipped.
// It draws `TableNG` of `@grafana/table` with the peers of the harness, and with no Renderer: the Renderer has only
// the Table view spike, with no filter, no pagination and no cell inspector. The page gives the options in `<script type="application/json" id="viz-spec">`.
// https://github.com/grafana/dataviz/issues/266
import './storageShim.mjs';
import { applyFieldOverrides, FieldType, getThemeById, toDataFrame } from '@grafana/data';
import { TableNG } from '@grafana/table';
import { GlobalStyles, ThemeContext } from '@grafana/ui';
import { createElement } from 'react';
import { createRoot } from 'react-dom/client';
import { cacheStore } from 'react-inlinesvg';

const post = (message) => parent.postMessage(message, '*');
const { rows = 3, icons = {}, ...props } = JSON.parse(document.getElementById('viz-spec').textContent);
// The icon cache, as in `app.mjs` (`renderer.15`). The test gives the SVG of the icons that it lists.
for (const [key, content] of Object.entries(icons)) {
  cacheStore.set(`public/build/img/icons/${key}.svg`, { content, status: 'loaded' });
}
const root = document.getElementById('root');
const base = getThemeById('visual_refresh_dark');
const theme = { ...base, flags: { ...base.flags, visualDesignRefresh: true } };

// One field of each type. `filterable` and `inspect` are the field options of the core Table panel. They are on each
// field, because `applyFieldOverrides` drops a custom default that no field config registry has.
// https://grafana.com/docs/grafana/latest/panels-visualizations/visualizations/table/
const index = Array.from({ length: rows }, (_, i) => i);
const custom = { filterable: true, inspect: true };
const field = (name, type, value, config) => ({ name, type, values: index.map(value), config: { ...config, custom } });
const [data] = applyFieldOverrides({
  data: [
    toDataFrame({
      fields: [
        field('Time', FieldType.time, (i) => Date.UTC(2026, 0, 2, 3, 4, i)),
        field('Service', FieldType.string, (i) => `service-${i % 3}`),
        field('Errors', FieldType.number, (i) => i + 0.5, { unit: 'percent' }),
        field('Healthy', FieldType.boolean, (i) => i % 2 === 0),
        field('Labels', FieldType.other, (i) => ({ pod: `pod-${i}` })),
      ],
    }),
  ],
  fieldConfig: { defaults: {}, overrides: [] },
  replaceVariables: (value) => value,
  timeZone: 'utc',
  theme,
});

createRoot(root).render(
  createElement(
    ThemeContext.Provider,
    { value: theme },
    createElement(GlobalStyles),
    createElement(TableNG, { data, width: root.clientWidth, height: root.clientHeight, ...props })
  )
);
// `idle` and `pong` come when the iframe has no work left in its queue, as in `app.mjs`.
requestIdleCallback(() => post({ type: 'idle' }), { timeout: 1000 });
addEventListener('message', (event) => {
  if (event.data?.type === 'ping') {
    requestIdleCallback(() => post({ type: 'pong', id: event.data.id }), { timeout: 1000 });
  }
});
