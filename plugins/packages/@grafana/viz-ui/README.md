# @grafana/viz-ui

Shared Grafana visualization components for panel authors.

`VizRepeater` lays out one visualization per value. Pass a stable `source` and
increment `renderCounter` when values change in place. The child renderer
receives the available width and height for each value.

```tsx
import { VizOrientation } from '@grafana/data';
import { VizRepeater } from '@grafana/viz-ui';

const labels = ['Read', 'Write'];

<VizRepeater
  width={300}
  height={120}
  orientation={VizOrientation.Auto}
  source={labels}
  renderCounter={0}
  getValues={() => labels}
  renderValue={({ value }) => <span>{value}</span>}
/>;
```
