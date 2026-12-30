import { useLayoutEffect, useState } from 'react';

/**
 * Whether the content of a box fits in its width, also after a size change. Give the callback to the `ref` of the box.
 * Before the first measure, it fits.
 * https://developer.mozilla.org/en-US/docs/Web/API/ResizeObserver
 */
export function useFits(): [boolean, (node: HTMLElement | null) => void] {
  const [fits, setFits] = useState(true);
  const [node, setNode] = useState<HTMLElement | null>(null);
  useLayoutEffect(() => {
    if (!node || typeof ResizeObserver === 'undefined') {
      return;
    }
    const observer = new ResizeObserver(() => setFits(node.scrollWidth <= node.clientWidth));
    observer.observe(node);
    return () => observer.disconnect();
  }, [node]);
  return [fits, setNode];
}
