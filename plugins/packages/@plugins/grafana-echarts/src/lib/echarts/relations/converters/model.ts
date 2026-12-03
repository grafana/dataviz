import { type Field } from '@grafana/data';

import { type GraphEndpointKeys } from 'lib/echarts/relations/converters/contract';

/** An extra tooltip stat and its reducer. */
export interface MarkStat {
  calc?: string;
  value: string;
}

/** A chart-independent relations node. */
export interface RelationNode {
  id: string;
  name: string;
  subtitle?: string;
  value: number | null;
  secondaries?: MarkStat[];
  radius?: number;
  color?: string;
  fixedX?: number;
  fixedY?: number;
  hidden?: boolean;
  sourceRowIndex?: number;
  field?: Field;
}

/** A chart-independent relations link. */
export interface RelationLink {
  id: string;
  /** Unique lookup key when field names repeat. */
  markKey?: string;
  source: string;
  target: string;
  /** The layout weight. An edge that has no value gets 1, because the layout needs a number. */
  value: number | null;
  /** The value to show. Null means that the edge has no value. If absent, show `value`. */
  rawValue?: number | null;
  secondaries?: MarkStat[];
  color?: string;
  width?: number;
  lineType?: 'solid' | 'dashed' | 'dotted';
  curveness?: number;
  filterLabels?: GraphEndpointKeys;
  hidden?: boolean;
  sourceRowIndex?: number;
  field?: Field;
}

/** The value to show for a link or a link item: `rawValue` if it is set, or the layout weight. */
export function linkDisplayValue(link: { value?: number | null; rawValue?: number | null }): number | null {
  return link.rawValue !== undefined ? link.rawValue : (link.value ?? null);
}

/** The node and link model shared by graph, sankey, and chord. */
export interface NodeGraphData {
  nodes: RelationNode[];
  links: RelationLink[];
  /** Source labels from the data source, if they are not canonical. */
  endpointLabels?: GraphEndpointKeys;
}
