# Renderer time picker shell

The selector comes from `@grafana/ui/unstable` (Grafana 13.4).
This directory keeps the renderer trigger, tooltip, and popover shell without dashboard navigation controls.
Interaction tests cover the upstream selector in compact mode.

## Grafana 13.4.0 consumer workaround

The published unstable barrel loads TableNG, which imports the unpublished
`@grafana/data/internal` entry. The renderer keeps Grafana UI external, so the
**consuming app** must apply this exact-match webpack alias:

```js
'@grafana/ui/unstable$': path.join(
  path.dirname(require.resolve('@grafana/ui/package.json')),
  'dist/esm/components/DateTimePickers/TimeRangePicker/TimeRangeSelector.mjs'
)
```

The sandbox harness applies this alias. Jest maps the same specifier to the
`dist/cjs/.../TimeRangeSelector.cjs` file. These files belong to the pinned 13.4.0
package; ordinary deep imports are blocked by its export map.

The alias exposes only `TimeRangeSelector`. Consumers that use other unstable UI
exports must scope the workaround to the renderer import instead of replacing the
whole barrel. Remove these aliases after upgrading to a release containing
[grafana/grafana#139949](https://github.com/grafana/grafana/pull/139949).
