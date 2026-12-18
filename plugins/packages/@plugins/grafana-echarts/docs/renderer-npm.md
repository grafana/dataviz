# @grafana/viz-renderer

Render a Grafana viz spec in a browser. Supply a panel and its query data in the
[Grafana viz contract](https://github.com/grafana/viz-contract) format.
The renderer does not query a datasource.

## Standalone

Install the package with `npm install @grafana/viz-renderer`. Use a browser bundler.
For server-rendered apps, import the module after the element mounts in the browser.

```js
import { render } from '@grafana/viz-renderer/standalone';

export function mountChart(element, spec) {
  element.style.height = '360px';
  const chart = render(element, spec, { onState: console.log });
  return {
    update: (nextSpec) => chart.update(nextSpec),
    unmount: () => chart.destroy(),
  };
}
```

This entry includes React, Grafana UI, and the icon cache. It uses a read-only
text view for table cell inspection. It does not load Grafana fonts.

## Share host packages

Import `render` from `@grafana/viz-renderer` to use the host's React, React DOM,
`@grafana/ui`, `@grafana/data`, and `@emotion/css`. Install all five packages
in the ranges in `peerDependencies`. npm treats them as optional for standalone users.
Configure the bundler for Grafana UI CSS and extensionless imports.
For offline use, preload `@grafana/viz-renderer/icons.json` into the same
`react-inlinesvg` cache as Grafana UI before rendering.

The renderer manifest describes the shared bundle only.
