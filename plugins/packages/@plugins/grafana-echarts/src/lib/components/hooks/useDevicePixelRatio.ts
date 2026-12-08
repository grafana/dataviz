import { useEffect, useState } from 'react';

/**
 * The current `window.devicePixelRatio`. It changes on a browser zoom and when the
 * window moves to a screen with a different density.
 * https://developer.mozilla.org/en-US/docs/Web/API/Window/devicePixelRatio#monitoring_screen_resolution_or_zoom_level_changes
 */
export function useDevicePixelRatio(): number {
  const [ratio, setRatio] = useState(window.devicePixelRatio);

  useEffect(() => {
    // The query matches only the current ratio, so each change needs a new query.
    const query = window.matchMedia(`(resolution: ${ratio}dppx)`);
    const onChange = () => setRatio(window.devicePixelRatio);
    query.addEventListener('change', onChange);
    // The ratio can change between the render and this effect. The query then does not match, and sends no event.
    onChange();
    return () => query.removeEventListener('change', onChange);
  }, [ratio]);

  return ratio;
}
