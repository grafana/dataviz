import { type AbsoluteTimeRange } from '@grafana/data';
import { createContext } from 'react';

/** The pan of a host that is not the Grafana panel. */
export interface TimeDrag {
  /**
   * The pan stops at the ends of this range, and the x axis shows the moved range during the drag.
   * Without it, the x axis does not move until the host draws the new range.
   */
  bounds?: AbsoluteTimeRange;
}

/**
 * `null` disables both pan and brush zoom. With no provider, the Grafana panel shows the moved range
 * during the drag, with no bounds.
 */
export const TimeDragContext = createContext<TimeDrag | null | undefined>(undefined);
