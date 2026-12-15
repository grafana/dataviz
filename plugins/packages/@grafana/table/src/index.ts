// The table of Grafana. Today it is the `TableNG` that `@grafana/ui/unstable` publishes, with no copied source.
// This file is the only import of that entry: other packages import the table from `@grafana/table`.
// https://github.com/grafana/dataviz/issues/805
import { TableNG } from '@grafana/ui/unstable';
import type { ComponentProps } from 'react';

export { TableNG };

/** `@grafana/ui/unstable` does not export the props type of `TableNG`. */
export type TableNGProps = ComponentProps<typeof TableNG>;
