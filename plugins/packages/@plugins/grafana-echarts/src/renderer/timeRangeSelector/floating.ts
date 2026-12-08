import { detectOverflow, type Middleware, type Placement } from '@floating-ui/react';

const ABOVE: Partial<Record<Placement, Placement>> = {
  bottom: 'top',
  'bottom-start': 'top-start',
  'bottom-end': 'top-end',
};

/** The CSS variable with the height that the time range picker has on its side of the button. */
export const MAX_HEIGHT_VAR = '--time-range-picker-max-height';

/** Below this height the picker opens above its button, if there is more space there. */
export const MIN_HEIGHT_BELOW = 240;

/**
 * Flips a bottom placement to the top only when the space below the button is too small.
 * It reads the space and not the picker's height, so a tab change does not move the picker.
 */
export function flipWhenShort(gap: number, padding: number, minHeight = MIN_HEIGHT_BELOW): Middleware {
  return {
    name: 'flipWhenShort',
    async fn(state) {
      const placement = ABOVE[state.placement];
      if (!placement) {
        return {};
      }
      const overflow = await detectOverflow(state, { padding });
      const below = state.rects.floating.height - overflow.bottom;
      const above = -overflow.top - state.rects.reference.height - 2 * gap;
      if (below >= minHeight || above <= below) {
        return {};
      }
      return { reset: { placement } };
    },
  };
}
