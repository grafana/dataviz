# @grafana/table

The Grafana table as a package of its own.

For now, this package exports the `TableNG` component that `@grafana/ui/unstable` publishes. It has no table code of its own. A later version will have the table source, and the import path will stay the same.

## Use

Install the package and its peers, `@grafana/ui` (`>=13.4.1 <13.5.0`) and `react` (19.2 or later).

```tsx
import { TableNG, type TableNGProps } from '@grafana/table';
```

`TableNG` needs a data frame that has field display processors. `applyFieldOverrides` from `@grafana/data` adds them.

## Limits

- `@grafana/ui/unstable` can change in any Grafana release. This package is tested with `@grafana/ui` 13.4.1 only.
- In a Grafana plugin, `@grafana/ui` comes from the Grafana that runs the plugin. The table code that runs is the code of that Grafana version.

## Source

https://github.com/grafana/dataviz, in `plugins/packages/@grafana/table`.
