import { css } from '@emotion/css';
import React, { useLayoutEffect, useRef } from 'react';

interface Props {
  /** `toolbarStart` or `toolbarEnd` of the App. The App owns it and its children (`renderer.84`, `renderer.114`). */
  element: HTMLElement;
  /** `end`: after the time controls. It gives up width after `start` (`renderer.113`). */
  place: 'start' | 'end';
}

/**
 * The flex-shrink of `start`, which gives up width first. Flex shrinks in proportion to it, so `end` and the message
 * of a failed refresh (flex-shrink 1) lose width together, only after `start` is at 0.
 * https://developer.mozilla.org/en-US/docs/Web/CSS/flex-shrink
 */
export const FIRST_SHRINK = 1e6;

const slotClasses = {
  // `renderer.81`: the slot gives up width first, and cuts what does not fit.
  start: css({
    display: 'flex',
    alignItems: 'center',
    flexGrow: 0,
    flexShrink: FIRST_SHRINK,
    minWidth: 0,
    overflow: 'hidden',
  }),
  // `renderer.113`: the slot gives up width only when `start` has none left, and cuts what does not fit.
  end: css({
    display: 'flex',
    alignItems: 'center',
    flexGrow: 0,
    flexShrink: 1,
    minWidth: 0,
    overflow: 'hidden',
  }),
};

/**
 * Shows an element of the App in the toolbar (`renderer.81`, `renderer.113`). It moves the element in, also from another
 * place in the document (`renderer.84`), and takes it out on unmount (`renderer.86`). It does not change the element.
 * https://react.dev/reference/react/useLayoutEffect
 */
export const ToolbarSlot = ({ element, place }: Props) => {
  const ref = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const slot = ref.current;
    if (!slot) {
      return;
    }
    slot.appendChild(element);
    return () => {
      if (element.parentNode === slot) {
        slot.removeChild(element);
      }
    };
  }, [element]);
  return <div ref={ref} className={slotClasses[place]} data-testid={`renderer-toolbar-${place}`} />;
};
