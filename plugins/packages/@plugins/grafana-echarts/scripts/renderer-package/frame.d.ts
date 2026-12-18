// Structural subset of Grafana DataFrame for standalone use.
// https://grafana.com/developers/plugin-tools/key-concepts/data-frames
interface DataFrame {
  refId?: string;
  name?: string;
  meta?: object;
  length: number;
  fields: Array<{
    name: string;
    type: string;
    config: object;
    values: unknown[];
    labels?: Record<string, string>;
    nanos?: number[];
  }>;
}
