import { type AbsoluteTimeRange } from '@grafana/data';
import { createContext } from 'react';

/** The pan of a host that is not the Grafana panel. */
export interface TimeDrag {
  /**
   * The pan stops at the ends of this range. Without it, the pan has no ends, and the host disables the pan
   * (a `null` context) until it has the data of the new range.
   */
  bounds?: AbsoluteTimeRange;
}

/**
 * `null` disables both pan and brush zoom. With no provider, the Grafana panel shows the moved range
 * during the drag, with no bounds.
 */
export const TimeDragContext = createContext<TimeDrag | null | undefined>(undefined);
